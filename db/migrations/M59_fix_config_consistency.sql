-- M59 Section 2.4: Milestone module_code reassignment

-- Step 1: Delete milestone_dependency rows referencing LAND_SCHEDULE milestones that are duplicates
DELETE FROM public.milestone_dependency
WHERE milestone_id IN (
  SELECT id FROM public.milestone_definition
  WHERE module_code = 'LAND_SCHEDULE'
  AND milestone_code IN (
    SELECT milestone_code FROM public.milestone_definition
    WHERE module_code != 'LAND_SCHEDULE'
  )
)
OR required_milestone_id IN (
  SELECT id FROM public.milestone_definition
  WHERE module_code = 'LAND_SCHEDULE'
  AND milestone_code IN (
    SELECT milestone_code FROM public.milestone_definition
    WHERE module_code != 'LAND_SCHEDULE'
  )
);

-- Step 2: Delete duplicate LAND_SCHEDULE milestones (already exist in target modules)
DELETE FROM public.milestone_definition
WHERE module_code = 'LAND_SCHEDULE'
AND milestone_code IN (
  SELECT milestone_code FROM public.milestone_definition
  WHERE module_code != 'LAND_SCHEDULE'
);

-- Step 3: Reassign remaining unique LAND_SCHEDULE milestones to CBA
UPDATE public.milestone_definition
SET module_code = 'LAND_SCHEDULE_CBA', updt_ts = EXTRACT(EPOCH FROM NOW())::bigint
WHERE module_code = 'LAND_SCHEDULE';

-- Step 4: Delete milestone_dependency rows referencing BOARD_SANCTION/CMD_SANCTION in LAND_SCHEDULE_DP
DELETE FROM public.milestone_dependency
WHERE milestone_id IN (
  SELECT id FROM public.milestone_definition
  WHERE module_code = 'LAND_SCHEDULE_DP'
  AND milestone_code IN ('BOARD_SANCTION', 'CMD_SANCTION')
)
OR required_milestone_id IN (
  SELECT id FROM public.milestone_definition
  WHERE module_code = 'LAND_SCHEDULE_DP'
  AND milestone_code IN ('BOARD_SANCTION', 'CMD_SANCTION')
);

-- Step 5: Delete duplicate BOARD_SANCTION and CMD_SANCTION in LAND_SCHEDULE_DP (already exist in CBA)
DELETE FROM public.milestone_definition
WHERE module_code = 'LAND_SCHEDULE_DP'
AND milestone_code IN ('BOARD_SANCTION', 'CMD_SANCTION');

-- M59 Section 2.5: Checklist rule show_if fixes
UPDATE master.checklist_requirement_rule
SET show_if = '{"field":"aadhaar_hash","op":"eq","value":null}'::jsonb, updt_ts = NOW()
WHERE chk_code = 'PAF_CL_002';

UPDATE master.checklist_requirement_rule
SET show_if = '{"field":"is_bpl","op":"eq","value":true}'::jsonb, updt_ts = NOW()
WHERE chk_code = 'PAF_CL_006';