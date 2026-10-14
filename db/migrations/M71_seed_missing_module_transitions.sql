-- ═══════════════════════════════════════════════════════════════════════════
-- M71: Seed Missing Module Transitions (RNR, EMPLOYMENT, DISBURSEMENT, PAF)
-- ═══════════════════════════════════════════════════════════════════════════
-- Unifies state machine transitions in public.workflow_transitions across:
--   - RNR_PAYROLL
--   - EMPLOYMENT_APP
--   - DISBURSEMENT
--   - PAF_CENSUS
--
-- Single Source of Truth (SSoT): DEC-4 & DEC-21
--
-- Manual Review Execution:
--   psql -d coalrr -f db/migrations/M71_seed_missing_module_transitions.sql
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. RNR_PAYROLL Transitions ──────────────────────────────────────────────
INSERT INTO public.workflow_transitions (
  workflow_code, transition_name, label, from_state, to_state, required_role, required_permission, sort_order
) VALUES
  ('RNR_PAYROLL', 'rnr_submit_to_unit', 'Submit for Unit Sign-off & Verification', 'Drafting', 'UnitSubmitted', 'unit_office', 'payroll.forward', 1),
  ('RNR_PAYROLL', 'rnr_forward_area', 'Forward for Area Land Cell Vetting', 'UnitSubmitted', 'AreaVetting', 'colliery_manager', 'payroll.forward', 2),
  ('RNR_PAYROLL', 'rnr_return_from_area_to_drafting', 'Return Batch to Drafting for Correction', 'AreaVetting', 'Drafting', 'area_office', 'payroll.return', 3),
  ('RNR_PAYROLL', 'rnr_forward_hq', 'Forward for HQ Clearances (Planning & Finance)', 'AreaVetting', 'HqVetting', 'area_office', 'payroll.forward', 4),
  ('RNR_PAYROLL', 'rnr_return_from_hq_to_area', 'Return to Area Office for Clarification', 'HqVetting', 'AreaVetting', 'gm_finance', 'payroll.return', 5),
  ('RNR_PAYROLL', 'rnr_submit_directors', 'Submit Paper File for Director Consent', 'HqVetting', 'DirectorConsent', 'gm_finance', 'payroll.forward', 6),
  ('RNR_PAYROLL', 'rnr_reject_from_directors', 'Reject Batch at Director Level', 'DirectorConsent', 'Rejected', 'director_tech', 'payroll.reject', 7),
  ('RNR_PAYROLL', 'rnr_return_from_directors_to_hq', 'Directors Return to HQ for Resubmission', 'DirectorConsent', 'HqVetting', 'gm_land', 'payroll.return', 8),
  ('RNR_PAYROLL', 'rnr_submit_cmd', 'Submit Paper File for CMD Sanction', 'DirectorConsent', 'CmdSanction', 'gm_land', 'payroll.forward', 9),
  ('RNR_PAYROLL', 'rnr_reject_from_cmd', 'Reject Batch at CMD Level', 'CmdSanction', 'Rejected', 'cmd', 'payroll.reject', 10),
  ('RNR_PAYROLL', 'rnr_return_from_cmd_to_directors', 'CMD Return to Directors for Review', 'CmdSanction', 'DirectorConsent', 'gm_land', 'payroll.return', 11),
  ('RNR_PAYROLL', 'rnr_publish_award', 'Publish Final R&R Award for Disbursement', 'CmdSanction', 'RnRAwardApproved', 'gm_land', 'payroll.forward', 12)
ON CONFLICT (workflow_code, transition_name) DO UPDATE SET
  label = EXCLUDED.label,
  from_state = EXCLUDED.from_state,
  to_state = EXCLUDED.to_state,
  required_role = EXCLUDED.required_role,
  required_permission = EXCLUDED.required_permission,
  sort_order = EXCLUDED.sort_order;

-- ── 2. EMPLOYMENT_APP Transitions ───────────────────────────────────────────
INSERT INTO public.workflow_transitions (
  workflow_code, transition_name, label, from_state, to_state, required_role, required_permission, sort_order
) VALUES
  ('EMPLOYMENT_APP', 'emp_threshold_met', 'Verify 2-Acre Nominee Threshold Met', 'POOLING', 'THRESHOLD_MET', 'citizen', NULL, 1),
  ('EMPLOYMENT_APP', 'emp_submit_form_v', 'Submit Form-V Application', 'THRESHOLD_MET', 'FORM_V_SUBMITTED', 'citizen', NULL, 2),
  ('EMPLOYMENT_APP', 'emp_return_to_pooling', 'Return to Pooling (Deficit/Revocation)', 'THRESHOLD_MET', 'POOLING', 'unit_office', 'employment.verify', 3),
  ('EMPLOYMENT_APP', 'emp_forward_unit_verification', 'Unit Land Cell Title & Kinship Verification', 'FORM_V_SUBMITTED', 'UNIT_VERIFICATION', 'unit_office', 'employment.verify', 4),
  ('EMPLOYMENT_APP', 'emp_forward_area_verification', 'Forward for Area Level Verification & 21-Day Notice', 'UNIT_VERIFICATION', 'AREA_VERIFICATION', 'area_office', 'employment.verify', 5),
  ('EMPLOYMENT_APP', 'emp_return_unit_to_applicant', 'Return Form-V for Correction', 'UNIT_VERIFICATION', 'FORM_V_SUBMITTED', 'unit_office', 'employment.verify', 6),
  ('EMPLOYMENT_APP', 'emp_reject_unit', 'Reject Application at Unit Level', 'UNIT_VERIFICATION', 'REJECTED', 'unit_office', 'employment.verify', 7),
  ('EMPLOYMENT_APP', 'emp_forward_hq_screening', 'Forward to HQ Committee Screening', 'AREA_VERIFICATION', 'HQ_SCREENING', 'gm_personnel', 'employment.verify', 8),
  ('EMPLOYMENT_APP', 'emp_return_area_to_unit', 'Area Return to Unit for Re-examination', 'AREA_VERIFICATION', 'UNIT_VERIFICATION', 'area_office', 'employment.verify', 9),
  ('EMPLOYMENT_APP', 'emp_reject_area', 'Reject Application at Area Level', 'AREA_VERIFICATION', 'REJECTED', 'area_office', 'employment.verify', 10),
  ('EMPLOYMENT_APP', 'emp_forward_website_publication', 'Approve for 21-Day Colliery Website Publication', 'HQ_SCREENING', 'WEBSITE_PUBLICATION', 'gm_personnel', 'employment.approve', 11),
  ('EMPLOYMENT_APP', 'emp_return_hq_to_area', 'HQ Committee Return to Area', 'HQ_SCREENING', 'AREA_VERIFICATION', 'gm_personnel', 'employment.verify', 12),
  ('EMPLOYMENT_APP', 'emp_reject_hq', 'Reject Application at HQ Level', 'HQ_SCREENING', 'REJECTED', 'gm_personnel', 'employment.approve', 13),
  ('EMPLOYMENT_APP', 'emp_issue_appointment', 'Statutory Clearance Complete - Issue Offer of Appointment', 'WEBSITE_PUBLICATION', 'APPOINTED', 'gm_personnel', 'employment.approve', 14),
  ('EMPLOYMENT_APP', 'emp_reject_objection', 'Reject Post-Publication upon Upheld Objection', 'WEBSITE_PUBLICATION', 'REJECTED', 'gm_personnel', 'employment.approve', 15)
ON CONFLICT (workflow_code, transition_name) DO UPDATE SET
  label = EXCLUDED.label,
  from_state = EXCLUDED.from_state,
  to_state = EXCLUDED.to_state,
  required_role = EXCLUDED.required_role,
  required_permission = EXCLUDED.required_permission,
  sort_order = EXCLUDED.sort_order;

-- ── 3. DISBURSEMENT Transitions ─────────────────────────────────────────────
INSERT INTO public.workflow_transitions (
  workflow_code, transition_name, label, from_state, to_state, required_role, required_permission, sort_order
) VALUES
  ('DISBURSEMENT', 'disb_verify_convergence', 'Verify Statutory XOR Convergence & Tribunal Freeze', 'DRAFT', 'CONVERGENCE_VERIFIED', 'disbursement_officer', 'disbursement.create', 1),
  ('DISBURSEMENT', 'disb_finance_approval', 'Approve Payment Batch for RTGS Transmission', 'CONVERGENCE_VERIFIED', 'FINANCE_APPROVED', 'gm_finance', 'disbursement.approve', 2),
  ('DISBURSEMENT', 'disb_return_to_draft', 'Return Payment Order for Recomputation', 'CONVERGENCE_VERIFIED', 'DRAFT', 'disbursement_officer', 'disbursement.create', 3),
  ('DISBURSEMENT', 'disb_finance_return', 'Finance Return to Draft', 'FINANCE_APPROVED', 'DRAFT', 'gm_finance', 'disbursement.approve', 4),
  ('DISBURSEMENT', 'disb_execute_payment', 'Execute RTGS Payment & Seal Form-D Hash Chain', 'FINANCE_APPROVED', 'EXECUTED', 'disbursement_officer', 'disbursement.execute', 5),
  ('DISBURSEMENT', 'disb_reconcile_bank', 'Reconcile Bank UTR & Archive Ledger', 'EXECUTED', 'RECONCILED', 'disbursement_officer', 'disbursement.execute', 6),
  ('DISBURSEMENT', 'disb_mark_failed', 'Mark Payment Failed on Bank RTGS Reversal', 'EXECUTED', 'FAILED_EXECUTION', 'disbursement_officer', 'disbursement.execute', 7),
  ('DISBURSEMENT', 'disb_reopen_failed', 'Reopen Failed Order into Draft for Correction', 'FAILED_EXECUTION', 'DRAFT', 'disbursement_officer', 'disbursement.create', 8)
ON CONFLICT (workflow_code, transition_name) DO UPDATE SET
  label = EXCLUDED.label,
  from_state = EXCLUDED.from_state,
  to_state = EXCLUDED.to_state,
  required_role = EXCLUDED.required_role,
  required_permission = EXCLUDED.required_permission,
  sort_order = EXCLUDED.sort_order;

-- ── 4. PAF_CENSUS Transitions ───────────────────────────────────────────────
INSERT INTO public.workflow_transitions (
  workflow_code, transition_name, label, from_state, to_state, required_role, required_permission, sort_order
) VALUES
  ('PAF_CENSUS', 'paf_submit_field_survey', 'Submit Biometric & Structure Field Survey', 'PAF_INTAKE', 'PAF_FIELDSURVEY', 'surveyor', 'paf.intake', 1),
  ('PAF_CENSUS', 'paf_forward_verification', 'Forward for Area Officer Statutory Verification', 'PAF_FIELDSURVEY', 'PAF_VERIFICATION', 'surveyor', 'paf.survey', 2),
  ('PAF_CENSUS', 'paf_return_to_intake', 'Return Survey for Correction', 'PAF_FIELDSURVEY', 'PAF_INTAKE', 'surveyor', 'paf.survey', 3),
  ('PAF_CENSUS', 'paf_lock_census_record', 'GM Final Review & Seal PAF Card', 'PAF_VERIFICATION', 'PAF_LOCKED', 'area_office', 'paf.verify', 4),
  ('PAF_CENSUS', 'paf_return_to_survey', 'Return Verification for Discrepancy Survey', 'PAF_VERIFICATION', 'PAF_FIELDSURVEY', 'area_office', 'paf.verify', 5)
ON CONFLICT (workflow_code, transition_name) DO UPDATE SET
  label = EXCLUDED.label,
  from_state = EXCLUDED.from_state,
  to_state = EXCLUDED.to_state,
  required_role = EXCLUDED.required_role,
  required_permission = EXCLUDED.required_permission,
  sort_order = EXCLUDED.sort_order;

COMMIT;
