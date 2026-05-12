'use strict';

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'Authorization,Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Content-Type': 'application/json',
};

function response(statusCode, body) {
  return {
    statusCode,
    headers: corsHeaders,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  };
}

function getClaims(event) {
  return (
    event?.requestContext?.authorizer?.claims ||
    event?.requestContext?.authorizer?.jwt?.claims ||
    {}
  );
}

function getGroups(event) {
  const raw = getClaims(event)['cognito:groups'];
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  return String(raw).replace(/^\[|\]$/g, '').split(/[\s,]+/).filter(Boolean);
}

function requireGroup(event, group) {
  if (!getGroups(event).includes(group)) {
    const err = new Error(`Forbidden: requires '${group}' group`);
    err.statusCode = 403;
    throw err;
  }
}

function requireApprovedViewer(event) {
  const groups = getGroups(event);
  if (!groups.includes('viewers') && !groups.includes('admins')) {
    const err = new Error('Forbidden: account is pending administrator approval.');
    err.statusCode = 403;
    throw err;
  }
}

function userSub(event) {
  return getClaims(event).sub || 'unknown';
}

module.exports = {
  response,
  getClaims,
  getGroups,
  requireGroup,
  requireApprovedViewer,
  userSub,
};
