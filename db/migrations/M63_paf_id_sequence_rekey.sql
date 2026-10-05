-- ============================================================================
-- M63 (v2): Re-key paf.paf_id_sequence to proj_cd — fixes cross-proposal PAF
--           ID collisions (DEC-8 / BR-27 companion; code: allocatePafId(proj_cd)).
-- ----------------------------------------------------------------------------
-- Defect: PAF IDs are minted as PAF/<PROJ_CD>/<SEQ> (PafId.fromParts), so the
-- uniqueness scope is the PROJECT CODE. But paf.paf_id_sequence was created in
-- M16 keyed by proposal_id: two proposals sharing one proj_cd each start their
-- counter at 1 and mint colliding paf_ids (duplicate-PK on insert).
--
-- Why v2: PostgreSQL views bind to table OIDs, not names. v1's RENAME swap
-- made the M46 view paf.id_sequence silently follow the renamed legacy table,
-- which then blocked DROP TABLE with SQLSTATE 2BP01 (transaction rolled back,
-- DB untouched). v2 drops the dependent view BEFORE the swap, recreates it
-- after, and preflights pg_depend so any unexpected view/matview dependent
-- aborts loudly BEFORE anything is renamed.
--
-- Re-run safety: completed run = no-op NOTICE; partial artifacts or unknown
-- dependents = hard abort. Transactional — any failure rolls back everything.
-- Apply AFTER M62_paf_family_fk_remediation.sql and BEFORE deploying the
-- re-keyed allocatePafId(proj_cd) code (legacy shape then fails loudly with
-- P2022 instead of silently double-minting IDs).
-- ============================================================================

BEGIN;

DO $$
DECLARE
    v_legacy_shape BOOLEAN;
    v_partial      BOOLEAN;
    v_dependents   TEXT;
BEGIN
    -- Guard A: still the M16 proposal-keyed shape? A completed run means the
    -- proposal_id column is gone -> nothing left to do (re-run = no-op).
    SELECT EXISTS (
               SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'paf'
                  AND table_name   = 'paf_id_sequence'
                  AND column_name  = 'proposal_id'
           )
      INTO v_legacy_shape;

    SELECT to_regclass('paf.paf_id_sequence_new')    IS NOT NULL
        OR to_regclass('paf.paf_id_sequence_legacy') IS NOT NULL
      INTO v_partial;

    IF NOT v_legacy_shape THEN
        IF v_partial THEN
            RAISE EXCEPTION 'M63: partial application detected (paf_id_sequence_new/_legacy present) - inspect manually before retry.';
        END IF;
        RAISE NOTICE 'M63: paf.paf_id_sequence already keyed by proj_cd - nothing to do.';
        RETURN;
    END IF;

    IF v_partial THEN
        RAISE EXCEPTION 'M63: partial application detected (swap artifacts alongside legacy shape) - inspect manually before retry.';
    END IF;

    -- Guard B: fail-loud dependents preflight. Only the M46 compatibility view
    -- paf.id_sequence may depend on the table (indexes/toast are excluded —
    -- they are auto-dropped with the table, only views/matviews block DROP).
    SELECT string_agg(c.oid::regclass::text, ', ' ORDER BY c.oid::regclass::text)
      INTO v_dependents
      FROM pg_depend d
      JOIN pg_class c ON c.oid = d.objid
     WHERE d.refobjid = 'paf.paf_id_sequence'::regclass
       AND d.classid  = 'pg_class'::regclass
       AND d.deptype IN ('n', 'a')
       AND c.relkind IN ('v', 'm')
       AND c.oid::regclass::text <> 'paf.id_sequence';

    IF v_dependents IS NOT NULL THEN
        RAISE EXCEPTION 'M63 aborted: unexpected dependent objects on paf.paf_id_sequence: %', v_dependents;
    END IF;

    -- -----------------------------------------------------------------------
    -- PHASE 0 — Retire M16 LEGACY backfill sentinels (same cleanup as M62
    --           STEP 1 — idempotent, harmless if M62 already ran).
    -- -----------------------------------------------------------------------
    DELETE FROM paf.paf_id_sequence
     WHERE proposal_id = '00000000-0000-0000-0000-000000000000'::uuid;

    DELETE FROM paf.paf_family
     WHERE proposal_id = '00000000-0000-0000-0000-000000000000'::uuid
       AND proj_cd = 'LEGACY';

    -- -----------------------------------------------------------------------
    -- PHASE 1 — Drop the M46 compatibility view BEFORE the rename swap (OID
    --           binding trap — see header). Recreated in PHASE 4.
    -- -----------------------------------------------------------------------
    DROP VIEW IF EXISTS paf.id_sequence;

    -- New proj_cd-keyed sequence table (DEC-6 FK name identity:
    -- proj_cd = master.project.proj_cd).
    CREATE TABLE paf.paf_id_sequence_new (
        proj_cd  VARCHAR(30) PRIMARY KEY,
        last_seq INTEGER     NOT NULL DEFAULT 0,
        CONSTRAINT chk_paf_id_sequence_last_seq CHECK (last_seq >= 0),
        CONSTRAINT fk_paf_id_sequence_project
            FOREIGN KEY (proj_cd) REFERENCES master.project (proj_cd)
            ON DELETE RESTRICT
    );

    -- Seed 1: fold legacy per-proposal counters up to project scope.
    INSERT INTO paf.paf_id_sequence_new (proj_cd, last_seq)
    SELECT p.proj_cd, MAX(s.last_seq)
      FROM paf.paf_id_sequence s
      JOIN acquisition.acq_proposal p ON p.proposal_id = s.proposal_id
     GROUP BY p.proj_cd
    ON CONFLICT (proj_cd) DO UPDATE
        SET last_seq = GREATEST(paf.paf_id_sequence_new.last_seq, EXCLUDED.last_seq);

    -- Seed 2: never under-count already-minted IDs (max numeric suffix per project).
    INSERT INTO paf.paf_id_sequence_new (proj_cd, last_seq)
    SELECT f.proj_cd,
           MAX(CASE WHEN split_part(f.paf_id, '/', 3) ~ '^[0-9]+$'
                    THEN split_part(f.paf_id, '/', 3)::INT
                    ELSE 0 END)
      FROM paf.paf_family f
     WHERE f.proj_cd IS NOT NULL
     GROUP BY f.proj_cd
    ON CONFLICT (proj_cd) DO UPDATE
        SET last_seq = GREATEST(paf.paf_id_sequence_new.last_seq, EXCLUDED.last_seq);

    -- -----------------------------------------------------------------------
    -- PHASE 2 — Rename swap. Nothing binds the legacy OID anymore, so the
    --           view cannot follow the rename this time.
    -- -----------------------------------------------------------------------
    ALTER TABLE paf.paf_id_sequence     RENAME TO paf_id_sequence_legacy;
    ALTER TABLE paf.paf_id_sequence_new RENAME TO paf_id_sequence;

    -- -----------------------------------------------------------------------
    -- PHASE 3 — Drop the superseded proposal-keyed table. Deliberately NO
    --           CASCADE: any residual dependent aborts loudly and the whole
    --           transaction rolls back instead of silently dropping objects.
    -- -----------------------------------------------------------------------
    DROP TABLE paf.paf_id_sequence_legacy;

    -- -----------------------------------------------------------------------
    -- PHASE 4 — Rebuild the M46 compatibility view over the new table (M59
    --           dependency-order rule: views after tables).
    -- -----------------------------------------------------------------------
    CREATE VIEW paf.id_sequence AS
    SELECT * FROM paf.paf_id_sequence;

    RAISE NOTICE 'M63 complete: paf.paf_id_sequence re-keyed to proj_cd.';
END
$$;

COMMIT;

-- Post-apply verification (run manually):
--   SELECT * FROM paf.paf_id_sequence ORDER BY proj_cd;
--   SELECT conname FROM pg_constraint
--    WHERE conrelid = 'paf.paf_id_sequence'::regclass;   -- expect PK + CHECK + fk_paf_id_sequence_project
--   SELECT c.oid::regclass FROM pg_depend d
--     JOIN pg_class c ON c.oid = d.objid
--    WHERE d.refobjid = 'paf.paf_id_sequence'::regclass
--      AND d.classid = 'pg_class'::regclass AND c.relkind = 'v';   -- expect exactly paf.id_sequence
--   SELECT count(*) FROM paf.paf_family f
--    WHERE NOT EXISTS (SELECT 1 FROM master.project m WHERE m.proj_cd = f.proj_cd);
