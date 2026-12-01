-- COALRR MIGRATION: FENCED DOCUMENT GENERATION LEASE
-- Migration File: db/migrations/M106_document_generation_fenced_lease.sql
-- Purpose: Persist an expiring ownership token for recoverable document generation.
-- Execution: Manual review and execution only; do not run through Prisma migrations.

BEGIN;

ALTER TABLE public.document_instance
    ADD COLUMN IF NOT EXISTS generation_lease_token uuid,
    ADD COLUMN IF NOT EXISTS generation_lease_expires_at timestamptz;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'document_instance'
          AND column_name = 'generation_lease_token'
          AND data_type = 'uuid'
    ) OR NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'document_instance'
          AND column_name = 'generation_lease_expires_at'
          AND data_type = 'timestamp with time zone'
    ) THEN
        RAISE EXCEPTION 'M106 verification failed: document generation lease columns are missing or have incorrect types';
    END IF;

    RAISE NOTICE 'M106 verified: document generation lease columns are present';
END;
$$;

COMMIT;
