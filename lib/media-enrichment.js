'use strict';

// This module deliberately accepts only a Twilio Media API path captured from
// the signed webhook. Its only second-hop URL is a validated, HTTPS-only
// Twilio CDN redirect; it never follows customer-supplied URLs or logs content.
const axios = require('axios');
const dns = require('node:dns');
const https = require('node:https');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { Blob, FormData } = globalThis;

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
// WhatsApp voice notes arrive as Ogg/Opus. EOS-bearing containers retain the
// existing granule guard; EOS-less containers require bounded PCM decoding.
const AUDIO_TYPES = new Set(['audio/ogg', 'audio/opus']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_AUDIO_SECONDS = 60;
const MAX_AUDIO_PCM_BYTES = MAX_AUDIO_SECONDS * 48_000 * 2;
const AUDIO_DECODER_TIMEOUT_MS = 12_000;
const AUDIO_DECODER_STDERR_MAX_BYTES = 8 * 1024;
const AUDIO_DECODER_INPUT_CHUNK_BYTES = 64 * 1024;
const AUDIO_DECODER_ENV = Object.freeze({ PATH: '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C', HOME: '/nonexistent' });
const MAX_IMAGE_PIXELS = 25_000_000;
const ACCOUNT_SID = /^AC[0-9a-f]{32}$/i;
const MEDIA_PATH = /^\/2010-04-01\/Accounts\/(AC[0-9a-f]{32})\/Messages\/((?:SM|MM)[0-9a-f]{32})\/Media\/(ME[0-9a-f]{32})$/i;
const E164 = /^\+[1-9]\d{7,14}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const TWILIO_MEDIA_CDN_HOST = 'mms.twiliocdn.com';
const REDIRECT_SCHEMES = new Set(['https', 'http', 'other']);
const REDIRECT_HOST_CLASSES = new Set(['approved_twilio_cdn', 'other_twilio_cdn', 'non_twilio_cdn']);
const REDIRECT_PORTS = new Set(['default', 'explicit']);
const REDIRECT_USERINFO = new Set(['present', 'absent']);
const REDIRECT_STATUSES = new Set(['301', '303', '307', '308', 'other_3xx']);
const CDN_TRANSPORT_CLASSES = new Set(['connection_refused', 'network_unreachable', 'host_unreachable', 'connection_reset', 'dns_other', 'tls_other', 'network_other']);
const AUDIO_ATTACHMENT_DIAGNOSTICS = new Set([
  'twilio_media_audio_metadata_invalid',
  'twilio_media_audio_declared_mime_unsupported',
  'twilio_media_audio_size_limit_exceeded',
  'twilio_media_audio_signature_mismatch',
  'twilio_media_audio_ogg_invalid',
]);
const OGG_REJECTION_STAGES = new Set([
  'page_header_invalid',
  'page_bounds_invalid',
  'stream_identity_invalid',
  'sequence_invalid',
  'opus_head_invalid',
  'eos_missing',
  'eos_not_terminal',
  'final_granule_invalid',
]);
const AUDIO_DECODER_DIAGNOSTICS = new Set([
  'twilio_media_audio_decoder_invalid',
  'twilio_media_audio_decoder_resource_exceeded',
  'twilio_media_audio_decoder_unavailable',
]);
let eoslessAudioDecoderActive = false;
const eoslessAudioDecoderChildren = new Map();

class MediaEnrichmentError extends Error {
  constructor(code, transient = false, diagnostic = null) {
    super(code); this.code = code; this.transient = transient; this.diagnostic = diagnostic;
  }
}
function invalidAudioAttachment(diagnostic) {
  return new MediaEnrichmentError('invalid_attachment', false,
    (AUDIO_ATTACHMENT_DIAGNOSTICS.has(diagnostic) || AUDIO_DECODER_DIAGNOSTICS.has(diagnostic)) ? diagnostic : null);
}
function publicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const [a, b] = address.split('.').map(Number);
    return a > 0 && a < 224 && a !== 10 && a !== 127 && !(a === 100 && b >= 64 && b <= 127)
      && !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31)
      && !(a === 192 && (b === 0 || b === 168 || b === 2)) && !(a === 198 && (b === 18 || b === 19))
      && !(a === 198 && b === 51) && !(a === 203 && b === 0);
  }
  if (family !== 6) return false;
  const normalized = address.toLowerCase();
  if (normalized.startsWith('::ffff:')) return publicAddress(normalized.slice(7));
  return normalized !== '::' && normalized !== '::1' && !normalized.startsWith('fc')
    && !normalized.startsWith('fd') && !normalized.startsWith('fe8') && !normalized.startsWith('fe9')
    && !normalized.startsWith('fea') && !normalized.startsWith('feb') && !normalized.startsWith('2001:db8:');
}
function createTwilioCdnLookup(lookup = dns.lookup) {
  return (hostname, options, callback) => {
    const done = typeof options === 'function' ? options : callback;
    const familyOption = typeof options === 'object' && options ? options.family : typeof options === 'number' ? options : 0;
    const requestedFamily = familyOption === 'IPv4' ? 4 : familyOption === 'IPv6' ? 6 : familyOption;
    if (hostname !== TWILIO_MEDIA_CDN_HOST) {
      const error = new Error('TICKET_96B_CDN_HOST_INVALID'); error.code = 'TICKET_96B_CDN_HOST_INVALID'; return done(error);
    }
    return lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
      if (error) return done(error);
      const approved = Array.isArray(addresses) && addresses.filter(value => publicAddress(value.address)
        && (!requestedFamily || value.family === requestedFamily));
      if (!approved || !approved.length) {
        const blocked = new Error('TICKET_96B_CDN_PRIVATE_ADDRESS'); blocked.code = 'TICKET_96B_CDN_PRIVATE_ADDRESS'; return done(blocked);
      }
      if (typeof options === 'object' && options?.all === true) return done(null, approved);
      const selected = approved[0];
      return done(null, selected.address, selected.family);
    });
  };
}
const twilioCdnAgent = new https.Agent({ lookup: createTwilioCdnLookup() });
function redirectDestinationDiagnostic(target) {
  const hostname = target.hostname;
  return Object.freeze({
    scheme: target.protocol === 'https:' ? 'https' : target.protocol === 'http:' ? 'http' : 'other',
    host_class: hostname === TWILIO_MEDIA_CDN_HOST ? 'approved_twilio_cdn'
      : (hostname === 'twiliocdn.com' || hostname.endsWith('.twiliocdn.com')) ? 'other_twilio_cdn' : 'non_twilio_cdn',
    port: target.port ? 'explicit' : 'default',
    userinfo: target.username || target.password ? 'present' : 'absent',
  });
}
function redirectDestinationError(target) {
  const error = new MediaEnrichmentError('media_retrieval_redirect_invalid', false, 'twilio_media_download_redirect_destination_unapproved');
  error.redirectDiagnostic = redirectDestinationDiagnostic(target);
  return error;
}
function redirectStatusDiagnostic(status) {
  return [301, 303, 307, 308].includes(status) ? String(status) : 'other_3xx';
}
function cdnTransportClass(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if (code === 'ECONNREFUSED') return 'connection_refused';
  if (code === 'ENETUNREACH') return 'network_unreachable';
  if (code === 'EHOSTUNREACH') return 'host_unreachable';
  if (code === 'ECONNRESET') return 'connection_reset';
  if (new Set(['ENODATA', 'EAI_FAIL', 'EAI_NODATA']).has(code)) return 'dns_other';
  if (new Set(['ERR_SSL_WRONG_VERSION_NUMBER', 'ERR_SSL_UNKNOWN_PROTOCOL', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT']).has(code)) return 'tls_other';
  return 'network_other';
}
function validatedTwilioCdnRedirect(location) {
  if (typeof location !== 'string' || !location.trim() || location.length > 4096) {
    throw new MediaEnrichmentError('media_retrieval_redirect_invalid', false, 'twilio_media_download_redirect_invalid');
  }
  let target;
  try { target = new URL(location); } catch {
    throw new MediaEnrichmentError('media_retrieval_redirect_invalid', false, 'twilio_media_download_redirect_invalid');
  }
  if (target.protocol !== 'https:' || target.hostname !== TWILIO_MEDIA_CDN_HOST || target.port
    || target.username || target.password) {
    throw redirectDestinationError(target);
  }
  return target.toString();
}
function enabled(name) { return String(process.env[name] || '').toLowerCase() === 'true'; }
function publicImagesEnabled(name = 'DIETAVITY_MEDIA_IMAGES_PUBLIC_ENABLED') { return enabled(name); }
function mediaTestAllowlist(raw = process.env.DIETAVITY_MEDIA_TEST_WHATSAPP_ALLOWLIST) {
  if (typeof raw !== 'string' || !raw.length) return null;
  let values;
  try { values = JSON.parse(raw); } catch { return null; }
  if (!Array.isArray(values) || !values.length || values.length > 25) return null;
  const result = new Set();
  for (const value of values) {
    if (typeof value !== 'string' || !E164.test(value) || result.has(value)) return null;
    result.add(value);
  }
  return result;
}
function mediaEnrichmentRequest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).length !== 4 || !Object.hasOwn(value, 'attachment')
    || !Object.hasOwn(value, 'sender') || typeof value.sender !== 'string'
    || !E164.test(value.sender) || !Object.hasOwn(value, 'inbound_message_id')
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value.inbound_message_id || ''))
    || !Object.hasOwn(value, 'processing_owner') || typeof value.processing_owner !== 'string'
    || !value.processing_owner || value.processing_owner.length > 160) return null;
  return { attachment: value.attachment, sender: value.sender,
    inbound_message_id: value.inbound_message_id, processing_owner: value.processing_owner };
}
function descriptor(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MediaEnrichmentError('invalid_attachment');
  const keys = Object.keys(value);
  if (keys.length === 3 && keys.every(key => ['account_sid', 'provider_message_sid', 'ordinal'].includes(key))) {
    const { account_sid, provider_message_sid, ordinal } = value;
    if (!ACCOUNT_SID.test(account_sid) || !/^(SM|MM)[0-9a-f]{32}$/i.test(provider_message_sid) || ordinal !== 0) throw new MediaEnrichmentError('invalid_attachment');
    return { account_sid, provider_message_sid, ordinal, source: 'event_streams' };
  }
  if (keys.length !== 4) throw new MediaEnrichmentError('invalid_attachment');
  const { media_path, content_type, provider_message_sid, ordinal } = value;
  const match = typeof media_path === 'string' && MEDIA_PATH.exec(media_path);
  if (!match || match[2] !== provider_message_sid || ordinal !== 0 || typeof content_type !== 'string') throw new MediaEnrichmentError('invalid_attachment');
  const kind = IMAGE_TYPES.has(content_type.toLowerCase()) ? 'image' : AUDIO_TYPES.has(content_type.toLowerCase()) ? 'audio' : null;
  if (!kind) throw new MediaEnrichmentError('unsupported_attachment');
  return { media_path, content_type: content_type.toLowerCase(), provider_message_sid, kind, source: 'legacy' };
}
function detectedType(buffer) {
  if (!Buffer.isBuffer(buffer)) return false;
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff,0xd8,0xff]))) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buffer.subarray(0, 4).toString() === 'OggS') return 'audio/ogg';
  if (buffer.subarray(0, 3).toString() === 'ID3') return 'audio/mpeg';
  if (buffer.subarray(4, 8).toString() === 'ftyp') return 'audio/mp4';
  if (buffer.subarray(0, 4).toString() === 'RIFF') return 'audio/webm';
  return null;
}
function matchesDeclaredType(detected, declared) {
  // Twilio can label an Opus-in-Ogg voice note as audio/opus or audio/ogg.
  // The container is Ogg in both cases; everything else must match exactly.
  return detected === declared || (detected === 'audio/ogg' && declared === 'audio/opus');
}
function magic(buffer, kind) { const type = detectedType(buffer); return kind === 'image' ? IMAGE_TYPES.has(type) : AUDIO_TYPES.has(type); }
function jpegMarkerIsFrame(marker) { return (marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf); }
function pngDimensions(buffer) {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE) || buffer.readUInt32BE(8) !== 13 || buffer.subarray(12, 16).toString() !== 'IHDR') return null;
  let at = 8; let first = true; let sawEnd = false; let dimensions = null;
  while (at + 12 <= buffer.length) {
    const size = buffer.readUInt32BE(at); const end = at + 12 + size;
    if (end > buffer.length) return null;
    const kind = buffer.subarray(at + 4, at + 8).toString();
    if (first) { if (kind !== 'IHDR' || size !== 13) return null; dimensions = [buffer.readUInt32BE(at + 8), buffer.readUInt32BE(at + 12)]; first = false; }
    if (kind === 'IEND') { if (size !== 0 || end !== buffer.length) return null; sawEnd = true; break; }
    at = end;
  }
  return sawEnd ? dimensions : null;
}
function jpegDimensions(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  for (let at = 2; at + 1 < buffer.length;) {
    if (buffer[at++] !== 0xff) return null;
    while (at < buffer.length && buffer[at] === 0xff) at += 1;
    if (at >= buffer.length) return null;
    const marker = buffer[at++];
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker >= 0xd0 && marker <= 0xd7) continue;
    if (at + 2 > buffer.length) return null;
    const size = buffer.readUInt16BE(at);
    if (size < 2 || at + size > buffer.length) return null;
    if (jpegMarkerIsFrame(marker)) {
      if (size < 8) return null;
      return [buffer.readUInt16BE(at + 5), buffer.readUInt16BE(at + 3)];
    }
    at += size;
  }
  return null;
}
function webpDimensions(buffer) {
  if (buffer.length < 20 || buffer.subarray(0, 4).toString() !== 'RIFF' || buffer.subarray(8, 12).toString() !== 'WEBP' || buffer.readUInt32LE(4) + 8 !== buffer.length) return null;
  let at = 12; let canvas = null; let image = false;
  while (at + 8 <= buffer.length) {
    const kind = buffer.subarray(at, at + 4).toString(); const size = buffer.readUInt32LE(at + 4); const data = at + 8; const end = data + size;
    if (end > buffer.length) return null;
    if (kind === 'VP8X') {
      if (size !== 10 || canvas) return null;
      canvas = [1 + buffer.readUIntLE(data + 4, 3), 1 + buffer.readUIntLE(data + 7, 3)];
    } else if (kind === 'VP8 ') {
      if (size < 10 || buffer[data] & 1 || !buffer.subarray(data + 3, data + 6).equals(Buffer.from([0x9d, 0x01, 0x2a]))) return null;
      image = true; if (!canvas) canvas = [buffer.readUInt16LE(data + 6) & 0x3fff, buffer.readUInt16LE(data + 8) & 0x3fff];
    } else if (kind === 'VP8L') {
      if (size < 5 || buffer[data] !== 0x2f) return null;
      image = true;
      if (!canvas) { const b1 = buffer[data + 1]; const b2 = buffer[data + 2]; const b3 = buffer[data + 3]; const b4 = buffer[data + 4]; canvas = [1 + b1 + ((b2 & 0x3f) << 8), 1 + (b2 >> 6) + (b3 << 2) + ((b4 & 0x0f) << 10)]; }
    }
    at = end + (size % 2);
  }
  return at === buffer.length && image ? canvas : null;
}
function imageDimensions(buffer, type) {
  if (type === 'image/png') return pngDimensions(buffer);
  if (type === 'image/jpeg') return jpegDimensions(buffer);
  if (type === 'image/webp') return webpDimensions(buffer);
  return null;
}
function oggDurationEvidence(buffer) {
  const rejected = ogg_stage => ({ duration: null, ogg_stage });
  let at = 0; let serial = null; let expectedSequence = null; let finalGranule = null; let preSkip = null; let sawEnd = false;
  while (at + 27 <= buffer.length) {
    if (buffer.subarray(at, at + 4).toString() !== 'OggS' || buffer[at + 4] !== 0) return rejected('page_header_invalid');
    const flags = buffer[at + 5]; const segments = buffer[at + 26]; const tableEnd = at + 27 + segments;
    if (tableEnd > buffer.length) return rejected('page_bounds_invalid');
    let payloadLength = 0; for (let index = at + 27; index < tableEnd; index += 1) payloadLength += buffer[index];
    const end = tableEnd + payloadLength; if (end > buffer.length) return rejected('page_bounds_invalid');
    const pageSerial = buffer.readUInt32LE(at + 14); const sequence = buffer.readUInt32LE(at + 18);
    if (serial === null) { if (!(flags & 0x02) || (flags & 0x01)) return rejected('stream_identity_invalid'); serial = pageSerial; expectedSequence = sequence; }
    if (pageSerial !== serial) return rejected('stream_identity_invalid');
    if (sequence !== expectedSequence) return rejected('sequence_invalid');
    expectedSequence = (expectedSequence + 1) >>> 0;
    if (preSkip === null) {
      let packetLength = 0; let packetEnd = -1;
      for (let index = 0; index < segments; index += 1) { packetLength += buffer[at + 27 + index]; if (buffer[at + 27 + index] < 255) { packetEnd = index; break; } }
      if (packetEnd < 0 || packetLength < 19) return rejected('opus_head_invalid');
      const packet = buffer.subarray(tableEnd, tableEnd + packetLength);
      if (packet.subarray(0, 8).toString() !== 'OpusHead' || packet[8] > 15 || !packet[9]) return rejected('opus_head_invalid');
      preSkip = packet.readUInt16LE(10);
    }
    const granule = buffer.readBigUInt64LE(at + 6);
    if (flags & 0x04) { if (end !== buffer.length || sawEnd) return rejected('eos_not_terminal'); sawEnd = true; finalGranule = granule; }
    at = end;
  }
  if (at !== buffer.length) return rejected('page_bounds_invalid');
  if (!sawEnd || finalGranule === null || preSkip === null) return rejected('eos_missing');
  if (finalGranule < BigInt(preSkip)) return rejected('final_granule_invalid');
  const duration = Number(finalGranule - BigInt(preSkip)) / 48000;
  return Number.isFinite(duration) && duration >= 0 ? { duration, ogg_stage: null } : rejected('final_granule_invalid');
}

function oggPageCrc(page) {
  let crc = 0;
  for (let index = 0; index < page.length; index += 1) {
    crc ^= (index >= 22 && index < 26 ? 0 : page[index]) << 24;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x80000000) ? ((crc << 1) ^ 0x04c11db7) >>> 0 : (crc << 1) >>> 0;
  }
  return crc >>> 0;
}
// This is deliberately a container validator, not a duration authority. The
// EOS-less duration comes only from counted PCM produced by FFmpeg.
function validateEoslessOggOpus(buffer) {
  let at = 0; let serial = null; let expectedSequence = null; let phase = 'head';
  let packetParts = []; let packetLength = 0; let packetContinues = false;
  let sawAudioPacket = false; let finalPageHasAudioPacket = false;
  while (at + 27 <= buffer.length) {
    if (buffer.subarray(at, at + 4).toString() !== 'OggS' || buffer[at + 4] !== 0) return false;
    const flags = buffer[at + 5]; const segments = buffer[at + 26]; const tableEnd = at + 27 + segments;
    if (flags & ~0x07) return false;
    if (tableEnd > buffer.length) return false;
    let payloadLength = 0; for (let index = at + 27; index < tableEnd; index += 1) payloadLength += buffer[index];
    const end = tableEnd + payloadLength; if (end > buffer.length) return false;
    const page = buffer.subarray(at, end); if (page.readUInt32LE(22) !== oggPageCrc(page)) return false;
    const pageSerial = buffer.readUInt32LE(at + 14); const sequence = buffer.readUInt32LE(at + 18);
    const continued = Boolean(flags & 0x01);
    if (serial === null) {
      if (!(flags & 0x02) || continued) return false;
      serial = pageSerial; expectedSequence = sequence;
    } else if ((flags & 0x02) || continued !== packetContinues) return false;
    if (pageSerial !== serial || sequence !== expectedSequence || (flags & 0x04)) return false;
    expectedSequence = (expectedSequence + 1) >>> 0;
    let payloadAt = tableEnd; let completedPacketsOnPage = 0; let pageHasAudioPacket = false;
    for (let index = 0; index < segments; index += 1) {
      const lace = buffer[at + 27 + index];
      packetParts.push(buffer.subarray(payloadAt, payloadAt + lace)); packetLength += lace; payloadAt += lace;
      if (packetLength > MAX_AUDIO_BYTES || lace === 255) continue;
      const packet = Buffer.concat(packetParts, packetLength); packetParts = []; packetLength = 0; completedPacketsOnPage += 1;
      if (phase === 'head') {
        if (index !== segments - 1 || completedPacketsOnPage !== 1 || packet.length < 19
          || packet.subarray(0, 8).toString() !== 'OpusHead' || packet[8] > 15 || !packet[9] || buffer.readBigUInt64LE(at + 6) !== 0n) return false;
        phase = 'tags';
      } else if (phase === 'tags') {
        if (index !== segments - 1 || !validOpusTags(packet) || buffer.readBigUInt64LE(at + 6) !== 0n) return false;
        phase = 'audio';
      } else {
        if (!packet.length) return false;
        sawAudioPacket = true; pageHasAudioPacket = true;
      }
    }
    packetContinues = segments > 0 && buffer[tableEnd - 1] === 255;
    finalPageHasAudioPacket = pageHasAudioPacket;
    at = end;
  }
  return at === buffer.length && phase === 'audio' && sawAudioPacket && finalPageHasAudioPacket && !packetContinues;
}
function validOpusTags(packet) {
  if (packet.length < 16 || packet.subarray(0, 8).toString() !== 'OpusTags') return false;
  let at = 8; const vendorLength = packet.readUInt32LE(at); at += 4;
  if (vendorLength > packet.length - at - 4) return false; at += vendorLength;
  const comments = packet.readUInt32LE(at); at += 4;
  if (comments > Math.floor((packet.length - at) / 4)) return false;
  for (let index = 0; index < comments; index += 1) {
    if (at + 4 > packet.length) return false;
    const length = packet.readUInt32LE(at); at += 4;
    if (length > packet.length - at) return false; at += length;
  }
  return at === packet.length;
}
function decoderFailure(error) {
  if (error?.code === 'ENOENT') return invalidAudioAttachment('twilio_media_audio_decoder_unavailable');
  if (error?.code === 'EAGAIN' || error?.code === 'ENOMEM') return new MediaEnrichmentError('media_unavailable', true, 'twilio_media_audio_decoder_capacity');
  return invalidAudioAttachment('twilio_media_audio_decoder_invalid');
}
function writeDecoderInput(stream, bytes) {
  return new Promise((resolve, reject) => {
    let at = 0; let finished = false;
    const done = error => {
      if (finished) return;
      finished = true;
      stream.removeListener?.('drain', write);
      // Keep the bounded no-op completion listener until the child closes:
      // EPIPE can arrive after end() has called its completion callback.
      if (error) reject(error); else resolve();
    };
    const write = () => {
      if (finished) return;
      try {
        while (at < bytes.length) {
          const end = Math.min(at + AUDIO_DECODER_INPUT_CHUNK_BYTES, bytes.length);
          const chunk = bytes.subarray(at, end); at = end;
          if (!stream.write(chunk)) { stream.once('drain', write); return; }
        }
        stream.end(done);
      } catch (error) { done(error); }
    };
    stream.once('error', done); write();
  });
}
function createEoslessAudioValidator({ spawnFn = spawn, prlimitPath = '/usr/bin/prlimit', ffmpegPath = '/usr/bin/ffmpeg', uid = 65534, gid = 65534, wallTimeoutMs = AUDIO_DECODER_TIMEOUT_MS, useGlobalSlot = true } = {}) {
  return async bytes => {
    if (useGlobalSlot && eoslessAudioDecoderActive) throw new MediaEnrichmentError('media_unavailable', true, 'twilio_media_audio_decoder_busy');
    if (useGlobalSlot) eoslessAudioDecoderActive = true;
    try {
      return await new Promise((resolve, reject) => {
        let child; let settled = false; let closed = false; let timedOut = false; let resourceExceeded = false; let tooLong = false; let inputFailure = null; let childFailure = null; let decodedBytes = 0; let stderrBytes = 0; let killTimer; let terminationRequested = false;
        const finish = error => {
          if (settled) return; settled = true; eoslessAudioDecoderChildren.delete(child); clearTimeout(timer); clearTimeout(killTimer);
          if (error) reject(error); else resolve(decodedBytes / (48_000 * 2));
        };
        const terminate = resource => {
          if (resource) resourceExceeded = true;
          if (terminationRequested || closed) return;
          terminationRequested = true;
          try { child?.stdin?.destroy(); child?.kill('SIGTERM'); } catch { /* close handler settles */ }
          killTimer = setTimeout(() => { try { child?.kill('SIGKILL'); } catch { /* already gone */ } }, 250);
        };
        let timer;
        try {
          const ffmpegArgs = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-nostats', '-xerror', '-err_detect', 'explode', '-threads', '1', '-filter_threads', '1', '-f', 'ogg', '-i', 'pipe:0', '-map', '0:a:0', '-vn', '-sn', '-dn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', '-f', 's16le', 'pipe:1'];
          const command = prlimitPath || ffmpegPath;
          const args = prlimitPath ? ['--as=402653184:402653184', '--cpu=8:10', '--', ffmpegPath, ...ffmpegArgs] : ffmpegArgs;
          child = spawnFn(command, args, { shell: false, uid, gid, env: AUDIO_DECODER_ENV, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
        } catch (error) { finish(decoderFailure(error)); return; }
        eoslessAudioDecoderChildren.set(child, terminate);
        timer = setTimeout(() => { timedOut = true; terminate(true); }, wallTimeoutMs);
        child.once('error', error => {
          childFailure = decoderFailure(error);
          // A failed spawn has no child process to reap. A successfully
          // spawned child remains owned until its close event.
          if (!Number.isInteger(child.pid) || child.pid <= 0) return finish(childFailure);
          terminate(false);
        });
        child.stdout.on('data', chunk => { decodedBytes += chunk.length; if (decodedBytes > MAX_AUDIO_PCM_BYTES) { tooLong = true; terminate(false); } });
        child.stderr.on('data', chunk => { stderrBytes += chunk.length; if (stderrBytes > AUDIO_DECODER_STDERR_MAX_BYTES) terminate(true); });
        child.once('close', (code, signal) => {
          closed = true;
          if (signal === 'SIGKILL' || signal === 'SIGXCPU') resourceExceeded = true;
          if (tooLong) return finish(new MediaEnrichmentError('audio_too_long'));
          if (timedOut || resourceExceeded) return finish(invalidAudioAttachment('twilio_media_audio_decoder_resource_exceeded'));
          if (childFailure) return finish(childFailure);
          if (inputFailure) return finish(inputFailure);
          if (code !== 0) return finish(invalidAudioAttachment('twilio_media_audio_decoder_invalid'));
          if (!decodedBytes) return finish(invalidAudioAttachment('twilio_media_audio_decoder_invalid'));
          if (decodedBytes > MAX_AUDIO_PCM_BYTES) return finish(new MediaEnrichmentError('audio_too_long'));
          return finish();
        });
        writeDecoderInput(child.stdin, bytes).catch(error => {
          // A forced duration stop commonly causes EPIPE. The duration result
          // remains authoritative and must not be replaced by that write race.
          if (tooLong || closed) return;
          inputFailure = decoderFailure(error); terminate(false);
        });
      });
    } finally { if (useGlobalSlot) eoslessAudioDecoderActive = false; }
  };
}
const validateEoslessAudio = createEoslessAudioValidator();
function terminateEoslessAudioDecoders() {
  for (const terminate of eoslessAudioDecoderChildren.values()) terminate(true);
}
function oggDurationSeconds(buffer) { return oggDurationEvidence(buffer).duration; }
function boundedText(value) { return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1200) : ''; }
function openAiFailure(error) {
  const status = Number.isInteger(error?.response?.status) ? error.response.status : null;
  if (status === 400) return { code: 'enrichment_invalid_request', transient: false, diagnostic: 'openai_http_400' };
  if (status === 401 || status === 403) return { code: 'enrichment_authorization_failed', transient: false, diagnostic: `openai_http_${status}` };
  if (status === 404) return { code: 'enrichment_model_unavailable', transient: false, diagnostic: 'openai_http_404' };
  if (status === 429) return { code: 'enrichment_rate_limited', transient: true, diagnostic: 'openai_http_429' };
  if (status !== null && status >= 500) return { code: 'enrichment_provider_unavailable', transient: true, diagnostic: 'openai_http_5xx' };
  if (error?.code === 'ECONNABORTED' || /\btimeout\b/i.test(String(error?.message || ''))) return { code: 'enrichment_timeout', transient: true, diagnostic: 'openai_timeout' };
  return { code: 'enrichment_network_unavailable', transient: true, diagnostic: 'openai_network_failure' };
}
function createMediaEnricher({ http = axios, apiKey = process.env.OPENAI_API_KEY, twilioKey = process.env.TWILIO_MEDIA_API_KEY, twilioSecret = process.env.TWILIO_MEDIA_API_SECRET, twilioAccountSid = process.env.TWILIO_ACCOUNT_SID, visionModel = process.env.MEDIA_VISION_MODEL || 'gpt-4.1-mini', transcriptionModel = process.env.MEDIA_TRANSCRIPTION_MODEL || 'gpt-4o-mini-transcribe', diagnosticLogger = console, audioValidator = validateEoslessAudio } = {}) {
  function twilioFailure(error, stage, event) {
    const status = Number.isInteger(error?.response?.status) ? error.response.status : null;
    if (status === 404 || status === 410) return new MediaEnrichmentError('media_not_found', false, `${stage}_http_${status}`);
    if (status === 401 || status === 403) {
      try { diagnosticLogger?.error?.({ event, status }); } catch { /* logging cannot change routing */ }
      return new MediaEnrichmentError('media_retrieval_authorization_failed', false, `${stage}_http_${status}`);
    }
    if (status === 429) return new MediaEnrichmentError('media_unavailable', true, `${stage}_http_429`);
    if (status !== null && status >= 500) return new MediaEnrichmentError('media_unavailable', true, `${stage}_http_5xx`);
    if (status !== null && status >= 300 && status < 400) {
      if (stage === 'twilio_media_download') {
        const redirect = new MediaEnrichmentError('media_retrieval_redirect_invalid', false, 'twilio_media_download_redirect_status_unapproved');
        redirect.redirectStatus = redirectStatusDiagnostic(status);
        return redirect;
      }
      return new MediaEnrichmentError('media_retrieval_redirect_invalid', false, `${stage}_redirect_unapproved`);
    }
    if (error?.code === 'TICKET_96B_CDN_PRIVATE_ADDRESS' || error?.code === 'TICKET_96B_CDN_HOST_INVALID') {
      return new MediaEnrichmentError('media_retrieval_redirect_invalid', false, `${stage}_dns_unapproved`);
    }
    if (error?.code === 'ECONNABORTED' || /\btimeout\b/i.test(String(error?.message || ''))) {
      return new MediaEnrichmentError('media_unavailable', true, `${stage}_timeout`);
    }
    if (typeof error?.code === 'string' && /(?:CERT|TLS|EPROTO)/i.test(error.code)) {
      return new MediaEnrichmentError('media_unavailable', true, `${stage}_tls_failure`);
    }
    if (typeof error?.code === 'string' && /(?:ENOTFOUND|EAI_AGAIN)/i.test(error.code)) {
      return new MediaEnrichmentError('media_unavailable', true, `${stage}_dns_failure`);
    }
    const unavailable = new MediaEnrichmentError('media_unavailable', true, `${stage}_network_failure`);
    if (stage === 'twilio_media_cdn_download') unavailable.transportClass = cdnTransportClass(error);
    return unavailable;
  }
  async function resolveMetadata(item) {
    if (item.source !== 'event_streams') return item;
    if (!ACCOUNT_SID.test(twilioAccountSid || '') || twilioAccountSid !== item.account_sid) {
      throw new MediaEnrichmentError('media_retrieval_authorization_failed');
    }
    if (!twilioKey || !twilioSecret) throw new MediaEnrichmentError('media_unavailable', true, 'twilio_media_metadata_credentials_missing');
    try {
      const response = await http.get(`https://api.twilio.com/2010-04-01/Accounts/${item.account_sid}/Messages/${item.provider_message_sid}/Media.json`, {
        auth: { username: twilioKey, password: twilioSecret }, timeout: 15000, maxRedirects: 0,
        validateStatus: s => s >= 200 && s < 300,
      });
      const list = response?.data?.media_list;
      if (!Array.isArray(list) || list.length === 0) throw new MediaEnrichmentError('media_unavailable', true, 'twilio_media_metadata_empty');
      if (list.length !== 1) throw new MediaEnrichmentError('invalid_attachment');
      const media = list[0];
      const content_type = typeof media?.content_type === 'string' ? media.content_type.toLowerCase() : '';
      const kind = IMAGE_TYPES.has(content_type) ? 'image' : AUDIO_TYPES.has(content_type) ? 'audio' : null;
      const uri = typeof media?.uri === 'string' ? media.uri : '';
      const media_path = uri.endsWith('.json') ? uri.slice(0, -5) : '';
      const match = MEDIA_PATH.exec(media_path);
      if (!kind && content_type.startsWith('audio/')) throw invalidAudioAttachment('twilio_media_audio_declared_mime_unsupported');
      if (!match || media?.account_sid !== item.account_sid || media?.parent_sid !== item.provider_message_sid
        || media?.sid !== match[3] || match[1] !== item.account_sid || match[2] !== item.provider_message_sid || !kind) {
        throw kind === 'audio' ? invalidAudioAttachment('twilio_media_audio_metadata_invalid') : new MediaEnrichmentError('invalid_attachment');
      }
      return { media_path, content_type, provider_message_sid: item.provider_message_sid, kind, source: 'event_streams' };
    } catch (error) {
      if (error instanceof MediaEnrichmentError) throw error;
      throw twilioFailure(error, 'twilio_media_metadata', 'twilio_media_metadata_authorization_failed');
    }
  }
  async function download(item) {
    if (!twilioKey || !twilioSecret) throw new MediaEnrichmentError('media_unavailable', true, 'twilio_media_download_credentials_missing');
    let stage = 'twilio_media_download';
    try {
      const limit = item.kind === 'image' ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES;
      let response = await http.get(`https://api.twilio.com${item.media_path}`, {
        auth: { username: twilioKey, password: twilioSecret }, responseType: 'arraybuffer', timeout: 15000,
        maxRedirects: 0, maxContentLength: limit, maxBodyLength: limit,
        validateStatus: s => (s >= 200 && s < 300) || s === 302 || s === 307,
      });
      if (response.status === 302 || response.status === 307) {
        const target = validatedTwilioCdnRedirect(response.headers?.location);
        stage = 'twilio_media_cdn_download';
        response = await http.get(target, {
          responseType: 'arraybuffer', timeout: 15000, maxRedirects: 0, proxy: false, httpsAgent: twilioCdnAgent,
          maxContentLength: limit, maxBodyLength: limit, validateStatus: s => s >= 200 && s < 300,
        });
      }
      const bytes = Buffer.from(response.data);
      const type = detectedType(bytes);
      if (bytes.length > limit) throw item.kind === 'audio'
        ? invalidAudioAttachment('twilio_media_audio_size_limit_exceeded') : new MediaEnrichmentError('invalid_attachment');
      if (!matchesDeclaredType(type, item.content_type)) throw item.kind === 'audio'
        ? invalidAudioAttachment('twilio_media_audio_signature_mismatch') : new MediaEnrichmentError('invalid_attachment');
      const dimensions = item.kind === 'image' ? imageDimensions(bytes, type) : null;
      if (item.kind === 'image' && (!dimensions || !dimensions[0] || !dimensions[1] || dimensions[0] * dimensions[1] > MAX_IMAGE_PIXELS)) throw new MediaEnrichmentError('invalid_attachment');
      const oggEvidence = item.kind === 'audio' ? oggDurationEvidence(bytes) : null;
      let duration = oggEvidence?.duration ?? null;
      if (item.kind === 'audio' && duration === null && oggEvidence?.ogg_stage === 'eos_missing') {
        if (!validateEoslessOggOpus(bytes)) throw invalidAudioAttachment('twilio_media_audio_ogg_invalid');
        duration = await audioValidator(bytes);
      }
      if (item.kind === 'audio' && duration === null) {
        const error = invalidAudioAttachment('twilio_media_audio_ogg_invalid');
        error.oggStage = safeOggRejectionStage(oggEvidence?.ogg_stage);
        throw error;
      }
      if (duration > MAX_AUDIO_SECONDS) throw new MediaEnrichmentError('audio_too_long');
      return bytes;
    } catch (error) {
      if (error instanceof MediaEnrichmentError) throw error;
      throw twilioFailure(error, stage, 'twilio_media_retrieval_authorization_failed');
    }
  }
  return Object.freeze({ async enrich(raw) {
    const initial = descriptor(raw);
    if (initial.source === 'legacy' && initial.kind === 'image' && !enabled('DIETAVITY_MEDIA_IMAGES_ENABLED')) throw new MediaEnrichmentError('image_disabled');
    if (initial.source === 'legacy' && initial.kind === 'audio' && !enabled('DIETAVITY_MEDIA_AUDIO_ENABLED')) throw new MediaEnrichmentError('audio_disabled');
    if (!enabled('DIETAVITY_MEDIA_IMAGES_ENABLED') && !enabled('DIETAVITY_MEDIA_AUDIO_ENABLED')) throw new MediaEnrichmentError('media_disabled');
    const item = await resolveMetadata(initial);
    if (item.kind === 'image' && !enabled('DIETAVITY_MEDIA_IMAGES_ENABLED')) throw new MediaEnrichmentError('image_disabled');
    if (item.kind === 'audio' && !enabled('DIETAVITY_MEDIA_AUDIO_ENABLED')) throw new MediaEnrichmentError('audio_disabled');
    const bytes = await download(item);
    try {
      if (item.kind === 'image') {
        const dataUrl = `data:${item.content_type};base64,${bytes.toString('base64')}`;
        const r = await http.post('https://api.openai.com/v1/chat/completions', { model: visionModel, messages: [{ role: 'system', content: 'Describe only food, label, supplement or menu facts relevant to a general nutrition conversation. Do not diagnose.' }, { role: 'user', content: [{ type: 'text', text: 'Describe this image concisely in Spanish.' }, { type: 'image_url', image_url: { url: dataUrl, detail: 'low' } }] }], max_tokens: 300 }, { timeout: 20000, headers: { Authorization: `Bearer ${apiKey}` } });
        const text = boundedText(r.data?.choices?.[0]?.message?.content);
        if (!text) throw new MediaEnrichmentError('enrichment_response_invalid', false, 'openai_response_contract');
        return { kind: 'image', text };
      }
      const form = new FormData(); form.append('model', transcriptionModel); form.append('language', 'es'); form.append('file', new Blob([bytes], { type: item.content_type }), 'voice');
      const r = await http.post('https://api.openai.com/v1/audio/transcriptions', form, { timeout: 20000, headers: { Authorization: `Bearer ${apiKey}` } });
      const text = boundedText(r.data?.text);
      if (!text) throw new MediaEnrichmentError('enrichment_response_invalid', false, 'openai_response_contract');
      return { kind: 'audio', text };
    } catch (error) {
      if (error instanceof MediaEnrichmentError) throw error;
      const failure = openAiFailure(error);
      // Deliberately log only a stable category: never provider bodies,
      // request headers, prompts, binary data, or customer identifiers.
      try { diagnosticLogger?.warn?.({ event: 'openai_media_enrichment_failed', diagnostic: failure.diagnostic }); } catch { /* logging cannot change routing */ }
      throw new MediaEnrichmentError(failure.code, failure.transient, failure.diagnostic);
    }
  }});
}
function safeRedirectDestinationDiagnostic(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).length !== 4
    || !REDIRECT_SCHEMES.has(value.scheme)
    || !REDIRECT_HOST_CLASSES.has(value.host_class)
    || !REDIRECT_PORTS.has(value.port)
    || !REDIRECT_USERINFO.has(value.userinfo)) return null;
  return { scheme: value.scheme, host_class: value.host_class, port: value.port, userinfo: value.userinfo };
}
function safeRedirectStatusDiagnostic(value) { return REDIRECT_STATUSES.has(value) ? value : null; }
function safeCdnTransportClass(value) { return CDN_TRANSPORT_CLASSES.has(value) ? value : null; }
function safeAudioAttachmentDiagnostic(value) { return AUDIO_ATTACHMENT_DIAGNOSTICS.has(value) || AUDIO_DECODER_DIAGNOSTICS.has(value) ? value : null; }
function safeOggRejectionStage(value) { return OGG_REJECTION_STAGES.has(value) ? value : null; }
module.exports = Object.freeze({ createMediaEnricher, createEoslessAudioValidator, terminateEoslessAudioDecoders, MediaEnrichmentError, descriptor, mediaTestAllowlist, mediaEnrichmentRequest, publicImagesEnabled, magic, detectedType, matchesDeclaredType, imageDimensions, oggDurationSeconds, oggDurationEvidence, oggPageCrc, validateEoslessOggOpus, openAiFailure, publicAddress, createTwilioCdnLookup, validatedTwilioCdnRedirect, safeRedirectDestinationDiagnostic, safeRedirectStatusDiagnostic, safeCdnTransportClass, safeAudioAttachmentDiagnostic, safeOggRejectionStage, MAX_IMAGE_BYTES, MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, MAX_IMAGE_PIXELS, MAX_AUDIO_PCM_BYTES });
