'use strict';

const express = require('express');
const https = require('node:https');
const { isUtf8 } = require('node:buffer');
const { webhooks } = require('stripe');

const ROUTE = '/sandbox/stripe/checkout';
const PRIVATE_PATH = 'wa97-sandbox-wake';
const API_VERSION = '2026-07-29.dahlia';
const EVENTS = Object.freeze([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
]);
const TOLERANCE = 300;
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

// Also embedded verbatim in the disconnected n8n receiver.
function validHint(hint, events) {
  return !!hint && Object.keys(hint).length === 3
    && typeof hint.event_id === 'string' && /^evt_[a-zA-Z0-9]{1,128}$/.test(hint.event_id)
    && events.includes(hint.type)
    && typeof hint.session_id === 'string' && /^cs_test_[a-zA-Z0-9]{1,192}$/.test(hint.session_id);
}

function configuration(env) {
  try {
    const secret = env.WA97_SANDBOX_SIGNING_SECRET;
    const account = env.WA97_SANDBOX_ACCOUNT;
    const token = env.WA97_SANDBOX_HANDOFF_TOKEN;
    if (typeof secret === 'string' && /^whsec_[a-zA-Z0-9]{24,128}$/.test(secret)
      && typeof account === 'string' && /^acct_[a-zA-Z0-9]{1,64}$/.test(account)
      && typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)) {
      return { secret, account, token };
    }
  } catch {
    // Secret store unavailable. Never include its error in the response.
  }
  return null;
}

function project(event, account) {
  const session = event?.data?.object;
  if (event?.object !== 'event' || event.api_version !== API_VERSION || event.livemode !== false
    || 'context' in event || ('account' in event && event.account !== account)
    || session?.object !== 'checkout.session' || session.livemode !== false) return null;
  const hint = { event_id: event.id, type: event.type, session_id: session.id };
  return validHint(hint, EVENTS) ? hint : null;
}

function handoff(hint, token, request = https.request) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(hint);
    const req = request({
      hostname: 'n8n-wa97.internal', port: 443, path: '/webhook/' + PRIVATE_PATH,
      method: 'POST', minVersion: 'TLSv1.2', rejectUnauthorized: true, agent: false,
      signal: AbortSignal.timeout(3000), maxHeaderSize: 4096,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body),
        'x-wa97-token': token },
    }, response => {
      let reply = '';
      response.on('error', reject);
      response.on('close', () => { if (!response.complete) reject(Error('Incomplete acknowledgement')); });
      response.on('data', chunk => {
        if (reply.length + chunk.length > 128) {
          reject(Error('Oversized acknowledgement'));
          response.destroy();
        } else reply += chunk.toString('latin1');
      });
      response.on('end', () => {
        if (response.statusCode === 200 && reply === '{"accepted":true}') resolve();
        else reject(Error('Private receiver rejected hint'));
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}

function mountStripeSandboxIngress(app, env = process.env, send = handoff) {
  const raw = express.raw({ type: 'application/json', inflate: false, limit: '64kb' });
  app.post(ROUTE, (req, res) => {
    if (req.originalUrl !== ROUTE || env.WA97_STRIPE_INGRESS !== 'sandbox') return res.sendStatus(404);
    const binding = configuration(env);
    if (!binding) return res.sendStatus(503);
    if (!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.get('content-type') || '')
      || (req.get('content-encoding') || 'identity').toLowerCase() !== 'identity') return res.sendStatus(415);

    raw(req, res, async error => {
      if (error) return res.sendStatus(error.status === 413 ? 413 : 400);
      // Reject a leading UTF-8 BOM before the SDK decoder can strip it.
      if (!Buffer.isBuffer(req.body) || !req.body.length || !isUtf8(req.body)
        || req.body.subarray(0, 3).equals(UTF8_BOM)) return res.sendStatus(400);
      // Stripe checks age. Enforce the same bound for future timestamps and reject duplicate t fields.
      const signature = req.get('stripe-signature') || '';
      const match = /^t=(\d{10})(?:,v1=[a-f0-9]{64})+(?:,v0=[a-f0-9]{64})?$/.exec(signature);
      if (!match || Math.abs(Math.floor(Date.now() / 1000) - Number(match[1])) > TOLERANCE) {
        return res.sendStatus(401);
      }
      let event;
      try {
        event = webhooks.constructEvent(req.body, signature, binding.secret, TOLERANCE);
      } catch (err) {
        return res.sendStatus(err instanceof SyntaxError ? 400 : 401);
      }
      const hint = project(event, binding.account);
      if (!hint) return res.sendStatus(400);
      try {
        await send(hint, binding.token);
        res.sendStatus(200);
      } catch {
        res.sendStatus(503);
      }
    });
  });
}

module.exports = { mountStripeSandboxIngress, ROUTE, PRIVATE_PATH, EVENTS, API_VERSION, validHint, handoff };
