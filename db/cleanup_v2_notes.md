# Cleanup Script v2 Notes

`db/cleanup_demo_data.sql` v2 — rewritten after v1 silently rolled back
(all demo data remained in the DB despite the script "running").

## Why v1 failed

Four independent bugs, each sufficient to abort the transaction:

| # | Bug | v1 (wrong) | v2 (verified via `pg_tables`) |
|---|-----|------------|-------------------------------|
| 1 | Project tables in wrong schema | `public."Project"`, `public."ProjAprv"`, `public."ProjAprvLocation"` | `master.project`, `master.proj_aprv`, `master.proj_aprv_location` |
| 2 | Log tables in wrong schema | `public.activity_log`, `public.application_log` | `audit.activity_log`, `audit.application_log` |
| 3 | FK-order violation | `public.nominee_pool` deleted before `public.employment_application` (FK → pool) | `employment_application` deleted first; both pool twins cleaned (`public.nominee_pool` + `employment.nominee_pool`) |
| 4 | FK-order violation | `disbursement.order` deleted before `order_line`/`annuity_*`/`entitlement_ledger` | children first, then `order`, then `order_sequence` |

Additional corrections: `paf_census_record` lives in `public` (not `paf`);
`form_i_claim`/`grievance` exist in both `claims` and `public` (both cleaned);
`master.project` deleted before `master.gis_plot` (`project.gis_boundary_id`
→ `gis_plot`).

## Verified schema map (pg_tables)

| Schema | Tables touched by cleanup |
|--------|---------------------------|
| `acquisition` | acq_proposal, plot_schedule, plot_schedule_history |
| `rnr` | payroll, payroll_line |
| `paf` | paf_family, paf_family_member, paf_asset, paf_id_sequence |
| `claims` | form_i_claim, grievance (public has twin legacy tables) |
| `employment` | nominee_pool (public has twin) |
| `possession` | record |
| `disbursement` | form_d_ledger (TRUNCATE — REVOKE-protected, needs owner), order, order_line, order_sequence, annuity_installment, annuity_schedule, entitlement_ledger |
| `master` | project, project_mine, proj_aprv, proj_aprv_location, land_plot, gis_plot, plot_gis_mapping, plot_purchase_status, satellite_freeze |
| `audit` | activity_log, application_log |
| `public` | workflow_task, workflow_review_task, workflow_action_history, workflow_transitions, timeline_event, deadline_tracker, manual_milestone, proposal_snapshot, checklist_submission, checklist_entity_context, entity_flag, process_step_tracking, process_instance, outbox_events, compensation_payroll(+line), employment_application, nominee_pool_contribution, paf_census_record, form_i_claim, grievance, captcha_*, otp_session, auth_session, auth_reset_token, download_log, audit_download, background_job, notification_log |

## Run

```bash
psql -U postgres -d <database> -f db/cleanup_demo_data.sql
```

Section 5 TRUNCATE requires the table owner because M38 revoked
DELETE/UPDATE on `disbursement.form_d_ledger` (append-only by design).

## After cleanup

```bash
npx tsx scripts/e2e-baseline.ts   # restores minimal M1 baseline
```

## Known data-quality follow-ups

- `master.mine` has NO FK to `master.area`; `master.area` has NO FK to
  `master.state`. One orphan exists: mine `354646 'ERTRERT'` → area
  `2332434` (does not exist).
  → **Resolved by `db/migrations/M42_master_org_hierarchy_fks.sql`**
  (deletes the orphan, then adds `fk_mine_area` + `fk_area_state`).
- Dashboard payroll row showed "Unknown Project" because demo payroll
  `PR-2026-0412` referenced `project_id = 'PROJ-01'` which no longer
  exists — cleaned by this script.

## After M42 runs

```bash
npx prisma db pull && npx prisma generate
```
to sync `schema.prisma` with the new relations (mine.area → area,
area.state → state).
