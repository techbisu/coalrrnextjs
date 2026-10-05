-- ============================================================================
-- M62: Add the long-missing referential integrity on paf.paf_family —
--      proposal_id → acquisition.acq_proposal and proj_cd → master.project
--      (DEC-6 FK name identity; BR-27 / DEC-8 companion).
-- ----------------------------------------------------------------------------
-- Defect: paf.paf_family was created in M16 with ZERO foreign keys on its
-- proposal_id / proj_cd columns, so orphan PAF families referencing deleted
-- proposals or nonexistent project codes are currently insertable. M50 added
-- cross-schema FKs elsewhere but missed the paf schema; M52 only renamed.
-- Apply order: M62 first, then M63 (sequence rekey). Transactional; re-running
-- after a successful apply is a no-op (IF NOT EXISTS guards everywhere).
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- STEP 1 — Retire the M16 LEGACY backfill sentinels. These uuid-zero /
--          proj_cd='LEGACY' rows reference parents that will never exist and
--          would (correctly) abort the preflight below. Child rows cascade via
--          the existing ON DELETE CASCADE FKs from member/asset/card tables.
-- ---------------------------------------------------------------------------
DELETE FROM paf.paf_id_sequence
 WHERE proposal_id = '00000000-0000-0000-0000-000000000000'::uuid;

DELETE FROM paf.paf_family
 WHERE proposal_id = '00000000-0000-0000-0000-000000000000'::uuid
   AND proj_cd = 'LEGACY';

-- ---------------------------------------------------------------------------
-- STEP 2 — Preflight: abort the whole migration with a loud report if any
--          REMAINING orphans exist. Reconcile or delete them deliberately
--          (inspect the same SELECTs below without the COUNT) — never let the
--          FK quietly legitimize broken lineage.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
    v_orphan_proposal INTEGER;
    v_orphan_project  INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_orphan_proposal
      FROM paf.paf_family f
     WHERE NOT EXISTS (SELECT 1 FROM acquisition.acq_proposal p
                        WHERE p.proposal_id = f.proposal_id);

    SELECT COUNT(*) INTO v_orphan_project
      FROM paf.paf_family f
     WHERE NOT EXISTS (SELECT 1 FROM master.project m
                        WHERE m.proj_cd = f.proj_cd);

    IF v_orphan_proposal > 0 OR v_orphan_project > 0 THEN
        RAISE EXCEPTION
          'M62 aborted: paf.paf_family has % orphan proposal_id rows and % orphan proj_cd rows (post-sentinel-cleanup). Reconcile them before applying.',
          v_orphan_proposal, v_orphan_project;
    END IF;

    RAISE NOTICE 'M62 preflight OK: 0 orphan proposal rows, 0 orphan project rows.';
END
$$;

-- ---------------------------------------------------------------------------
-- STEP 3 — Add the FKs (DEC-6: constraint fk_<table>_<target>; column names
--          already match the target PKs identically). RESTRICT: payroll and
--          disbursement lineage depend on PAF families; deleting a parent must
--          never silently erase census history.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'paf.paf_family'::regclass
                      AND conname = 'fk_paf_family_proposal') THEN
        ALTER TABLE paf.paf_family
            ADD CONSTRAINT fk_paf_family_proposal
            FOREIGN KEY (proposal_id)
            REFERENCES acquisition.acq_proposal (proposal_id)
            ON DELETE RESTRICT;
        RAISE NOTICE 'M62: added fk_paf_family_proposal';
    ELSE
        RAISE NOTICE 'M62: fk_paf_family_proposal already present — skipped';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'paf.paf_family'::regclass
                      AND conname = 'fk_paf_family_project') THEN
        ALTER TABLE paf.paf_family
            ADD CONSTRAINT fk_paf_family_project
            FOREIGN KEY (proj_cd)
            REFERENCES master.project (proj_cd)
            ON DELETE RESTRICT;
        RAISE NOTICE 'M62: added fk_paf_family_project';
    ELSE
        RAISE NOTICE 'M62: fk_paf_family_project already present — skipped';
    END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- STEP 4 — Supporting index on proj_cd (proposal_id is already served by the
--          leftmost column of uq_paf_pan_per_proposal; proj_cd had none). FK
--          joins and the M63 seeders scan this column.
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_paf_family_proj_cd
    ON paf.paf_family (proj_cd);

COMMIT;

-- Post-apply verification (run manually):
--   SELECT conname, confrelid::regclass
--     FROM pg_constraint
--    WHERE conrelid = 'paf.paf_family'::regclass
--      AND contype = 'f'
--    ORDER BY conname;
