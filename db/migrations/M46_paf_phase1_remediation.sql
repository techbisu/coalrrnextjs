-- ============================================================================
-- Migration: M46_paf_phase1_remediation.sql
-- Module: M6 — PAF Census Register Remediation (Phase 1)
--
-- Description:
--   1. Ensures master.land_owner (minimal structure) exists.
--   2. Adds owner_id UUID to paf.paf_family and paf.paf_family_member with
--      indexes and unconditional foreign keys to master.land_owner(owner_id).
--   3. Creates table paf.paf_card with card_id UUID, CHECK constraints on
--      card_type and card_status, superseded_by self-reference, and BIGINT epoch timestamps.
--   4. Creates table public.bank_account with encrypted account numbers
--      (AES-256-GCM bytea), mask, source, verification_file_id, universal PAN-keyed
--      indexing, and BIGINT epoch timestamps.
--   5. Verifies/ensures partial unique index uq_paf_pan_per_proposal on
--      paf.paf_family(proposal_id, pan_hash) WHERE superseded_by IS NULL.
--   6. Creates compatibility views for canonical DDD naming:
--      paf.family, paf.family_member, paf.asset, paf.card, paf.id_sequence.
--
-- Execution:
--   Apply manually via psql or your PostgreSQL management tool.
--   Post-apply: run `npx prisma db pull && npx prisma generate`
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 0. PREREQUISITE SCHEMAS & EXTENSIONS
-- ----------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS paf;
CREATE SCHEMA IF NOT EXISTS master;
CREATE SCHEMA IF NOT EXISTS public;

-- ----------------------------------------------------------------------------
-- 1. ENSURE master.land_owner EXISTS (Correction 6)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS master.land_owner (
  owner_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pan_hash   CHAR(64) NOT NULL UNIQUE,
  pan_last4  VARCHAR(4) NOT NULL,
  full_name  VARCHAR(200) NOT NULL,
  owner_type VARCHAR(12) NOT NULL DEFAULT 'PERSON',
  owner_code VARCHAR(30) UNIQUE,
  entry_by   VARCHAR(64) NOT NULL,
  entry_ts   BIGINT NOT NULL DEFAULT (date_part('epoch', now())::BIGINT)
);

CREATE INDEX IF NOT EXISTS idx_land_owner_pan_hash
  ON master.land_owner(pan_hash);

CREATE INDEX IF NOT EXISTS idx_land_owner_pan_last4
  ON master.land_owner(pan_last4);

-- ----------------------------------------------------------------------------
-- 2. ADD owner_id TO paf.paf_family AND paf.paf_family_member & ADD UNCONDITIONAL FKs
-- ----------------------------------------------------------------------------

-- Add owner_id to paf.paf_family (links auto-promoted / verified land losers)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'paf' AND table_name = 'paf_family' AND column_name = 'owner_id'
  ) THEN
    ALTER TABLE paf.paf_family ADD COLUMN owner_id UUID;
    COMMENT ON COLUMN paf.paf_family.owner_id IS 'FK to master.land_owner(owner_id) for auto-promoted or linked land losers';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_paf_family_owner_id
  ON paf.paf_family(owner_id);

-- Add owner_id to paf.paf_family_member (if household member owns land separately)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'paf' AND table_name = 'paf_family_member' AND column_name = 'owner_id'
  ) THEN
    ALTER TABLE paf.paf_family_member ADD COLUMN owner_id UUID;
    COMMENT ON COLUMN paf.paf_family_member.owner_id IS 'FK to master.land_owner(owner_id) if household member owns land separately';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_paf_family_member_owner_id
  ON paf.paf_family_member(owner_id);

-- Unconditional foreign keys to master.land_owner(owner_id) (Correction 6)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_schema = 'paf' AND table_name = 'paf_family' AND constraint_name = 'fk_paf_family_owner'
  ) THEN
    ALTER TABLE paf.paf_family
      ADD CONSTRAINT fk_paf_family_owner
      FOREIGN KEY (owner_id) REFERENCES master.land_owner(owner_id)
      ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_schema = 'paf' AND table_name = 'paf_family_member' AND constraint_name = 'fk_paf_family_member_owner'
  ) THEN
    ALTER TABLE paf.paf_family_member
      ADD CONSTRAINT fk_paf_family_member_owner
      FOREIGN KEY (owner_id) REFERENCES master.land_owner(owner_id)
      ON DELETE SET NULL;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. CREATE TABLE paf.paf_card (Correction 5)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS paf.paf_card (
  card_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paf_id         TEXT NOT NULL REFERENCES paf.paf_family(paf_id) ON DELETE CASCADE,
  card_no        VARCHAR(60) NOT NULL UNIQUE,
  card_type      VARCHAR(30) NOT NULL DEFAULT 'ORIGINAL',
  card_status    VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
  issued_ts      BIGINT,
  issued_by      VARCHAR(64),
  card_data      JSONB NOT NULL DEFAULT '{}'::jsonb,
  qr_code_data   TEXT,
  superseded_by  UUID REFERENCES paf.paf_card(card_id),
  entry_by       VARCHAR(64) NOT NULL DEFAULT 'system',
  entry_ts       BIGINT NOT NULL DEFAULT (date_part('epoch', now())::BIGINT),
  updt_by        VARCHAR(64),
  updt_ts        BIGINT DEFAULT (date_part('epoch', now())::BIGINT),
  CONSTRAINT chk_paf_card_type CHECK (card_type IN ('ORIGINAL', 'DUPLICATE', 'REPLACEMENT')),
  CONSTRAINT chk_paf_card_status CHECK (card_status IN ('ACTIVE', 'EXPIRED', 'REVOKED', 'REPLACED'))
);

-- Idempotently ensure constraints and defaults on existing table if previously created
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'paf' AND table_name = 'paf_card'
  ) THEN
    ALTER TABLE paf.paf_card ALTER COLUMN card_type SET DEFAULT 'ORIGINAL';
    ALTER TABLE paf.paf_card ALTER COLUMN card_status SET DEFAULT 'ACTIVE';
    
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE constraint_schema = 'paf' AND table_name = 'paf_card' AND constraint_name = 'chk_paf_card_type'
    ) THEN
      ALTER TABLE paf.paf_card ADD CONSTRAINT chk_paf_card_type CHECK (card_type IN ('ORIGINAL', 'DUPLICATE', 'REPLACEMENT'));
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE constraint_schema = 'paf' AND table_name = 'paf_card' AND constraint_name = 'chk_paf_card_status'
    ) THEN
      ALTER TABLE paf.paf_card ADD CONSTRAINT chk_paf_card_status CHECK (card_status IN ('ACTIVE', 'EXPIRED', 'REVOKED', 'REPLACED'));
    END IF;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_paf_card_paf_id
  ON paf.paf_card(paf_id);

CREATE INDEX IF NOT EXISTS idx_paf_card_status
  ON paf.paf_card(card_status);

CREATE INDEX IF NOT EXISTS idx_paf_card_superseded_by
  ON paf.paf_card(superseded_by);

-- ----------------------------------------------------------------------------
-- 4. CREATE TABLE public.bank_account (Corrections 2, 3, 4)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.bank_account (
  account_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pan_hash             CHAR(64) NOT NULL,
  pan_last4            VARCHAR(4) NOT NULL,
  account_number_enc   BYTEA NOT NULL,
  account_number_mask  VARCHAR(20) NOT NULL,
  account_holder_name  VARCHAR(255) NOT NULL,
  ifsc_code            VARCHAR(11) NOT NULL,
  bank_name            VARCHAR(150),
  branch_name          VARCHAR(150),
  account_type         VARCHAR(30) NOT NULL DEFAULT 'SAVINGS', -- SAVINGS | CURRENT
  source               VARCHAR(30) NOT NULL DEFAULT 'INTERNAL',
  verification_file_id TEXT,
  is_verified          BOOLEAN NOT NULL DEFAULT FALSE,
  verified_ts          BIGINT,
  verified_by          VARCHAR(64),
  is_primary           BOOLEAN NOT NULL DEFAULT TRUE,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  entry_by             VARCHAR(64) NOT NULL DEFAULT 'system',
  entry_ts             BIGINT NOT NULL DEFAULT (date_part('epoch', now())::BIGINT),
  updt_by              VARCHAR(64),
  updt_ts              BIGINT DEFAULT (date_part('epoch', now())::BIGINT)
);

COMMENT ON COLUMN public.bank_account.source IS 'FORM_I_VERIFIED | PAF_CENSUS | ANNUITY_SETUP | INTERNAL | CITIZEN_PORTAL';
COMMENT ON COLUMN public.bank_account.verification_file_id IS 'passbook/cancelled cheque scan reference';
COMMENT ON COLUMN public.bank_account.account_number_enc IS 'AES-256-GCM encrypted account number';
COMMENT ON COLUMN public.bank_account.account_number_mask IS 'e.g. ••••••••1234';

-- Idempotently update columns if table was created in an earlier draft
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'bank_account'
  ) THEN
    -- If old plaintext account_number column exists, handle migration to encrypted structure
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'bank_account' AND column_name = 'account_number'
    ) THEN
      ALTER TABLE public.bank_account ADD COLUMN IF NOT EXISTS account_number_enc BYTEA;
      ALTER TABLE public.bank_account ADD COLUMN IF NOT EXISTS account_number_mask VARCHAR(20);
      DROP INDEX IF EXISTS public.uq_bank_account_pan_acc_active;
      ALTER TABLE public.bank_account DROP COLUMN account_number;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'bank_account' AND column_name = 'source'
    ) THEN
      ALTER TABLE public.bank_account ADD COLUMN source VARCHAR(30) NOT NULL DEFAULT 'INTERNAL';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'bank_account' AND column_name = 'verification_file_id'
    ) THEN
      ALTER TABLE public.bank_account ADD COLUMN verification_file_id TEXT;
    END IF;
  END IF;
END $$;

-- Universal PAN-keyed indexing
CREATE INDEX IF NOT EXISTS idx_bank_account_pan_hash
  ON public.bank_account(pan_hash);

CREATE INDEX IF NOT EXISTS idx_bank_account_pan_last4
  ON public.bank_account(pan_last4);

CREATE INDEX IF NOT EXISTS idx_bank_account_ifsc
  ON public.bank_account(ifsc_code);

CREATE INDEX IF NOT EXISTS idx_bank_account_active
  ON public.bank_account(is_active);

CREATE INDEX IF NOT EXISTS idx_bank_account_source
  ON public.bank_account(source);

-- Partial unique index on active bank account per PAN and account mask (Correction 2)
CREATE UNIQUE INDEX IF NOT EXISTS uq_bank_account_pan_mask_active
  ON public.bank_account(pan_hash, account_number_mask)
  WHERE is_active = TRUE;

-- ----------------------------------------------------------------------------
-- 5. ENSURE PARTIAL UNIQUE INDEX ON paf.paf_family (proposal_id, pan_hash)
-- ----------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS uq_paf_pan_per_proposal
  ON paf.paf_family(proposal_id, pan_hash)
  WHERE superseded_by IS NULL;

-- ----------------------------------------------------------------------------
-- 6. COMPATIBILITY VIEWS FOR CANONICAL DDD NAMES
-- ----------------------------------------------------------------------------

CREATE OR REPLACE VIEW paf.family AS
  SELECT * FROM paf.paf_family;

CREATE OR REPLACE VIEW paf.family_member AS
  SELECT * FROM paf.paf_family_member;

CREATE OR REPLACE VIEW paf.asset AS
  SELECT * FROM paf.paf_asset;

CREATE OR REPLACE VIEW paf.card AS
  SELECT * FROM paf.paf_card;

CREATE OR REPLACE VIEW paf.id_sequence AS
  SELECT * FROM paf.paf_id_sequence;

COMMIT;

-- ============================================================================
-- POST-APPLY INSTRUCTIONS:
-- 1. Run this script in PostgreSQL:
--      psql -d <database_name> -f db/migrations/M46_paf_phase1_remediation.sql
-- 2. Introspect schema and regenerate Prisma client:
--      npx prisma db pull && npx prisma generate
-- ============================================================================
