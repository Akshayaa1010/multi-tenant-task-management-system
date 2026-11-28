'use strict';

const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { query, getClient } = require('../config/db');
const verifyJWT = require('../middleware/verifyJWT');
const tenantScope = require('../middleware/tenantScope');
const { checkRole } = require('../middleware/rbac');
const { logAudit } = require('../utils/audit.logger');
const { getIO } = require('../utils/socket');
const { TENANT_ROLES, isEmail, isUUID, isOrgAdmin, passwordError, normalizeEmail } = require('../utils/validate');


// Apply core middlewares
router.use(verifyJWT);
router.use(tenantScope);

const ADMINS = ['admin', 'super_admin'];
const roleError = () => `role must be one of: ${TENANT_ROLES.join(', ')}.`;

/**
 * Loads a member of the caller's org for modification, or sends the error
 * response and returns null. Only a super admin may modify a super admin.
 */
async function loadManagedUser(req, res) {
  const targetUserId = req.params.userId;
  const { rows } = isUUID(targetUserId)
    ? await query('SELECT id, email, name, role FROM users WHERE id = $1 AND org_id = $2', [targetUserId, req.orgId])
    : { rows: [] };

  const target = rows[0];
  if (!target) {
    res.status(404).json({ error: 'User not found in your organization.' });
    return null;
  }
  if (target.role === 'super_admin' && req.user.role !== 'super_admin') {
    res.status(403).json({ error: 'You cannot modify a platform administrator.' });
    return null;
  }
  return target;
}

// ─────────────────────────────────────────────
//  GET /api/orgs/members
//  Admins get the full list; members get just enough
//  (id, name, email) to pick an assignee for a task.
// ─────────────────────────────────────────────
router.get('/members', checkRole('admin', 'super_admin', 'member'), async (req, res, next) => {
  try {
    const columns = isOrgAdmin(req.user) ? 'id, email, role, name, created_at' : 'id, email, name';
    const { rows } = await query(
      `SELECT ${columns} FROM users WHERE org_id = $1 ORDER BY created_at ASC`,
      [req.orgId]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ─────────────────────────────────────────────
//  POST /api/orgs/invite
// ─────────────────────────────────────────────
router.post('/invite', checkRole(...ADMINS), async (req, res, next) => {
  const { email, password, username, role, allottedTasks } = req.body;
  const { orgId } = req;

  if (!email || !password || !username?.trim()) {
    return res.status(400).json({ error: 'Username, Email, and Password are required.' });
  }
  if (!isEmail(email)) return res.status(400).json({ error: 'Please provide a valid email address.' });
  const pwError = passwordError(password);
  if (pwError) return res.status(400).json({ error: pwError });

  const targetRole = role || 'member';
  if (!TENANT_ROLES.includes(targetRole)) return res.status(400).json({ error: roleError() });

  const taskTitles = Array.isArray(allottedTasks)
    ? allottedTasks.filter(t => typeof t === 'string' && t.trim()).map(t => t.trim())
    : [];

  let client;
  try {
    client = await getClient();
    await client.query('BEGIN');

    const passwordHash = await bcrypt.hash(password, 12);
    const newUserId = uuidv4();

    const { rows } = await client.query(
      `INSERT INTO users (id, org_id, email, password_hash, role, name)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, email, name, role, created_at`,
      [newUserId, orgId, normalizeEmail(email), passwordHash, targetRole, username.trim()]
    );

    const newUser = rows[0];

    const createdTasks = [];
    for (const taskTitle of taskTitles) {
      const { rows: taskRows } = await client.query(
        `INSERT INTO tasks (id, org_id, created_by, assigned_to, title, description, status, priority)
         VALUES ($1, $2, $3, $4, $5, $6, 'todo', 'medium')
         RETURNING *`,
        [uuidv4(), orgId, req.user.userId, newUserId, taskTitle, 'Assigned during onboarding']
      );
      createdTasks.push(taskRows[0]);
    }

    await client.query('COMMIT');

    // REAL-TIME: only announce tasks once they're actually saved
    const io = getIO();
    for (const task of createdTasks) {
      io.to(`org_${orgId}`).emit('task_created', { id: task.id });
      io.to(`user_${newUserId}`).emit('task_assigned', task);
    }

    // Detailed Audit: USER_CREATED
    await logAudit(req, {
      action: 'user.created',
      actionType: 'USER_CREATED',
      entityType: 'user',
      entityId: newUser.id,
      description: `New user ${newUser.email} (${newUser.role}) invited by ${req.user.name || req.user.email}`,
      metadata: { role: newUser.role, allottedTasks: taskTitles }
    });

    res.status(201).json({
      user: newUser,
      message: 'User created and tasks allotted successfully.'
    });
  } catch (err) {
    if (client) await client.query('ROLLBACK');
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }
    next(err);
  } finally {
    if (client) client.release();
  }
});

// ─────────────────────────────────────────────
//  PATCH /api/orgs/members/:userId  { name?, email?, role? }
// ─────────────────────────────────────────────
router.patch('/members/:userId', checkRole(...ADMINS), async (req, res, next) => {
  try {
    const { role, name, email } = req.body;
    const { orgId } = req;

    const target = await loadManagedUser(req, res);
    if (!target) return;

    const roleChanged = role !== undefined && role !== target.role;
    if (roleChanged) {
      if (target.id === req.user.userId) {
        return res.status(400).json({ error: 'You cannot change your own role.' });
      }
      if (!TENANT_ROLES.includes(role)) return res.status(400).json({ error: roleError() });
    }
    if (email !== undefined && !isEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (name !== undefined && !String(name).trim()) {
      return res.status(400).json({ error: 'Name cannot be empty.' });
    }

    const { rows } = await query(
      `UPDATE users
       SET role = COALESCE($1::user_role, role),
           name = COALESCE($2, name),
           email = COALESCE($3, email)
       WHERE id = $4 AND org_id = $5
       RETURNING id, email, name, role`,
      [roleChanged ? role : null, name !== undefined ? String(name).trim() : null, email ? normalizeEmail(email) : null, target.id, orgId]
    );

    const updatedUser = rows[0];

    await logAudit(req, {
      action: roleChanged ? 'user.role_changed' : 'user.updated',
      actionType: roleChanged ? 'USER_ROLE_CHANGED' : 'USER_UPDATED',
      entityType: 'user',
      entityId: target.id,
      description: roleChanged
        ? `Role for ${updatedUser.email} updated from ${target.role} to ${updatedUser.role} by ${req.user.name || req.user.email}`
        : `Details for ${updatedUser.email} updated by ${req.user.name || req.user.email}`,
      metadata: { before: target, after: updatedUser }
    });

    res.json(updatedUser);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A user with this email already exists.' });
    }
    next(err);
  }
});

// ─────────────────────────────────────────────
//  PATCH /api/orgs/members/:userId/role  { role }
// ─────────────────────────────────────────────
router.patch('/members/:userId/role', checkRole(...ADMINS), async (req, res, next) => {
  try {
    const { role } = req.body;
    const { orgId } = req;

    if (!TENANT_ROLES.includes(role)) return res.status(400).json({ error: roleError() });

    const target = await loadManagedUser(req, res);
    if (!target) return;

    if (target.id === req.user.userId) {
      return res.status(400).json({ error: 'You cannot change your own role.' });
    }

    const { rows } = await query(
      `UPDATE users
       SET role = $1::user_role
       WHERE id = $2 AND org_id = $3
       RETURNING id, email, name, role`,
      [role, target.id, orgId]
    );

    const updatedUser = rows[0];

    await logAudit(req, {
      action: 'user.role_changed',
      actionType: 'USER_ROLE_CHANGED',
      entityType: 'user',
      entityId: target.id,
      description: `Role for ${updatedUser.email} updated from ${target.role} to ${updatedUser.role} by ${req.user.name || req.user.email}`,
      metadata: { previousRole: target.role, newRole: updatedUser.role }
    });

    res.json(updatedUser);
  } catch (err) {
    next(err);
  }
});

// ─────────────────────────────────────────────
//  DELETE /api/orgs/members/:userId
// ─────────────────────────────────────────────
router.delete('/members/:userId', checkRole(...ADMINS), async (req, res, next) => {
  try {
    if (req.params.userId === req.user.userId) {
      return res.status(400).json({ error: 'You cannot delete yourself.' });
    }

    const target = await loadManagedUser(req, res);
    if (!target) return;

    // Tasks they created keep existing (created_by becomes NULL);
    // tasks assigned to them become unassigned.
    await query('DELETE FROM users WHERE id = $1 AND org_id = $2', [target.id, req.orgId]);

    await logAudit(req, {
      action: 'user.deleted',
      actionType: 'USER_DELETED',
      entityType: 'user',
      entityId: target.id,
      description: `User ${target.email} removed from organization by ${req.user.name || req.user.email}`,
      metadata: { email: target.email, role: target.role }
    });

    res.json({ message: 'User deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
