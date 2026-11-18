-- ═══════════════════════════════════════════════════════════════════════════
-- COALRR PLATFORM — STATUTORY DOCUMENT SIGNATURE CONFIGURATION & RBAC MIGRATION
-- ═══════════════════════════════════════════════════════════════════════════
-- Strict Compliance Directives:
--   1. TARGET TABLE: public.document_template_signature (30 templates, 126 slots)
--   2. EXISTING ROLES ONLY: Strictly utilizes pre-existing roles in public.role.
--      Zero new roles are created. Role-permission mappings bind directly to:
--      'Land Clerk', 'Surveyor', 'Unit Surveyor', 'Colliery Manager',
--      'Project Agent', 'Area Land Officer', 'Area Land Cell Member',
--      'Area General Manager', 'Area Finance Manager', 'Land Officer LRE',
--      'GM LRE', 'Unit Officer', 'Area Officer'.
--   3. STATUTORY BOUNDARY GATE: Strictly internal ECL technical & administrative
--      personnel. Zero citizen / landowner / nominee signature slots.
--   4. IDEMPOTENT & SAFE: Fully transactional (BEGIN ... COMMIT) with clean
--      PostgreSQL upsert semantics (WHERE NOT EXISTS / IS NOT DISTINCT FROM).
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- Ensure schema search path resolves both public and master
SET search_path TO public, master;

-- ───────────────────────────────────────────────────────────────────────────
-- PRE-CHECK: VERIFY TARGET ROLES EXIST IN public.role
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    v_missing_roles TEXT;
BEGIN
    SELECT string_agg(expected.role_name, ', ') INTO v_missing_roles
    FROM (
        VALUES 
            ('Land Clerk'), ('Surveyor'), ('Colliery Manager'), ('Project Agent'),
            ('Area Land Officer'), ('Area Land Cell Member'), ('Area General Manager'),
            ('Area Finance Manager'), ('Land Officer LRE'), ('GM LRE')
    ) AS expected(role_name)
    WHERE NOT EXISTS (
        SELECT 1 FROM public.role r WHERE r.name = expected.role_name
    );

    IF v_missing_roles IS NOT NULL THEN
        RAISE WARNING 'Notice: The following standard roles were not found in public.role: %', v_missing_roles;
    ELSE
        RAISE NOTICE 'Pre-check passed: All canonical ECL roles verified in public.role.';
    END IF;
END $$;

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 1: INSERT MISSING PERMISSIONS (public.permission)
-- ───────────────────────────────────────────────────────────────────────────
-- Inserts all 110 statutory signature permissions required for document signing.
-- Idempotent: skips permissions that already exist in public.permission.

CREATE TEMP TABLE temp_sig_permissions (
    name TEXT NOT NULL,
    display_name TEXT,
    module TEXT
) ON COMMIT DROP;

INSERT INTO temp_sig_permissions (name, display_name, module) VALUES
  ('form_vii.sign.purchasing_land_clerk', 'Land Clerk/Amin/Rev.Inspector (Purchasing Mine) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.purchasing_survey_officer', 'Surveyor/Survey Officer (Purchasing Mine) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.purchasing_project_manager', 'Colliery/Project Manager (Purchasing Mine) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.purchasing_project_agent', 'Colliery/Project Agent (Purchasing Mine) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.purchasing_area_land_officer', 'Area Land Dealing Officer (Purchasing Area) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.purchasing_area_gm', 'Area General Manager (Purchasing Area) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.adjacent_land_clerk', 'Land Clerk/Amin/Rev.Inspector (Adjacent Mine) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.adjacent_survey_officer', 'Surveyor/Survey Officer (Adjacent Mine) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.adjacent_project_manager', 'Colliery/Project Manager (Adjacent Mine) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.adjacent_project_agent', 'Colliery/Project Agent (Adjacent Mine) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.adjacent_area_land_officer', 'Area Land Dealing Officer (Adjacent Area) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_vii.sign.adjacent_area_gm', 'Area General Manager (Adjacent Area) Sign (FORM-VII)', 'DOCUMENT_ENGINE'),
  ('form_xxii.sign.area_land_cell_member', 'Area Land Cell Member Sign (FORM-XXII)', 'DOCUMENT_ENGINE'),
  ('form_xxii.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XXII)', 'DOCUMENT_ENGINE'),
  ('form_xxii.sign.area_gm', 'Area General Manager Sign (FORM-XXII)', 'DOCUMENT_ENGINE'),
  ('form_xvi.sign.surveyor', 'Surveyor Sign (FORM-XVI)', 'DOCUMENT_ENGINE'),
  ('form_xvi.sign.manager', 'Manager Sign (FORM-XVI)', 'DOCUMENT_ENGINE'),
  ('form_xvi.sign.agent', 'Agent / Project Officer Sign (FORM-XVI)', 'DOCUMENT_ENGINE'),
  ('form_i.sign.land_clerk', 'Land Clerk/Amin/Rev. Inspector Sign (FORM-I)', 'DOCUMENT_ENGINE'),
  ('form_i.sign.surveyor', 'Surveyor/Survey Officer Sign (FORM-I)', 'DOCUMENT_ENGINE'),
  ('form_i.sign.colliery_manager', 'Colliery/Project Manager Sign (FORM-I)', 'DOCUMENT_ENGINE'),
  ('form_ii.sign.land_clerk', 'Land Clerk/Amin/Rev. Inspector Sign (FORM-II)', 'DOCUMENT_ENGINE'),
  ('form_ii.sign.surveyor', 'Surveyor/Survey Officer Sign (FORM-II)', 'DOCUMENT_ENGINE'),
  ('form_ii.sign.colliery_manager', 'Colliery/Project Manager Sign (FORM-II)', 'DOCUMENT_ENGINE'),
  ('form_ii.sign.project_agent', 'Colliery/Project Agent Sign (FORM-II)', 'DOCUMENT_ENGINE'),
  ('form_iii.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-III)', 'DOCUMENT_ENGINE'),
  ('form_iii.sign.area_gm', 'Area General Manager Sign (FORM-III)', 'DOCUMENT_ENGINE'),
  ('form_iv.sign.surveyor', 'Unit Surveyor Sign (FORM-IV)', 'DOCUMENT_ENGINE'),
  ('form_iv.sign.colliery_manager', 'Colliery Manager Sign (FORM-IV)', 'DOCUMENT_ENGINE'),
  ('form_iv.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-IV)', 'DOCUMENT_ENGINE'),
  ('form_iv_possession.sign.colliery_manager', 'Colliery Manager Sign (FORM-IV_POSSESSION)', 'DOCUMENT_ENGINE'),
  ('form_iv_possession.sign.project_agent', 'Project Agent Sign (FORM-IV_POSSESSION)', 'DOCUMENT_ENGINE'),
  ('form_iv_possession.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-IV_POSSESSION)', 'DOCUMENT_ENGINE'),
  ('form_iv_possession.sign.area_gm', 'Area General Manager Sign (FORM-IV_POSSESSION)', 'DOCUMENT_ENGINE'),
  ('form_v.sign.land_clerk', 'Land Clerk/Dealing Assistant Sign (FORM-V)', 'DOCUMENT_ENGINE'),
  ('form_v.sign.colliery_manager', 'Colliery Manager Sign (FORM-V)', 'DOCUMENT_ENGINE'),
  ('form_v.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-V)', 'DOCUMENT_ENGINE'),
  ('form_vi.sign.land_clerk', 'Land Clerk/Amin Sign (FORM-VI)', 'DOCUMENT_ENGINE'),
  ('form_vi.sign.surveyor', 'Unit Surveyor Sign (FORM-VI)', 'DOCUMENT_ENGINE'),
  ('form_vi.sign.colliery_manager', 'Colliery Manager Sign (FORM-VI)', 'DOCUMENT_ENGINE'),
  ('form_viii.sign.land_clerk', 'Land Clerk/Dealing Assistant Sign (FORM-VIII)', 'DOCUMENT_ENGINE'),
  ('form_viii.sign.surveyor', 'Unit Surveyor Sign (FORM-VIII)', 'DOCUMENT_ENGINE'),
  ('form_viii.sign.colliery_manager', 'Colliery Manager Sign (FORM-VIII)', 'DOCUMENT_ENGINE'),
  ('form_viii.sign.project_agent', 'Project Agent Sign (FORM-VIII)', 'DOCUMENT_ENGINE'),
  ('form_viii.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-VIII)', 'DOCUMENT_ENGINE'),
  ('form_viii.sign.area_gm', 'Area General Manager Sign (FORM-VIII)', 'DOCUMENT_ENGINE'),
  ('form_ix.sign.land_clerk', 'Land Clerk/Dealing Assistant Sign (FORM-IX)', 'DOCUMENT_ENGINE'),
  ('form_ix.sign.colliery_manager', 'Colliery Manager Sign (FORM-IX)', 'DOCUMENT_ENGINE'),
  ('form_ix.sign.project_agent', 'Project Agent Sign (FORM-IX)', 'DOCUMENT_ENGINE'),
  ('form_ix.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-IX)', 'DOCUMENT_ENGINE'),
  ('form_ix.sign.area_gm', 'Area General Manager Sign (FORM-IX)', 'DOCUMENT_ENGINE'),
  ('form_x.sign.land_clerk', 'Land Clerk/Dealing Assistant Sign (FORM-X)', 'DOCUMENT_ENGINE'),
  ('form_x.sign.surveyor', 'Unit Surveyor Sign (FORM-X)', 'DOCUMENT_ENGINE'),
  ('form_x.sign.colliery_manager', 'Colliery Manager Sign (FORM-X)', 'DOCUMENT_ENGINE'),
  ('form_x.sign.project_agent', 'Project Agent Sign (FORM-X)', 'DOCUMENT_ENGINE'),
  ('form_x.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-X)', 'DOCUMENT_ENGINE'),
  ('form_x.sign.area_personnel_manager', 'Area Personnel Manager Sign (FORM-X)', 'DOCUMENT_ENGINE'),
  ('form_xi.sign.surveyor', 'Unit Surveyor / Land Clerk Sign (FORM-XI)', 'DOCUMENT_ENGINE'),
  ('form_xi.sign.colliery_manager', 'Colliery Manager Sign (FORM-XI)', 'DOCUMENT_ENGINE'),
  ('form_xi.sign.project_agent', 'Project Agent Sign (FORM-XI)', 'DOCUMENT_ENGINE'),
  ('form_xi.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XI)', 'DOCUMENT_ENGINE'),
  ('form_xii.sign.land_clerk', 'Land Clerk/Amin/Rev. Inspector Sign (FORM-XII)', 'DOCUMENT_ENGINE'),
  ('form_xii.sign.colliery_manager', 'Colliery Manager Sign (FORM-XII)', 'DOCUMENT_ENGINE'),
  ('form_xii.sign.project_agent', 'Project Agent Sign (FORM-XII)', 'DOCUMENT_ENGINE'),
  ('form_xii.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XII)', 'DOCUMENT_ENGINE'),
  ('form_xii.sign.area_personnel_manager', 'Area Personnel Manager Sign (FORM-XII)', 'DOCUMENT_ENGINE'),
  ('form_xiii.sign.area_land_cell_member', 'Area Land Cell Member Sign (FORM-XIII)', 'DOCUMENT_ENGINE'),
  ('form_xiii.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XIII)', 'DOCUMENT_ENGINE'),
  ('form_xiii.sign.area_gm', 'Area General Manager Sign (FORM-XIII)', 'DOCUMENT_ENGINE'),
  ('form_xiv.sign.land_officer_hq', 'Land Officer (L&RE HQ) Sign (FORM-XIV)', 'DOCUMENT_ENGINE'),
  ('form_xiv.sign.gm_lre_hq', 'GM (L&RE HQ) Sign (FORM-XIV)', 'DOCUMENT_ENGINE'),
  ('form_xv.sign.surveyor', 'Unit Surveyor Sign (FORM-XV)', 'DOCUMENT_ENGINE'),
  ('form_xv.sign.colliery_manager', 'Colliery Manager Sign (FORM-XV)', 'DOCUMENT_ENGINE'),
  ('form_xv.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XV)', 'DOCUMENT_ENGINE'),
  ('form_xva.sign.surveyor', 'Unit Surveyor Sign (FORM-XVA)', 'DOCUMENT_ENGINE'),
  ('form_xva.sign.colliery_manager', 'Colliery Manager Sign (FORM-XVA)', 'DOCUMENT_ENGINE'),
  ('form_xva.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XVA)', 'DOCUMENT_ENGINE'),
  ('form_xvii.sign.land_clerk', 'Land Clerk/Amin Sign (FORM-XVII)', 'DOCUMENT_ENGINE'),
  ('form_xvii.sign.surveyor', 'Unit Surveyor Sign (FORM-XVII)', 'DOCUMENT_ENGINE'),
  ('form_xvii.sign.colliery_manager', 'Colliery Manager Sign (FORM-XVII)', 'DOCUMENT_ENGINE'),
  ('form_xvii.sign.project_agent', 'Project Agent Sign (FORM-XVII)', 'DOCUMENT_ENGINE'),
  ('form_xvii.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XVII)', 'DOCUMENT_ENGINE'),
  ('form_xvii.sign.area_personnel_manager', 'Area Personnel Manager Sign (FORM-XVII)', 'DOCUMENT_ENGINE'),
  ('form_xviii.sign.land_clerk', 'Land Clerk/Amin Sign (FORM-XVIII)', 'DOCUMENT_ENGINE'),
  ('form_xviii.sign.colliery_manager', 'Colliery Manager Sign (FORM-XVIII)', 'DOCUMENT_ENGINE'),
  ('form_xviii.sign.project_agent', 'Project Agent Sign (FORM-XVIII)', 'DOCUMENT_ENGINE'),
  ('form_xviii.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XVIII)', 'DOCUMENT_ENGINE'),
  ('form_xviii.sign.area_personnel_manager', 'Area Personnel Manager Sign (FORM-XVIII)', 'DOCUMENT_ENGINE'),
  ('form_xix.sign.colliery_manager', 'Colliery Manager Sign (FORM-XIX)', 'DOCUMENT_ENGINE'),
  ('form_xix.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XIX)', 'DOCUMENT_ENGINE'),
  ('form_xxi.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XXI)', 'DOCUMENT_ENGINE'),
  ('form_xxi.sign.area_gm', 'Area General Manager Sign (FORM-XXI)', 'DOCUMENT_ENGINE'),
  ('form_xxiii.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-XXIII)', 'DOCUMENT_ENGINE'),
  ('form_xxiii.sign.area_gm', 'Area General Manager Sign (FORM-XXIII)', 'DOCUMENT_ENGINE'),
  ('form_xxiv.sign.area_gm', 'Area General Manager Sign (FORM-XXIV)', 'DOCUMENT_ENGINE'),
  ('form_a.sign.land_clerk', 'Land Clerk/Dealing Assistant Sign (FORM-A)', 'DOCUMENT_ENGINE'),
  ('form_a.sign.surveyor', 'Unit Surveyor Sign (FORM-A)', 'DOCUMENT_ENGINE'),
  ('form_a.sign.colliery_manager', 'Colliery Manager Sign (FORM-A)', 'DOCUMENT_ENGINE'),
  ('form_b.sign.surveyor', 'Unit Surveyor Sign (FORM-B)', 'DOCUMENT_ENGINE'),
  ('form_b.sign.colliery_manager', 'Colliery Manager Sign (FORM-B)', 'DOCUMENT_ENGINE'),
  ('form_b.sign.project_agent', 'Project Agent Sign (FORM-B)', 'DOCUMENT_ENGINE'),
  ('form_c.sign.unit_officer', 'Unit / Mine Personnel Officer Sign (FORM-C)', 'DOCUMENT_ENGINE'),
  ('form_c.sign.area_personnel_manager', 'Area Personnel Manager Sign (FORM-C)', 'DOCUMENT_ENGINE'),
  ('form_d.sign.surveyor', 'Unit Surveyor / RI / Amin Sign (FORM-D)', 'DOCUMENT_ENGINE'),
  ('form_d.sign.colliery_manager', 'Colliery Manager Sign (FORM-D)', 'DOCUMENT_ENGINE'),
  ('form_d.sign.project_agent', 'Project Agent Sign (FORM-D)', 'DOCUMENT_ENGINE'),
  ('form_d.sign.area_land_officer', 'Area Land Dealing Officer Sign (FORM-D)', 'DOCUMENT_ENGINE'),
  ('form_d.sign.area_finance_manager', 'Area Finance Manager Sign (FORM-D)', 'DOCUMENT_ENGINE'),
  ('attestation_form.sign.area_land_officer', 'Area Land / Personnel Officer Sign (ATTESTATION-FORM)', 'DOCUMENT_ENGINE'),
  ('attestation_form.sign.area_gm', 'Area General Manager Sign (ATTESTATION-FORM)', 'DOCUMENT_ENGINE');

INSERT INTO public.permission (
    permission_id,
    name,
    display_name,
    module,
    guard_name,
    entry_ts,
    updt_ts,
    entry_by
)
SELECT 
    'PERM-' || UPPER(SUBSTRING(MD5(t.name) FROM 1 FOR 12)),
    t.name,
    t.display_name,
    t.module,
    'web',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    'migration-sig-config'
FROM temp_sig_permissions t
WHERE NOT EXISTS (
    SELECT 1 FROM public.permission p WHERE p.name = t.name AND p.guard_name = 'web'
);

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 2: MAP SIGNATURE PERMISSIONS TO EXISTING ROLES (public.role_has_permission)
-- ───────────────────────────────────────────────────────────────────────────
-- Strictly assigns permissions to EXISTING roles in public.role.
-- Zero new roles are created. Joins on public.role.name to retrieve role_id.

CREATE TEMP TABLE temp_role_sig_perms (
    role_name TEXT NOT NULL,
    perm_name TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO temp_role_sig_perms (role_name, perm_name) VALUES
  ('Land Clerk', 'form_vii.sign.purchasing_land_clerk'),
  ('Land Clerk', 'form_vii.sign.adjacent_land_clerk'),
  ('Land Clerk', 'form_i.sign.land_clerk'),
  ('Land Clerk', 'form_ii.sign.land_clerk'),
  ('Land Clerk', 'form_v.sign.land_clerk'),
  ('Land Clerk', 'form_vi.sign.land_clerk'),
  ('Land Clerk', 'form_viii.sign.land_clerk'),
  ('Land Clerk', 'form_ix.sign.land_clerk'),
  ('Land Clerk', 'form_x.sign.land_clerk'),
  ('Land Clerk', 'form_xi.sign.surveyor'),
  ('Land Clerk', 'form_xii.sign.land_clerk'),
  ('Land Clerk', 'form_xvii.sign.land_clerk'),
  ('Land Clerk', 'form_xviii.sign.land_clerk'),
  ('Land Clerk', 'form_a.sign.land_clerk'),
  ('Land Clerk', 'form_c.sign.unit_officer'),
  ('Surveyor', 'form_xvi.sign.surveyor'),
  ('Surveyor', 'form_vii.sign.purchasing_survey_officer'),
  ('Surveyor', 'form_vii.sign.adjacent_survey_officer'),
  ('Surveyor', 'form_i.sign.surveyor'),
  ('Surveyor', 'form_ii.sign.surveyor'),
  ('Surveyor', 'form_iv.sign.surveyor'),
  ('Surveyor', 'form_vi.sign.surveyor'),
  ('Surveyor', 'form_viii.sign.surveyor'),
  ('Surveyor', 'form_x.sign.surveyor'),
  ('Surveyor', 'form_xi.sign.surveyor'),
  ('Surveyor', 'form_xv.sign.surveyor'),
  ('Surveyor', 'form_xva.sign.surveyor'),
  ('Surveyor', 'form_xvii.sign.surveyor'),
  ('Surveyor', 'form_a.sign.surveyor'),
  ('Surveyor', 'form_b.sign.surveyor'),
  ('Surveyor', 'form_d.sign.surveyor'),
  ('Unit Surveyor', 'form_xvi.sign.surveyor'),
  ('Unit Surveyor', 'form_vii.sign.purchasing_survey_officer'),
  ('Unit Surveyor', 'form_vii.sign.adjacent_survey_officer'),
  ('Unit Surveyor', 'form_i.sign.surveyor'),
  ('Unit Surveyor', 'form_ii.sign.surveyor'),
  ('Unit Surveyor', 'form_iv.sign.surveyor'),
  ('Unit Surveyor', 'form_vi.sign.surveyor'),
  ('Unit Surveyor', 'form_viii.sign.surveyor'),
  ('Unit Surveyor', 'form_x.sign.surveyor'),
  ('Unit Surveyor', 'form_xi.sign.surveyor'),
  ('Unit Surveyor', 'form_xv.sign.surveyor'),
  ('Unit Surveyor', 'form_xva.sign.surveyor'),
  ('Unit Surveyor', 'form_xvii.sign.surveyor'),
  ('Unit Surveyor', 'form_a.sign.surveyor'),
  ('Unit Surveyor', 'form_b.sign.surveyor'),
  ('Unit Surveyor', 'form_d.sign.surveyor'),
  ('Colliery Manager', 'form_xvi.sign.manager'),
  ('Colliery Manager', 'form_vii.sign.purchasing_project_manager'),
  ('Colliery Manager', 'form_vii.sign.adjacent_project_manager'),
  ('Colliery Manager', 'form_i.sign.colliery_manager'),
  ('Colliery Manager', 'form_ii.sign.colliery_manager'),
  ('Colliery Manager', 'form_iv.sign.colliery_manager'),
  ('Colliery Manager', 'form_iv_possession.sign.colliery_manager'),
  ('Colliery Manager', 'form_v.sign.colliery_manager'),
  ('Colliery Manager', 'form_vi.sign.colliery_manager'),
  ('Colliery Manager', 'form_viii.sign.colliery_manager'),
  ('Colliery Manager', 'form_ix.sign.colliery_manager'),
  ('Colliery Manager', 'form_x.sign.colliery_manager'),
  ('Colliery Manager', 'form_xi.sign.colliery_manager'),
  ('Colliery Manager', 'form_xii.sign.colliery_manager'),
  ('Colliery Manager', 'form_xv.sign.colliery_manager'),
  ('Colliery Manager', 'form_xva.sign.colliery_manager'),
  ('Colliery Manager', 'form_xvii.sign.colliery_manager'),
  ('Colliery Manager', 'form_xviii.sign.colliery_manager'),
  ('Colliery Manager', 'form_xix.sign.colliery_manager'),
  ('Colliery Manager', 'form_a.sign.colliery_manager'),
  ('Colliery Manager', 'form_b.sign.colliery_manager'),
  ('Colliery Manager', 'form_d.sign.colliery_manager'),
  ('Project Agent', 'form_xvi.sign.agent'),
  ('Project Agent', 'form_vii.sign.purchasing_project_agent'),
  ('Project Agent', 'form_vii.sign.adjacent_project_agent'),
  ('Project Agent', 'form_ii.sign.project_agent'),
  ('Project Agent', 'form_iv_possession.sign.project_agent'),
  ('Project Agent', 'form_viii.sign.project_agent'),
  ('Project Agent', 'form_ix.sign.project_agent'),
  ('Project Agent', 'form_x.sign.project_agent'),
  ('Project Agent', 'form_xi.sign.project_agent'),
  ('Project Agent', 'form_xii.sign.project_agent'),
  ('Project Agent', 'form_xvii.sign.project_agent'),
  ('Project Agent', 'form_xviii.sign.project_agent'),
  ('Project Agent', 'form_b.sign.project_agent'),
  ('Project Agent', 'form_d.sign.project_agent'),
  ('Area Land Officer', 'form_vii.sign.purchasing_area_land_officer'),
  ('Area Land Officer', 'form_vii.sign.adjacent_area_land_officer'),
  ('Area Land Officer', 'form_xxii.sign.area_land_officer'),
  ('Area Land Officer', 'form_iii.sign.area_land_officer'),
  ('Area Land Officer', 'form_iv.sign.area_land_officer'),
  ('Area Land Officer', 'form_iv_possession.sign.area_land_officer'),
  ('Area Land Officer', 'form_v.sign.area_land_officer'),
  ('Area Land Officer', 'form_viii.sign.area_land_officer'),
  ('Area Land Officer', 'form_ix.sign.area_land_officer'),
  ('Area Land Officer', 'form_x.sign.area_land_officer'),
  ('Area Land Officer', 'form_xi.sign.area_land_officer'),
  ('Area Land Officer', 'form_xii.sign.area_land_officer'),
  ('Area Land Officer', 'form_xiii.sign.area_land_officer'),
  ('Area Land Officer', 'form_xv.sign.area_land_officer'),
  ('Area Land Officer', 'form_xva.sign.area_land_officer'),
  ('Area Land Officer', 'form_xvii.sign.area_land_officer'),
  ('Area Land Officer', 'form_xviii.sign.area_land_officer'),
  ('Area Land Officer', 'form_xix.sign.area_land_officer'),
  ('Area Land Officer', 'form_xxi.sign.area_land_officer'),
  ('Area Land Officer', 'form_xxiii.sign.area_land_officer'),
  ('Area Land Officer', 'form_d.sign.area_land_officer'),
  ('Area Land Officer', 'attestation_form.sign.area_land_officer'),
  ('Area Land Officer', 'form_x.sign.area_personnel_manager'),
  ('Area Land Officer', 'form_xii.sign.area_personnel_manager'),
  ('Area Land Officer', 'form_xvii.sign.area_personnel_manager'),
  ('Area Land Officer', 'form_xviii.sign.area_personnel_manager'),
  ('Area Land Officer', 'form_c.sign.area_personnel_manager'),
  ('Area Land Cell Member', 'form_xxii.sign.area_land_cell_member'),
  ('Area Land Cell Member', 'form_xiii.sign.area_land_cell_member'),
  ('Area General Manager', 'form_vii.sign.purchasing_area_gm'),
  ('Area General Manager', 'form_vii.sign.adjacent_area_gm'),
  ('Area General Manager', 'form_xxii.sign.area_gm'),
  ('Area General Manager', 'form_iii.sign.area_gm'),
  ('Area General Manager', 'form_iv_possession.sign.area_gm'),
  ('Area General Manager', 'form_viii.sign.area_gm'),
  ('Area General Manager', 'form_ix.sign.area_gm'),
  ('Area General Manager', 'form_xiii.sign.area_gm'),
  ('Area General Manager', 'form_xxi.sign.area_gm'),
  ('Area General Manager', 'form_xxiii.sign.area_gm'),
  ('Area General Manager', 'form_xxiv.sign.area_gm'),
  ('Area General Manager', 'attestation_form.sign.area_gm'),
  ('Area Finance Manager', 'form_d.sign.area_finance_manager'),
  ('Land Officer LRE', 'form_xiv.sign.land_officer_hq'),
  ('GM LRE', 'form_xiv.sign.gm_lre_hq'),
  ('Unit Officer', 'form_xvi.sign.surveyor'),
  ('Unit Officer', 'form_vii.sign.purchasing_land_clerk'),
  ('Unit Officer', 'form_vii.sign.purchasing_survey_officer'),
  ('Unit Officer', 'form_i.sign.land_clerk'),
  ('Unit Officer', 'form_i.sign.surveyor'),
  ('Unit Officer', 'form_ii.sign.land_clerk'),
  ('Unit Officer', 'form_ii.sign.surveyor'),
  ('Unit Officer', 'form_iv.sign.surveyor'),
  ('Unit Officer', 'form_v.sign.land_clerk'),
  ('Unit Officer', 'form_vi.sign.land_clerk'),
  ('Unit Officer', 'form_vi.sign.surveyor'),
  ('Unit Officer', 'form_viii.sign.land_clerk'),
  ('Unit Officer', 'form_viii.sign.surveyor'),
  ('Unit Officer', 'form_ix.sign.land_clerk'),
  ('Unit Officer', 'form_x.sign.land_clerk'),
  ('Unit Officer', 'form_x.sign.surveyor'),
  ('Unit Officer', 'form_xi.sign.surveyor'),
  ('Unit Officer', 'form_xii.sign.land_clerk'),
  ('Unit Officer', 'form_xv.sign.surveyor'),
  ('Unit Officer', 'form_xva.sign.surveyor'),
  ('Unit Officer', 'form_xvii.sign.land_clerk'),
  ('Unit Officer', 'form_xvii.sign.surveyor'),
  ('Unit Officer', 'form_xviii.sign.land_clerk'),
  ('Unit Officer', 'form_a.sign.land_clerk'),
  ('Unit Officer', 'form_a.sign.surveyor'),
  ('Unit Officer', 'form_b.sign.surveyor'),
  ('Unit Officer', 'form_c.sign.unit_officer'),
  ('Unit Officer', 'form_d.sign.surveyor'),
  ('Area Officer', 'form_vii.sign.purchasing_area_land_officer'),
  ('Area Officer', 'form_xxii.sign.area_land_officer'),
  ('Area Officer', 'form_iii.sign.area_land_officer'),
  ('Area Officer', 'form_iv.sign.area_land_officer'),
  ('Area Officer', 'form_iv_possession.sign.area_land_officer'),
  ('Area Officer', 'form_v.sign.area_land_officer'),
  ('Area Officer', 'form_viii.sign.area_land_officer'),
  ('Area Officer', 'form_ix.sign.area_land_officer'),
  ('Area Officer', 'form_x.sign.area_land_officer'),
  ('Area Officer', 'form_x.sign.area_personnel_manager'),
  ('Area Officer', 'form_xi.sign.area_land_officer'),
  ('Area Officer', 'form_xii.sign.area_land_officer'),
  ('Area Officer', 'form_xii.sign.area_personnel_manager'),
  ('Area Officer', 'form_xiii.sign.area_land_officer'),
  ('Area Officer', 'form_xv.sign.area_land_officer'),
  ('Area Officer', 'form_xva.sign.area_land_officer'),
  ('Area Officer', 'form_xvii.sign.area_land_officer'),
  ('Area Officer', 'form_xvii.sign.area_personnel_manager'),
  ('Area Officer', 'form_xviii.sign.area_land_officer'),
  ('Area Officer', 'form_xviii.sign.area_personnel_manager'),
  ('Area Officer', 'form_xix.sign.area_land_officer'),
  ('Area Officer', 'form_xxi.sign.area_land_officer'),
  ('Area Officer', 'form_xxiii.sign.area_land_officer'),
  ('Area Officer', 'form_c.sign.area_personnel_manager'),
  ('Area Officer', 'form_d.sign.area_land_officer'),
  ('Area Officer', 'attestation_form.sign.area_land_officer');

INSERT INTO public.role_has_permission (
    role_id,
    permission_id,
    entry_ts,
    updt_ts,
    entry_by
)
SELECT 
    r.role_id,
    p.permission_id,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    'migration-sig-config'
FROM temp_role_sig_perms t
JOIN public.role r ON r.name = t.role_name
JOIN public.permission p ON p.name = t.perm_name
WHERE NOT EXISTS (
    SELECT 1 FROM public.role_has_permission rhp
    WHERE rhp.role_id = r.role_id AND rhp.permission_id = p.permission_id
);

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 3: UPSERT SIGNATURE RULES (public.document_template_signature)
-- ───────────────────────────────────────────────────────────────────────────
-- 126 signature rules across all 30 statutory document templates.
-- Handles mode-scoped phase codes (CBA / DP / RFCTLARR) and universal templates.
-- Idempotent: updates existing rules (placeholders, order, requirement) and
-- inserts missing ones without requiring a composite unique constraint.

CREATE TEMP TABLE temp_doc_template_signatures (
    template_code TEXT NOT NULL,
    sig_permission TEXT NOT NULL,
    workflow_state TEXT,
    placeholders JSONB NOT NULL,
    is_required BOOLEAN NOT NULL,
    display_order INTEGER NOT NULL
) ON COMMIT DROP;

INSERT INTO temp_doc_template_signatures (
    template_code,
    sig_permission,
    workflow_state,
    placeholders,
    is_required,
    display_order
) VALUES
  ('FORM_VII', 'form_vii.sign.purchasing_land_clerk', 'CBA_PREPARATION', '{"placeholder_key":"PurchasingLandClerkSignature","label":"Land Clerk/Amin/Rev.Inspector (Purchasing Mine)"}'::jsonb, true, 1),
  ('FORM_VII', 'form_vii.sign.purchasing_survey_officer', 'CBA_PREPARATION', '{"placeholder_key":"PurchasingSurveyOfficerSignature","label":"Surveyor/Survey Officer (Purchasing Mine)"}'::jsonb, true, 2),
  ('FORM_VII', 'form_vii.sign.purchasing_land_clerk', 'DP_PREPARATION', '{"placeholder_key":"PurchasingLandClerkSignature","label":"Land Clerk/Amin/Rev.Inspector (Purchasing Mine)"}'::jsonb, true, 1),
  ('FORM_VII', 'form_vii.sign.purchasing_survey_officer', 'DP_PREPARATION', '{"placeholder_key":"PurchasingSurveyOfficerSignature","label":"Surveyor/Survey Officer (Purchasing Mine)"}'::jsonb, true, 2),
  ('FORM_VII', 'form_vii.sign.purchasing_land_clerk', 'RFCTLARR_PREPARATION', '{"placeholder_key":"PurchasingLandClerkSignature","label":"Land Clerk/Amin/Rev.Inspector (Purchasing Mine)"}'::jsonb, true, 1),
  ('FORM_VII', 'form_vii.sign.purchasing_survey_officer', 'RFCTLARR_PREPARATION', '{"placeholder_key":"PurchasingSurveyOfficerSignature","label":"Surveyor/Survey Officer (Purchasing Mine)"}'::jsonb, true, 2),
  ('FORM_VII', 'form_vii.sign.purchasing_project_manager', 'CBA_UNIT_VERIFICATION', '{"placeholder_key":"PurchasingProjectManagerSignature","label":"Colliery/Project Manager (Purchasing Mine)"}'::jsonb, true, 3),
  ('FORM_VII', 'form_vii.sign.purchasing_project_agent', 'CBA_UNIT_VERIFICATION', '{"placeholder_key":"PurchasingProjectAgentSignature","label":"Colliery/Project Agent (Purchasing Mine)"}'::jsonb, true, 4),
  ('FORM_VII', 'form_vii.sign.purchasing_area_land_officer', 'CBA_UNIT_VERIFICATION', '{"placeholder_key":"PurchasingAreaLandOfficerSignature","label":"Area Land Dealing Officer (Purchasing Area)"}'::jsonb, true, 5),
  ('FORM_VII', 'form_vii.sign.purchasing_area_gm', 'CBA_UNIT_VERIFICATION', '{"placeholder_key":"PurchasingAreaGeneralManagerSignature","label":"Area General Manager (Purchasing Area)"}'::jsonb, true, 6),
  ('FORM_VII', 'form_vii.sign.adjacent_land_clerk', 'CBA_CROSS_COLLIERY', '{"placeholder_key":"AdjacentLandClerkSignature","label":"Land Clerk/Amin/Rev.Inspector (Adjacent Mine)"}'::jsonb, true, 1),
  ('FORM_VII', 'form_vii.sign.adjacent_survey_officer', 'CBA_CROSS_COLLIERY', '{"placeholder_key":"AdjacentSurveyOfficerSignature","label":"Surveyor/Survey Officer (Adjacent Mine)"}'::jsonb, true, 2),
  ('FORM_VII', 'form_vii.sign.adjacent_project_manager', 'CBA_CROSS_COLLIERY', '{"placeholder_key":"AdjacentProjectManagerSignature","label":"Colliery/Project Manager (Adjacent Mine)"}'::jsonb, true, 3),
  ('FORM_VII', 'form_vii.sign.adjacent_project_agent', 'CBA_CROSS_COLLIERY', '{"placeholder_key":"AdjacentProjectAgentSignature","label":"Colliery/Project Agent (Adjacent Mine)"}'::jsonb, true, 4),
  ('FORM_VII', 'form_vii.sign.adjacent_area_land_officer', 'CBA_CROSS_COLLIERY', '{"placeholder_key":"AdjacentAreaLandOfficerSignature","label":"Area Land Dealing Officer (Adjacent Area)"}'::jsonb, true, 5),
  ('FORM_VII', 'form_vii.sign.adjacent_area_gm', 'CBA_CROSS_COLLIERY', '{"placeholder_key":"AdjacentAreaGeneralManagerSignature","label":"Area General Manager (Adjacent Area)"}'::jsonb, true, 6),
  ('FORM_XXII', 'form_xxii.sign.area_land_cell_member', 'CBA_AREA_VERIFICATION', '{"placeholder_key":"AreaLandCellMemberSignature","label":"Area Land Cell Member"}'::jsonb, true, 1),
  ('FORM_XXII', 'form_xxii.sign.area_land_officer', 'CBA_AREA_VERIFICATION', '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 2),
  ('FORM_XXII', 'form_xxii.sign.area_gm', 'CBA_AREA_VERIFICATION', '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 3),
  ('FORM_XXII', 'form_xxii.sign.area_land_cell_member', 'DP_AREA_REVIEW', '{"placeholder_key":"AreaLandCellMemberSignature","label":"Area Land Cell Member"}'::jsonb, true, 1),
  ('FORM_XXII', 'form_xxii.sign.area_land_officer', 'DP_AREA_REVIEW', '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 2),
  ('FORM_XXII', 'form_xxii.sign.area_gm', 'DP_AREA_REVIEW', '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 3),
  ('FORM_XXII', 'form_xxii.sign.area_land_cell_member', 'RFCTLARR_AREA_REVIEW', '{"placeholder_key":"AreaLandCellMemberSignature","label":"Area Land Cell Member"}'::jsonb, true, 1),
  ('FORM_XXII', 'form_xxii.sign.area_land_officer', 'RFCTLARR_AREA_REVIEW', '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 2),
  ('FORM_XXII', 'form_xxii.sign.area_gm', 'RFCTLARR_AREA_REVIEW', '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 3),
  ('FORM_XVI', 'form_xvi.sign.surveyor', 'CBA_PREPARATION', '{"placeholder_key":"SurveyorSignature","label":"Surveyor"}'::jsonb, true, 1),
  ('FORM_XVI', 'form_xvi.sign.manager', 'CBA_UNIT_VERIFICATION', '{"placeholder_key":"ManagerSignature","label":"Manager"}'::jsonb, true, 2),
  ('FORM_XVI', 'form_xvi.sign.agent', 'CBA_UNIT_VERIFICATION', '{"placeholder_key":"ProjectOfficerSignature","label":"Agent / Project Officer"}'::jsonb, true, 3),
  ('FORM_XVI', 'form_xvi.sign.surveyor', 'DP_PREPARATION', '{"placeholder_key":"SurveyorSignature","label":"Surveyor"}'::jsonb, true, 1),
  ('FORM_XVI', 'form_xvi.sign.manager', 'DP_UNIT_VERIFICATION', '{"placeholder_key":"ManagerSignature","label":"Manager"}'::jsonb, true, 2),
  ('FORM_XVI', 'form_xvi.sign.agent', 'DP_UNIT_VERIFICATION', '{"placeholder_key":"ProjectOfficerSignature","label":"Agent / Project Officer"}'::jsonb, true, 3),
  ('FORM_XVI', 'form_xvi.sign.surveyor', 'RFCTLARR_PREPARATION', '{"placeholder_key":"SurveyorSignature","label":"Surveyor"}'::jsonb, true, 1),
  ('FORM_XVI', 'form_xvi.sign.manager', 'RFCTLARR_UNIT_VERIFICATION', '{"placeholder_key":"ManagerSignature","label":"Manager"}'::jsonb, true, 2),
  ('FORM_XVI', 'form_xvi.sign.agent', 'RFCTLARR_UNIT_VERIFICATION', '{"placeholder_key":"ProjectOfficerSignature","label":"Agent / Project Officer"}'::jsonb, true, 3),
  ('FORM_I', 'form_i.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Amin/Rev. Inspector"}'::jsonb, true, 1),
  ('FORM_I', 'form_i.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Surveyor/Survey Officer"}'::jsonb, true, 2),
  ('FORM_I', 'form_i.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery/Project Manager"}'::jsonb, true, 3),
  ('FORM_II', 'form_ii.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Amin/Rev. Inspector"}'::jsonb, true, 1),
  ('FORM_II', 'form_ii.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Surveyor/Survey Officer"}'::jsonb, true, 2),
  ('FORM_II', 'form_ii.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery/Project Manager"}'::jsonb, true, 3),
  ('FORM_II', 'form_ii.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Colliery/Project Agent"}'::jsonb, true, 4),
  ('FORM_III', 'form_iii.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 1),
  ('FORM_III', 'form_iii.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 2),
  ('FORM_IV', 'form_iv.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 1),
  ('FORM_IV', 'form_iv.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_IV', 'form_iv.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 3),
  ('FORM_IV_POSSESSION', 'form_iv_possession.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 1),
  ('FORM_IV_POSSESSION', 'form_iv_possession.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 2),
  ('FORM_IV_POSSESSION', 'form_iv_possession.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 3),
  ('FORM_IV_POSSESSION', 'form_iv_possession.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 4),
  ('FORM_V', 'form_v.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb, true, 1),
  ('FORM_V', 'form_v.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_V', 'form_v.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 3),
  ('FORM_VI', 'form_vi.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Amin"}'::jsonb, true, 1),
  ('FORM_VI', 'form_vi.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 2),
  ('FORM_VI', 'form_vi.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 3),
  ('FORM_VIII', 'form_viii.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb, true, 1),
  ('FORM_VIII', 'form_viii.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 2),
  ('FORM_VIII', 'form_viii.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 3),
  ('FORM_VIII', 'form_viii.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 4),
  ('FORM_VIII', 'form_viii.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 5),
  ('FORM_VIII', 'form_viii.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 6),
  ('FORM_IX', 'form_ix.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb, true, 1),
  ('FORM_IX', 'form_ix.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_IX', 'form_ix.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 3),
  ('FORM_IX', 'form_ix.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 4),
  ('FORM_IX', 'form_ix.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 5),
  ('FORM_X', 'form_x.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb, true, 1),
  ('FORM_X', 'form_x.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 2),
  ('FORM_X', 'form_x.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 3),
  ('FORM_X', 'form_x.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 4),
  ('FORM_X', 'form_x.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 5),
  ('FORM_X', 'form_x.sign.area_personnel_manager', NULL, '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb, true, 6),
  ('FORM_XI', 'form_xi.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor / Land Clerk"}'::jsonb, true, 1),
  ('FORM_XI', 'form_xi.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_XI', 'form_xi.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 3),
  ('FORM_XI', 'form_xi.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 4),
  ('FORM_XII', 'form_xii.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Amin/Rev. Inspector"}'::jsonb, true, 1),
  ('FORM_XII', 'form_xii.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_XII', 'form_xii.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 3),
  ('FORM_XII', 'form_xii.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 4),
  ('FORM_XII', 'form_xii.sign.area_personnel_manager', NULL, '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb, true, 5),
  ('FORM_XIII', 'form_xiii.sign.area_land_cell_member', NULL, '{"placeholder_key":"AreaLandCellMemberSignature","label":"Area Land Cell Member"}'::jsonb, true, 1),
  ('FORM_XIII', 'form_xiii.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 2),
  ('FORM_XIII', 'form_xiii.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 3),
  ('FORM_XIV', 'form_xiv.sign.land_officer_hq', NULL, '{"placeholder_key":"HqLandOfficerSignature","label":"Land Officer (L&RE HQ)"}'::jsonb, true, 1),
  ('FORM_XIV', 'form_xiv.sign.gm_lre_hq', NULL, '{"placeholder_key":"HqGmLreSignature","label":"GM (L&RE HQ)"}'::jsonb, true, 2),
  ('FORM_XV', 'form_xv.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 1),
  ('FORM_XV', 'form_xv.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_XV', 'form_xv.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 3),
  ('FORM_XVA', 'form_xva.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 1),
  ('FORM_XVA', 'form_xva.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_XVA', 'form_xva.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 3),
  ('FORM_XVII', 'form_xvii.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Amin"}'::jsonb, true, 1),
  ('FORM_XVII', 'form_xvii.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 2),
  ('FORM_XVII', 'form_xvii.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 3),
  ('FORM_XVII', 'form_xvii.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 4),
  ('FORM_XVII', 'form_xvii.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 5),
  ('FORM_XVII', 'form_xvii.sign.area_personnel_manager', NULL, '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb, true, 6),
  ('FORM_XVIII', 'form_xviii.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Amin"}'::jsonb, true, 1),
  ('FORM_XVIII', 'form_xviii.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_XVIII', 'form_xviii.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 3),
  ('FORM_XVIII', 'form_xviii.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 4),
  ('FORM_XVIII', 'form_xviii.sign.area_personnel_manager', NULL, '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb, true, 5),
  ('FORM_XIX', 'form_xix.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 1),
  ('FORM_XIX', 'form_xix.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 2),
  ('FORM_XXI', 'form_xxi.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 1),
  ('FORM_XXI', 'form_xxi.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 2),
  ('FORM_XXIII', 'form_xxiii.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 1),
  ('FORM_XXIII', 'form_xxiii.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 2),
  ('FORM_XXIV', 'form_xxiv.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 1),
  ('FORM_A', 'form_a.sign.land_clerk', NULL, '{"placeholder_key":"LandClerkSignature","label":"Land Clerk/Dealing Assistant"}'::jsonb, true, 1),
  ('FORM_A', 'form_a.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 2),
  ('FORM_A', 'form_a.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 3),
  ('FORM_B', 'form_b.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor"}'::jsonb, true, 1),
  ('FORM_B', 'form_b.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_B', 'form_b.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 3),
  ('FORM_C', 'form_c.sign.unit_officer', NULL, '{"placeholder_key":"UnitPersonnelOfficerSignature","label":"Unit / Mine Personnel Officer"}'::jsonb, true, 1),
  ('FORM_C', 'form_c.sign.area_personnel_manager', NULL, '{"placeholder_key":"AreaPersonnelManagerSignature","label":"Area Personnel Manager"}'::jsonb, true, 2),
  ('FORM_D', 'form_d.sign.surveyor', NULL, '{"placeholder_key":"SurveyorSignature","label":"Unit Surveyor / RI / Amin"}'::jsonb, true, 1),
  ('FORM_D', 'form_d.sign.colliery_manager', NULL, '{"placeholder_key":"ManagerSignature","label":"Colliery Manager"}'::jsonb, true, 2),
  ('FORM_D', 'form_d.sign.project_agent', NULL, '{"placeholder_key":"AgentSignature","label":"Project Agent"}'::jsonb, true, 3),
  ('FORM_D', 'form_d.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandOfficerSignature","label":"Area Land Dealing Officer"}'::jsonb, true, 4),
  ('FORM_D', 'form_d.sign.area_finance_manager', NULL, '{"placeholder_key":"AreaFinanceManagerSignature","label":"Area Finance Manager"}'::jsonb, true, 5),
  ('ATTESTATION_FORM', 'attestation_form.sign.area_land_officer', NULL, '{"placeholder_key":"AreaLandPersonnelOfficerSignature","label":"Area Land / Personnel Officer"}'::jsonb, true, 1),
  ('ATTESTATION_FORM', 'attestation_form.sign.area_gm', NULL, '{"placeholder_key":"AreaGeneralManagerSignature","label":"Area General Manager"}'::jsonb, true, 2);

-- Step 3.1: Update existing signature rules
UPDATE public.document_template_signature dts
SET 
    placeholders = t.placeholders,
    is_required = t.is_required,
    display_order = t.display_order,
    updt_ts = CURRENT_TIMESTAMP,
    updt_by = 'migration-sig-config'
FROM temp_doc_template_signatures t
WHERE dts.template_code = t.template_code
  AND dts.sig_permission = t.sig_permission
  AND dts.workflow_state IS NOT DISTINCT FROM t.workflow_state;

-- Step 3.2: Insert new signature rules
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
    t.template_code,
    t.sig_permission,
    t.workflow_state,
    t.placeholders,
    t.is_required,
    t.display_order,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP,
    'migration-sig-config'
FROM temp_doc_template_signatures t
WHERE NOT EXISTS (
    SELECT 1 FROM public.document_template_signature existing
    WHERE existing.template_code = t.template_code
      AND existing.sig_permission = t.sig_permission
      AND existing.workflow_state IS NOT DISTINCT FROM t.workflow_state
);

-- ───────────────────────────────────────────────────────────────────────────
-- SECTION 4: VERIFICATION & AUDIT ASSERTIONS
-- ───────────────────────────────────────────────────────────────────────────
DO $$
DECLARE
    v_total_signatures INTEGER;
    v_total_permissions INTEGER;
    v_total_role_grants INTEGER;
    v_distinct_roles INTEGER;
BEGIN
    SELECT count(*) INTO v_total_signatures FROM public.document_template_signature;
    SELECT count(*) INTO v_total_permissions FROM public.permission WHERE name LIKE '%.sign.%';
    SELECT count(*), count(DISTINCT rhp.role_id) INTO v_total_role_grants, v_distinct_roles
    FROM public.role_has_permission rhp
    JOIN public.permission p ON p.permission_id = rhp.permission_id
    WHERE p.name LIKE '%.sign.%';

    RAISE NOTICE '══════════════════════════════════════════════════════════════';
    RAISE NOTICE 'SIGNATURE CONFIGURATION MIGRATION COMPLETED SUCCESSFULLY:';
    RAISE NOTICE '  - Total Signature Rules in DB: % (Expected >= 126)', v_total_signatures;
    RAISE NOTICE '  - Total Signature Permissions in DB: % (Expected >= 110)', v_total_permissions;
    RAISE NOTICE '  - Total Role-Permission Signature Grants: %', v_total_role_grants;
    RAISE NOTICE '  - Distinct Existing Roles Granted Signatures: %', v_distinct_roles;
    RAISE NOTICE '══════════════════════════════════════════════════════════════';

    IF v_total_signatures < 126 THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: Expected at least 126 signature rules in public.document_template_signature, found %', v_total_signatures;
    END IF;

    IF v_total_permissions < 110 THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: Expected at least 110 signature permissions in public.permission, found %', v_total_permissions;
    END IF;
END $$;

COMMIT;
