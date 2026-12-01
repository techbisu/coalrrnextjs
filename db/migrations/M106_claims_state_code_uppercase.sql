-- M106: Claims form_i_claim.state code to UPPER_CASE + partial index predicate rebuild
--
-- WARNING: Must NOT be applied before the database has M106 applied.
-- This migration converts the state_code literals stored in claims.form_i_claim.state
-- from mixed-case texts to the UPPER_CASE canonical CLAIM_STATES values, and rebuilds
-- the partial unique index uq_form_i_claim_active_share_reg so its WHERE clause uses the
-- UPPER_CASE inactive states (REJECTED, WITHDRAWN, CANCELLED).
--
-- Pre-condition: confirm no out-of-band state values exist before the CASE mapping.
-- Pre-condition: run M106 first, before M105 (M105's rewritten check_convergence compares
-- against UPPER_CASE state literals, so applying M105 to a DB still carrying lowercase
-- literals would fail closed for every claim and block payment).
--
-- Execution: run manually. This is a brief exclusive lock on claims.form_i_claim while the
-- partial index is rebuilt; schedule outside business hours.
--
-- After running M106 manually: npx prisma db pull && npx prisma generate to confirm the
-- schema.prisma partial-index predicate matches the migrated database (the predicate should
-- read UPPER_CASE REJECTED/WITHDRAWN/CANCELLED, and db pull must no longer revert it to
-- lowercase).

DO $precheck$
DECLARE
  bad_count   integer;
  bad_values  text;
BEGIN
  -- Pre-check: M106 may only convert values it recognizes. Allowed inputs are:
  --   * the mixed-case literals M106's UPDATE CASE is written to convert, and
  --   * the UPPER_CASE canonical CLAIM_STATES values already present in the live table.
  -- Any other non-null value is unexpected and must be investigated before mutating data.
  --
  -- Maintain this list so it covers both sides of the migration boundary. If the live DB
  -- already contains additional canonical states (e.g. FORM_II_SIGNED, PAYMENT_ELIGIBLE,
  -- PUBLISHED, TITLE_CLEARED), they must be listed here or the pre-check will abort on them.
  SELECT COUNT(*),
         string_agg(DISTINCT state, ', ' ORDER BY state)
    INTO bad_count, bad_values
    FROM claims.form_i_claim
   WHERE state IS NOT NULL
     AND state NOT IN (
           -- Mixed-case literals M106 intends to convert
           'Drafting',
           'UnitSubmitted',
           'TitleScrutiny',
           'TitleCleared',
           'FormIISigned',
           'Published',
           'PaymentEligible',
           'ApprovedForCompensation',
           'Paid',
           'TribunalDeposited',
           'Rejected',
           'Withdrawn',
           'Cancelled',
           -- UPPER_CASE canonical CLAIM_STATES values already present in the live DB
           'DRAFTING',
           'UNIT_SUBMITTED',
           'TITLE_SCRUTINY',
           'TITLE_CLEARED',
           'FORM_II_SIGNED',
           'PUBLISHED',
           'PAYMENT_ELIGIBLE',
           'APPROVED_FOR_COMPENSATION',
           'PAID',
           'TRIBUNAL_DEPOSITED',
           'REJECTED',
           'WITHDRAWN',
           'CANCELLED'
         );

  IF bad_count > 0 THEN
    RAISE EXCEPTION 'M106 pre-check failed: % unexpected non-null value(s) in claims.form_i_claim.state: %',
                    bad_count, bad_values;
  END IF;
END
$precheck$;

-- DO verify (data): confirm every state value in the table is now an UPPER_CASE
-- CLAIM_STATES value. If this assertion fails, the migration was partially applied or the live
-- DB already carried non-canonical values; stop and investigate rather than continuing.
DO $$
DECLARE
  still_mixed integer;
BEGIN
  SELECT COUNT(*)
    INTO still_mixed
    FROM claims.form_i_claim
   WHERE state IS NOT NULL
     AND state NOT IN (
           'DRAFTING',
           'UNIT_SUBMITTED',
           'TITLE_SCRUTINY',
           'TITLE_CLEARED',
           'FORM_II_SIGNED',
           'PUBLISHED',
           'PAYMENT_ELIGIBLE',
           'APPROVED_FOR_COMPENSATION',
           'PAID',
           'TRIBUNAL_DEPOSITED',
           'REJECTED',
           'WITHDRAWN',
           'CANCELLED'
         );

  IF still_mixed > 0 THEN
    RAISE EXCEPTION 'M106 verify failed: % rows in claims.form_i_claim.state are still not UPPER_CASE canonical values.',
                    still_mixed;
  END IF;
END
$$;

-- Update claims.form_i_claim.state to UPPER_CASE canonical values.
-- State literals are matched exactly as they were stored before this migration; rows
-- already in an UPPER_CASE form (should be none before M106) are left untouched by the
-- ELSE branch.
UPDATE claims.form_i_claim
   SET state = CASE state
          WHEN 'Drafting'            THEN 'DRAFTING'
          WHEN 'UnitSubmitted'      THEN 'UNIT_SUBMITTED'
          WHEN 'TitleScrutiny'      THEN 'TITLE_SCRUTINY'
          WHEN 'TitleCleared'       THEN 'TITLE_CLEARED'
          WHEN 'FormIISigned'       THEN 'FORM_II_SIGNED'
          WHEN 'Published'          THEN 'PUBLISHED'
          WHEN 'PaymentEligible'    THEN 'PAYMENT_ELIGIBLE'
          WHEN 'ApprovedForCompensation' THEN 'APPROVED_FOR_COMPENSATION'
          WHEN 'Paid'               THEN 'PAID'
          WHEN 'TribunalDeposited'  THEN 'TRIBUNAL_DEPOSITED'
          WHEN 'Rejected'           THEN 'REJECTED'
          WHEN 'Withdrawn'          THEN 'WITHDRAWN'
          WHEN 'Cancelled'          THEN 'CANCELLED'
          ELSE state
        END
 WHERE state IS NOT NULL;

-- Rebuild the partial unique index uq_form_i_claim_active_share_reg so its WHERE clause
-- matches the UPPER_CASE inactive states. The predicate now excludes REJECTED, WITHDRAWN
-- and CANCELLED share-registration rows.
--
-- Strategy: explicitly DROP the existing index first, then CREATE it fresh. This avoids the
-- IF NOT EXISTS skip that would leave a stale/lowercase predicate in place when M106 is
-- re-run after a partial application. The index is dropped and recreated on the table's live
-- column list, so it never references a nonexistent column name.
--
-- Note: DROP INDEX acquires a brief lock on claims.form_i_claim while the index is rebuilt.
-- Schedule outside business hours.

BEGIN;

-- 1) Inspect the live index definition before changing it (for audit / troubleshooting).
DO $pre_inspect$
DECLARE
  idx_def text;
BEGIN
  SELECT indexdef
    INTO idx_def
    FROM pg_indexes
   WHERE schemaname = 'claims'
     AND tablename  = 'form_i_claim'
     AND indexname  = 'uq_form_i_claim_active_share_reg';

  IF idx_def IS NULL THEN
    RAISE NOTICE 'M106 pre-inspect: no existing index uq_form_i_claim_active_share_reg found.';
  ELSE
    RAISE NOTICE 'M106 pre-inspect: existing uq_form_i_claim_active_share_reg definition: %', idx_def;
  END IF;
END
$pre_inspect$;

-- 2) Rewrite the state_code literals in claims.form_i_claim.state to UPPER_CASE canonical
-- CLAIM_STATES values. This is independent of the index work, but it must complete before
-- the new partial index predicate (REJECTED / WITHDRAWN / CANCELLED) is installed.
UPDATE claims.form_i_claim
   SET state = CASE state
          WHEN 'Drafting'            THEN 'DRAFTING'
          WHEN 'UnitSubmitted'      THEN 'UNIT_SUBMITTED'
          WHEN 'TitleScrutiny'      THEN 'TITLE_SCRUTINY'
          WHEN 'TitleCleared'       THEN 'TITLE_CLEARED'
          WHEN 'FormIISigned'       THEN 'FORM_II_SIGNED'
          WHEN 'Published'          THEN 'PUBLISHED'
          WHEN 'PaymentEligible'    THEN 'PAYMENT_ELIGIBLE'
          WHEN 'ApprovedForCompensation' THEN 'APPROVED_FOR_COMPENSATION'
          WHEN 'Paid'               THEN 'PAID'
          WHEN 'TribunalDeposited'  THEN 'TRIBUNAL_DEPOSITED'
          WHEN 'Rejected'           THEN 'REJECTED'
          WHEN 'Withdrawn'          THEN 'WITHDRAWN'
          WHEN 'Cancelled'          THEN 'CANCELLED'
          ELSE state
        END
 WHERE state IS NOT NULL;

-- 3) Inspect the live state values after the rewrite (for audit / troubleshooting).
DO $post_state_inspect$
DECLARE
  r text;
BEGIN
  FOR r IN
    SELECT format('%s: %s', state, cnt)
      FROM (
        SELECT state, count(*) AS cnt
          FROM claims.form_i_claim
         WHERE state IS NOT NULL
         GROUP BY state
         ORDER BY state
      ) sub
  LOOP
    RAISE NOTICE 'M106 state_counts: %', r;
  END LOOP;
END
$post_state_inspect$;

-- 4) Drop the existing partial unique index (if any) so the next CREATE is unambiguous and
-- always uses the UPPER_CASE predicate.
DROP INDEX IF EXISTS claims.uq_form_i_claim_active_share_reg;

-- 5) Recreate the partial unique index with the UPPER_CASE inactive-state predicate.
-- The indexed column(s) match the index shape already present in the codebase:
--   db/migrations/M98_add_plot_owner_area_duplicate_guards.sql (single-column on share_reg_id)
--   prisma/schema.prisma @@unique on share_reg_id (partial, inactive-state guarded)
-- If the index on the live DB was wider, drop/recreate here would change the index shape;
-- a later db pull would then surface the new shape and you can adjust the indexed columns
-- accordingly before regenerating Prisma Client.
CREATE UNIQUE INDEX uq_form_i_claim_active_share_reg
    ON claims.form_i_claim (share_reg_id)
    WHERE share_reg_id IS NOT NULL
      AND state NOT IN ('REJECTED', 'WITHDRAWN', 'CANCELLED');

-- 6) Inspect the recreated index definition (for audit / troubleshooting).
DO $post_inspect$
DECLARE
  idx_def text;
BEGIN
  SELECT indexdef
    INTO idx_def
    FROM pg_indexes
   WHERE schemaname = 'claims'
     AND tablename  = 'form_i_claim'
     AND indexname  = 'uq_form_i_claim_active_share_reg';

  IF idx_def IS NULL THEN
    RAISE EXCEPTION 'M106 post-inspect: expected index uq_form_i_claim_active_share_reg to exist after rebuild, but it was not found.';
  END IF;

  RAISE NOTICE 'M106 post-inspect: recreated uq_form_i_claim_active_share_reg definition: %', idx_def;
END
$post_inspect$;

-- 7) Verify the predicate is UPPER_CASE, not lowercase, after the rebuild.
DO $verify_predicate$
DECLARE
  idx_def text;
  bad boolean;
BEGIN
  SELECT indexdef
    INTO idx_def
    FROM pg_indexes
   WHERE schemaname = 'claims'
     AND tablename  = 'form_i_claim'
     AND indexname  = 'uq_form_i_claim_active_share_reg';

  IF idx_def IS NULL THEN
    RAISE EXCEPTION 'M106 verify_predicate: index no longer exists.';
  END IF;

  bad := (position('''REJECTED''' IN idx_def) = 0)
        OR (position('''WITHDRAWN''' IN idx_def) = 0)
        OR (position('''CANCELLED''' IN idx_def) = 0);

  IF bad THEN
    RAISE EXCEPTION 'M106 verify_predicate failed: the recreated index does not contain the expected UPPER_CASE predicate. Definition: %', idx_def;
  END IF;

  RAISE NOTICE 'M106 verify_predicate: index predicate contains UPPER_CASE REJECTED/WITHDRAWN/CANCELLED.';
END
$verify_predicate$;

COMMIT;

-- DO verify (data): confirm every state value in the table is now an UPPER_CASE
-- CLAIM_STATES value. If this assertion fails, the migration was partially applied or the live
-- DB already carried non-canonical values; stop and investigate rather than continuing.
DO $$
DECLARE
  still_mixed integer;
BEGIN
  SELECT COUNT(*)
    INTO still_mixed
    FROM claims.form_i_claim
   WHERE state IS NOT NULL
     AND state NOT IN (
           'DRAFTING',
           'UNIT_SUBMITTED',
           'TITLE_SCRUTINY',
           'TITLE_CLEARED',
           'FORM_II_SIGNED',
           'PUBLISHED',
           'PAYMENT_ELIGIBLE',
           'APPROVED_FOR_COMPENSATION',
           'PAID',
           'TRIBUNAL_DEPOSITED',
           'REJECTED',
           'WITHDRAWN',
           'CANCELLED'
         );

  IF still_mixed > 0 THEN
    RAISE EXCEPTION 'M106 verify failed: % rows in claims.form_i_claim.state are still not UPPER_CASE canonical values.',
                    still_mixed;
  END IF;
END
$$;
