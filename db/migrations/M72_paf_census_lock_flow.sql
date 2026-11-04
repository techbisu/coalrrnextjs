-- =============================================================================
-- M72 — PAF Census lock flow reconciliation (M6 -> M7 hand-off)
--
-- Review-only script. Run manually, then:
--   npx prisma db pull && npx prisma generate
--
-- Verified against prisma/schema.prisma and prior migrations:
--   * public.process        -> M80_workflow_spine.sql (no updated-at column exists)
--   * paf.paf_family        -> schema.prisma model paf_family
--   * paf.paf_card          -> schema.prisma model paf_card
--                              + M46_paf_phase1_remediation.sql (chk_paf_card_status)
--
-- Context:
--   The per-family PAF census machine previously had no correct flow definition:
--   PafWorkflowService routed to PAF_FIELDSURVEY / PAF_VERIFICATION / PAF_LOCKED,
--   but the flow registered under `PAF_CENSUS` only declared roll-level states
--   (Draft, EnumerationStarted, ..., Locked), so every route failed with NO_EDGE
--   and the failure was silently swallowed.
--
--   The canonical per-family machine is now `PAF_FAMILY_CENSUS` with states
--   PAF_INTAKE -> PAF_FIELDSURVEY -> PAF_VERIFICATION -> PAF_LOCKED.
--   This script migrates any process rows left behind on the old flow code and
--   enforces the single-ACTIVE-card invariant (Contract C9b).
--
-- Safety properties:
--   * Idempotent — every statement is a no-op on the second run.
--   * Populated-data safe — the re-home step cannot violate uq_process_entity_flow
--     and the card cleanup uses a deterministic total ordering before the unique
--     index is created.
--   * No column is written that does not exist: public.process has no updt_ts.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Re-home existing per-family process rows onto the canonical family flow.
--
--    public.process has UNIQUE (entity_type, entity_id, flow_code) — see
--    uq_process_entity_flow in M80_workflow_spine.sql. Blindly rewriting
--    flow_code would violate that constraint whenever a family already has a
--    PAF_FAMILY_CENSUS row (created lazily by PafWorkflowService.ensureProcess).
--    Rows that already have a sibling are therefore left alone; they are inert
--    because every lookup is scoped by flow_code.
--
--    Only paf_family entities are touched; roll-level processes stay on
--    PAF_CENSUS. CHECKABLE_ENTITY_TYPES.PAF_FAMILY === 'paf_family'.
-- -----------------------------------------------------------------------------
UPDATE public.process p
SET flow_code = 'PAF_FAMILY_CENSUS'
WHERE p.flow_code = 'PAF_CENSUS'
  AND p.entity_type = 'paf_family'
  AND NOT EXISTS (
        SELECT 1
        FROM public.process q
        WHERE q.entity_type = p.entity_type
          AND q.entity_id   = p.entity_id
          AND q.flow_code   = 'PAF_FAMILY_CENSUS'
      );

-- -----------------------------------------------------------------------------
-- 2. Normalise legacy state vocabulary.
--    M59 renamed the registration phase to PAF_INTAKE; older rows may still
--    carry PAF_REGISTRATION. Roll-level 'Draft' is also folded in for rows that
--    were re-homed above.
-- -----------------------------------------------------------------------------
UPDATE public.process
SET state = 'PAF_INTAKE'
WHERE flow_code = 'PAF_FAMILY_CENSUS'
  AND state IN ('PAF_REGISTRATION', 'DRAFT', 'Draft');

-- -----------------------------------------------------------------------------
-- 3. Align process state with the authoritative census aggregate.
--    `paf.paf_family.census_state` is the contract M7 reads (C10), so where the
--    two disagree the aggregate wins and the projection is rebuilt from it.
--
--    Mapping matches PAF_FAMILY_STATES in src/core/workflow/flows/paf.flow.ts:
--      INTAKE | AWAITING_CENSUS -> PAF_INTAKE
--      FIELDSURVEY              -> PAF_FIELDSURVEY
--      VERIFIED | VERIFICATION  -> PAF_VERIFICATION
--      LOCKED                   -> PAF_LOCKED
-- -----------------------------------------------------------------------------
UPDATE public.process p
SET state = CASE f.census_state
              WHEN 'INTAKE'          THEN 'PAF_INTAKE'
              WHEN 'AWAITING_CENSUS' THEN 'PAF_INTAKE'
              WHEN 'FIELDSURVEY'     THEN 'PAF_FIELDSURVEY'
              WHEN 'VERIFIED'        THEN 'PAF_VERIFICATION'
              WHEN 'VERIFICATION'    THEN 'PAF_VERIFICATION'
              WHEN 'LOCKED'          THEN 'PAF_LOCKED'
              ELSE p.state
            END
FROM paf.paf_family f
WHERE p.flow_code = 'PAF_FAMILY_CENSUS'
  AND p.entity_type = 'paf_family'
  AND p.entity_id = f.paf_id
  AND f.superseded_by IS NULL
  AND p.state IS DISTINCT FROM CASE f.census_state
              WHEN 'INTAKE'          THEN 'PAF_INTAKE'
              WHEN 'AWAITING_CENSUS' THEN 'PAF_INTAKE'
              WHEN 'FIELDSURVEY'     THEN 'PAF_FIELDSURVEY'
              WHEN 'VERIFIED'        THEN 'PAF_VERIFICATION'
              WHEN 'VERIFICATION'    THEN 'PAF_VERIFICATION'
              WHEN 'LOCKED'          THEN 'PAF_LOCKED'
              ELSE p.state
            END;

-- -----------------------------------------------------------------------------
-- 4. Contract C9b: exactly one ACTIVE, non-superseded card per family.
--
--    Rank every ACTIVE card per family and retire all but the newest. The
--    ordering is a deterministic TOTAL order — issued_ts is nullable, so COALESCE
--    plus the card_id tiebreak guarantees exactly one survivor even when two
--    rows share a timestamp. Without this, CREATE UNIQUE INDEX below could fail
--    on legacy duplicates.
--
--    Retired cards keep the supersession chain intact by pointing
--    superseded_by at the surviving card (self-referencing FK on card_id).
--    paf_card.updt_ts is BIGINT epoch. 'REPLACED' is permitted by
--    chk_paf_card_status (M46).
-- -----------------------------------------------------------------------------
WITH ranked AS (
  SELECT
    card_id,
    FIRST_VALUE(card_id) OVER (
      PARTITION BY paf_id
      ORDER BY COALESCE(issued_ts, 0) DESC,
               COALESCE(entry_ts, 0)  DESC,
               card_id DESC
    ) AS survivor_id,
    ROW_NUMBER() OVER (
      PARTITION BY paf_id
      ORDER BY COALESCE(issued_ts, 0) DESC,
               COALESCE(entry_ts, 0)  DESC,
               card_id DESC
    ) AS rn
  FROM paf.paf_card
  WHERE card_status = 'ACTIVE'
    AND superseded_by IS NULL
)
UPDATE paf.paf_card c
SET card_status   = 'REPLACED',
    superseded_by = r.survivor_id,
    updt_ts       = EXTRACT(EPOCH FROM NOW())::bigint
FROM ranked r
WHERE c.card_id = r.card_id
  AND r.rn > 1;

-- Now the invariant is enforceable at the database level.
CREATE UNIQUE INDEX IF NOT EXISTS uq_paf_card_active_per_family
  ON paf.paf_card (paf_id)
  WHERE card_status = 'ACTIVE' AND superseded_by IS NULL;

-- -----------------------------------------------------------------------------
-- 5. Post-migration verification.
--
-- These are read-only diagnostics; both should return zero rows once the
-- application has finished locking census records. They are intentionally LEFT
-- OUT of the transaction's failure path so the migration still commits — review
-- the output before running `prisma db pull`.
-- -----------------------------------------------------------------------------

-- 5a. Families the application reports as LOCKED (M7's contract) but which have
--     no ACTIVE FULL card (C9b violation). Expect zero rows.
SELECT f.paf_id, f.census_state
FROM paf.paf_family f
WHERE f.census_state = 'LOCKED'
  AND f.superseded_by IS NULL
  AND NOT EXISTS (
        SELECT 1
        FROM paf.paf_card c
        WHERE c.paf_id = f.paf_id
          AND c.card_status = 'ACTIVE'
          AND c.superseded_by IS NULL
      );

-- 5b. Families promoted from a verified Form-I claim that were never enriched.
--     These can never reach LOCKED until the merge/stepper path completes.
SELECT paf_id, census_state, source
FROM paf.paf_family
WHERE census_state = 'AWAITING_CENSUS'
  AND superseded_by IS NULL;

COMMIT;
