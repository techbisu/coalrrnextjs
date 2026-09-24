-- ═══════════════════════════════════════════════════════════════════════
-- M52 Rollback: FK Name Identity Alignment & Bare 'id' Normalization
--
-- Reverses M52_fk_name_identity_alignment.sql:
--   1. Revert PK renames back to bare 'id' in public schema (12 tables)
--   2. Revert FK column renames (chk_id -> requirement_id, gis_plot_id -> gis_boundary_id)
--   3. Revert constraint name (nominee_pool_proj_cd_fkey -> nominee_pool_project_id_fkey)
--   4. Drop primary key pk_share_register on claims.share_register
--
-- ⚠ MANUAL EXECUTION ONLY (AGENTS.md SQL protocol):
--     psql -U postgres -d coalrrnextjs -f db/migrations/M52_fk_name_identity_alignment_rollback.sql
-- Afterwards sync the Prisma schema:
--     npx prisma db pull && npx prisma generate
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

-- ─────────────────────────────────────────────────────────────────────
-- SECTION 1: Revert Bare 'id' PK Renames in public schema
-- ─────────────────────────────────────────────────────────────────────

-- 1.1 public.user: user_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user' AND column_name = 'user_id'
  ) THEN
    ALTER TABLE public."user" RENAME COLUMN user_id TO id;
    RAISE NOTICE 'M52 Rollback: public.user.user_id reverted to id';
  END IF;
END $$;

-- 1.2 public.role: role_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'role' AND column_name = 'role_id'
  ) THEN
    ALTER TABLE public.role RENAME COLUMN role_id TO id;
    RAISE NOTICE 'M52 Rollback: public.role.role_id reverted to id';
  END IF;
END $$;

-- 1.3 public.permission: permission_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'permission' AND column_name = 'permission_id'
  ) THEN
    ALTER TABLE public.permission RENAME COLUMN permission_id TO id;
    RAISE NOTICE 'M52 Rollback: public.permission.permission_id reverted to id';
  END IF;
END $$;

-- 1.4 public.file_record: file_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'file_record' AND column_name = 'file_id'
  ) THEN
    ALTER TABLE public.file_record RENAME COLUMN file_id TO id;
    RAISE NOTICE 'M52 Rollback: public.file_record.file_id reverted to id';
  END IF;
END $$;

-- 1.5 public.file_attachment: file_attachment_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'file_attachment' AND column_name = 'file_attachment_id'
  ) THEN
    ALTER TABLE public.file_attachment RENAME COLUMN file_attachment_id TO id;
    RAISE NOTICE 'M52 Rollback: public.file_attachment.file_attachment_id reverted to id';
  END IF;
END $$;

-- 1.6 public.file_version: file_version_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'file_version' AND column_name = 'file_version_id'
  ) THEN
    ALTER TABLE public.file_version RENAME COLUMN file_version_id TO id;
    RAISE NOTICE 'M52 Rollback: public.file_version.file_version_id reverted to id';
  END IF;
END $$;

-- 1.7 public.document_instance: document_instance_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'document_instance' AND column_name = 'document_instance_id'
  ) THEN
    ALTER TABLE public.document_instance RENAME COLUMN document_instance_id TO id;
    RAISE NOTICE 'M52 Rollback: public.document_instance.document_instance_id reverted to id';
  END IF;
END $$;

-- 1.8 public.checklist_submission: checklist_submission_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'checklist_submission' AND column_name = 'checklist_submission_id'
  ) THEN
    ALTER TABLE public.checklist_submission RENAME COLUMN checklist_submission_id TO id;
    RAISE NOTICE 'M52 Rollback: public.checklist_submission.checklist_submission_id reverted to id';
  END IF;
END $$;

-- 1.9 public.translation: translation_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'translation' AND column_name = 'translation_id'
  ) THEN
    ALTER TABLE public.translation RENAME COLUMN translation_id TO id;
    RAISE NOTICE 'M52 Rollback: public.translation.translation_id reverted to id';
  END IF;
END $$;

-- 1.10 public.workflow_task: workflow_task_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflow_task' AND column_name = 'workflow_task_id'
  ) THEN
    ALTER TABLE public.workflow_task RENAME COLUMN workflow_task_id TO id;
    RAISE NOTICE 'M52 Rollback: public.workflow_task.workflow_task_id reverted to id';
  END IF;
END $$;

-- 1.11 public.auth_session: auth_session_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'auth_session' AND column_name = 'auth_session_id'
  ) THEN
    ALTER TABLE public.auth_session RENAME COLUMN auth_session_id TO id;
    RAISE NOTICE 'M52 Rollback: public.auth_session.auth_session_id reverted to id';
  END IF;
END $$;

-- 1.12 public.language: language_id -> id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'language' AND column_name = 'language_id'
  ) THEN
    ALTER TABLE public.language RENAME COLUMN language_id TO id;
    RAISE NOTICE 'M52 Rollback: public.language.language_id reverted to id';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────
-- SECTION 2: Revert FK Column Renames
-- ─────────────────────────────────────────────────────────────────────

-- 2.1 public.checklist_submission: chk_id -> requirement_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'checklist_submission' AND column_name = 'chk_id'
  ) THEN
    ALTER TABLE public.checklist_submission RENAME COLUMN chk_id TO requirement_id;
    RAISE NOTICE 'M52 Rollback: public.checklist_submission.chk_id reverted to requirement_id';
  END IF;
END $$;

-- Revert FK constraint name to checklist_submission_requirement_id_fkey
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'checklist_submission'
      AND con.conname = 'checklist_submission_chk_id_fkey'
  ) THEN
    ALTER TABLE public.checklist_submission
      RENAME CONSTRAINT checklist_submission_chk_id_fkey TO checklist_submission_requirement_id_fkey;
    RAISE NOTICE 'M52 Rollback: reverted constraint checklist_submission_chk_id_fkey -> checklist_submission_requirement_id_fkey';
  END IF;
END $$;

-- 2.2 master.project: gis_plot_id -> gis_boundary_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'master' AND table_name = 'project' AND column_name = 'gis_plot_id'
  ) THEN
    ALTER TABLE master.project RENAME COLUMN gis_plot_id TO gis_boundary_id;
    RAISE NOTICE 'M52 Rollback: master.project.gis_plot_id reverted to gis_boundary_id';
  END IF;
END $$;

-- Revert FK constraint name to project_gis_boundary_id_fkey
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'master' AND c.relname = 'project'
      AND con.conname = 'project_gis_plot_id_fkey'
  ) THEN
    ALTER TABLE master.project
      RENAME CONSTRAINT project_gis_plot_id_fkey TO project_gis_boundary_id_fkey;
    RAISE NOTICE 'M52 Rollback: reverted constraint project_gis_plot_id_fkey -> project_gis_boundary_id_fkey';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────
-- SECTION 3: Revert Constraint Name Normalization
-- ─────────────────────────────────────────────────────────────────────

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool'
      AND con.conname = 'nominee_pool_proj_cd_fkey'
  ) THEN
    ALTER TABLE employment.nominee_pool
      RENAME CONSTRAINT nominee_pool_proj_cd_fkey TO nominee_pool_project_id_fkey;
    RAISE NOTICE 'M52 Rollback: reverted constraint nominee_pool_proj_cd_fkey -> nominee_pool_project_id_fkey';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────
-- SECTION 4: Revert Primary Key Addition on claims.share_register
-- ─────────────────────────────────────────────────────────────────────

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'claims' AND c.relname = 'share_register'
      AND con.conname = 'pk_share_register'
  ) THEN
    ALTER TABLE claims.share_register DROP CONSTRAINT pk_share_register;
    RAISE NOTICE 'M52 Rollback: dropped pk_share_register on claims.share_register';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────
-- SECTION 5: Verification Block
-- ─────────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_err_count INT := 0;
  v_missing TEXT := '';
BEGIN
  -- Check bare id restored
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user' AND column_name = 'id'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [public.user.id missing]';
  END IF;

  -- Check requirement_id restored
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'checklist_submission' AND column_name = 'requirement_id'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [public.checklist_submission.requirement_id missing]';
  END IF;

  -- Check gis_boundary_id restored
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'master' AND table_name = 'project' AND column_name = 'gis_boundary_id'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [master.project.gis_boundary_id missing]';
  END IF;

  IF v_err_count > 0 THEN
    RAISE EXCEPTION 'M52 Rollback verification failed with % error(s):%', v_err_count, v_missing;
  ELSE
    RAISE NOTICE 'M52 Rollback verified: Schema returned to pre-M52 state successfully.';
  END IF;
END $$;

COMMIT;
