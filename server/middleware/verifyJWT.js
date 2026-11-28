'use strict';

const { ACCESS_COOKIE, parseCookies, userFromToken } = require('../utils/currentUser');

/**
 * verifyJWT Middleware
 *
 * 1. Reads the access token from the httpOnly `access_token` cookie.
 * 2. Verifies it, then loads the user from the database and attaches it to
 *    req.user, so role/organization changes, deletion and revocation
 *    (token_version) all apply immediately.
 *
 * A 401 tells the client to call POST /api/auth/refresh and retry.
 */
const verifyJWT = async (req, res, next) => {
  const token = parseCookies(req.headers.cookie)[ACCESS_COOKIE];

  if (!token) {
    return res.status(401).json({ error: 'Not signed in' });
  }

  try {
    const user = await userFromToken(token, 'access');
    if (!user) {
      return res.status(401).json({ error: 'Session expired or revoked' });
    }

    // Attach user identity to request object
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = verifyJWT;
