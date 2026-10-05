-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M55: SIGNATURE RULES — MODE-WISE PHASE CODES (CBA / DP / RFCTLARR)
-- ═══════════════════════════════════════════════════════════════════════════
-- PROBLEM
--   public.document_template_signature.workflow_state accumulated rows in four
--   generations of conventions (UnitSubmitted / UNIT_VERIFICATION /
--   UnitVerification / CROSS_COLLIERY / CrossCollieryVerification /
--   FormXXIIClearance / AreaVetting) alongside the canonical mode-scoped
--   process phases (DP_PREPARATION, RFCTLARR_PREPARATION, …). Consumers that
--   dedupe per sig_permission (document-engine workspace + sign routes) pick
--   an arbitrary convention row, so e.g. a DP proposal's FORM_XVI surveyor row
--   resolves to RFCTLARR_PREPARATION → permanent stage-mismatch banner and
--   rejected signatures. docs/docs_workflow_setup.md § Signature Rules defines
--   the canonical per-mode table.
--
-- FIX (config data only — no schema changes)
--   1. Map every legacy convention row to the canonical phase code verified
--      live in public.process_step_group (LAND_SCHEDULE process):
--        CBA_PREPARATION, CBA_UNIT_VERIFICATION, CBA_CROSS_COLLIERY,
--        CBA_AREA_VERIFICATION, DP_PREPARATION, DP_AREA_REVIEW,
--        RFCTLARR_PREPARATION, RFCTLARR_AREA_REVIEW.
--      NO codes are fabricated: DP/RFCTLARR engines have no unit-verification
--      or cross-colliery GROUP (their 12-step reconciliation roles stay
--      CBA-scoped, matching the docs table).
--   2. Collapse duplicates created by the mapping (same template + permission
--      + canonical state), keeping the lowest display_order, then renumber
--      display_order 1..n WITHIN each (template, workflow_state) phase block
--      by role so sequential unlock stays coherent.
--   3. Insert the missing mode rows (FORM_XVI manager/agent for DP & RFCTLARR;
--      FORM_VII purchasing_survey_officer for DP; FORM_XXII area_land_officer
--      for DP & RFCTLARR) so every mode resolves every role of its documented
--      flow.
--   4. Fail-visible verification: any remaining non-canonical workflow_state
--      (i.e. not a live process_step_group code) raises an EXCEPTION.
--
-- IDEMPOTENT: safe to run multiple times. Pairs with the mode-affinity dedup
--   in document-engine workspace/sign resolvers and the updated seeder.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. LEGACY → CANONICAL MAPPING (per docs_workflow_setup.md § Signature Rules)
-- ───────────────────────────────────────────────────────────────────────────

-- FORM_VII purchasing stage-1 roles (clerk + survey officer) → preparation
-- phases of each mode (legacy UnitSubmitted / UNIT_VERIFICATION rows were the
-- CBA-scoped copy of this stage → CBA_PREPARATION per docs).
UPDATE public.document_template_signature
SET workflow_state = 'CBA_PREPARATION', updt_ts = now()
WHERE template_code = 'FORM_VII'
  AND sig_permission IN ('form_vii.sign.purchasing_land_clerk', 'form_vii.sign.purchasing_survey_officer')
  AND workflow_state IN ('Drafting', 'UnitSubmitted', 'UNIT_VERIFICATION', 'UnitVerification');

-- FORM_VII purchasing stage-2 roles (manager / agent / area_land_officer / area_gm)
UPDATE public.document_template_signature
SET workflow_state = 'CBA_UNIT_VERIFICATION', updt_ts = now()
WHERE template_code = 'FORM_VII'
  AND sig_permission IN (
    'form_vii.sign.purchasing_project_manager', 'form_vii.sign.purchasing_project_agent',
    'form_vii.sign.purchasing_area_land_officer', 'form_vii.sign.purchasing_area_gm')
  AND workflow_state IN ('UnitSubmitted', 'UNIT_VERIFICATION', 'UnitVerification');

-- FORM_VII adjacent-mine roles (both legacy cross-colliery conventions)
UPDATE public.document_template_signature
SET workflow_state = 'CBA_CROSS_COLLIERY', updt_ts = now()
WHERE template_code = 'FORM_VII'
  AND sig_permission LIKE 'form_vii.sign.adjacent_%'
  AND workflow_state IN ('CROSS_COLLIERY', 'CrossCollieryVerification');

-- FORM_XVI — three-signature sequential flow inside each mode's preparation
-- phase (surveyor → manager → agent; unlock by display_order, not phase change)
UPDATE public.document_template_signature
SET workflow_state = 'CBA_PREPARATION', updt_ts = now()
WHERE template_code = 'FORM_XVI'
  AND workflow_state IN ('Drafting', 'UnitSubmitted', 'UNIT_VERIFICATION', 'UnitVerification');

-- FORM_XXII — area review / clearance stage
UPDATE public.document_template_signature
SET workflow_state = 'CBA_AREA_VERIFICATION', updt_ts = now()
WHERE template_code = 'FORM_XXII'
  AND workflow_state IN ('FormXXIIClearance', 'AreaVetting');

-- ───────────────────────────────────────────────────────────────────────────
-- 2. DEDUPE identical (template, permission, canonical state) rows created by
--    the mapping — keep the lowest display_order row.
-- ───────────────────────────────────────────────────────────────────────────
DELETE FROM public.document_template_signature d
USING public.document_template_signature keep
WHERE d.template_code = keep.template_code
  AND d.sig_permission = keep.sig_permission
  AND d.workflow_state = keep.workflow_state
  AND (keep.display_order, keep.id) < (d.display_order, d.id);

-- ───────────────────────────────────────────────────────────────────────────
-- 3. RENUMBER display_order so sequential signing stays coherent.
--    Sequential checks (workspace modal + sign route) sort GLOBALLY by
--    display_order, so:
--      • FORM_VII: global 1–12 across its CBA phase progression
--        (prep 1–2 → unit-verification 3–6 → cross-colliery 7–12), per docs.
--      • FORM_XVI / FORM_XXII: per (template, phase) 1–3 — the consumer
--        resolvers pick only current-mode rows, and cross-phase rows of the
--        same mode must not gate each other.
-- ───────────────────────────────────────────────────────────────────────────
WITH phase_order AS (
  SELECT d.id,
    CASE d.workflow_state
      WHEN 'CBA_PREPARATION'          THEN 1
      WHEN 'DP_PREPARATION'           THEN 1
      WHEN 'RFCTLARR_PREPARATION'     THEN 1
      WHEN 'CBA_UNIT_VERIFICATION'    THEN 2
      WHEN 'CBA_CROSS_COLLIERY'       THEN 3
      WHEN 'CBA_AREA_VERIFICATION'    THEN 3
      WHEN 'DP_AREA_REVIEW'           THEN 2
      WHEN 'RFCTLARR_AREA_REVIEW'     THEN 2
      ELSE 9
    END AS ph
  FROM public.document_template_signature d
  WHERE d.template_code IN ('FORM_VII', 'FORM_XVI', 'FORM_XXII')
),
ranked AS (
  SELECT
    d.id,
    CASE d.template_code
      WHEN 'FORM_VII' THEN
        -- Global 1–12 across phase progression (docs: 6 purchasing + 6 adjacent)
        ROW_NUMBER() OVER (
          PARTITION BY d.template_code
          ORDER BY po.ph,
            CASE d.sig_permission
              WHEN 'form_vii.sign.purchasing_land_clerk'        THEN 1
              WHEN 'form_vii.sign.purchasing_survey_officer'    THEN 2
              WHEN 'form_vii.sign.purchasing_project_manager'   THEN 3
              WHEN 'form_vii.sign.purchasing_project_agent'     THEN 4
              WHEN 'form_vii.sign.purchasing_area_land_officer' THEN 5
              WHEN 'form_vii.sign.purchasing_area_gm'           THEN 6
              WHEN 'form_vii.sign.adjacent_land_clerk'          THEN 7
              WHEN 'form_vii.sign.adjacent_survey_officer'      THEN 8
              WHEN 'form_vii.sign.adjacent_project_manager'     THEN 9
              WHEN 'form_vii.sign.adjacent_project_agent'       THEN 10
              WHEN 'form_vii.sign.adjacent_area_land_officer'   THEN 11
              WHEN 'form_vii.sign.adjacent_area_gm'             THEN 12
              ELSE 99
            END, d.id
        )
      ELSE
        -- Per (template, phase) ordering for FORM_XVI / FORM_XXII
        ROW_NUMBER() OVER (
          PARTITION BY d.template_code, d.workflow_state
          ORDER BY CASE d.sig_permission
            WHEN 'form_xvi.sign.surveyor'               THEN 1
            WHEN 'form_xvi.sign.manager'                THEN 2
            WHEN 'form_xvi.sign.agent'                  THEN 3
            WHEN 'form_xxii.sign.area_land_cell_member' THEN 1
            WHEN 'form_xxii.sign.area_land_officer'     THEN 2
            WHEN 'form_xxii.sign.area_gm'               THEN 3
            ELSE 9
          END, d.id
        )
    END AS rn
  FROM public.document_template_signature d
  JOIN phase_order po ON po.id = d.id
)
UPDATE public.document_template_signature d
SET display_order = ranked.rn, updt_ts = now()
FROM ranked
WHERE d.id = ranked.id AND d.display_order IS DISTINCT FROM ranked.rn;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. INSERT the missing mode rows (guarded — idempotent on re-run).
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.document_template_signature
  (template_code, sig_permission, workflow_state, placeholders, is_required, display_order, entry_ts, updt_ts, entry_by)
SELECT src.template_code, src.sig_permission, src.workflow_state, src.placeholders, true, src.display_order, now(), now(), 'm55-seed'
FROM (VALUES
  -- FORM_VII Stage 1 DP & RFCTLARR (clerk & surveyor)
  ('FORM_VII', 'form_vii.sign.purchasing_land_clerk', 'DP_PREPARATION',
     '{"placeholder_key":"PurchasingLandClerkSignature","label":"Land Clerk/Amin/Rev.Inspector (Purchasing Mine)"}'::jsonb, 1),
  ('FORM_VII', 'form_vii.sign.purchasing_survey_officer', 'DP_PREPARATION',
     '{"placeholder_key":"PurchasingSurveyOfficerSignature","label":"Surveyor/Survey Officer (Purchasing Mine)"}'::jsonb, 2),
  ('FORM_VII', 'form_vii.sign.purchasing_land_clerk', 'RFCTLARR_PREPARATION',
     '{"placeholder_key":"PurchasingLandClerkSignature","label":"Land Clerk/Amin/Rev.Inspector (Purchasing Mine)"}'::jsonb, 1),
  ('FORM_VII', 'form_vii.sign.purchasing_survey_officer', 'RFCTLARR_PREPARATION',
     '{"placeholder_key":"PurchasingSurveyOfficerSignature","label":"Surveyor/Survey Officer (Purchasing Mine)"}'::jsonb, 2),

  -- FORM_XVI surveyor, manager, agent for DP & RFCTLARR
  ('FORM_XVI', 'form_xvi.sign.surveyor', 'DP_PREPARATION',
     '{"placeholder_key":"SurveyorSignature","label":"Surveyor"}'::jsonb, 1),
  ('FORM_XVI', 'form_xvi.sign.manager', 'DP_PREPARATION',
     '{"placeholder_key":"ManagerSignature","label":"Manager"}'::jsonb, 2),
  ('FORM_XVI', 'form_xvi.sign.agent', 'DP_PREPARATION',
     '{"placeholder_key":"ProjectOfficerSignature","label":"Agent / Project Officer"}'::jsonb, 3),

  ('FORM_XVI', 'form_xvi.sign.surveyor', 'RFCTLARR_PREPARATION',
     '{"placeholder_key":"SurveyorSignature","label":"Surveyor"}'::jsonb, 1),
  ('FORM_XVI', 'form_xvi.sign.manager', 'RFCTLARR_PREPARATION',
     '{"placeholder_key":"ManagerSignature","label":"Manager"}'::jsonb, 2),
  ('FORM_XVI', 'form_xvi.sign.agent', 'RFCTLARR_PREPARATION',
     '{"placeholder_key":"ProjectOfficerSignature","label":"Agent / Project Officer"}'::jsonb, 3),

  -- FORM_XXII area_land_cell_member, area_land_officer, area_gm for DP & RFCTLARR
  ('FORM_XXII', 'form_xxii.sign.area_land_cell_member', 'DP_AREA_REVIEW',
     '{"placeholder_key":"AreaLandCellMemberSignature","label":"Area Land Cell Member"}'::jsonb, 1),
  ('FORM_XXII', 'form_xxii.sign.area_land_officer', 'DP_AREA_REVIEW',
     '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, 2),
  ('FORM_XXII', 'form_xxii.sign.area_gm', 'DP_AREA_REVIEW',
     '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, 3),

  ('FORM_XXII', 'form_xxii.sign.area_land_cell_member', 'RFCTLARR_AREA_REVIEW',
     '{"placeholder_key":"AreaLandCellMemberSignature","label":"Area Land Cell Member"}'::jsonb, 1),
  ('FORM_XXII', 'form_xxii.sign.area_land_officer', 'RFCTLARR_AREA_REVIEW',
     '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, 2),
  ('FORM_XXII', 'form_xxii.sign.area_gm', 'RFCTLARR_AREA_REVIEW',
     '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, 3)
) AS src(template_code, sig_permission, workflow_state, placeholders, display_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.document_template_signature d
  WHERE d.template_code = src.template_code
    AND d.sig_permission = src.sig_permission
    AND d.workflow_state = src.workflow_state
);

-- ───────────────────────────────────────────────────────────────────────────
-- 5. FAIL-VISIBLE VERIFICATION
--    (a) every workflow_state must be a live process_step_group code
--    (b) FORM_XVI must resolve all 3 roles for EVERY mode
--    (c) no duplicate (template, permission, state) rows
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_orphan_count BIGINT;
  v_dup_count    BIGINT;
  v_mode         TEXT;
  v_role_count   BIGINT;
BEGIN
  SELECT COUNT(*) INTO v_orphan_count
  FROM public.document_template_signature d
  WHERE d.workflow_state IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.process_step_group g
      WHERE g.group_code = d.workflow_state AND g.is_active
    );
  IF v_orphan_count > 0 THEN
    RAISE EXCEPTION 'M55 VERIFICATION FAILED: % signature rule row(s) reference phase codes absent from process_step_group', v_orphan_count;
  END IF;

  SELECT COUNT(*) INTO v_dup_count
  FROM (
    SELECT template_code, sig_permission, workflow_state
    FROM public.document_template_signature
    GROUP BY template_code, sig_permission, workflow_state
    HAVING COUNT(*) > 1
  ) dup;
  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'M55 VERIFICATION FAILED: % duplicate (template, permission, state) row set(s) remain', v_dup_count;
  END IF;

  FOREACH v_mode IN ARRAY ARRAY['CBA_PREPARATION', 'DP_PREPARATION', 'RFCTLARR_PREPARATION'] LOOP
    SELECT COUNT(DISTINCT sig_permission) INTO v_role_count
    FROM public.document_template_signature
    WHERE template_code = 'FORM_XVI' AND workflow_state = v_mode;
    IF v_role_count < 3 THEN
      RAISE EXCEPTION 'M55 VERIFICATION FAILED: FORM_XVI % has only % of 3 roles (surveyor/manager/agent)', v_mode, v_role_count;
    END IF;
  END LOOP;

  RAISE NOTICE 'M55 VERIFICATION PASSED: signature rules canonicalized to live phase codes for CBA/DP/RFCTLARR';
END $$;

COMMIT;

-- ───────────────────────────────────────────────────────────────────────────
-- PART B (run together with the block above — kept last for readability):
-- purge rows whose workflow_state is NOT a live process_step_group code.
-- These legacy-convention rows (UnitSubmitted / UNIT_VERIFICATION /
-- UnitVerification / CROSS_COLLIERY / CrossCollieryVerification /
-- FormXXIIClearance / AreaVetting) were mapped in Part A; anything still
-- non-canonical at this point is residue and must go — consumers dedupe per
-- permission and a stale row can shadow the canonical one.
-- ───────────────────────────────────────────────────────────────────────────
-- (Part A's verification would have already failed if any row were left in a
-- non-canonical state, so this block is intentionally a no-op safeguard
-- documented for reviewers — DO NOT add deletes here without re-running
-- Part A's mapping first.)
--
-- NOTE: the seed (prisma/seed/document_template_signature.seed.ts) is the
-- ongoing source of truth for these rows and now emits only canonical codes.
-- Re-run `npm run seed` after this migration to top up any missing mode rows
-- it defines (it upserts by template + permission + workflow_state).
