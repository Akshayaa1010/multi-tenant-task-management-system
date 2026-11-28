'use strict';

const passport           = require('passport');
const { Strategy: GoogleStrategy }           = require('passport-google-oauth20');
const { Strategy: LocalStrategy }            = require('passport-local');
const bcrypt             = require('bcryptjs');
const { query, getClient } = require('./db');
const { v4: uuidv4 }      = require('uuid');
const { normalizeEmail }  = require('../utils/validate');

// ─────────────────────────────────────────────
//  Passport Configuration
//
//  Two strategies are wired up:
//    1. Local    — email + password (native login)
//    2. Google   — OAuth 2.0, only when GOOGLE_CLIENT_ID and
//                  GOOGLE_CLIENT_SECRET are set
//  Bearer-token auth is handled by middleware/verifyJWT.js.
// ─────────────────────────────────────────────

const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

// ── 1. Local Strategy ─────────────────────────
passport.use(
  new LocalStrategy(
    { usernameField: 'email', passwordField: 'password' },
    async (email, password, done) => {
      try {
        const { rows } = await query(
          'SELECT * FROM users WHERE email = $1 LIMIT 1',
          [normalizeEmail(email)],
        );

        const user = rows[0];
        if (!user) {
          return done(null, false, { message: 'Invalid credentials.' });
        }

        // orgId/userId are only used for the tenant audit log; the client
        // only ever sees `message`.
        const auditInfo = { orgId: user.org_id, userId: user.id };

        if (!user.password_hash) {
          // Account registered via OAuth — no local password set
          return done(null, false, { ...auditInfo, message: 'Please sign in with Google.' });
        }

        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
          return done(null, false, { ...auditInfo, message: 'Invalid credentials.' });
        }

        return done(null, user);
      } catch (err) {
        return done(err);
      }
    },
  ),
);

// ── 2. Google OAuth 2.0 Strategy ─────────────
if (googleEnabled) {
  passport.use(
    new GoogleStrategy(
      {
        clientID    : process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        // Callback URL must match the one registered in Google Cloud Console
        callbackURL : process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5005/api/auth/google/callback',
        scope       : ['profile', 'email'],
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const emailEntry   = profile.emails?.[0];
          const email        = emailEntry?.value ? normalizeEmail(emailEntry.value) : null;
          const providerId   = profile.id;

          if (!email) {
            return done(null, false, { message: 'Google account has no email address.' });
          }

          // 1. Check if this OAuth identity already exists
          const { rows: existingLinks } = await query(
            `SELECT u.* FROM oauth_providers op
               JOIN users u ON u.id = op.user_id
              WHERE op.provider = 'google'
                AND op.provider_user_id = $1
              LIMIT 1`,
            [providerId],
          );

          if (existingLinks.length) {
            return done(null, existingLinks[0]);
          }

          // Creating or linking an account by email is only safe if Google
          // has confirmed the address belongs to this Google user.
          if (emailEntry.verified === false || profile._json?.email_verified === false) {
            return done(null, false, { message: 'Your Google email address is not verified.' });
          }

          // 2. Check if a user with this email already exists (link accounts)
          const { rows: existingUsers } = await query(
            'SELECT * FROM users WHERE email = $1 LIMIT 1',
            [email],
          );

          let user = existingUsers[0];

          if (!user) {
            // 3. Auto-provision a new user & a personal organization
            const client = await getClient();
            try {
              await client.query('BEGIN');

              const orgTitle = `${profile.displayName || 'Personal'}'s Org`;
              const orgId = uuidv4();
              await client.query(
                'INSERT INTO organizations (id, name) VALUES ($1, $2)',
                [orgId, orgTitle]
              );

              const userResult = await client.query(
                `INSERT INTO users (id, org_id, email, name, role)
                 VALUES ($1, $2, $3, $4, 'admin') RETURNING *`,
                [uuidv4(), orgId, email, profile.displayName || email.split('@')[0]]
              );
              user = userResult.rows[0];

              await client.query(
                `INSERT INTO oauth_providers (user_id, provider, provider_user_id)
                 VALUES ($1, 'google', $2)`,
                [user.id, providerId]
              );

              await client.query('COMMIT');
            } catch (error) {
              await client.query('ROLLBACK');
              throw error;
            } finally {
              client.release();
            }
          } else {
            // 4. Link this verified Google identity to the existing user
            await query(
              `INSERT INTO oauth_providers (user_id, provider, provider_user_id)
               VALUES ($1, 'google', $2)
               ON CONFLICT (provider, provider_user_id) DO NOTHING`,
              [user.id, providerId],
            );
          }

          return done(null, user);
        } catch (err) {
          return done(err);
        }
      },
    ),
  );
}

// ─────────────────────────────────────────────
//  initPassport
//  Called in app.js to attach passport middleware.
//  No sessions: the API is stateless (JWT).
// ─────────────────────────────────────────────
function initPassport(app) {
  app.use(passport.initialize());
}

module.exports = { initPassport, passport, googleEnabled };
