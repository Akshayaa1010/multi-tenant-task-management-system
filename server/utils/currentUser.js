'use strict';

const jwt = require('jsonwebtoken');
const { query } = require('../config/db');

// ─────────────────────────────────────────────
//  Session tokens (httpOnly cookies)
//
//  access_token   short-lived (15 min), sent on every request
//  refresh_token  long-lived (7 days), only sent to /api/auth,
//                 swapped for a new access token
//
//  Both are httpOnly, so page JavaScript (and any XSS) can't
//  read them. Each carries the user's token_version: bumping
//  it in the database (logout-all, password reset) revokes
//  every outstanding token at once.
//
//  The token only proves *who* the caller is. Role and
//  organization are always re-read from the database.
// ─────────────────────────────────────────────

const ACCESS_TTL_SECONDS  = 15 * 60;
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

const ACCESS_COOKIE  = 'access_token';
const REFRESH_COOKIE = 'refresh_token';
const REFRESH_PATH   = '/api/auth';

function signToken(user, type) {
  return jwt.sign(
    { userId: user.userId || user.id, ver: user.tokenVersion ?? user.token_version ?? 0, typ: type },
    process.env.JWT_SECRET,
    { expiresIn: type === 'refresh' ? REFRESH_TTL_SECONDS : ACCESS_TTL_SECONDS, algorithm: 'HS256' },
  );
}

/** Verifies signature, expiry and token type. Throws on an invalid token. */
function verifyToken(token, type) {
  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (payload.typ !== type) throw new Error('Wrong token type');
  return payload;
}

/** Loads the live user record, or null if the account no longer exists. */
async function loadUser(userId) {
  if (!userId) return null;
  const { rows } = await query(
    `SELECT u.id, u.org_id, u.email, u.name, u.role, u.token_version, o.name AS org_name
       FROM users u JOIN organizations o ON o.id = u.org_id
      WHERE u.id = $1 LIMIT 1`,
    [userId],
  );
  const user = rows[0];
  if (!user) return null;

  return {
    userId      : user.id,
    orgId       : user.org_id,
    orgName     : user.org_name,
    email       : user.email,
    name        : user.name,
    role        : user.role,
    tokenVersion: user.token_version,
  };
}

/**
 * Verifies a token and returns the live user, or null when the token is
 * invalid/expired/revoked or the account is gone.
 */
async function userFromToken(token, type) {
  if (!token) return null;
  let payload;
  try {
    payload = verifyToken(token, type);
  } catch {
    return null;
  }
  const user = await loadUser(payload.userId);
  if (!user || user.tokenVersion !== payload.ver) return null;
  return user;
}

/** Minimal Cookie header parser (no dependency needed for two cookies). */
function parseCookies(header) {
  const cookies = {};
  for (const part of (header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    if (!name || name in cookies) continue;
    try {
      cookies[name] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      cookies[name] = part.slice(idx + 1).trim();
    }
  }
  return cookies;
}

// SameSite=Lax works when the client and API share a site (e.g. localhost:3000
// and localhost:5005, or app.example.com and api.example.com). Hosting them on
// unrelated domains needs COOKIE_SAMESITE=none, which forces Secure (HTTPS).
function cookieOptions(maxAgeSeconds, path) {
  const sameSite = (process.env.COOKIE_SAMESITE || 'lax').toLowerCase();
  const secure = sameSite === 'none'
    || process.env.COOKIE_SECURE === 'true'
    || (process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE !== 'false');

  return { httpOnly: true, secure, sameSite, path, maxAge: maxAgeSeconds * 1000 };
}

function setAuthCookies(res, user) {
  res.cookie(ACCESS_COOKIE, signToken(user, 'access'), cookieOptions(ACCESS_TTL_SECONDS, '/'));
  res.cookie(REFRESH_COOKIE, signToken(user, 'refresh'), cookieOptions(REFRESH_TTL_SECONDS, REFRESH_PATH));
}

function setAccessCookie(res, user) {
  res.cookie(ACCESS_COOKIE, signToken(user, 'access'), cookieOptions(ACCESS_TTL_SECONDS, '/'));
}

function clearAuthCookies(res) {
  const { maxAge: _ignored, ...access } = cookieOptions(0, '/');
  const { maxAge: _ignored2, ...refresh } = cookieOptions(0, REFRESH_PATH);
  res.clearCookie(ACCESS_COOKIE, access);
  res.clearCookie(REFRESH_COOKIE, refresh);
}

/** Revokes every token issued to this user so far. */
async function revokeAllTokens(userId) {
  await query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [userId]);
}

/** Public shape of a user returned to the client. */
function toClientUser(user) {
  return {
    id   : user.userId || user.id,
    orgId: user.orgId  || user.org_id,
    orgName: user.orgName ?? user.org_name,
    email: user.email,
    name : user.name,
    role : user.role,
  };
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  loadUser,
  userFromToken,
  parseCookies,
  setAuthCookies,
  setAccessCookie,
  clearAuthCookies,
  revokeAllTokens,
  toClientUser,
};
