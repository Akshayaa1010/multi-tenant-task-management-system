'use strict';

// ─────────────────────────────────────────────
//  Shared input rules
//
//  Kept dependency-free on purpose: the API only
//  needs a handful of checks, and every route uses
//  the same ones so the rules can't drift.
// ─────────────────────────────────────────────

// Roles a tenant admin may hand out. 'super_admin' is platform-level and
// can only be granted directly in the database (see seed.js).
const TENANT_ROLES = ['admin', 'member', 'viewer'];

// Roles with full control inside their own organization.
const ORG_ADMIN_ROLES = ['admin', 'super_admin'];

const TASK_STATUSES   = ['todo', 'in_progress', 'done'];
const TASK_PRIORITIES = ['low', 'medium', 'high'];

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72; // bcrypt ignores anything past 72 bytes

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE  = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE  = /^\d{4}-\d{2}-\d{2}$/;

const isEmail = (v) => typeof v === 'string' && v.trim().length <= 320 && EMAIL_RE.test(v.trim());
const isUUID  = (v) => typeof v === 'string' && UUID_RE.test(v);
const isDate  = (v) => typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(v));

const isOrgAdmin = (user) => ORG_ADMIN_ROLES.includes(user?.role);

/** Returns an error message, or null when the password is acceptable. */
function passwordError(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_LENGTH) {
    return `Password must be at most ${MAX_PASSWORD_LENGTH} bytes.`;
  }
  return null;
}

const normalizeEmail = (email) => email.toLowerCase().trim();

module.exports = {
  TENANT_ROLES,
  ORG_ADMIN_ROLES,
  TASK_STATUSES,
  TASK_PRIORITIES,
  isEmail,
  isUUID,
  isDate,
  isOrgAdmin,
  passwordError,
  normalizeEmail,
};
