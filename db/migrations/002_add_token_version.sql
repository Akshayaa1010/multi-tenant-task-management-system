-- =============================================================
--  Adds users.token_version (session revocation for cookie auth).
--  Fresh installs already have it via 01_schema.sql. Safe to re-run.
--
--    docker exec -i tenantly_postgres psql -U postgres -d taskmanager \
--      < db/migrations/002_add_token_version.sql
-- =============================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
