'use strict';

// ─────────────────────────────────────────────
//  Prepares the database on startup (used by the Render deploy):
//    1. Fresh database   → creates the schema from db/01_schema.sql
//    2. Existing database → applies the idempotent migrations
//    3. If SUPERADMIN_EMAIL + SUPERADMIN_PASSWORD are set and no platform
//       admin exists yet, creates one (in a "Tenantly Platform" org).
//  Safe to run on every start.
//
//  Usage: node scripts/init-db.js
// ─────────────────────────────────────────────

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { query, getClient, pool } = require('../config/db');
const { isEmail, passwordError, normalizeEmail } = require('../utils/validate');

const DB_DIR = path.join(__dirname, '../../db');
const MIGRATIONS = ['002_add_token_version.sql'];

const readSql = (file) => fs.readFileSync(path.join(DB_DIR, file), 'utf8');

async function ensureSchema() {
  const { rows } = await query("SELECT to_regclass('public.users') AS t");
  if (!rows[0].t) {
    await query(readSql('01_schema.sql'));
    console.log('✅  Database schema created.');
    return;
  }
  for (const file of MIGRATIONS) {
    await query(readSql(path.join('migrations', file)));
  }
  console.log('✅  Database schema up to date.');
}

async function ensureSuperAdmin() {
  const email = process.env.SUPERADMIN_EMAIL;
  const password = process.env.SUPERADMIN_PASSWORD;
  if (!email || !password) return;

  const { rows } = await query("SELECT 1 FROM users WHERE role = 'super_admin' LIMIT 1");
  if (rows.length) return;

  if (!isEmail(email)) throw new Error('SUPERADMIN_EMAIL is not a valid email address.');
  const pwError = passwordError(password);
  if (pwError) throw new Error(`SUPERADMIN_PASSWORD: ${pwError}`);

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const orgId = uuidv4();
    await client.query('INSERT INTO organizations (id, name) VALUES ($1, $2)', [orgId, 'Tenantly Platform']);
    await client.query(
      `INSERT INTO users (id, org_id, email, name, password_hash, role)
       VALUES ($1, $2, $3, 'Platform Admin', $4, 'super_admin')`,
      [uuidv4(), orgId, normalizeEmail(email), await bcrypt.hash(password, 12)],
    );
    await client.query('COMMIT');
    console.log(`✅  Platform admin created: ${normalizeEmail(email)}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

ensureSchema()
  .then(ensureSuperAdmin)
  .catch((err) => {
    console.error('❌  Database initialisation failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
