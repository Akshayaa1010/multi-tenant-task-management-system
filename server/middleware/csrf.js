'use strict';

/**
 * CSRF protection for cookie-authenticated requests.
 *
 * Browsers attach cookies automatically, so a malicious site could submit a
 * form to this API with the victim's session. Every state-changing request
 * must therefore carry the custom `X-Requested-With: XMLHttpRequest` header:
 * plain HTML forms can't set custom headers, and cross-origin scripts can't
 * either without passing the CORS preflight, which only allows CLIENT_ORIGIN.
 */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const csrfGuard = (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();

  if (req.get('X-Requested-With') !== 'XMLHttpRequest') {
    return res.status(403).json({ error: 'Missing X-Requested-With header (CSRF protection).' });
  }
  next();
};

module.exports = csrfGuard;
