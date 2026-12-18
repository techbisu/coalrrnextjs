# COALRR Database Schema Map

> Authoritative Single Source of Truth (SSoT) for database topology, constraints, models, and invariants.
> Generated automatically by `scripts/audit/generate-schema-memory.ts`. Strictly read-only catalog extraction.

## Snapshot Metadata

- **Snapshot Timestamp**: `2026-12-17T10:51:41.192Z`
- **Database Name**: `coalrrnextjsv2`
- **Database Version**: `PostgreSQL 15.15,`
- **Applied Migrations Count**: `61`
- **Highest Applied Migration**: `20260925140000_add_ecl_approval_columns_to_form_i_claim`
- **Unexecuted Migration Files Count**: `0` (none)
- **Total Schemas**: `13`
- **Total Base Tables**: `132`
- **Total Views**: `10`
- **Total Foreign Keys**: `123`

## Schema Overview

| Schema | Base Tables | Views | Total Objects | Description / Domain |
|---|---|---|---|---|
| `acquisition` | 8 | 1 | 9 | Land acquisition proposals, plot schedules, land classifications, and boundary geofences |
| `audit` | 3 | 0 | 3 | Comprehensive immutable system audit trails, application logs, and activity events |
| `citizen` | 3 | 0 | 3 | Citizen public portal authentication, accounts, sessions, and digital consent records |
| `claims` | 5 | 0 | 5 | Citizen Form-I land claims, plot holdings, grievances, and statutory notifications |
| `disbursement` | 7 | 0 | 7 | Payment orders, lines, permanent Form-D ledger, and workflow freezes |
| `edx` | 1 | 0 | 1 | External data exchange with state revenue, forest departments, and lawyers |
| `employment` | 4 | 0 | 4 | Nominee pooling, statutory employment applications, and atomic appointment sequences |
| `master` | 39 | 2 | 41 | Enterprise master data, mining hierarchies, geography, rates, and checklist rules |
| `paf` | 5 | 2 | 7 | Project Affected Family (PAF) census, family structures, asset records, and cards |
| `payroll` | 2 | 1 | 3 | M4 Land compensation payrolls, payee calculation lines, and statutory awards |
| `possession` | 5 | 0 | 5 | M5 Physical land possession, Form-IV certificates, surveyor field tracking |
| `public` | 42 | 4 | 46 | Core enterprise users, roles, permissions, workflow state machines, and document engine |
| `rnr` | 8 | 0 | 8 | M7 Rehabilitation & Resettlement (R&R) payrolls, benefits, and statutory allowances |
| **Total (13 Schemas)** | **132** | **10** | **142** | Complete Database Topology |

## Per-Schema Table Registry

### Schema: `acquisition` (8 tables, 1 views)

- `acquisition.acq_proposal` | PK: proposal_id | FKs: area_cd -> master.area.area_cd, mine_cd -> master.mine.mine_cd, acq_mode_id -> master.acqu_mode.acq_mode_id, proj_cd -> master.project.proj_cd | model: acq_proposal | rows: business (9) | unique: [acq_proposal_no_uq]; check: [chk_acq_proposal_deed_non_empty, chk_pr_limit_needs_cmd_approval]
- `acquisition.mode_fork_reaction` | PK: acq_mode_id | FKs: acq_mode_id -> master.acqu_mode.acq_mode_id | model: mode_fork_reaction | rows: business (6) | -
- `acquisition.plot_schedule` | PK: schedule_id | FKs: mouza_lgd -> master.mouza.mouza_lgd, proposal_id -> acquisition.acq_proposal.proposal_id, plot_id -> master.land_plot.plot_id | model: plot_schedule | rows: business (80) | generated: [available_area, annexure_state]; triggers: [trg_cross_proposal_plot_capacity, trg_plot_schedule_audit]; unique: [plot_schedule_uq]; check: [chk_acq_status, chk_acquired_not_exceed_total, chk_plot_schedule_area_capacity...]
- `acquisition.plot_schedule_history` | PK: history_id | FKs: none | model: plot_schedule_history | rows: business (166) | -
- `acquisition.plot_schedule_land_type` | PK: schedule_land_type_id | FKs: schedule_id -> acquisition.plot_schedule.schedule_id, landt_id -> master.landtype.landt_id, sub_landt_id -> master.landtype.landt_id | model: plot_schedule_land_type | rows: config (122) | triggers: [trg_plot_schedule_land_type_area_limit]; unique: [plot_schedule_land_type_uq]; check: [chk_pslt_area_to_acquire_non_negative, chk_slt_area]
- `acquisition.proposal_snapshot` | PK: id | FKs: none | model: proposal_snapshot | rows: empty (0) | unique: [proposal_snapshot_proposal_id_version_key]
- `acquisition.v_chk_count` | PK: none | FKs: none | model: v_chk_count | rows: business (1) | -
- `acquisition.v_trg_count` | PK: none | FKs: none | model: v_trg_count | rows: business (1) | -

**Views in `acquisition`**:
- `acquisition.v_land_purchase_tally_report` [VIEW] | model: NO-MODEL | read-only database view

### Schema: `audit` (3 tables, 0 views)

- `audit.activity_log` | PK: id | FKs: application_log_id -> audit.application_log.id | model: activity_log | rows: business (37496) | -
- `audit.application_log` | PK: id | FKs: none | model: application_log | rows: business (15153) | -
- `audit.signed_url_log` | PK: id | FKs: none | model: signed_url_log | rows: empty (0) | -

### Schema: `citizen` (3 tables, 0 views)

- `citizen.account` | PK: id | FKs: none | model: account | rows: business (19) | unique: [account_pan_hash_key]; check: [chk_ca_kyc, chk_ca_pan_hash_format, chk_ca_status]
- `citizen.consent` | PK: id | FKs: none | model: consent | rows: business (110) | -
- `citizen.session` | PK: id | FKs: none | model: session | rows: business (66) | -

### Schema: `claims` (5 tables, 0 views)

- `claims.form_i_claim` | PK: id | FKs: none | model: form_i_claim | rows: business (18) | triggers: [trg_form_i_claim_plot_sum_closure]; check: [chk_fic_intake, chk_fic_own_share_non_negative, chk_fic_ownership...]
- `claims.form_i_claim_plot` | PK: id | FKs: form_i_claim_id -> claims.form_i_claim.id | model: form_i_claim_plot | rows: business (19) | triggers: [trg_form_i_claim_plots_sync]; check: [chk_fcp_own_share_positive, chk_fcp_title]
- `claims.grievance` | PK: id | FKs: none | model: grievance | rows: business (1) | check: [chk_grv_capa, chk_grv_resolution]
- `claims.notification_publication` | PK: none | FKs: none | model: notification_publication | rows: empty (0) | check: [chk_pub_type]
- `claims.share_register` | PK: share_reg_id | FKs: share_id -> master.khatian_share.share_id | model: share_register | rows: business (39) | triggers: [trg_share_register_plot_area_limit]; unique: [uq_share_register_proposal_slice]; check: [chk_share_register_pan_when_claimed, chk_sr_citizen, chk_sr_owner_type...]

### Schema: `disbursement` (7 tables, 0 views)

- `disbursement.annuity_installment` | PK: installment_id | FKs: order_id -> disbursement.order.order_id, schedule_id -> disbursement.annuity_schedule.schedule_id | model: annuity_installment | rows: empty (0) | unique: [uq_ai]
- `disbursement.annuity_schedule` | PK: schedule_id | FKs: none | model: annuity_schedule | rows: empty (0) | -
- `disbursement.entitlement_ledger` | PK: entry_id | FKs: none | model: entitlement_ledger | rows: business (1) | triggers: [trg_no_duplicate_job, trg_project_job_quota_limit]; unique: [uq_entitlement_ledger_job_serial_code]; check: [chk_el_delta]
- `disbursement.form_d_ledger` | PK: id | FKs: order_id -> disbursement.order.order_id | model: form_d_ledger | rows: business (1) | triggers: [trg_ledger_hash, trg_prevent_double_reversal]
- `disbursement.order` | PK: order_id | FKs: court_id -> master.court_account.court_id, proposal_id -> acquisition.acq_proposal.proposal_id | model: order | rows: business (5) | triggers: [trg_cascade_order_status_to_lines, trg_enforce_order_convergence_gate]; unique: [order_order_no_key]; check: [chk_do_amounts_valid, chk_do_bank, chk_do_court...]
- `disbursement.order_line` | PK: line_id | FKs: share_reg_id -> claims.share_register.share_reg_id, order_id -> disbursement.order.order_id | model: order_line | rows: business (8) | triggers: [trg_order_line_amount_vs_award, trg_validate_order_line_source]; check: [chk_dol_amount_positive, chk_dol_source]
- `disbursement.workflow_freeze` | PK: freeze_id | FKs: none | model: workflow_freeze | rows: empty (0) | check: [chk_freeze_status]

### Schema: `edx` (1 tables, 0 views)

- `edx.exchange` | PK: exchange_id | FKs: exchange_type -> master.external_exchange_type.exchange_type, party_id -> master.external_party.party_id | model: exchange | rows: business (1) | check: [chk_edx_status]

### Schema: `employment` (4 tables, 0 views)

- `employment.application` | PK: application_id | FKs: pool_id -> employment.nominee_pool.pool_id, proj_cd -> master.project.proj_cd | model: application | rows: business (2) | triggers: [trg_chk_application_project_job_quota]; unique: [application_application_code_key, application_job_serial_code_key, application_job_serial_no_key...]; check: [chk_app_gender, chk_app_state]
- `employment.nominee_pool` | PK: pool_id | FKs: owner_id -> master.land_owner.owner_id, proj_cd -> master.project.proj_cd | model: employment_nominee_pool | rows: business (3) | triggers: [trg_nominee_candidate_not_appointed]; unique: [uq_nominee_pool_pan_project]; check: [chk_nominee_pool_acreage_non_negative, chk_pool_status, chk_threshold_met]
- `employment.nominee_pool_contribution` | PK: id | FKs: share_reg_id -> claims.share_register.share_reg_id, pool_id -> employment.nominee_pool.pool_id | model: employment_nominee_pool_contribution | rows: business (5) | triggers: [trg_chk_nominee_pool_share_unique, trg_pool_progress]; unique: [uq_contribution_pool_share]; check: [chk_contribution_status, chk_npc_share_acres_positive]
- `employment.pool_contribution` | PK: contribution_id | FKs: form_i_claim_id -> claims.form_i_claim.id, pool_id -> employment.nominee_pool.pool_id, share_reg_id -> claims.share_register.share_reg_id | model: pool_contribution | rows: empty (0) | check: [chk_contrib_nom_src, chk_contrib_source_set, chk_contrib_status]

### Schema: `master` (39 tables, 2 views)

- `master.acqu_mode` | PK: acq_mode_id | FKs: none | model: acqu_mode | rows: config (9) | -
- `master.app_modules` | PK: module_code | FKs: none | model: app_modules | rows: config (14) | -
- `master.area` | PK: area_cd | FKs: state_lgd -> master.state.state_lgd | model: area | rows: config (29) | -
- `master.asset_type` | PK: asset_type_id | FKs: none | model: asset_type | rows: config (32) | -
- `master.block` | PK: block_lgd | FKs: none | model: block | rows: config (133) | -
- `master.caste` | PK: cast_id | FKs: none | model: caste | rows: config (5) | -
- `master.checklist_requirement_rule` | PK: chk_id | FKs: module_code -> master.app_modules.module_code | model: checklist_requirement_rule | rows: config (187) | unique: [uq_checklist_module_chk_code]
- `master.comp_rate_config` | PK: rate_id | FKs: acq_mode_id -> master.acqu_mode.acq_mode_id | model: comp_rate_config | rows: config (6) | unique: [uq_rate]; check: [chk_rate_applies, chk_rate_type]
- `master.court_account` | PK: court_id | FKs: none | model: court_account | rows: config (1) | -
- `master.district` | PK: district_lgd | FKs: none | model: district | rows: config (12) | -
- `master.entity_sequence` | PK: entity_type, scope_id | FKs: none | model: entity_sequence | rows: config (10) | -
- `master.external_exchange_type` | PK: exchange_type | FKs: none | model: external_exchange_type | rows: config (24) | -
- `master.external_party` | PK: party_id | FKs: none | model: external_party | rows: config (17) | unique: [external_party_party_code_key]
- `master.gis_plot` | PK: gis_plot_id | FKs: none | model: gis_plot | rows: empty (0) | unique: [uq_gis_plot]
- `master.khatian` | PK: khatian_id | FKs: none | model: khatian | rows: config (36) | check: [chk_khatian_total_area_positive, chk_khatian_type_valid]
- `master.khatian_plot` | PK: khatian_plot_id | FKs: khatian_id -> master.khatian.khatian_id, plot_id -> master.land_plot.plot_id | model: khatian_plot | rows: config (36) | triggers: [trg_khatian_plot_total_area_limit]; unique: [uq_khatian_plot]; check: [chk_khatian_plot_share_acres_positive, khatian_plot_plot_share_acres_check]
- `master.khatian_share` | PK: share_id | FKs: khatian_id -> master.khatian.khatian_id, khatian_plot_id -> master.khatian_plot.khatian_plot_id, owner_id -> master.land_owner.owner_id | model: khatian_share | rows: config (39) | triggers: [trg_khatian_share_aggregate_limit]; check: [chk_khatian_share_acres_positive, chk_khatian_share_status]
- `master.land_owner` | PK: owner_id | FKs: none | model: land_owner | rows: config (39) | unique: [land_owner_owner_code_key]; check: [chk_land_owner_name_non_empty, chk_land_owner_pan_hash_format, chk_land_owner_pan_required]
- `master.land_plot` | PK: plot_id | FKs: none | model: land_plot | rows: config (36) | unique: [uq_land_plot]; check: [chk_land_plot_area, chk_land_plot_ror_area_positive]
- `master.landclass` | PK: landc_id | FKs: none | model: landclass | rows: config (688) | -
- `master.landtype` | PK: landt_id | FKs: none | model: landtype | rows: config (16) | -
- `master.mine` | PK: mine_cd | FKs: area_cd -> master.area.area_cd | model: mine | rows: config (199) | triggers: [trg_sync_mine_adjacency]
- `master.mouza` | PK: mouza_lgd | FKs: none | model: mouza | rows: config (9732) | -
- `master.mutation` | PK: mutation_id | FKs: ecl_owner_id -> master.land_owner.owner_id, proposal_id -> acquisition.acq_proposal.proposal_id | model: mutation | rows: empty (0) | check: [chk_mutation_status, chk_mutation_type]
- `master.mutation_share` | PK: mutation_share_id | FKs: share_id -> master.khatian_share.share_id, mutation_id -> master.mutation.mutation_id, original_owner_id -> master.land_owner.owner_id | model: mutation_share | rows: empty (0) | triggers: [trg_mutation_share_ceiling]
- `master.owner_type` | PK: owner_type_id | FKs: none | model: owner_type | rows: config (9) | -
- `master.plot_gis_mapping` | PK: mapping_id | FKs: gis_plot_id -> master.gis_plot.gis_plot_id, plot_id -> master.land_plot.plot_id | model: plot_gis_mapping | rows: empty (0) | unique: [uq_plot_gis_mapping]; check: [chk_pgm_fraction]
- `master.plot_purchase_status` | PK: purchase_status_id | FKs: gis_plot_id -> master.gis_plot.gis_plot_id, plot_id -> master.land_plot.plot_id | model: plot_purchase_status | rows: empty (0) | check: [chk_pps_area, chk_pps_basis]
- `master.present_land_use` | PK: id | FKs: none | model: present_land_use | rows: config (16) | -
- `master.proj_aprv` | PK: aprv_cd | FKs: proj_cd -> master.project.proj_cd | model: ProjAprv | rows: config (14) | check: [chk_proj_aprv_aprv_level, chk_proj_aprv_aprv_type]
- `master.proj_aprv_location` | PK: aprv_location_code | FKs: aprv_cd -> master.proj_aprv.aprv_cd | model: ProjAprvLocation | rows: config (78) | -
- `master.project` | PK: proj_cd | FKs: tenant_id -> master.tenant.tenant_id, gis_plot_id -> master.gis_plot.gis_plot_id | model: Project | rows: config (8) | check: [chk_project_status]
- `master.project_mine` | PK: proj_cd, mine_cd | FKs: mine_cd -> master.mine.mine_cd, proj_cd -> master.project.proj_cd | model: project_mine | rows: config (15) | -
- `master.ps` | PK: ps_lgd | FKs: none | model: ps | rows: config (161) | -
- `master.satellite_freeze` | PK: freeze_id | FKs: none | model: satellite_freeze | rows: empty (0) | unique: [uq_satellite]; check: [chk_sf_event]
- `master.sor_rate` | PK: rate_id | FKs: asset_type_id -> master.asset_type.asset_type_id | model: sor_rate | rows: empty (0) | -
- `master.state` | PK: state_lgd | FKs: none | model: state | rows: config (3) | -
- `master.tenant` | PK: tenant_id | FKs: none | model: Tenant | rows: config (2) | unique: [uq_tenant_code]
- `master.village` | PK: village_lgd | FKs: none | model: village | rows: config (15) | -

**Views in `master`**:
- `master.mine_master` [VIEW] | model: NO-MODEL | read-only database view
- `master.project_quota_status` [VIEW] | model: NO-MODEL | read-only database view

### Schema: `paf` (5 tables, 2 views)

- `paf.import_quarantine` | PK: quarantine_id | FKs: proposal_id -> acquisition.acq_proposal.proposal_id | model: import_quarantine | rows: empty (0) | unique: [uq_paf_import_quarantine_idempotency]; check: [chk_quarantine_status]
- `paf.paf_asset` | PK: asset_id | FKs: paf_id -> paf.paf_family.paf_id, superseded_by -> paf.paf_asset.asset_id | model: paf_asset | rows: business (16) | -
- `paf.paf_card` | PK: card_id | FKs: paf_id -> paf.paf_family.paf_id, superseded_by -> paf.paf_card.card_id | model: paf_card | rows: business (7) | unique: [paf_card_card_no_key]; check: [chk_paf_card_status, chk_paf_card_type]
- `paf.paf_family` | PK: paf_id | FKs: owner_id -> master.land_owner.owner_id, proj_cd -> master.project.proj_cd, proposal_id -> acquisition.acq_proposal.proposal_id, superseded_by -> paf.paf_family.paf_id, supersedes_id -> paf.paf_family.paf_id | model: paf_family | rows: business (9) | check: [chk_paf_dep, chk_paf_family_resettlement_option, chk_paf_superseded_has_pan]
- `paf.paf_family_member` | PK: member_id | FKs: owner_id -> master.land_owner.owner_id, paf_id -> paf.paf_family.paf_id | model: paf_family_member | rows: business (19) | unique: [uq_paf_member]

**Views in `paf`**:
- `paf.asset` [VIEW] | model: NO-MODEL | read-only database view
- `paf.family` [VIEW] | model: NO-MODEL | read-only database view

### Schema: `payroll` (2 tables, 1 views)

- `payroll.compensation_payroll` | PK: id | FKs: acq_mode_id -> master.acqu_mode.acq_mode_id, proposal_id -> acquisition.acq_proposal.proposal_id, proj_cd -> master.project.proj_cd | model: compensation_payroll | rows: business (6) | -
- `payroll.compensation_payroll_line` | PK: id | FKs: claim_id -> claims.form_i_claim.id, payroll_id -> payroll.compensation_payroll.id | model: compensation_payroll_line | rows: business (6) | check: [chk_cpl_mathematical_closure]

**Views in `payroll`**:
- `payroll.compensation` [VIEW] | model: NO-MODEL | read-only database view

### Schema: `possession` (5 tables, 0 views)

- `possession.encroachment` | PK: encroachment_id | FKs: proposal_id -> acquisition.acq_proposal.proposal_id | model: encroachment | rows: empty (0) | check: [chk_encr_eviction_status]
- `possession.mobile_device` | PK: device_id | FKs: none | model: mobile_device | rows: empty (0) | -
- `possession.possession_proposal` | PK: poss_proposal_id | FKs: proposal_id -> acquisition.acq_proposal.proposal_id | model: possession_proposal | rows: empty (0) | unique: [possession_proposal_poss_proposal_ref_key]; check: [chk_poss_proposal_ref_format]
- `possession.record` | PK: possession_id | FKs: poss_proposal_id -> possession.possession_proposal.poss_proposal_id, proposal_id -> acquisition.acq_proposal.proposal_id, superseded_by -> possession.record.possession_id | model: record | rows: business (2) | triggers: [trg_possession_locked]; check: [chk_poss_collector, chk_poss_geofence, chk_poss_lock...]
- `possession.sync_outbox` | PK: sync_id | FKs: device_id -> possession.mobile_device.device_id | model: sync_outbox | rows: empty (0) | -

### Schema: `public` (42 tables, 4 views)

- `public._prisma_migrations` | PK: id | FKs: none | model: NO-MODEL | rows: business (61) | -
- `public.auth_reset_token` | PK: token_hash | FKs: user_id -> public.user.user_id | model: auth_reset_token | rows: business (3) | -
- `public.auth_session` | PK: auth_session_id | FKs: user_id -> public.user.user_id | model: auth_session | rows: business (576) | -
- `public.background_job` | PK: id | FKs: none | model: background_job | rows: empty (0) | -
- `public.bank_account` | PK: account_id | FKs: none | model: bank_account | rows: business (2) | -
- `public.captcha_challenge` | PK: id | FKs: none | model: captcha_challenge | rows: config (1) | -
- `public.captcha_config` | PK: id | FKs: none | model: captcha_config | rows: config (1) | -
- `public.checklist_entity_context` | PK: id | FKs: none | model: checklist_entity_context | rows: business (10) | -
- `public.checklist_submission` | PK: checklist_submission_id | FKs: chk_id -> master.checklist_requirement_rule.chk_id | model: checklist_submission | rows: business (324) | -
- `public.deadline_tracker` | PK: id | FKs: none | model: deadline_tracker | rows: empty (0) | -
- `public.document` | PK: id | FKs: none | model: document | rows: empty (0) | -
- `public.document_instance` | PK: document_instance_id | FKs: generated_by -> public.user.user_id, pdf_file_id -> public.file_record.file_id, template_code -> public.document_template.template_code | model: document_instance | rows: business (72) | -
- `public.document_template` | PK: id | FKs: none | model: document_template | rows: config (34) | -
- `public.document_template_field` | PK: id | FKs: template_code -> public.document_template.template_code | model: document_template_field | rows: config (25) | -
- `public.document_template_signature` | PK: id | FKs: template_code -> public.document_template.template_code | model: document_template_signature | rows: config (246) | -
- `public.entity_flag` | PK: id | FKs: none | model: entity_flag | rows: business (284) | -
- `public.event_registry` | PK: id | FKs: none | model: event_registry | rows: business (10) | -
- `public.file_attachment` | PK: file_attachment_id | FKs: file_id -> public.file_record.file_id | model: file_attachment | rows: business (916) | -
- `public.file_record` | PK: file_id | FKs: none | model: file_record | rows: business (868) | -
- `public.file_version` | PK: file_version_id | FKs: file_id -> public.file_record.file_id | model: file_version | rows: business (868) | -
- `public.language` | PK: language_id | FKs: none | model: language | rows: config (4) | -
- `public.manual_milestone` | PK: id | FKs: none | model: manual_milestone | rows: business (13) | -
- `public.milestone_definition` | PK: id | FKs: module_code -> master.app_modules.module_code | model: milestone_definition | rows: config (83) | unique: [milestone_definition_module_code_milestone_code_key]
- `public.milestone_dependency` | PK: id | FKs: milestone_id -> public.milestone_definition.id, required_milestone_id -> public.milestone_definition.id | model: milestone_dependency | rows: business (51) | unique: [milestone_dependency_milestone_id_required_milestone_id_key]
- `public.model_has_permission` | PK: permission_id, model_type, model_id | FKs: permission_id -> public.permission.permission_id | model: model_has_permission | rows: empty (0) | -
- `public.model_has_role` | PK: role_id, model_type, model_id | FKs: role_id -> public.role.role_id | model: model_has_role | rows: config (26) | -
- `public.notification_log` | PK: id | FKs: none | model: notification_log | rows: business (2340) | -
- `public.notification_preference` | PK: id | FKs: none | model: notification_preference | rows: business (1) | -
- `public.notification_rule` | PK: id | FKs: event_id -> public.event_registry.id, template_id -> public.notification_template.id | model: notification_rule | rows: config (9) | -
- `public.notification_template` | PK: id | FKs: none | model: notification_template | rows: config (6) | -
- `public.otp_session` | PK: id | FKs: user_id -> public.user.user_id | model: otp_session | rows: business (696) | -
- `public.outbox_events` | PK: id | FKs: none | model: outbox_events | rows: business (4922) | -
- `public.permission` | PK: permission_id | FKs: none | model: permission | rows: config (346) | -
- `public.process` | PK: id | FKs: claimed_by -> public.user.user_id | model: process | rows: business (72) | unique: [uq_process_entity_flow]
- `public.role` | PK: role_id | FKs: none | model: role | rows: config (13) | -
- `public.role_has_permission` | PK: role_id, permission_id | FKs: permission_id -> public.permission.permission_id, role_id -> public.role.role_id | model: role_has_permission | rows: config (1100) | -
- `public.sys_config` | PK: id | FKs: none | model: sys_config | rows: config (7) | -
- `public.timeline_event` | PK: id | FKs: none | model: timeline_event | rows: business (4) | -
- `public.translation` | PK: translation_id | FKs: language_id -> public.language.language_id | model: translation | rows: config (14132) | -
- `public.user` | PK: user_id | FKs: tenant_id -> master.tenant.tenant_id | model: user | rows: business (30) | unique: [user_employee_id_key, user_username_key]
- `public.user_org_scope` | PK: id | FKs: area_cd -> master.area.area_cd, mine_cd -> master.mine.mine_cd, user_id -> public.user.user_id | model: user_org_scope | rows: business (55) | triggers: [trg_val_mine_area]; check: [chk_scope_consistency]
- `public.workflow_action` | PK: id | FKs: actor_id -> public.user.user_id, in_reply_to -> public.workflow_action.id, process_id -> public.process.id | model: workflow_action | rows: business (42) | check: [chk_workflow_action_justification]

**Views in `public`**:
- `public.employment_application` [VIEW] | model: NO-MODEL | read-only database view
- `public.nominee_pool` [VIEW] | model: NO-MODEL | read-only database view
- `public.nominee_pool_contribution` [VIEW] | model: NO-MODEL | read-only database view
- `public.rnr_asset_payroll` [VIEW] | model: NO-MODEL | read-only database view

### Schema: `rnr` (8 tables, 0 views)

- `rnr.colony` | PK: colony_id | FKs: mouza_lgd -> master.mouza.mouza_lgd, proj_cd -> master.project.proj_cd | model: colony | rows: business (1) | unique: [colony_colony_code_key]
- `rnr.colony_plot` | PK: id | FKs: allotted_paf_id -> paf.paf_family.paf_id | model: colony_plot | rows: business (3) | unique: [uq_colony_plot]
- `rnr.payroll` | PK: id | FKs: acq_mode_id -> master.acqu_mode.acq_mode_id, proposal_id -> acquisition.acq_proposal.proposal_id | model: payroll | rows: business (2) | check: [chk_rp_state]
- `rnr.payroll_family_materialization` | PK: payroll_id, paf_id | FKs: none | model: payroll_family_materialization | rows: business (6) | -
- `rnr.payroll_line` | PK: id | FKs: asset_type_id -> master.asset_type.asset_type_id | model: payroll_line | rows: business (8) | unique: [uq_rnr_line_asset]; check: [chk_rnl_amount, chk_rnl_asset_link, chk_rnl_kind...]
- `rnr.plot_allotment` | PK: allotment_id | FKs: paf_id -> paf.paf_family.paf_id | model: plot_allotment | rows: business (3) | unique: [plot_allotment_allotment_ref_key]
- `rnr.resettlement_candidate` | PK: candidate_id | FKs: payroll_id -> rnr.payroll_family_materialization.paf_id, paf_id -> rnr.payroll_family_materialization.paf_id, paf_id -> rnr.payroll_family_materialization.payroll_id, payroll_id -> rnr.payroll_family_materialization.payroll_id, paf_id -> paf.paf_family.paf_id, proj_cd -> master.project.proj_cd, proposal_id -> acquisition.acq_proposal.proposal_id | model: resettlement_candidate | rows: empty (0) | check: [chk_resettlement_candidate_status]
- `rnr.vulnerability_rate` | PK: rate_id | FKs: none | model: vulnerability_rate | rows: config (4) | unique: [uq_vuln]

## Appendix A: Compact Foreign Key Map

> Verification of the core database convention: `Column Name (FK) == Column Name (Target PK)`.

| Source Column | Target Column | Constraint Name | Status |
|---|---|---|---|
| `acquisition.acq_proposal.acq_mode_id` | `master.acqu_mode.acq_mode_id` | `acq_proposal_fk_mode` | COMPLIANT |
| `acquisition.acq_proposal.area_cd` | `master.area.area_cd` | `acq_proposal_fk_area` | COMPLIANT |
| `acquisition.acq_proposal.mine_cd` | `master.mine.mine_cd` | `acq_proposal_fk_mine` | COMPLIANT |
| `acquisition.acq_proposal.proj_cd` | `master.project.proj_cd` | `acq_proposal_fk_proj` | COMPLIANT |
| `acquisition.mode_fork_reaction.acq_mode_id` | `master.acqu_mode.acq_mode_id` | `mode_fork_reaction_acq_mode_id_fkey` | COMPLIANT |
| `acquisition.plot_schedule_land_type.landt_id` | `master.landtype.landt_id` | `plot_schedule_land_type_landt_id_fkey` | COMPLIANT |
| `acquisition.plot_schedule_land_type.schedule_id` | `acquisition.plot_schedule.schedule_id` | `fk_slt_schedule` | COMPLIANT |
| `acquisition.plot_schedule_land_type.sub_landt_id` | `master.landtype.landt_id` | `plot_schedule_land_type_sub_landt_id_fkey` | APPROVED_EXCEPTION (multi-role reference) |
| `acquisition.plot_schedule.mouza_lgd` | `master.mouza.mouza_lgd` | `fk_schedule_mouza` | COMPLIANT |
| `acquisition.plot_schedule.plot_id` | `master.land_plot.plot_id` | `plot_schedule_plot_id_fkey` | COMPLIANT |
| `acquisition.plot_schedule.proposal_id` | `acquisition.acq_proposal.proposal_id` | `fk_schedule_proposal` | COMPLIANT |
| `audit.activity_log.application_log_id` | `audit.application_log.id` | `fk_activity_application_log` | VIOLATION: FK column 'application_log_id' does not match target PK 'id' |
| `claims.form_i_claim_plot.form_i_claim_id` | `claims.form_i_claim.id` | `fk_form_i_claim_plot_claim` | VIOLATION: FK column 'form_i_claim_id' does not match target PK 'id' |
| `claims.share_register.share_id` | `master.khatian_share.share_id` | `share_register_khatian_share_id_fkey` | COMPLIANT |
| `disbursement.annuity_installment.order_id` | `disbursement.order.order_id` | `annuity_installment_order_id_fkey` | COMPLIANT |
| `disbursement.annuity_installment.schedule_id` | `disbursement.annuity_schedule.schedule_id` | `annuity_installment_schedule_id_fkey` | COMPLIANT |
| `disbursement.form_d_ledger.order_id` | `disbursement.order.order_id` | `form_d_ledger_order_id_fkey` | COMPLIANT |
| `disbursement.order_line.order_id` | `disbursement.order.order_id` | `order_line_order_id_fkey` | COMPLIANT |
| `disbursement.order_line.share_reg_id` | `claims.share_register.share_reg_id` | `fk_order_line_share_reg` | COMPLIANT |
| `disbursement.order.court_id` | `master.court_account.court_id` | `order_court_id_fkey` | COMPLIANT |
| `disbursement.order.proposal_id` | `acquisition.acq_proposal.proposal_id` | `order_proposal_id_fkey` | COMPLIANT |
| `edx.exchange.exchange_type` | `master.external_exchange_type.exchange_type` | `exchange_exchange_type_fkey` | COMPLIANT |
| `edx.exchange.party_id` | `master.external_party.party_id` | `exchange_party_id_fkey` | COMPLIANT |
| `employment.application.pool_id` | `employment.nominee_pool.pool_id` | `fk_application_nominee_pool` | COMPLIANT |
| `employment.application.proj_cd` | `master.project.proj_cd` | `fk_application_project` | COMPLIANT |
| `employment.nominee_pool_contribution.pool_id` | `employment.nominee_pool.pool_id` | `nominee_pool_contribution_pool_id_fkey` | COMPLIANT |
| `employment.nominee_pool_contribution.share_reg_id` | `claims.share_register.share_reg_id` | `fk_contribution_share_reg` | COMPLIANT |
| `employment.nominee_pool.owner_id` | `master.land_owner.owner_id` | `fk_nominee_pool_owner` | COMPLIANT |
| `employment.nominee_pool.proj_cd` | `master.project.proj_cd` | `nominee_pool_proj_cd_fkey` | COMPLIANT |
| `employment.pool_contribution.form_i_claim_id` | `claims.form_i_claim.id` | `pool_contribution_form_i_claim_id_fkey` | VIOLATION: FK column 'form_i_claim_id' does not match target PK 'id' |
| `employment.pool_contribution.pool_id` | `employment.nominee_pool.pool_id` | `pool_contribution_pool_id_fkey` | COMPLIANT |
| `employment.pool_contribution.share_reg_id` | `claims.share_register.share_reg_id` | `pool_contribution_share_reg_id_fkey` | COMPLIANT |
| `master.area.state_lgd` | `master.state.state_lgd` | `fk_area_state` | COMPLIANT |
| `master.checklist_requirement_rule.module_code` | `master.app_modules.module_code` | `fk_chklist_module` | COMPLIANT |
| `master.comp_rate_config.acq_mode_id` | `master.acqu_mode.acq_mode_id` | `comp_rate_config_acq_mode_id_fkey` | COMPLIANT |
| `master.khatian_plot.khatian_id` | `master.khatian.khatian_id` | `khatian_plot_khatian_id_fkey` | COMPLIANT |
| `master.khatian_plot.plot_id` | `master.land_plot.plot_id` | `khatian_plot_plot_id_fkey` | COMPLIANT |
| `master.khatian_share.khatian_id` | `master.khatian.khatian_id` | `khatian_share_khatian_id_fkey` | COMPLIANT |
| `master.khatian_share.khatian_plot_id` | `master.khatian_plot.khatian_plot_id` | `khatian_share_khatian_plot_id_fkey` | COMPLIANT |
| `master.khatian_share.owner_id` | `master.land_owner.owner_id` | `khatian_share_owner_id_fkey` | COMPLIANT |
| `master.mine.area_cd` | `master.area.area_cd` | `fk_mine_area` | COMPLIANT |
| `master.mutation_share.mutation_id` | `master.mutation.mutation_id` | `mutation_share_mutation_id_fkey` | COMPLIANT |
| `master.mutation_share.original_owner_id` | `master.land_owner.owner_id` | `mutation_share_original_owner_id_fkey` | APPROVED_EXCEPTION (multi-role reference) |
| `master.mutation_share.share_id` | `master.khatian_share.share_id` | `mutation_share_khatian_share_id_fkey` | COMPLIANT |
| `master.mutation.ecl_owner_id` | `master.land_owner.owner_id` | `mutation_ecl_owner_id_fkey` | APPROVED_EXCEPTION (multi-role reference) |
| `master.mutation.proposal_id` | `acquisition.acq_proposal.proposal_id` | `mutation_proposal_id_fkey` | COMPLIANT |
| `master.plot_gis_mapping.gis_plot_id` | `master.gis_plot.gis_plot_id` | `plot_gis_mapping_gis_plot_id_fkey` | COMPLIANT |
| `master.plot_gis_mapping.plot_id` | `master.land_plot.plot_id` | `plot_gis_mapping_plot_id_fkey` | COMPLIANT |
| `master.plot_purchase_status.gis_plot_id` | `master.gis_plot.gis_plot_id` | `plot_purchase_status_gis_plot_id_fkey` | COMPLIANT |
| `master.plot_purchase_status.plot_id` | `master.land_plot.plot_id` | `plot_purchase_status_plot_id_fkey` | COMPLIANT |
| `master.proj_aprv_location.aprv_cd` | `master.proj_aprv.aprv_cd` | `fk_proj_aprv_location_aprv` | COMPLIANT |
| `master.proj_aprv.proj_cd` | `master.project.proj_cd` | `fk_proj_aprv_project` | COMPLIANT |
| `master.project_mine.mine_cd` | `master.mine.mine_cd` | `fk_project_mine_mine` | COMPLIANT |
| `master.project_mine.proj_cd` | `master.project.proj_cd` | `fk_project_mine_proj` | COMPLIANT |
| `master.project.gis_plot_id` | `master.gis_plot.gis_plot_id` | `project_gis_plot_id_fkey` | COMPLIANT |
| `master.project.tenant_id` | `master.tenant.tenant_id` | `fk_project_tenant` | COMPLIANT |
| `master.sor_rate.asset_type_id` | `master.asset_type.asset_type_id` | `sor_rate_asset_type_id_fkey` | COMPLIANT |
| `paf.import_quarantine.proposal_id` | `acquisition.acq_proposal.proposal_id` | `import_quarantine_proposal_id_fkey` | COMPLIANT |
| `paf.paf_asset.paf_id` | `paf.paf_family.paf_id` | `paf_asset_paf_id_fkey` | COMPLIANT |
| `paf.paf_asset.superseded_by` | `paf.paf_asset.asset_id` | `paf_asset_superseded_by_fkey` | APPROVED_EXCEPTION (self-referential hierarchy / versioning chain) |
| `paf.paf_card.paf_id` | `paf.paf_family.paf_id` | `paf_card_paf_id_fkey` | COMPLIANT |
| `paf.paf_card.superseded_by` | `paf.paf_card.card_id` | `paf_card_superseded_by_fkey` | APPROVED_EXCEPTION (self-referential hierarchy / versioning chain) |
| `paf.paf_family_member.owner_id` | `master.land_owner.owner_id` | `fk_paf_family_member_owner` | COMPLIANT |
| `paf.paf_family_member.paf_id` | `paf.paf_family.paf_id` | `paf_family_member_paf_id_fkey` | COMPLIANT |
| `paf.paf_family.owner_id` | `master.land_owner.owner_id` | `fk_paf_family_owner` | COMPLIANT |
| `paf.paf_family.proj_cd` | `master.project.proj_cd` | `fk_paf_family_project` | COMPLIANT |
| `paf.paf_family.proposal_id` | `acquisition.acq_proposal.proposal_id` | `fk_paf_family_proposal` | COMPLIANT |
| `paf.paf_family.superseded_by` | `paf.paf_family.paf_id` | `paf_family_superseded_by_fkey` | APPROVED_EXCEPTION (self-referential hierarchy / versioning chain) |
| `paf.paf_family.supersedes_id` | `paf.paf_family.paf_id` | `paf_family_supersedes_id_fkey` | APPROVED_EXCEPTION (self-referential hierarchy / versioning chain) |
| `payroll.compensation_payroll_line.claim_id` | `claims.form_i_claim.id` | `compensation_payroll_line_claim_id_fkey` | VIOLATION: FK column 'claim_id' does not match target PK 'id' |
| `payroll.compensation_payroll_line.payroll_id` | `payroll.compensation_payroll.id` | `compensation_payroll_line_payroll_id_fkey` | VIOLATION: FK column 'payroll_id' does not match target PK 'id' |
| `payroll.compensation_payroll.acq_mode_id` | `master.acqu_mode.acq_mode_id` | `compensation_payroll_acq_mode_id_fkey` | COMPLIANT |
| `payroll.compensation_payroll.proj_cd` | `master.project.proj_cd` | `fk_compensation_payroll_project` | COMPLIANT |
| `payroll.compensation_payroll.proposal_id` | `acquisition.acq_proposal.proposal_id` | `compensation_payroll_proposal_id_fkey` | COMPLIANT |
| `possession.encroachment.proposal_id` | `acquisition.acq_proposal.proposal_id` | `encroachment_proposal_id_fkey` | COMPLIANT |
| `possession.possession_proposal.proposal_id` | `acquisition.acq_proposal.proposal_id` | `possession_proposal_proposal_id_fkey` | COMPLIANT |
| `possession.record.poss_proposal_id` | `possession.possession_proposal.poss_proposal_id` | `record_poss_proposal_id_fkey` | COMPLIANT |
| `possession.record.proposal_id` | `acquisition.acq_proposal.proposal_id` | `record_proposal_id_fkey` | COMPLIANT |
| `possession.record.superseded_by` | `possession.record.possession_id` | `record_superseded_by_fkey` | APPROVED_EXCEPTION (self-referential hierarchy / versioning chain) |
| `possession.sync_outbox.device_id` | `possession.mobile_device.device_id` | `sync_outbox_device_id_fkey` | COMPLIANT |
| `public.auth_reset_token.user_id` | `public.user.user_id` | `fk_reset_token_user` | COMPLIANT |
| `public.auth_session.user_id` | `public.user.user_id` | `auth_session_user_id_fkey` | COMPLIANT |
| `public.checklist_submission.chk_id` | `master.checklist_requirement_rule.chk_id` | `checklist_submission_chk_id_fkey` | COMPLIANT |
| `public.document_instance.generated_by` | `public.user.user_id` | `document_instance_generated_by_fkey` | VIOLATION: FK column 'generated_by' does not match target PK 'user_id' |
| `public.document_instance.pdf_file_id` | `public.file_record.file_id` | `document_instance_pdf_file_id_fkey` | APPROVED_EXCEPTION (multi-role reference) |
| `public.document_instance.template_code` | `public.document_template.template_code` | `document_instance_template_code_fkey` | COMPLIANT |
| `public.document_template_field.template_code` | `public.document_template.template_code` | `document_template_field_template_code_fkey` | COMPLIANT |
| `public.document_template_signature.template_code` | `public.document_template.template_code` | `document_template_signature_template_code_fkey` | COMPLIANT |
| `public.file_attachment.file_id` | `public.file_record.file_id` | `file_attachment_file_id_fkey` | COMPLIANT |
| `public.file_version.file_id` | `public.file_record.file_id` | `file_version_file_id_fkey` | COMPLIANT |
| `public.milestone_definition.module_code` | `master.app_modules.module_code` | `fk_milestone_module` | COMPLIANT |
| `public.milestone_dependency.milestone_id` | `public.milestone_definition.id` | `milestone_dependency_milestone_id_fkey` | VIOLATION: FK column 'milestone_id' does not match target PK 'id' |
| `public.milestone_dependency.required_milestone_id` | `public.milestone_definition.id` | `milestone_dependency_required_milestone_id_fkey` | VIOLATION: FK column 'required_milestone_id' does not match target PK 'id' |
| `public.model_has_permission.permission_id` | `public.permission.permission_id` | `model_has_permission_permission_id_fkey` | COMPLIANT |
| `public.model_has_role.role_id` | `public.role.role_id` | `model_has_role_role_id_fkey` | COMPLIANT |
| `public.notification_rule.event_id` | `public.event_registry.id` | `notification_rule_event_id_fkey` | VIOLATION: FK column 'event_id' does not match target PK 'id' |
| `public.notification_rule.template_id` | `public.notification_template.id` | `notification_rule_template_id_fkey` | VIOLATION: FK column 'template_id' does not match target PK 'id' |
| `public.otp_session.user_id` | `public.user.user_id` | `otp_session_user_id_fkey` | COMPLIANT |
| `public.process.claimed_by` | `public.user.user_id` | `process_claimed_by_fkey` | VIOLATION: FK column 'claimed_by' does not match target PK 'user_id' |
| `public.role_has_permission.permission_id` | `public.permission.permission_id` | `role_has_permission_permission_id_fkey` | COMPLIANT |
| `public.role_has_permission.role_id` | `public.role.role_id` | `role_has_permission_role_id_fkey` | COMPLIANT |
| `public.translation.language_id` | `public.language.language_id` | `translation_language_id_fkey` | COMPLIANT |
| `public.user_org_scope.area_cd` | `master.area.area_cd` | `user_org_scope_area_cd_fkey` | COMPLIANT |
| `public.user_org_scope.mine_cd` | `master.mine.mine_cd` | `user_org_scope_mine_cd_fkey` | COMPLIANT |
| `public.user_org_scope.user_id` | `public.user.user_id` | `user_org_scope_user_id_fkey` | COMPLIANT |
| `public.user.tenant_id` | `master.tenant.tenant_id` | `fk_user_tenant` | COMPLIANT |
| `public.workflow_action.actor_id` | `public.user.user_id` | `workflow_action_actor_id_fkey` | VIOLATION: FK column 'actor_id' does not match target PK 'user_id' |
| `public.workflow_action.in_reply_to` | `public.workflow_action.id` | `workflow_action_in_reply_to_fkey` | VIOLATION: FK column 'in_reply_to' does not match target PK 'id' |
| `public.workflow_action.process_id` | `public.process.id` | `workflow_action_process_id_fkey` | VIOLATION: FK column 'process_id' does not match target PK 'id' |
| `rnr.colony_plot.allotted_paf_id` | `paf.paf_family.paf_id` | `colony_plot_allotted_paf_id_fkey` | VIOLATION: FK column 'allotted_paf_id' does not match target PK 'paf_id' |
| `rnr.colony.mouza_lgd` | `master.mouza.mouza_lgd` | `colony_mouza_lgd_fkey` | COMPLIANT |
| `rnr.colony.proj_cd` | `master.project.proj_cd` | `colony_proj_cd_fkey` | COMPLIANT |
| `rnr.payroll_line.asset_type_id` | `master.asset_type.asset_type_id` | `payroll_line_asset_type_id_fkey` | COMPLIANT |
| `rnr.payroll.acq_mode_id` | `master.acqu_mode.acq_mode_id` | `payroll_acq_mode_id_fkey` | COMPLIANT |
| `rnr.payroll.proposal_id` | `acquisition.acq_proposal.proposal_id` | `payroll_proposal_id_fkey` | COMPLIANT |
| `rnr.plot_allotment.paf_id` | `paf.paf_family.paf_id` | `plot_allotment_paf_id_fkey` | COMPLIANT |
| `rnr.resettlement_candidate.paf_id` | `rnr.payroll_family_materialization.paf_id` | `fk_resettlement_candidate_mat` | COMPLIANT |
| `rnr.resettlement_candidate.paf_id` | `rnr.payroll_family_materialization.payroll_id` | `fk_resettlement_candidate_mat` | VIOLATION: FK column 'paf_id' does not match target PK 'payroll_id' |
| `rnr.resettlement_candidate.paf_id` | `paf.paf_family.paf_id` | `resettlement_candidate_paf_id_fkey` | COMPLIANT |
| `rnr.resettlement_candidate.payroll_id` | `rnr.payroll_family_materialization.paf_id` | `fk_resettlement_candidate_mat` | VIOLATION: FK column 'payroll_id' does not match target PK 'paf_id' |
| `rnr.resettlement_candidate.payroll_id` | `rnr.payroll_family_materialization.payroll_id` | `fk_resettlement_candidate_mat` | COMPLIANT |
| `rnr.resettlement_candidate.proj_cd` | `master.project.proj_cd` | `resettlement_candidate_proj_cd_fkey` | COMPLIANT |
| `rnr.resettlement_candidate.proposal_id` | `acquisition.acq_proposal.proposal_id` | `resettlement_candidate_proposal_id_fkey` | COMPLIANT |

- **FK Audit Summary**: 123 total FKs | 97 Compliant | 9 Approved Whitelist Exceptions | 17 Violations

## Appendix B: Anomaly Appendix

### 1. Dual-Schema Table Name Collisions
None detected. Zero table name collisions exist across all 13 schemas.

### 2. Tables Without Prisma Models (DB-Only)
- `public._prisma_migrations` (rows: 61) — unmapped base table (e.g. migration registry, internal sequence, or manual migration)

### 3. Models Without Tables (Prisma-Only Phantoms)
None detected. Zero phantom Prisma models exist (100% of models map to physical tables).

### 4. Epoch vs. Timestamptz Mismatches
None detected. Zero cross-family mismatches between Prisma BigInt and DB timestamptz across all columns.

### 5. PAN Hash Columns (Canonical Identity — Never FK'd)
In accordance with PRD §19.2 and the Justified Complexity Register (J8), citizen PAN identities are cryptographically protected via deterministic HMAC-SHA256 derivation (`sha256('PAN:' + upper(trim(pan)))`).
These columns are NEVER foreign-keyed in the database catalog; identity verification and cross-project anti-duplication are enforced via indexed query lookups and application-layer cryptographic guards.

- `acquisition.v_land_purchase_tally_report.pan_hash` (character) — unconstrained hashed identity column
- `citizen.account.pan_hash` (character) — unconstrained hashed identity column
- `claims.share_register.pan_hash` (character) — unconstrained hashed identity column
- `disbursement.annuity_schedule.current_payee_pan_hash` (character) — unconstrained hashed identity column
- `disbursement.entitlement_ledger.payee_pan_hash` (character) — unconstrained hashed identity column
- `disbursement.form_d_ledger.payee_pan_hash` (character) — unconstrained hashed identity column
- `disbursement.order.payee_pan_hash` (character) — unconstrained hashed identity column
- `employment.application.nominee_pan_hash` (character) — unconstrained hashed identity column
- `employment.nominee_pool.nominee_pan_hash` (character) — unconstrained hashed identity column
- `employment.pool_contribution.contributor_pan_hash` (character) — unconstrained hashed identity column
- `master.land_owner.pan_hash` (character) — unconstrained hashed identity column
- `paf.family.pan_hash` (character) — unconstrained hashed identity column
- `paf.import_quarantine.head_pan_hash` (character) — unconstrained hashed identity column
- `paf.paf_family.pan_hash` (character) — unconstrained hashed identity column
- `paf.paf_family_member.pan_hash` (character) — unconstrained hashed identity column
- `payroll.compensation_payroll_line.payee_pan_hash` (character) — unconstrained hashed identity column
- `public.bank_account.pan_hash` (character) — unconstrained hashed identity column
- `public.employment_application.nominee_pan_hash` (character) — unconstrained hashed identity column
- `rnr.payroll_line.payee_pan_hash` (character) — unconstrained hashed identity column

<!-- SNAPSHOT_DESCRIPTOR_SHA256: fd151edee570348456f022dfac258565ef6f4da00aa79a2fcea3c2b7f7c5ded4 -->
