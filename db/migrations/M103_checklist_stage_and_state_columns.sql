-- Migration: M103_checklist_stage_and_state_columns.sql
-- Description: Add stage_code to checklist_requirement_rule and state to checklist_submission for stage-specific verification

ALTER TABLE master.checklist_requirement_rule 
  ADD COLUMN IF NOT EXISTS stage_code VARCHAR(40);

CREATE INDEX IF NOT EXISTS idx_chk_req_rule_stage_code 
  ON master.checklist_requirement_rule(stage_code);

ALTER TABLE public.checklist_submission 
  ADD COLUMN IF NOT EXISTS state VARCHAR(60);

CREATE INDEX IF NOT EXISTS idx_chk_submission_state 
  ON public.checklist_submission(state);
