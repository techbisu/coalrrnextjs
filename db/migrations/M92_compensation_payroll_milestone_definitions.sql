-- M92_compensation_payroll_milestone_definitions.sql
-- Adds missing Apex Milestones (Stage 5 Director Consent & Stage 6 CMD Sanction)
-- for Module 04: Compensation Payroll (COMPENSATION_PAYROLL / compensation_payroll)

BEGIN;

-- 1. Ensure master.app_modules has COMPENSATION_PAYROLL
INSERT INTO master.app_modules (module_code, name, description, is_active, entry_by, updt_by)
VALUES (
  'COMPENSATION_PAYROLL',
  'Land Compensation Payroll',
  'M4 Land compensation payroll calculation and statutory awards',
  true,
  'system',
  'system'
)
ON CONFLICT (module_code) DO UPDATE
SET is_active = true, updt_ts = now();

-- 2. Insert BOARD_SANCTION (Stage 5 Director / Board Consent)
INSERT INTO public.milestone_definition (
  id, module_code, milestone_code, name, description, entity_type, is_active, entry_by
)
VALUES (
  'a58a74e1-2c93-4a11-b0e9-91ce3015a101',
  'COMPENSATION_PAYROLL',
  'BOARD_SANCTION',
  'Board & Director Consent',
  'Offline Committee of Functional Directors (Finance & Technical) and Board consent on compensation roll',
  'compensation_payroll',
  true,
  'system'
)
ON CONFLICT (module_code, milestone_code) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description, is_active = true;

-- 3. Insert CMD_SANCTION (Stage 6 CMD Administrative Sanction Order)
INSERT INTO public.milestone_definition (
  id, module_code, milestone_code, name, description, entity_type, is_active, entry_by
)
VALUES (
  'b69b85f2-3d04-4b22-c1fa-02df4126b202',
  'COMPENSATION_PAYROLL',
  'CMD_SANCTION',
  'CMD Administrative Sanction Order',
  'Formal executive Administrative Sanction Order issued by CMD approving compensation roll',
  'compensation_payroll',
  true,
  'system'
)
ON CONFLICT (module_code, milestone_code) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description, is_active = true;

-- 4. Wire Dependencies in milestone_dependency
-- Dependency 1: CMD_SANCTION requires BOARD_SANCTION
DO $$
DECLARE
  v_cmd_id uuid;
  v_board_id uuid;
  v_pub_id uuid;
BEGIN
  SELECT id INTO v_board_id FROM public.milestone_definition 
  WHERE module_code = 'COMPENSATION_PAYROLL' AND milestone_code = 'BOARD_SANCTION';

  SELECT id INTO v_cmd_id FROM public.milestone_definition 
  WHERE module_code = 'COMPENSATION_PAYROLL' AND milestone_code = 'CMD_SANCTION';

  SELECT id INTO v_pub_id FROM public.milestone_definition 
  WHERE module_code = 'COMPENSATION_PAYROLL' AND milestone_code = 'AWARD_PUBLICATION';

  IF v_cmd_id IS NOT NULL AND v_board_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.milestone_dependency WHERE milestone_id = v_cmd_id AND required_milestone_id = v_board_id) THEN
      INSERT INTO public.milestone_dependency (
        id, milestone_id, required_milestone_id, condition_type, is_required, entryby
      ) VALUES (
        gen_random_uuid(), v_cmd_id, v_board_id, 'REQUIRED', true, 'system'
      );
    END IF;
  END IF;

  -- Dependency 2: AWARD_PUBLICATION requires CMD_SANCTION
  IF v_pub_id IS NOT NULL AND v_cmd_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.milestone_dependency WHERE milestone_id = v_pub_id AND required_milestone_id = v_cmd_id) THEN
      INSERT INTO public.milestone_dependency (
        id, milestone_id, required_milestone_id, condition_type, is_required, entryby
      ) VALUES (
        gen_random_uuid(), v_pub_id, v_cmd_id, 'REQUIRED', true, 'system'
      );
    END IF;
  END IF;
END $$;

COMMIT;
