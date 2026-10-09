-- ============================================================================
-- Migration: M42_enrich_land_owner_demographics.sql
-- Description: Enrich master.land_owner with demographics, present/permanent address,
--              LGD codes, and nullable pan_hash with partial unique index.
-- Module: M3 / Master Cadastral Data
-- ============================================================================

-- 1. Make pan_hash and pan_last4 nullable in master.land_owner for State RoR pre-population
ALTER TABLE master.land_owner 
  ALTER COLUMN pan_hash DROP NOT NULL,
  ALTER COLUMN pan_last4 DROP NOT NULL;

-- 2. Drop legacy unique constraint/index on pan_hash and replace with active partial unique index
DO $$
BEGIN
  -- Drop constraint if exists
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'land_owner_pan_hash_key') THEN
    ALTER TABLE master.land_owner DROP CONSTRAINT land_owner_pan_hash_key;
  END IF;
END $$;

DROP INDEX IF EXISTS master.idx_land_owner_pan_hash;
DROP INDEX IF EXISTS master.land_owner_pan_hash_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_land_owner_pan_hash_active 
  ON master.land_owner (pan_hash) 
  WHERE pan_hash IS NOT NULL;

-- 3. Add Demographics columns to master.land_owner
ALTER TABLE master.land_owner
  ADD COLUMN IF NOT EXISTS nationality      VARCHAR(50) DEFAULT 'Indian',
  ADD COLUMN IF NOT EXISTS religion         VARCHAR(50),
  ADD COLUMN IF NOT EXISTS caste_category   VARCHAR(50),
  ADD COLUMN IF NOT EXISTS occupation       VARCHAR(100);

-- 4. Add Address & LGD Geographic columns to master.land_owner
ALTER TABLE master.land_owner
  ADD COLUMN IF NOT EXISTS present_address   TEXT,
  ADD COLUMN IF NOT EXISTS permanent_address TEXT,
  ADD COLUMN IF NOT EXISTS state_lgd        BIGINT,
  ADD COLUMN IF NOT EXISTS district_lgd     BIGINT,
  ADD COLUMN IF NOT EXISTS block_lgd        BIGINT,
  ADD COLUMN IF NOT EXISTS village_lgd      BIGINT,
  ADD COLUMN IF NOT EXISTS pincode          VARCHAR(10),
  ADD COLUMN IF NOT EXISTS updt_by          VARCHAR(64),
  ADD COLUMN IF NOT EXISTS updt_ts          BIGINT;
