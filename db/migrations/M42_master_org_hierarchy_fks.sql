-- ============================================================================
-- M42: Master Org-Hierarchy FK Hardening  (mine→area, area→state)
-- ============================================================================
-- Problem: master.mine.area_cd and master.area.state_lgd are bare varchar /
-- bigint columns with NO foreign keys, so the org hierarchy
-- (state → area → mine → project_mine → project) is only half-enforced.
-- Manual master-data testing already produced one orphan:
--   mine_cd 354646 'ERTRERT' → area_cd 2332434 (does not exist in master.area)
--
-- Pre-checked (read-only, 2026-09):
--   * Orphan mine has ZERO child rows in project_mine / acq_proposal /
--     user_org_scope  -> safe to delete outright.
--   * No mines have NULL area_cd; no areas have NULL state_lgd
--     -> constraints will validate immediately.
--   * Referenced PKs: master.area(area_cd), master.state(state_lgd).
--   * Incoming FKs already exist elsewhere (acq_proposal, project_mine,
--     user_org_scope reference mine/area), so this closes the last gap.
--
-- RUN:  psql -U postgres -d <database> -f db/migrations/M42_master_org_hierarchy_fks.sql
-- ============================================================================

BEGIN;

\echo '=== Step 1: Safety counts (expected: orphan=1, orphans-in-children=0) ==='
DO $$
DECLARE
  orphan_mines bigint;
  pm bigint; ap bigint; uos bigint;
BEGIN
  SELECT count(*) INTO orphan_mines
    FROM master.mine m LEFT JOIN master.area a ON a.area_cd = m.area_cd
    WHERE m.area_cd IS NOT NULL AND a.area_cd IS NULL;

  SELECT count(*) INTO pm FROM master.project_mine pm
    LEFT JOIN master.mine m ON m.mine_cd = pm.mine_cd
    WHERE m.mine_cd IS NULL;
  SELECT count(*) INTO ap FROM acquisition.acq_proposal ap2
    LEFT JOIN master.mine m ON m.mine_cd = ap2.mine_cd
    WHERE ap2.mine_cd IS NOT NULL AND m.mine_cd IS NULL;
  SELECT count(*) INTO uos FROM public.user_org_scope u
    LEFT JOIN master.mine m ON m.mine_cd = u.mine_cd
    WHERE u.mine_cd IS NOT NULL AND m.mine_cd IS NULL;

  RAISE NOTICE 'orphan mines (mine→area broken): %', orphan_mines;
  RAISE NOTICE 'project_mine orphans: %, acq_proposal orphans: %, user_org_scope orphans: %', pm, ap, uos;
END $$;

\echo '=== Step 2: Remove the orphaned test mine (ERTRERT, no child rows) ==='
DELETE FROM master.mine
 WHERE mine_cd = '354646'
   AND NOT EXISTS (SELECT 1 FROM master.project_mine pm WHERE pm.mine_cd = '354646')
   AND NOT EXISTS (SELECT 1 FROM acquisition.acq_proposal ap WHERE ap.mine_cd = '354646')
   AND NOT EXISTS (SELECT 1 FROM public.user_org_scope u WHERE u.mine_cd = '354646');
-- Guards make this a no-op if children appeared since the pre-check.

\echo '=== Step 3: Add mine → area FK ==='
ALTER TABLE master.mine
  ADD CONSTRAINT fk_mine_area
  FOREIGN KEY (area_cd) REFERENCES master.area (area_cd)
  ON UPDATE CASCADE
  ON DELETE RESTRICT;

\echo '=== Step 4: Add area → state FK ==='
ALTER TABLE master.area
  ADD CONSTRAINT fk_area_state
  FOREIGN KEY (state_lgd) REFERENCES master.state (state_lgd)
  ON UPDATE CASCADE
  ON DELETE RESTRICT;

\echo '=== Step 5: Verify constraints exist ==='
SELECT conname, conrelid::regclass::text AS tbl, pg_get_constraintdef(oid) AS def
  FROM pg_constraint
 WHERE conname IN ('fk_mine_area', 'fk_area_state');

\echo '=== Done. COMMIT to apply. ==='

COMMIT;

-- ============================================================================
-- ROLLBACK (if ever needed):
--   ALTER TABLE master.mine DROP CONSTRAINT IF EXISTS fk_mine_area;
--   ALTER TABLE master.area DROP CONSTRAINT IF EXISTS fk_area_state;
--   INSERT INTO master.mine (mine_cd, mine_en, area_cd, is_active)
--   VALUES ('354646', 'ERTRERT', '2332434', true);
--   -- (re-creating the garbage row is normally NOT wanted; the FK removals
--   --  above are the real rollback)
-- ============================================================================
