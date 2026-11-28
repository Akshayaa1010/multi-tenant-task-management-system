'use strict';

const router = require('express').Router();
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { query } = require('../config/db');
const verifyJWT = require('../middleware/verifyJWT');
const tenantScope = require('../middleware/tenantScope');
const { checkRole } = require('../middleware/rbac');
const upload = require('../middleware/upload');
const { storedFilePath, removeFiles } = upload;

const { logAudit } = require('../utils/audit.logger');
const { getIO } = require('../utils/socket');
const { TASK_STATUSES, TASK_PRIORITIES, isUUID, isDate, isOrgAdmin } = require('../utils/validate');

// Apply core middlewares to all routes
router.use(verifyJWT);
router.use(tenantScope);

// ─────────────────────────────────────────────
//  Access rules
//
//  Org admins:  see and change every task in the org.
//  Members:     see tasks they created or are assigned to;
//               full edit/delete on tasks they created,
//               status-only updates on tasks assigned to them.
//  Viewers:     see tasks assigned to them, read-only.
// ─────────────────────────────────────────────
const canSee = (user, task) =>
  isOrgAdmin(user) || task.created_by === user.userId || task.assigned_to === user.userId;

/** 'full' | 'status' | null */
function editScope(user, task) {
  if (isOrgAdmin(user)) return 'full';
  if (user.role !== 'member') return null;
  if (task.created_by === user.userId) return 'full';
  if (task.assigned_to === user.userId) return 'status';
  return null;
}

const canDelete = (user, task) =>
  isOrgAdmin(user) || (user.role === 'member' && task.created_by === user.userId);

async function findTask(taskId, orgId) {
  if (!isUUID(taskId)) return null;
  const { rows } = await query('SELECT * FROM tasks WHERE id = $1 AND org_id = $2', [taskId, orgId]);
  return rows[0] || null;
}

/** Returns an error message if assigned_to isn't a user in this org. */
async function assigneeError(assignedTo, orgId) {
  if (!assignedTo) return null;
  if (!isUUID(assignedTo)) return 'assigned_to must be a valid user id.';
  const { rows } = await query('SELECT 1 FROM users WHERE id = $1 AND org_id = $2', [assignedTo, orgId]);
  return rows.length ? null : 'Assignee must be a member of your organization.';
}

/** Validates the optional enum/date fields shared by create and update. */
function fieldError({ status, priority, due_date }) {
  if (status && !TASK_STATUSES.includes(status)) return `status must be one of: ${TASK_STATUSES.join(', ')}.`;
  if (priority && !TASK_PRIORITIES.includes(priority)) return `priority must be one of: ${TASK_PRIORITIES.join(', ')}.`;
  if (due_date && !isDate(due_date)) return 'due_date must be a date in YYYY-MM-DD format.';
  return null;
}

const toAttachments = (files) => (files || []).map(f => ({
  originalname: f.originalname,
  filename: f.filename,
  mimetype: f.mimetype,
  size: f.size
}));

// Org-wide socket events carry only the id: clients refetch through the API,
// which applies the visibility rules above. Full task objects go only to the
// assignee's private room.
function broadcast(orgId, event, task) {
  const io = getIO();
  io.to(`org_${orgId}`).emit(event, { id: task.id });
  if (task.assigned_to) {
    io.to(`user_${task.assigned_to}`).emit(event === 'task_created' ? 'task_assigned' : event, task);
  }
}

// ─────────────────────────────────────────────
//  GET /api/tasks
// ─────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const orgId = req.orgId;

    let sql = `
      SELECT t.*, u.email as assigned_to_email, u.name as assigned_to_name
      FROM tasks t
      LEFT JOIN users u ON t.assigned_to = u.id
      WHERE t.org_id = $1
    `;
    const params = [orgId];

    if (!isOrgAdmin(req.user)) {
      sql += ' AND (t.assigned_to = $2 OR t.created_by = $2)';
      params.push(req.user.userId);
    }

    sql += ' ORDER BY t.created_at DESC';

    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ─────────────────────────────────────────────
//  POST /api/tasks
// ─────────────────────────────────────────────
router.post('/', checkRole('admin', 'super_admin', 'member'), upload.array('attachments', 5), async (req, res, next) => {
  try {
    const { title, description, status, priority, due_date, assigned_to } = req.body;
    const { userId } = req.user;
    const orgId = req.orgId;

    const error = !title?.trim()
      ? 'Title is required.'
      : fieldError(req.body) || await assigneeError(assigned_to, orgId);
    if (error) {
      removeFiles(req.files);
      return res.status(400).json({ error });
    }

    const attachments = req.files?.length ? JSON.stringify(toAttachments(req.files)) : null;

    const { rows } = await query(
      `INSERT INTO tasks
         (id, org_id, created_by, assigned_to, title, description, status, priority, due_date, attachments)
       VALUES ($1, $2, $3, $4, $5, $6,
               COALESCE($7,'todo')::task_status,
               COALESCE($8,'medium')::task_priority,
               $9, $10::jsonb)
       RETURNING *`,
      [uuidv4(), orgId, userId, assigned_to || null, title.trim(), description || null,
       status || null, priority || null, due_date || null, attachments]
    );

    const task = rows[0];

    // Log the creation
    await logAudit(req, {
      action: 'task.created',
      actionType: 'TASK_CREATED',
      entityType: 'task',
      entityId: task.id,
      description: `Task "${task.title}" created by ${req.user.name || req.user.email}`,
      metadata: { title: task.title, assigned_to: task.assigned_to }
    });

    broadcast(orgId, 'task_created', task);

    res.status(201).json(task);
  } catch (err) {
    removeFiles(req.files);
    next(err);
  }
});

// ─────────────────────────────────────────────
//  PUT /api/tasks/:id
//  Only fields present in the body are changed.
// ─────────────────────────────────────────────

// Loads the task and checks edit rights *before* multer stores any files.
async function loadEditableTask(req, res, next) {
  try {
    const task = await findTask(req.params.id, req.orgId);
    if (!task || !canSee(req.user, task)) return res.status(404).json({ error: 'Task not found.' });

    const scope = editScope(req.user, task);
    if (!scope) return res.status(403).json({ error: 'You do not have permission to update this task.' });

    req.task = task;
    req.editScope = scope;
    next();
  } catch (err) {
    next(err);
  }
}

router.put('/:id', loadEditableTask, upload.array('attachments', 5), async (req, res, next) => {
  try {
    const orgId = req.orgId;
    const task = req.task;
    const body = req.body;

    // Assignees who didn't create the task may only move it between columns:
    // every other field is ignored, and uploads are refused.
    const statusOnly = req.editScope === 'status';
    if (statusOnly && req.files?.length) {
      removeFiles(req.files);
      return res.status(403).json({ error: 'You can only change the status of tasks assigned to you.' });
    }

    const error = statusOnly
      ? fieldError({ status: body.status })
      : (body.title !== undefined && !body.title.trim())
        ? 'Title cannot be empty.'
        : fieldError(body) || (body.assigned_to !== undefined ? await assigneeError(body.assigned_to, orgId) : null);
    if (error) {
      removeFiles(req.files);
      return res.status(400).json({ error });
    }

    // Build the SET clause from the fields actually supplied
    const sets = [];
    const params = [];
    const set = (column, value, cast = '') => {
      params.push(value);
      sets.push(`${column} = $${params.length}${cast}`);
    };

    if (!statusOnly) {
      if (body.title !== undefined)       set('title', body.title.trim());
      if (body.description !== undefined) set('description', body.description || null);
      if (body.priority)                  set('priority', body.priority, '::task_priority');
      if (body.due_date !== undefined)    set('due_date', body.due_date || null);
      if (body.assigned_to !== undefined) set('assigned_to', body.assigned_to || null);
      if (req.files?.length) {
        const current = Array.isArray(task.attachments) ? task.attachments : [];
        set('attachments', JSON.stringify([...current, ...toAttachments(req.files)]), '::jsonb');
      }
    }
    if (body.status) set('status', body.status, '::task_status');

    if (!sets.length) return res.json(task);

    params.push(task.id, orgId);
    const { rows: updated } = await query(
      `UPDATE tasks SET ${sets.join(', ')}
        WHERE id = $${params.length - 1} AND org_id = $${params.length}
        RETURNING *`,
      params
    );

    const updatedTask = updated[0];

    // Log the action (Auto-detecting assignment or completion)
    let actionType = 'TASK_UPDATED';
    let auditDescription = `Task "${updatedTask.title}" updated by ${req.user.name || req.user.email}`;

    if (updatedTask.status === 'done' && task.status !== 'done') {
      actionType = 'TASK_COMPLETED';
      auditDescription = `Task "${updatedTask.title}" marked as COMPLETED by ${req.user.name || req.user.email}`;
    } else if (updatedTask.assigned_to && updatedTask.assigned_to !== task.assigned_to) {
      actionType = 'TASK_ASSIGNED';
      auditDescription = `Task "${updatedTask.title}" ASSIGNED to user ${updatedTask.assigned_to} by ${req.user.name || req.user.email}`;
    }

    const { title, description, status, priority, due_date, assigned_to } = statusOnly ? { status: body.status } : body;
    await logAudit(req, {
      action: 'task.updated',
      actionType,
      entityType: 'task',
      entityId: task.id,
      description: auditDescription,
      metadata: {
        changes: { title, description, status, priority, due_date, assigned_to },
        previous_status: task.status,
        previous_assignee: task.assigned_to
      }
    });

    broadcast(orgId, 'task_updated', updatedTask);

    res.json(updatedTask);
  } catch (err) {
    removeFiles(req.files);
    next(err);
  }
});

// ─────────────────────────────────────────────
//  DELETE /api/tasks/:id
// ─────────────────────────────────────────────
router.delete('/:id', async (req, res, next) => {
  try {
    const orgId = req.orgId;

    const task = await findTask(req.params.id, orgId);
    if (!task || !canSee(req.user, task)) return res.status(404).json({ error: 'Task not found.' });

    if (!canDelete(req.user, task)) {
      return res.status(403).json({ error: 'You do not have permission to delete this task.' });
    }

    await query('DELETE FROM tasks WHERE id = $1 AND org_id = $2', [task.id, orgId]);
    removeFiles(task.attachments);

    // Log the deletion
    await logAudit(req, {
      action: 'task.deleted',
      actionType: 'TASK_DELETED',
      entityType: 'task',
      entityId: task.id,
      description: `Task "${task.title}" permanently deleted by ${req.user.name || req.user.email}`,
      metadata: { title: task.title }
    });

    getIO().to(`org_${orgId}`).emit('task_deleted', { id: task.id });

    res.json({ message: 'Task deleted successfully.', id: task.id });
  } catch (err) {
    next(err);
  }
});

// ─────────────────────────────────────────────
//  GET /api/tasks/:id/attachments/:filename
//  Uploads are only served through here, after the
//  same tenant + visibility checks as the task itself.
// ─────────────────────────────────────────────
router.get('/:id/attachments/:filename', async (req, res, next) => {
  try {
    const task = await findTask(req.params.id, req.orgId);
    if (!task || !canSee(req.user, task)) return res.status(404).json({ error: 'Attachment not found.' });

    const attachment = (task.attachments || []).find(a => a.filename === req.params.filename);
    const filePath = attachment && storedFilePath(attachment.filename);
    if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ error: 'Attachment not found.' });

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(filePath, attachment.originalname);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
