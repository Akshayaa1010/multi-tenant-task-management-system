-- =============================================================
--  Upgrade a database created from the old db/init.sql (plus the
--  old add_* / security_audit_migration scripts) to the current
--  db/01_schema.sql. Safe to run more than once.
--
--  Fresh installs do NOT need this: 01_schema.sql already has it.
--
--  Run with:
--    docker exec -i tenantly_postgres psql -U postgres -d taskmanager \
--      < db/migrations/001_upgrade_existing_db.sql
-- =============================================================

-- ALTER TYPE ... ADD VALUE cannot run inside a transaction block on
-- older Postgres versions, so the enum work comes first, outside BEGIN.
DO $$ BEGIN
  CREATE TYPE audit_action_type AS ENUM (
    'LOGIN_SUCCESS', 'LOGIN_FAILURE', 'LOGOUT',
    'TENANT_CREATED', 'TENANT_DELETED',
    'USER_ROLE_CHANGED', 'USER_CREATED', 'USER_UPDATED', 'USER_DELETED',
    'TASK_CREATED', 'TASK_UPDATED', 'TASK_ASSIGNED', 'TASK_COMPLETED', 'TASK_DELETED',
    'DATA_EXPORT', 'PERMISSION_CHANGE', 'CONFIG_CHANGE', 'SUSPICIOUS_ACTIVITY'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TYPE audit_action_type ADD VALUE IF NOT EXISTS 'USER_UPDATED';
ALTER TYPE audit_action_type ADD VALUE IF NOT EXISTS 'TASK_ASSIGNED';
ALTER TYPE audit_action_type ADD VALUE IF NOT EXISTS 'TASK_COMPLETED';

BEGIN;

-- tasks: attachments column, and let creators be deleted
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS attachments JSONB;
ALTER TABLE tasks ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_created_by_fkey;
ALTER TABLE tasks ADD CONSTRAINT tasks_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

-- audit_logs: security columns, nullable actor/entity, and let users be deleted
ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS actor_id         UUID REFERENCES users (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS action_type      audit_action_type,
  ADD COLUMN IF NOT EXISTS target_tenant_id UUID REFERENCES organizations (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description      TEXT,
  ADD COLUMN IF NOT EXISTS ip_address       VARCHAR(45);

ALTER TABLE audit_logs ALTER COLUMN user_id   DROP NOT NULL;
ALTER TABLE audit_logs ALTER COLUMN entity_id DROP NOT NULL;
ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_user_id_fkey;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id         ON audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_type      ON audit_logs (action_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_tenant_id ON audit_logs (target_tenant_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_ip_address       ON audit_logs (ip_address);

-- system_audit_logs: was used by the code but never created
CREATE TABLE IF NOT EXISTS system_audit_logs (
    id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type   VARCHAR(50)  NOT NULL,
    tenant_name  VARCHAR(255),
    performed_by VARCHAR(320),
    description  TEXT,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_system_audit_logs_created_at ON system_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_system_audit_logs_tenant     ON system_audit_logs (tenant_name, created_at DESC);

-- The old 'agent' role is now 'member'
UPDATE users SET role = 'member' WHERE role = 'agent';

COMMIT;
