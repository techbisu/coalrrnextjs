-- Migration: M55_khatian_id_composite_key.sql
-- Changes khatian_id from UUID to VARCHAR(64) across master.khatian, master.khatian_share, and claims.share_register
-- Enables composite key: khatian_id = mouza_lgd + khatian_type + khatian_no (e.g., '28190521111')

-- 1. Drop existing FK constraint from master.khatian_share
ALTER TABLE master.khatian_share DROP CONSTRAINT IF EXISTS khatian_share_khatian_id_fkey;

-- 2. Alter master.khatian.khatian_id from UUID to VARCHAR(64)
ALTER TABLE master.khatian ALTER COLUMN khatian_id DROP DEFAULT;
ALTER TABLE master.khatian ALTER COLUMN khatian_id TYPE VARCHAR(64);

-- 3. Alter master.khatian_share.khatian_id from UUID to VARCHAR(64)
ALTER TABLE master.khatian_share ALTER COLUMN khatian_id TYPE VARCHAR(64);

-- 4. Re-add FK constraint referencing master.khatian(khatian_id)
ALTER TABLE master.khatian_share 
  ADD CONSTRAINT khatian_share_khatian_id_fkey 
  FOREIGN KEY (khatian_id) REFERENCES master.khatian(khatian_id) ON DELETE CASCADE;

-- 5. Alter claims.share_register.khatian_id from UUID to VARCHAR(64)
ALTER TABLE claims.share_register ALTER COLUMN khatian_id TYPE VARCHAR(64);

-- 6. Alter claims.form_i_claim_plot.khatian_id from UUID to VARCHAR(64)
ALTER TABLE claims.form_i_claim_plot ALTER COLUMN khatian_id TYPE VARCHAR(64);

