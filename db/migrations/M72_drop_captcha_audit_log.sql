-- M72: Drop orphaned captcha_audit_log tables
-- CAPTCHA audit events now route through the unified audit.activity_log table via Container.auditService.

BEGIN;

-- Drop table from audit schema (relocated in M69)
DROP TABLE IF EXISTS audit.captcha_audit_log CASCADE;

-- Drop table from public schema if any legacy trace exists
DROP TABLE IF EXISTS public.captcha_audit_log CASCADE;

COMMIT;
