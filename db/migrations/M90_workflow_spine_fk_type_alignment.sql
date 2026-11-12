-- =============================================================================
-- Migration: M90_workflow_spine_fk_type_alignment.sql
-- Module: Workflow Spine (Public Schema)
-- Reason: Align FK column types (claimed_by, actor_id) with public."user"(user_id)
--         PostgreSQL allows BIGINT -> INTEGER FKs, but Prisma strict validation (P1012)
--         requires identical scalar types between relation keys.
-- =============================================================================

BEGIN;

-- 1. Align claimed_by in public.process to INTEGER
ALTER TABLE public.process
  ALTER COLUMN claimed_by TYPE INTEGER;

-- 2. Align actor_id in public.workflow_action to INTEGER
ALTER TABLE public.workflow_action
  ALTER COLUMN actor_id TYPE INTEGER;

COMMIT;
