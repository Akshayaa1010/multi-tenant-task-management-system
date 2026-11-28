'use strict';

const express      = require('express');
const cors         = require('cors');
const helmet       = require('helmet');
const morgan       = require('morgan');
const multer       = require('multer');
const fs           = require('fs');
const path         = require('path');

const { initPassport } = require('./config/passport');
const { clientOrigin } = require('./config/origin');
const rateLimiter      = require('./middleware/rateLimiter');
const csrfGuard        = require('./middleware/csrf');

// ── Route modules ─────────────────────────────
const authRoutes       = require('./routes/auth');
const tasksRoutes      = require('./routes/tasks');
const orgsRoutes       = require('./routes/orgs');
const auditRoutes      = require('./routes/audit');
const adminRoutes      = require('./routes/admin');
const superAuditRoutes = require('./routes/superaudit');
const superAdminRoutes = require('./routes/superadmin');

// Postgres error codes that mean "bad input", not "server broke"
const PG_CLIENT_ERRORS = {
  '22P02': 'Invalid identifier or value.',          // invalid_text_representation
  '22007': 'Invalid date.',                         // invalid_datetime_format
  '22008': 'Invalid date.',                         // datetime_field_overflow
  '23503': 'Referenced record does not exist.',     // foreign_key_violation
};

// ─────────────────────────────────────────────
//  createApp
//  Builds the Express app without connecting to
//  anything or listening, so tests can reuse it.
// ─────────────────────────────────────────────
function createApp() {
  const ENV = process.env.NODE_ENV || 'development';
  const app = express();

  // Behind a reverse proxy (Render, nginx…) set TRUST_PROXY=1 so req.ip and
  // rate limiting use the real client address. Off by default, so clients
  // can't spoof their IP with an X-Forwarded-For header.
  if (process.env.TRUST_PROXY) {
    const hops = Number(process.env.TRUST_PROXY);
    app.set('trust proxy', Number.isNaN(hops) ? process.env.TRUST_PROXY : hops);
  }

  // ── Security / Observability middleware ───────
  app.use(helmet());                    // Sets secure HTTP headers
  app.use(cors({
    origin: clientOrigin(),
    credentials: true,
  }));
  if (ENV !== 'test') app.use(morgan(ENV === 'production' ? 'combined' : 'dev'));

  // ── Body parsers ──────────────────────────────
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  // ── Rate limiting (global) ────────────────────
  app.use(rateLimiter);

  // ── CSRF guard for cookie-based sessions ─────
  app.use('/api', csrfGuard);

  // ── Passport (local + optional Google OAuth) ──
  initPassport(app);

  // ── Health check (no auth required) ──────────
  app.get('/api/health', (_req, res) => {
    res.json({
      status : 'ok',
      env    : ENV,
      ts     : new Date().toISOString(),
    });
  });

  // ── API Routes ────────────────────────────────
  // Uploaded files are NOT served statically; see
  // GET /api/tasks/:id/attachments/:filename.
  app.use('/api/auth',       authRoutes);
  app.use('/api/tasks',      tasksRoutes);
  app.use('/api/orgs',       orgsRoutes);
  app.use('/api/audit',      auditRoutes);
  app.use('/api/admin',      adminRoutes);
  app.use('/api/superaudit', superAuditRoutes);
  app.use('/api/superadmin', superAdminRoutes);

  // ── Web client (production) ──────────────────
  // When client/dist exists (built by the deploy), serve the React app from
  // this same origin, so cookies and the WebSocket need no cross-site setup.
  const clientDist = path.join(__dirname, '../client/dist');
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    // Vite fingerprints asset filenames, so they can be cached for a long time
    app.use('/assets', express.static(path.join(clientDist, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(clientDist, { index: false }));
    // Single-page app: every non-API GET falls back to index.html
    app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // ── 404 handler ───────────────────────────────
  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found' });
  });

  // ── Global error handler ──────────────────────
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 10 MB or smaller.' : err.message;
      return res.status(400).json({ error: message });
    }
    if (PG_CLIENT_ERRORS[err.code]) {
      return res.status(400).json({ error: PG_CLIENT_ERRORS[err.code] });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Malformed JSON body.' });
    }

    const status = err.status || err.statusCode || 500;

    if (status >= 500) console.error(err.stack || err);

    // Never leak internal error details from a 500 in production
    const message = status >= 500 && ENV === 'production'
      ? 'Internal Server Error'
      : err.message || 'Internal Server Error';

    res.status(status).json({ error: message });
  });

  return app;
}

module.exports = { createApp };
