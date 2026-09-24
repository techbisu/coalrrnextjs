-- ═══════════════════════════════════════════════════════════════════════
-- M52: FK Name Identity Alignment & Bare 'id' Normalization
-- 
-- Addresses FK Name Identity Enforcement:
--   1. Bare 'id' PK Renames in public schema (12 tables)
--   2. FK Column Renames (checklist_submission.chk_id, project.gis_plot_id)
--   3. Constraint Name Normalization (nominee_pool_proj_cd_fkey)
--   4. Primary Key Addition (claims.share_register.pk_share_register)
--
-- ⚠ MANUAL EXECUTION ONLY (AGENTS.md SQL protocol):
--     psql -U postgres -d coalrrnextjs -f db/migrations/M52_fk_name_identity_alignment.sql
-- Afterwards sync the Prisma schema:
--     npx prisma db pull && npx prisma generate
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

-- ─────────────────────────────────────────────────────────────────────
-- SECTION 1: Bare 'id' PK Renames in public schema
-- In PostgreSQL, ALTER TABLE ... RENAME COLUMN automatically updates
-- the PRIMARY KEY constraint definition without needing to drop or
-- recreate the PK. Each statement is guarded for re-run idempotency.
-- ─────────────────────────────────────────────────────────────────────

-- 1.1 public.user: id -> user_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'user' AND column_name = 'id'
  ) THEN
    ALTER TABLE public."user" RENAME COLUMN id TO user_id;
    RAISE NOTICE 'M52: public.user.id renamed to user_id';
  ELSE
    RAISE NOTICE 'M52: public.user.id already renamed or does not exist';
  END IF;
END $$;

-- 1.2 public.role: id -> role_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'role' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.role RENAME COLUMN id TO role_id;
    RAISE NOTICE 'M52: public.role.id renamed to role_id';
  ELSE
    RAISE NOTICE 'M52: public.role.id already renamed or does not exist';
  END IF;
END $$;

-- 1.3 public.permission: id -> permission_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'permission' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.permission RENAME COLUMN id TO permission_id;
    RAISE NOTICE 'M52: public.permission.id renamed to permission_id';
  ELSE
    RAISE NOTICE 'M52: public.permission.id already renamed or does not exist';
  END IF;
END $$;

-- 1.4 public.file_record: id -> file_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'file_record' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.file_record RENAME COLUMN id TO file_id;
    RAISE NOTICE 'M52: public.file_record.id renamed to file_id';
  ELSE
    RAISE NOTICE 'M52: public.file_record.id already renamed or does not exist';
  END IF;
END $$;

-- 1.5 public.file_attachment: id -> file_attachment_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'file_attachment' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.file_attachment RENAME COLUMN id TO file_attachment_id;
    RAISE NOTICE 'M52: public.file_attachment.id renamed to file_attachment_id';
  ELSE
    RAISE NOTICE 'M52: public.file_attachment.id already renamed or does not exist';
  END IF;
END $$;

-- 1.6 public.file_version: id -> file_version_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'file_version' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.file_version RENAME COLUMN id TO file_version_id;
    RAISE NOTICE 'M52: public.file_version.id renamed to file_version_id';
  ELSE
    RAISE NOTICE 'M52: public.file_version.id already renamed or does not exist';
  END IF;
END $$;

-- 1.7 public.document_instance: id -> document_instance_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'document_instance' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.document_instance RENAME COLUMN id TO document_instance_id;
    RAISE NOTICE 'M52: public.document_instance.id renamed to document_instance_id';
  ELSE
    RAISE NOTICE 'M52: public.document_instance.id already renamed or does not exist';
  END IF;
END $$;

-- 1.8 public.checklist_submission: id -> checklist_submission_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'checklist_submission' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.checklist_submission RENAME COLUMN id TO checklist_submission_id;
    RAISE NOTICE 'M52: public.checklist_submission.id renamed to checklist_submission_id';
  ELSE
    RAISE NOTICE 'M52: public.checklist_submission.id already renamed or does not exist';
  END IF;
END $$;

-- 1.9 public.translation: id -> translation_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'translation' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.translation RENAME COLUMN id TO translation_id;
    RAISE NOTICE 'M52: public.translation.id renamed to translation_id';
  ELSE
    RAISE NOTICE 'M52: public.translation.id already renamed or does not exist';
  END IF;
END $$;

-- 1.10 public.workflow_task: id -> workflow_task_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'workflow_task' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.workflow_task RENAME COLUMN id TO workflow_task_id;
    RAISE NOTICE 'M52: public.workflow_task.id renamed to workflow_task_id';
  ELSE
    RAISE NOTICE 'M52: public.workflow_task.id already renamed or does not exist';
  END IF;
END $$;

-- 1.11 public.auth_session: id -> auth_session_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'auth_session' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.auth_session RENAME COLUMN id TO auth_session_id;
    RAISE NOTICE 'M52: public.auth_session.id renamed to auth_session_id';
  ELSE
    RAISE NOTICE 'M52: public.auth_session.id already renamed or does not exist';
  END IF;
END $$;

-- 1.12 public.language: id -> language_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'language' AND column_name = 'id'
  ) THEN
    ALTER TABLE public.language RENAME COLUMN id TO language_id;
    RAISE NOTICE 'M52: public.language.id renamed to language_id';
  ELSE
    RAISE NOTICE 'M52: public.language.id already renamed or does not exist';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────
-- SECTION 2: FK Column Renames
-- Renaming FK columns so that the FK name matches target PK identity.
-- ─────────────────────────────────────────────────────────────────────

-- 2.1 public.checklist_submission: requirement_id -> chk_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'checklist_submission' AND column_name = 'requirement_id'
  ) THEN
    ALTER TABLE public.checklist_submission RENAME COLUMN requirement_id TO chk_id;
    RAISE NOTICE 'M52: public.checklist_submission.requirement_id renamed to chk_id';
  ELSE
    RAISE NOTICE 'M52: public.checklist_submission.chk_id already aligned or requirement_id missing';
  END IF;
END $$;

-- Rename or recreate FK constraint to checklist_submission_chk_id_fkey
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'checklist_submission'
      AND con.conname = 'checklist_submission_requirement_id_fkey'
  ) THEN
    ALTER TABLE public.checklist_submission
      RENAME CONSTRAINT checklist_submission_requirement_id_fkey TO checklist_submission_chk_id_fkey;
    RAISE NOTICE 'M52: renamed constraint checklist_submission_requirement_id_fkey -> checklist_submission_chk_id_fkey';
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'checklist_submission'
      AND con.conname = 'checklist_submission_chk_id_fkey'
  ) THEN
    ALTER TABLE public.checklist_submission
      ADD CONSTRAINT checklist_submission_chk_id_fkey
      FOREIGN KEY (chk_id) REFERENCES master.checklist_requirement_rule(chk_id)
      ON DELETE CASCADE;
    RAISE NOTICE 'M52: added constraint checklist_submission_chk_id_fkey';
  END IF;
END $$;

-- 2.2 master.project: gis_boundary_id -> gis_plot_id
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'master' AND table_name = 'project' AND column_name = 'gis_boundary_id'
  ) THEN
    ALTER TABLE master.project RENAME COLUMN gis_boundary_id TO gis_plot_id;
    RAISE NOTICE 'M52: master.project.gis_boundary_id renamed to gis_plot_id';
  ELSE
    RAISE NOTICE 'M52: master.project.gis_plot_id already aligned or gis_boundary_id missing';
  END IF;
END $$;

-- Rename or recreate FK constraint to project_gis_plot_id_fkey
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'master' AND c.relname = 'project'
      AND con.conname = 'project_gis_boundary_id_fkey'
  ) THEN
    ALTER TABLE master.project
      RENAME CONSTRAINT project_gis_boundary_id_fkey TO project_gis_plot_id_fkey;
    RAISE NOTICE 'M52: renamed constraint project_gis_boundary_id_fkey -> project_gis_plot_id_fkey';
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'master' AND c.relname = 'project'
      AND con.conname = 'project_gis_plot_id_fkey'
  ) THEN
    ALTER TABLE master.project
      ADD CONSTRAINT project_gis_plot_id_fkey
      FOREIGN KEY (gis_plot_id) REFERENCES master.gis_plot(gis_plot_id);
    RAISE NOTICE 'M52: added constraint project_gis_plot_id_fkey';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────
-- SECTION 3: Constraint Name Normalization
-- Align constraint name with the canonical column name (proj_cd).
-- ─────────────────────────────────────────────────────────────────────

-- 3.1 employment.nominee_pool: ensure column proj_cd and rename constraint
DO $$
BEGIN
  -- Defensive column rename if project_id still exists
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'project_id'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'proj_cd'
  ) THEN
    ALTER TABLE employment.nominee_pool RENAME COLUMN project_id TO proj_cd;
    RAISE NOTICE 'M52: employment.nominee_pool.project_id renamed to proj_cd';
  END IF;

  -- Rename constraint nominee_pool_project_id_fkey -> nominee_pool_proj_cd_fkey
  IF EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool'
      AND con.conname = 'nominee_pool_project_id_fkey'
  ) THEN
    ALTER TABLE employment.nominee_pool
      RENAME CONSTRAINT nominee_pool_project_id_fkey TO nominee_pool_proj_cd_fkey;
    RAISE NOTICE 'M52: renamed constraint nominee_pool_project_id_fkey -> nominee_pool_proj_cd_fkey';
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool'
      AND con.conname = 'nominee_pool_proj_cd_fkey'
  ) THEN
    ALTER TABLE employment.nominee_pool
      ADD CONSTRAINT nominee_pool_proj_cd_fkey
      FOREIGN KEY (proj_cd) REFERENCES master.project(proj_cd);
    RAISE NOTICE 'M52: added constraint nominee_pool_proj_cd_fkey';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────
-- SECTION 4: Primary Key Addition
-- claims.share_register currently lacks an explicit PRIMARY KEY in
-- system catalogs despite having share_reg_id UNIQUE.
-- ─────────────────────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'claims' AND c.relname = 'share_register'
      AND con.contype = 'p'
  ) THEN
    ALTER TABLE claims.share_register ADD CONSTRAINT pk_share_register PRIMARY KEY (share_reg_id);
    RAISE NOTICE 'M52: added pk_share_register PRIMARY KEY on claims.share_register(share_reg_id)';
  ELSE
    RAISE NOTICE 'M52: claims.share_register already has a PRIMARY KEY';
  END IF;
END $$;


-- ─────────────────────────────────────────────────────────────────────
-- SECTION 5: Verification Block
-- Asserts catalog state consistency. Fails transaction if drift exists.
-- ─────────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_err_count INT := 0;
  v_missing TEXT := '';
BEGIN
  -- 5.1 Check bare id columns eliminated in the 12 public tables
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('user', 'role', 'permission', 'file_record', 'file_attachment',
                         'file_version', 'document_instance', 'checklist_submission',
                         'translation', 'workflow_task', 'auth_session', 'language')
      AND column_name = 'id'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [bare id still exists in public tables]';
  END IF;

  -- 5.2 Check checklist_submission.chk_id and constraint
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'checklist_submission' AND column_name = 'chk_id'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [public.checklist_submission.chk_id missing]';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'checklist_submission'
      AND con.conname = 'checklist_submission_chk_id_fkey'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [constraint checklist_submission_chk_id_fkey missing]';
  END IF;

  -- 5.3 Check master.project.gis_plot_id and constraint
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'master' AND table_name = 'project' AND column_name = 'gis_plot_id'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [master.project.gis_plot_id missing]';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'master' AND c.relname = 'project'
      AND con.conname = 'project_gis_plot_id_fkey'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [constraint project_gis_plot_id_fkey missing]';
  END IF;

  -- 5.4 Check nominee_pool constraint
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'employment' AND c.relname = 'nominee_pool'
      AND con.conname = 'nominee_pool_proj_cd_fkey'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [constraint nominee_pool_proj_cd_fkey missing]';
  END IF;

  -- 5.5 Check claims.share_register primary key
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'claims' AND c.relname = 'share_register'
      AND con.contype = 'p'
  ) THEN
    v_err_count := v_err_count + 1;
    v_missing := v_missing || ' [claims.share_register primary key missing]';
  END IF;

  IF v_err_count > 0 THEN
    RAISE EXCEPTION 'M52 verification failed with % error(s):%', v_err_count, v_missing;
  ELSE
    RAISE NOTICE 'M52 verified: All FK name identity alignments and PK normalizations succeeded.';
  END IF;
END $$;

COMMIT;
