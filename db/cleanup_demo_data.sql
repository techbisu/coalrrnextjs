-- ============================================================================
-- CLEANUP: Demo / Operational Data Removal  (v2 — schema-verified)
-- ============================================================================
-- v1 rolled back silently: several tables were referenced in the WRONG schema
-- (public."Project" vs master.project, public.activity_log vs
-- audit.activity_log) and the delete order violated FKs (nominee_pool before
-- employment_application, disbursement.order before its children, gis_plot
-- before project). Every name below was verified against pg_tables.
--
-- Keeps : users, roles, permissions, translations, workflow_states,
--         milestone_definition(+dependency), document_template*, checklist
--         rules, comp_rate_config, acqu_mode, tenant, sys/captcha config,
--         event_registry, external_party, external_exchange_type,
--         process_definition, app_modules, area/mine/state master rows.
-- Removes: all operational demo data (proposals, plots, payrolls, claims,
--         PAF, nominee pools, employment apps, orders, ledger, projects,
--         workflow run artifacts, runtime logs/sessions).
--
-- RUN (owner role required for the Section 5 TRUNCATE):
--   psql -U postgres -d <database> -f db/cleanup_demo_data.sql
-- ============================================================================

BEGIN;

\echo '=== Section 1: Workflow run artifacts (public) ==='
DELETE FROM public.workflow_task;
DELETE FROM public.workflow_review_task;
DELETE FROM public.workflow_action_history;
-- Note: public.workflow_transitions is master/config data (like workflow_states) — preserved
DELETE FROM public.timeline_event;
DELETE FROM public.deadline_tracker;
DELETE FROM public.manual_milestone;
DELETE FROM public.proposal_snapshot;
DELETE FROM public.checklist_submission;
DELETE FROM public.checklist_entity_context;
DELETE FROM public.entity_flag;
DELETE FROM public.process_step_tracking;
DELETE FROM public.process_instance;
DELETE FROM public.outbox_events;

\echo '=== Section 2: Module operational data (children before parents) ==='
DELETE FROM public.compensation_payroll_line;
DELETE FROM public.compensation_payroll;
DELETE FROM public.nominee_pool_contribution;
DELETE FROM public.form_i_claim;
DELETE FROM claims.form_i_claim;
DELETE FROM rnr.payroll_line;
DELETE FROM rnr.payroll;
DELETE FROM paf.paf_asset;
DELETE FROM paf.paf_family_member;
DELETE FROM paf.paf_family;
DELETE FROM paf.paf_id_sequence;
DELETE FROM public.paf_census_record;
DELETE FROM public.employment_application;
DELETE FROM public.nominee_pool;
DELETE FROM employment.nominee_pool;
DELETE FROM public.grievance;
DELETE FROM claims.grievance;
DELETE FROM possession.record;
DELETE FROM disbursement.order_line;
DELETE FROM disbursement.annuity_installment;
DELETE FROM disbursement.annuity_schedule;
DELETE FROM disbursement.entitlement_ledger;
DELETE FROM disbursement.order_sequence;
DELETE FROM disbursement.order;

\echo '=== Section 3: Land acquisition proposals + plots ==='
DELETE FROM acquisition.plot_schedule_history;
DELETE FROM acquisition.plot_schedule;
DELETE FROM acquisition.acq_proposal;

\echo '=== Section 4: Master demo rows (project before gis_plot) ==='
DELETE FROM master.plot_gis_mapping;
DELETE FROM master.plot_purchase_status;
DELETE FROM master.satellite_freeze;
DELETE FROM master.project_mine;
DELETE FROM master.proj_aprv_location;
DELETE FROM master.proj_aprv;
DELETE FROM master.project;
DELETE FROM master.gis_plot;
DELETE FROM master.land_plot;

\echo '=== Section 5: Immutable ledger (M8) - owner role required ==='
TRUNCATE TABLE disbursement.form_d_ledger;

\echo '=== Section 6: Runtime noise / sessions / logs ==='
DELETE FROM public.captcha_audit_log;
DELETE FROM public.captcha_challenge;
DELETE FROM public.otp_session;
DELETE FROM public.auth_session;
DELETE FROM public.auth_reset_token;
DELETE FROM audit.activity_log;
DELETE FROM audit.application_log;
DELETE FROM public.download_log;
DELETE FROM public.audit_download;
DELETE FROM public.background_job;
DELETE FROM public.notification_log;

\echo '=== Section 7: Remaining-count checks (informational) ==='
DO $$
DECLARE
  r bigint;
BEGIN
  SELECT count(*) INTO r FROM acquisition.acq_proposal;
  RAISE NOTICE 'acq_proposal remaining: %', r;
  SELECT count(*) INTO r FROM disbursement.form_d_ledger;
  RAISE NOTICE 'form_d_ledger remaining: %', r;
  SELECT count(*) INTO r FROM public.compensation_payroll;
  RAISE NOTICE 'compensation_payroll remaining: %', r;
  SELECT count(*) INTO r FROM rnr.payroll;
  RAISE NOTICE 'rnr.payroll remaining: %', r;
  SELECT count(*) INTO r FROM paf.paf_family;
  RAISE NOTICE 'paf_family remaining: %', r;
  SELECT count(*) INTO r FROM public.form_i_claim;
  RAISE NOTICE 'form_i_claim (public) remaining: %', r;
  SELECT count(*) INTO r FROM claims.form_i_claim;
  RAISE NOTICE 'form_i_claim (claims) remaining: %', r;
END $$;

\echo '=== All sections OK. COMMIT to apply, ROLLBACK to abort. ==='

COMMIT;
