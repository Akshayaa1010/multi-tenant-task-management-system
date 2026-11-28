'use strict';

const { v4: uuidv4 } = require('uuid');
const { query } = require('../config/db');

/**
 * logAudit
 * standard utility to insert a record into the audit_logs table.
 * 
 * @param {Object} req - Express request object (used for orgId, userId, ip)
 * @param {Object} options - Log details
 * @param {string} options.action       - Dot-namespaced action string (e.g. 'task.created')
 * @param {string} options.actionType   - Enum value (e.g. 'TASK_CREATED', 'LOGIN_SUCCESS')
 * @param {string} options.entityType   - affected entity type ('task', 'user', etc)
 * @param {string} options.entityId     - UUID of the affected row
 * @param {string} options.description  - Human-readable summary
 * @param {Object} options.metadata     - Optional extra context
 * @param {string} options.actorId      - Actor override (e.g. at login, before req.user exists)
 */
async function logAudit(req, { action, actionType, entityType, entityId, description, metadata = {}, actorId }) {
  try {
    const orgId = req.orgId || (req.user && req.user.orgId);
    const userId = actorId || (req.user ? (req.user.userId || req.user.id) : null);
    // req.ip honours the 'trust proxy' setting, so X-Forwarded-For can only
    // set it when a proxy is explicitly trusted.
    const ipAddress = req.ip || req.socket?.remoteAddress || null;

    // We need at least an orgId to link the log to a tenant
    if (!orgId) {
      console.warn(`⚠️ Skipping audit log [${actionType}] - No orgId found in request context.`);
      return;
    }

    await query(
      `INSERT INTO audit_logs 
        (id, org_id, user_id, actor_id, action, action_type, entity_type, entity_id, description, ip_address, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        uuidv4(),
        orgId,
        userId,          // legacy user_id column
        userId,          // new actor_id column
        action,
        actionType,
        entityType,
        entityId || null,
        description,
        ipAddress,
        JSON.stringify(metadata)
      ]
    );

    console.log(`📝 Audit Logged: ${actionType} for Org: ${orgId}`);
  } catch (err) {
    // Audit logging should not break the main transaction/response flow
    console.error('❌ Failed to save audit log:', err.message);
  }
}

module.exports = {
  logAudit
};
