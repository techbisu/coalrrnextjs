-- ═══════════════════════════════════════════════════════════════════════════
-- MIGRATION M119: ALIGN FORM_XIV TEMPLATE TO EMPLOYMENT_APP & DEDUP SIGNATURES
-- ═══════════════════════════════════════════════════════════════════════════
-- OBJECTIVE (Phase 20 Plan 20-01):
--   1. Align public.document_template row for template_code = 'FORM_XIV' to
--      MODULE_CODES.EMPLOYMENT_APP ('Form-XIV: 21-Day Statutory Website
--      Publication Synopsis') with storage_path = 'Form-XIV-Template.docx'.
--   2. Deduplicate any stray public.document_template_signature rows for
--      template_code = 'FORM_XIV', normalizing workflow_state strictly to
--      canonical 'HQ_VETTING' (required by DocumentTemplateSignatureRules.test.ts).
--   3. Ensure both canonical HQ signing slots exist once each:
--      - form_xiv.sign.land_officer_hq (display_order = 1, HQ_VETTING)
--      - form_xiv.sign.gm_lre_hq      (display_order = 2, HQ_VETTING)
--
-- EXECUTION PROTOCOL (DEC-1 / AGENTS.md):
--   Data/config migration ONLY (no DDL schema changes).
--   DO NOT auto-execute via `prisma migrate dev`. Review manually & execute
--   directly in PostgreSQL.
--   After manual execution, run:
--     npx prisma db pull && npx prisma generate
--   (if any schema inspection/sync is needed).
--
-- IDEMPOTENCY:
--   Safe to execute repeatedly.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ───────────────────────────────────────────────────────────────────────────
-- 0. PRE-FLIGHT CHECKS
-- ───────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'document_template'
  ) THEN
    RAISE EXCEPTION 'M119 pre-flight failed: public.document_template table does not exist';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'document_template_signature'
  ) THEN
    RAISE EXCEPTION 'M119 pre-flight failed: public.document_template_signature table does not exist';
  END IF;
END $$;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. ALIGN public.document_template FOR FORM_XIV -> EMPLOYMENT_APP
-- ───────────────────────────────────────────────────────────────────────────
INSERT INTO public.document_template (
  id,
  template_code,
  template_name,
  description,
  storage_path,
  config,
  is_active,
  entry_ts,
  updt_ts,
  entry_by
)
VALUES (
  gen_random_uuid()::text,
  'FORM_XIV',
  'Form-XIV: 21-Day Statutory Website Publication Synopsis',
  'Statutory synopsis of employment proposal published on official ECL website for 21-day public objection window.',
  'Form-XIV-Template.docx',
  '{"category":"PUBLICATION","module_code":"EMPLOYMENT_APP","output_format":"PDF","is_statutory":true,"version":"2.0"}'::jsonb,
  true,
  NOW(),
  NOW(),
  'system'
)
ON CONFLICT (template_code) DO UPDATE
SET
  template_name = EXCLUDED.template_name,
  description   = EXCLUDED.description,
  storage_path  = EXCLUDED.storage_path,
  config        = EXCLUDED.config,
  is_active     = true,
  updt_ts       = NOW();

-- ───────────────────────────────────────────────────────────────────────────
-- 2. DEDUPLICATE & NORMALIZE public.document_template_signature FOR FORM_XIV
-- ───────────────────────────────────────────────────────────────────────────
-- Remove duplicate FORM_XIV rows per sig_permission, preferring canonical HQ_VETTING
DELETE FROM public.document_template_signature
WHERE id IN (
  SELECT id
  FROM (
    SELECT
      id,
      ROW_NUMBER() OVER (
        PARTITION BY template_code, sig_permission
        ORDER BY
          CASE WHEN workflow_state = 'HQ_VETTING' THEN 0 ELSE 1 END,
          entry_ts ASC,
          id ASC
      ) AS rn
    FROM public.document_template_signature
    WHERE template_code = 'FORM_XIV'
  ) ranked
  WHERE ranked.rn > 1
);

-- Normalize surviving canonical FORM_XIV rows to HQ_VETTING
UPDATE public.document_template_signature
SET
  workflow_state = 'HQ_VETTING',
  placeholders   = CASE
    WHEN sig_permission = 'form_xiv.sign.land_officer_hq'
      THEN '{"placeholder_key":"HqLandOfficerSignature","label":"Land Officer (L&RE HQ)"}'::jsonb
    WHEN sig_permission = 'form_xiv.sign.gm_lre_hq'
      THEN '{"placeholder_key":"HqGmLreSignature","label":"GM (L&RE HQ)"}'::jsonb
    ELSE placeholders
  END,
  display_order  = CASE
    WHEN sig_permission = 'form_xiv.sign.land_officer_hq' THEN 1
    WHEN sig_permission = 'form_xiv.sign.gm_lre_hq' THEN 2
    ELSE display_order
  END,
  is_required    = true,
  updt_ts        = NOW()
WHERE template_code = 'FORM_XIV'
  AND sig_permission IN ('form_xiv.sign.land_officer_hq', 'form_xiv.sign.gm_lre_hq');

-- Remove any unexpected non-canonical FORM_XIV signature rows outside the 2 HQ slots
DELETE FROM public.document_template_signature
WHERE template_code = 'FORM_XIV'
  AND sig_permission NOT IN ('form_xiv.sign.land_officer_hq', 'form_xiv.sign.gm_lre_hq');

-- Ensure both canonical HQ_VETTING signature rows exist
INSERT INTO public.document_template_signature (
  id,
  template_code,
  sig_permission,
  workflow_state,
  placeholders,
  is_required,
  display_order,
  entry_ts,
  updt_ts,
  entry_by
)
SELECT
  gen_random_uuid()::text,
  'FORM_XIV',
  v.sig_permission,
  'HQ_VETTING',
  v.placeholders::jsonb,
  true,
  v.display_order,
  NOW(),
  NOW(),
  'system'
FROM (
  VALUES
    (
      'form_xiv.sign.land_officer_hq',
      '{"placeholder_key":"HqLandOfficerSignature","label":"Land Officer (L&RE HQ)"}',
      1
    ),
    (
      'form_xiv.sign.gm_lre_hq',
      '{"placeholder_key":"HqGmLreSignature","label":"GM (L&RE HQ)"}',
      2
    )
) AS v(sig_permission, placeholders, display_order)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.document_template_signature s
  WHERE s.template_code = 'FORM_XIV'
    AND s.sig_permission = v.sig_permission
    AND s.workflow_state = 'HQ_VETTING'
);

-- ───────────────────────────────────────────────────────────────────────────
-- 3. POST-CONDITION ASSERTIONS
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
  v_module_code text;
  v_sig_count   integer;
BEGIN
  SELECT config->>'module_code'
    INTO v_module_code
    FROM public.document_template
   WHERE template_code = 'FORM_XIV';

  IF v_module_code IS DISTINCT FROM 'EMPLOYMENT_APP' THEN
    RAISE EXCEPTION 'M119 verification failed: FORM_XIV module_code is %, expected EMPLOYMENT_APP', v_module_code;
  END IF;

  SELECT COUNT(*)
    INTO v_sig_count
    FROM public.document_template_signature
   WHERE template_code = 'FORM_XIV'
     AND workflow_state = 'HQ_VETTING';

  IF v_sig_count <> 2 THEN
    RAISE EXCEPTION 'M119 verification failed: expected 2 HQ_VETTING signature rows for FORM_XIV, found %', v_sig_count;
  END IF;
END $$;

COMMIT;
