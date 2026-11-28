'use strict';

const router   = require('express').Router();
const bcrypt   = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { getClient } = require('../config/db');
const { passport, googleEnabled } = require('../config/passport');
const { createLimiter } = require('../middleware/rateLimiter');
const { clientOrigin } = require('../config/origin');
const verifyJWT = require('../middleware/verifyJWT');
const { logSystemEvent } = require('../utils/systemAudit');
const { logAudit } = require('../utils/audit.logger');
const {
  REFRESH_COOKIE,
  loadUser,
  parseCookies,
  userFromToken,
  setAuthCookies,
  setAccessCookie,
  clearAuthCookies,
  revokeAllTokens,
  toClientUser,
} = require('../utils/currentUser');
const { isEmail, passwordError, normalizeEmail } = require('../utils/validate');


// Strict limiter for auth endpoints — 10 attempts per 15 min per IP
const authLimiter = createLimiter({ max: 10 });

const clientUrl = clientOrigin;

// ─────────────────────────────────────────────
//  POST /api/auth/register
// ─────────────────────────────────────────────
router.post('/register', authLimiter, async (req, res, next) => {
  const { orgName, email, password, name } = req.body;

  if (!orgName?.trim() || !email || !password) {
    return res.status(400).json({ error: 'orgName, email, and password are required.' });
  }
  if (!isEmail(email)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  const pwError = passwordError(password);
  if (pwError) return res.status(400).json({ error: pwError });

  let client;
  try {
    client = await getClient();
    await client.query('BEGIN');

    // 1. Create organization
    const orgResult = await client.query(
      'INSERT INTO organizations (id, name) VALUES ($1, $2) RETURNING *',
      [uuidv4(), orgName.trim()],
    );
    const org = orgResult.rows[0];

    // 2. Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // 3. Create admin user
    const userResult = await client.query(
      `INSERT INTO users (id, org_id, email, password_hash, role, name)
       VALUES ($1, $2, $3, $4, 'admin', $5)
       RETURNING id, org_id, email, name, role, token_version, created_at`,
      [uuidv4(), org.id, normalizeEmail(email), passwordHash, name?.trim() || 'Admin'],
    );
    const user = userResult.rows[0];

    await client.query('COMMIT');

    // System Audit: TENANT_CREATE
    await logSystemEvent('TENANT_CREATE', org.name, user.email, `New organization registered: ${org.name}`);

    // Detailed Audit: TENANT_CREATED
    req.orgId = org.id;
    await logAudit(req, {
      action: 'tenant.created',
      actionType: 'TENANT_CREATED',
      entityType: 'organization',
      entityId: org.id,
      actorId: user.id,
      description: `New organization "${org.name}" registered by ${user.email}`,
      metadata: { orgName: org.name, email: user.email, name: user.name }
    });

    setAuthCookies(res, user);
    res.status(201).json({ user: toClientUser({ ...user, orgName: org.name }) });

  } catch (err) {
    if (client) await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email already registered.' });
    }
    next(err);
  } finally {
    if (client) client.release();
  }
});

// ─────────────────────────────────────────────
//  POST /api/auth/login
// ─────────────────────────────────────────────
router.post('/login', authLimiter, (req, res, next) => {
  passport.authenticate('local', { session: false }, async (err, user, info) => {
    if (err) return next(err);
    if (!user) {
      // System Audit: SECURITY_ALERT for failed login
      await logSystemEvent('SECURITY_ALERT', 'Platform', req.body.email || 'unknown', `Failed login attempt from ${req.ip}`);

      // If the email matched an account, log to that tenant's audit trail
      if (info && info.orgId) {
        req.orgId = info.orgId; // attach for logAudit helper
        await logAudit(req, {
          action: 'user.login_failure',
          actionType: 'LOGIN_FAILURE',
          entityType: 'user',
          entityId: info.userId,
          description: `Failed login attempt for ${req.body.email || 'unknown'} from ${req.ip}`,
          metadata: { reason: info.message }
        });
      }

      return res.status(401).json({ error: info?.message || 'Invalid credentials.' });
    }

    // System Audit: LOGIN
    await logSystemEvent('LOGIN', 'Platform', user.email, `User logged in from ${req.ip}`);

    // Detailed Audit: LOGIN_SUCCESS
    req.orgId = user.org_id; // attach for logAudit helper
    await logAudit(req, {
      action: 'user.login',
      actionType: 'LOGIN_SUCCESS',
      entityType: 'user',
      entityId: user.id,
      actorId: user.id,
      description: `User ${user.email} logged in successfully from ${req.ip}`,
      metadata: { role: user.role }
    });

    setAuthCookies(res, user);
    res.json({ user: toClientUser(await loadUser(user.id)) });
  })(req, res, next);
});

// ─────────────────────────────────────────────
//  POST /api/auth/refresh
//  Swaps a valid refresh cookie for a new access cookie.
// ─────────────────────────────────────────────
router.post('/refresh', async (req, res, next) => {
  try {
    const user = await userFromToken(parseCookies(req.headers.cookie)[REFRESH_COOKIE], 'refresh');
    if (!user) {
      clearAuthCookies(res);
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    setAccessCookie(res, user);
    res.json({ user: toClientUser(user) });
  } catch (err) {
    next(err);
  }
});

// ─────────────────────────────────────────────
//  POST /api/auth/logout      — this browser
//  POST /api/auth/logout-all  — every device (revokes all tokens)
// ─────────────────────────────────────────────
router.post('/logout', (_req, res) => {
  clearAuthCookies(res);
  res.json({ message: 'Signed out.' });
});

router.post('/logout-all', verifyJWT, async (req, res, next) => {
  try {
    await revokeAllTokens(req.user.userId);

    await logAudit(req, {
      action: 'user.logout_all',
      actionType: 'LOGOUT',
      entityType: 'user',
      entityId: req.user.userId,
      description: `${req.user.email} signed out of all devices`,
    });

    clearAuthCookies(res);
    res.json({ message: 'Signed out of all devices.' });
  } catch (err) {
    next(err);
  }
});

// ─────────────────────────────────────────────
//  GET /api/auth/providers
//  Lets the client hide the Google button when OAuth isn't configured.
// ─────────────────────────────────────────────
router.get('/providers', (_req, res) => {
  res.json({ google: googleEnabled });
});

// ─────────────────────────────────────────────
//  GET /api/auth/google  +  /google/callback
//
//  The callback sets the session cookies itself and
//  redirects to the client, so no token ever appears
//  in a URL.
// ─────────────────────────────────────────────
if (googleEnabled) {
  router.get('/google', passport.authenticate('google', {
    session: false,
    scope: ['profile', 'email'],
  }));

  router.get('/google/callback', (req, res, next) => {
    passport.authenticate('google', { session: false }, (err, user) => {
      if (err || !user) {
        if (err) console.error('❌  Google sign-in failed:', err.message);
        return res.redirect(`${clientUrl()}/login?error=google`);
      }

      setAuthCookies(res, user);
      res.redirect(`${clientUrl()}/auth/callback`);
    })(req, res, next);
  });
} else {
  router.get(['/google', '/google/callback'], (_req, res) => {
    res.status(404).json({ error: 'Google sign-in is not configured on this server.' });
  });
}

// ─────────────────────────────────────────────
//  GET /api/auth/me
// ─────────────────────────────────────────────
router.get('/me', verifyJWT, (req, res) => {
  res.json(toClientUser(req.user));
});

module.exports = router;
