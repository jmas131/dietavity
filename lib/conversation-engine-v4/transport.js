'use strict';

const express = require('express');

const V4_RESOLVE_PATH = '/internal/conversation-engine/v4/resolve';
const GLOBAL_JSON_LIMIT = '32kb';
const V4_JSON_LIMIT = '1mb';

function isV4ResolvePost(req) {
  return req.method === 'POST' && req.path === V4_RESOLVE_PATH;
}

function createGlobalJsonBodyParser() {
  const parseGlobalJson = express.json({ limit: GLOBAL_JSON_LIMIT });
  return (req, res, next) => isV4ResolvePost(req) ? next() : parseGlobalJson(req, res, next);
}

function createV4JsonBodyParser() {
  return express.json({ limit: V4_JSON_LIMIT });
}

module.exports = Object.freeze({
  V4_RESOLVE_PATH,
  GLOBAL_JSON_LIMIT,
  V4_JSON_LIMIT,
  createGlobalJsonBodyParser,
  createV4JsonBodyParser,
});
