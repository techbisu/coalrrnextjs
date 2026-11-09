# COALRR Tenant Lineage Matrix

Status: design baseline for RLS implementation
Database: `coalrrnextjsv2`
Tenant root: `master.tenant.tenant_id`

## Direct tenant ownership

| Table | Tenant path | Current state | RLS disposition |
|---|---|---|---|
| `master.project` | `project.tenant_id -> tenant.tenant_id` | 4/4 rows have tenant `ecl` | Tenant policy on direct column |
| `public.user` | `user.tenant_id -> tenant.tenant_id` | 31/31 rows have tenant `ecl` | Tenant policy on direct column |
| `master.tenant` | Root table | 2 configuration rows | Controlled shared/admin read |

## Project-derived tenant ownership

These tables do not carry `tenant_id`; their tenant is derived through `proj_cd -> master.project.proj_cd`.

| Domain | Tables | RLS predicate source |
|---|---|---|
| Acquisition | `acquisition.acq_proposal`, `acquisition.plot_schedule`, `acquisition.plot_schedule_history`, `acquisition.plot_schedule_land_type`, `acquisition.mode_fork_reaction`, `acquisition.proposal_snapshot` | proposal/project lineage |
| PAF | `paf.paf_family`, `paf.paf_family_member`, `paf.paf_asset`, `paf.paf_card`, `paf.import_quarantine` | family/proposal/project lineage |
| Payroll | `payroll.compensation_payroll`, `payroll.compensation_payroll_line` | payroll/proposal/project lineage |
| Employment | `employment.application`, `employment.nominee_pool`, `employment.nominee_pool_contribution` | `proj_cd` or pool lineage |
| R&R | `rnr.colony`, `rnr.colony_plot`, `rnr.plot_allotment`, `rnr.payroll`, `rnr.payroll_line` | colony/payroll/project lineage |
| Disbursement | `disbursement.order`, `disbursement.order_line`, `disbursement.form_d_ledger`, `disbursement.entitlement_ledger`, `disbursement.annuity_schedule`, `disbursement.annuity_installment`, `disbursement.workflow_freeze` | order/proposal/project lineage |
| Possession | `possession.record`, `possession.sync_outbox`, `possession.mobile_device` | possession/proposal/project lineage |
| External exchange | `edx.exchange` | exchange party/entity source lineage |

## Shared reference/configuration data

These tables do not have a reliable tenant key and should not receive fabricated tenant predicates:

- `master.area`, `master.block`, `master.district`, `master.state`, `master.village`, `master.mouza`, `master.ps`;
- `master.mine`, `master.landclass`, `master.landtype`, `master.asset_type`, `master.owner_type`;
- rate, workflow, checklist, language, translation, permission, role, and module configuration tables;
- read-only views derived exclusively from shared reference data.

They should be read-only to the application role where possible, with write access restricted to configuration/admin paths.

## Separate security realms

| Realm | Tables | Boundary |
|---|---|---|
| Enterprise | `public.user`, enterprise business tables | `app.tenant_id` plus explicit organizational scope |
| Citizen | `citizen.account`, `citizen.session`, `citizen.consent` | Citizen identity/owner relationship; not enterprise tenant RLS |
| Audit | `audit.activity_log`, `audit.application_log`, `audit.signed_url_log` | Derive tenant from event subject or store immutable tenant context at write time |
| Outbox | `public.outbox_events` | Store tenant context in event payload/row; worker must set it before processing |

## Organizational scope

`public.user_org_scope` provides `HQ`, `AREA`, and `UNIT` scope using `area_cd`, `mine_cd`, and `effective_to`. This is an authorization boundary inside a tenant, not a substitute for tenant RLS.

A user with no active scope is denied. It must never be interpreted as HQ.

## RLS context contract

Every tenant transaction must set these transaction-local settings before tenant queries:

```sql
SELECT set_config('app.tenant_id', '<tenant>', true);
SELECT set_config('app.user_id', '<user>', true);
SELECT set_config('app.access_mode', 'user|worker|admin', true);
```

Missing context must produce no tenant rows. The production application role must be a non-superuser and must not own the protected tables.

## Remaining design gates

1. Confirm the exact FK path for every listed derived table before writing policies.
2. Decide whether audit/outbox rows receive a direct immutable `tenant_id` column or derive it from their source entity.
3. Add tenant context to every request transaction and BullMQ worker transaction.
4. Add tenant A/B, missing-context, expired-scope, worker, admin, and citizen/enterprise isolation tests.
5. Apply RLS only after production-role details and a reviewed forward-only SQL migration are available.
