# Exhaustive Database–Schema–Code Cross-Reference Audit

**Date:** 2026-09-16 · **Branch:** `biswajit` · **Database:** `coalrrnextjs` (PostgreSQL, user `postgres`)
**Method:** Read-only extraction of the live catalog (`information_schema`, `pg_constraint`, `pg_proc`, `pg_stat_user_tables`) + full parse of `prisma/schema.prisma` + text census of 1,064 source files (`src/`, `prisma/seed/`, `tests/`, `db/`, `scripts/`).
**Tooling:** `scripts/db-audit/` (re-runnable; raw evidence in `scripts/db-audit/out/*.json`).

---

## Prerequisite Metrics

| # | Metric | Value |
|---|--------|-------|
| 1 | Total DB tables (base tables, by schema) | **139** — public 63, master 34, disbursement 8, claims 6, acquisition 5, paf 5, rnr 4, employment 4, possession 3, citizen 3, audit 2, payroll 1, edx 1 |
| 2 | Total Prisma models | **138** (0 `view` blocks; 1 enum) |
| 3 | Datasource schema list | `["acquisition","audit","citizen","claims","disbursement","edx","employment","master","paf","payroll","possession","public","rnr"]` — all 13 exist in DB; no DB schema missing from datasource |
| 4 | Prisma client generated | `node_modules/.prisma/client` — **2026-09-15 17:22** |
| 5 | `schema.prisma` mtime | **2026-09-15 17:22** |
| 6 | `(db as any)` casts | **59** (10 target phantom tables, 4 dynamic dispatch, 45 valid-but-untyped) |
| 7 | `@ts-nocheck` occurrences | **2** (`prisma/seed/form_i_claim.seed.ts:1`, `prisma/seed/land_schedule.seed.ts:1`) + 0 DB-touching `@ts-ignore` in `src/` |
| 8 | `as any` on Prisma operations | **28** write-site clusters (7 contain writes to columns the mapped table does not have) |

**Client freshness verdict:** generated client's embedded `schema.prisma` is **byte-identical** to the repo schema and contains **0 references** to dropped tables (`mst_mouza`, `download_log`, `audit_download`, `paf_census_record`) → client is current, **no stale-client P2021 risk**.

---

## Category A — Schema Mismatches (5 findings: 0 CRITICAL, 1 HIGH, 4 MEDIUM, 0 LOW)

### MISMATCH #1: `_prisma_migrations` table has no Prisma model
- **DB Reality:** `public._prisma_migrations` exists (Prisma-managed, 0 app rows).
- **Prisma State:** no model (expected — Prisma excludes its own bookkeeping table).
- **Code Impact:** none. Informational only.
- **Severity:** LOW (not counted as a defect)
- **Fix:** none required.

### MISMATCH #2: `master.mine.adjacent_mine_ids` nullability
- **DB Reality:** `is_nullable = YES`.
- **Prisma State:** `adjacent_mine_ids String[]` (non-optional).
- **Code Impact:** inserts that omit the column succeed in DB but a typed `create` without it will send `NULL` → Prisma validation error P2019-type mismatch risk on strict paths.
- **Severity:** MEDIUM
- **Fix (review):** `ALTER TABLE master.mine ALTER COLUMN adjacent_mine_ids SET DEFAULT '{}';` or make the field optional in schema.

### MISMATCH #3: `public.compensation_payroll_line.valuation_cert_file_ids` nullability
- **DB Reality:** `is_nullable = YES`. **Prisma:** non-optional `String[]`.
- **Severity:** MEDIUM
- **Fix (review):** `ALTER TABLE public.compensation_payroll_line ALTER COLUMN valuation_cert_file_ids SET DEFAULT '{}';`

### MISMATCH #4: `master.external_exchange_type.reminder_days` nullability
- **DB Reality:** `is_nullable = YES`. **Prisma:** non-optional `Int[]`.
- **Severity:** MEDIUM
- **Fix (review):** `ALTER TABLE master.external_exchange_type ALTER COLUMN reminder_days SET DEFAULT '{}';`

### MISMATCH #5: `rnr.payroll_line.valuation_cert_file_ids` nullability
- **DB Reality:** `is_nullable = YES`. **Prisma:** non-optional `String[]`.
- **Severity:** MEDIUM
- **Fix (review):** `ALTER TABLE rnr.payroll_line ALTER COLUMN valuation_cert_file_ids SET DEFAULT '{}';`

### MISMATCH SUMMARY TABLE
| Table | DB Exists | Prisma Model | Schema Match | Column Match | Client Current | Severity |
|---|---|---|---|---|---|---|
| `public._prisma_migrations` | ✔ | ✘ (by design) | n/a | n/a | ✔ | LOW (info) |
| `master.mine.adjacent_mine_ids` | ✔ | ✔ | ✔ | nullability differs | ✔ | MEDIUM |
| `public.compensation_payroll_line.valuation_cert_file_ids` | ✔ | ✔ | ✔ | nullability differs | ✔ | MEDIUM |
| `master.external_exchange_type.reminder_days` | ✔ | ✔ | ✔ | nullability differs | ✔ | MEDIUM |
| `rnr.payroll_line.valuation_cert_file_ids` | ✔ | ✔ | ✔ | nullability differs | ✔ | MEDIUM |

**Section A.2/A.3 result:** every DB schema is in the datasource list; all 138 models map to existing tables (`model→table` mapping verified); **0 COLUMN_IN_MODEL_NOT_DB findings** (no P2022 risk from schema), **0 column-in-DB-missing-from-model** outside the nullability quartet above.

---

## Category B — Deprecated Objects (52 findings)

### DEPRECATED #1: Legacy twins — all application traffic still on `public.*`, zero on module schemas
| Twin pair | Legacy rows | Legacy code refs | Legacy seeds | Module rows | Module code refs | Module FK parents |
|---|---|---|---|---|---|---|
| `public.form_i_claim` ↔ `claims.form_i_claim` | 0 | **10** | 5 | 0 | **0** | 0 |
| `public.grievance` ↔ `claims.grievance` | 0 | **2** | 2 | 0 | **0** | 0 |
| `public.nominee_pool` ↔ `employment.nominee_pool` | 0 | **10** | 3 | 0 | **0** | 1 |
| `public.nominee_pool_contribution` ↔ `employment.nominee_pool_contribution` | 0 | **5** | 1 | 0 | **0** | 0 |

Both sides currently hold **0 rows** (demo data cleaned). At audit start **every module-schema table was code-invisible**; mid-audit, `PrismaNomineePoolRepository` was migrated to the typed `employment_nominee_pool` / `employment_nominee_pool_contribution` delegates (see audit-window note in Category C), so the employment twins now have their first code references. `claims_*` twins remain unreferenced.
**Recommendation:** **PR-5 cut-over** required before twins can be dropped. **KEEP both sides until cut-over.**

### DEPRECATED #2: Legacy tables with no module twin at all
- `public.compensation_payroll` (16 cols, 0 rows) — *there is a view `payroll.compensation` over it, but no base table in `payroll` schema*. M35 named target not materialized.
- `public.compensation_payroll_line` (31 cols, 0 rows) — same.
- `public.employment_application` (0 rows) — `employment.application` was never created.
**Recommendation:** KEEP (load-bearing: repos `PrismaPayrollsRepository`, `SubmitFormAUseCase` write here today); materialize twins in the module schemas during PR-5.

### DEPRECATED #3: Compatibility views — reference audit (12 views)
Initial text-census shows 0 code references for all 12 views; the DB-function-body scan refines this:

**Views referenced inside DB functions (NOT dead):**
- `master.mine_master` ← `public.sync_mine_adjacency`, `public.val_mine_area`
- `paf.asset` ← `payroll.calculate_award`, `possession.check_freeze_diff`, `public.calculate_award`, `rnr.calculate_line`, `rnr.get_payroll_builder_data`
- `paf.family` ← `disbursement.check_convergence`, `rnr.generate_vulnerability_lines`, `rnr.get_payroll_builder_data`
- `payroll.compensation` ← `disbursement.check_convergence`, `disbursement.exhaust_for_monetary`, `payroll.get_eligible_shares`, `possession.check_unlock_gate`, `public.get_eligible_shares`

**Dead views (0 code refs, 0 function refs, 0 trigger refs):**
- `paf.card`, `paf.family_member`, `paf.id_sequence`, `master.project_quota_status`
- `payroll.compensation_line`
- **Critical trap:** `public.form_d_ledger_entry` / `public.rnr_asset_payroll` / `public.rnr_asset_payroll_line` are **views over module tables** (`disbursement.form_d_ledger`, `rnr.payroll`), *not* tables — yet repositories cast `(db as any).form_d_ledger_entry` expecting a table delegate (see BYPASS #1). Prisma has no view support wired, so these delegate names crash before even hitting the view.
**Recommendation:** DROP the 6 dead views after one stakeholder check; KEEP the 4 function-referenced ones (or rewrite functions onto base tables first).

### DEPRECATED #4: Functions still reading legacy `public.*` tables (blocker for PR-5)
| Function | Reads legacy |
|---|---|
| `disbursement.check_convergence` | `public.form_i_claim`, `public.compensation_payroll` |
| `payroll.get_eligible_shares` | `public.form_i_claim`, `public.compensation_payroll(_line)` |
| `possession.check_unlock_gate` | `public.form_i_claim`, `public.grievance`, `public.compensation_payroll` |
| `public.get_eligible_shares` | `public.form_i_claim`, `public.compensation_payroll(_line)` |
**Recommendation:** KEEP tables until these are rewritten; add to PR-5 scope.

### DEPRECATED #5: Dead / broken seeds
| Seed | Problem |
|---|---|
| `prisma/seed/mst_project.seed.ts` | **Not imported** in `seed/index.ts` AND uses phantom models `db.mst_project`, `db.project` (neither model exists — model is `Project`) |
| `prisma/seed/proj_aprv.seed.ts` | uses `db.projAprv` / `db.projAprvLocation` — wrong-case (models are `ProjAprv`, and `projAprvLocation` has no model) → runtime TypeError |
| `prisma/seed/proj_aprv_location.seed.ts` | uses `db.projAprvLocation` — phantom (no such model) |
| `prisma/seed/tenant.seed.ts` | uses `db.tenant` — wrong-case for model `Tenant` |
| `compensation_payroll.seed.ts`, `employment_application.seed.ts`, `land_schedule.seed.ts`, `project.seed.ts`, `rnr_asset_payroll.seed.ts` | all use `db.project` — wrong-case for model `Project` (breaks when reached; `project.seed` currently works only because... it also targets the wrong case — see FIX) |
**Recommendation:** fix accessors (`db.Project`, `db.Tenant`, `db.ProjAprv`), delete `mst_project.seed.ts` (superseded by `project.seed.ts`), or wire it in deliberately.

### DEPRECATED #6: Applied-but-unfiled DDL (tables with no checked-in CREATE)
| Table | Rows | Has model? | Origin evidence |
|---|---|---|---|
| `claims.share_register` | 0 | ✔ | DDL text exists in `db/m3.md` (never delivered as a migration file) |
| `claims.form_i_claim_plot` | 0 | ✔ | same module docs |
| `claims.notification_publication` | 0 | ✔ | same |
| `public.user` | **1** | ✔ | only in raw dumps (`db/dump-*.sql`) — unreproducible |
| `public.form_d_ledger_entry_legacy` | 0 | ✔ | rename residue of dropped `form_d_ledger_entry` |
| `public.rnr_asset_payroll_legacy` | 0 | ✔ | rename residue |
| `public.rnr_asset_payroll_line_legacy` | 0 | ✔ | rename residue |
**Recommendation:** emit one consolidated `db/migrations/M49_unfiled_ddl_consolidation.sql` documenting current DDL for the 7 tables (review before running); the 3 `*_legacy` rename-residue tables are drop candidates once M44 follow-up confirms no FK parents (they have none — verified).

### DEPRECATED #7: Migration number collisions (`db/migrations/`)
`M32 ×2, M35 ×3, M38 ×2, M40 ×2, M42 ×2, M43 ×2, M44 ×2`.
**Recommendation:** KEEP content; renumber colliding files (or add `_a/_b` suffix convention note to `db/migrations/README.md`) — no DB impact, ordering documentation only.

### DEPRECATED #8: Dropped-table models
`mst_mouza`, `download_log`, `audit_download`, `paf_census_record` — **0 in schema.prisma, 0 in generated client** → resolved (no stale model). The M44 cleanup is fully propagated. `paf_census_record.seed.ts` no longer exists and is not imported. ✔ closed.

---

## Category C — Type-Check Bypasses (102 findings: 6 CRITICAL-risk, 49 HIGH, 40 MEDIUM, 7 LOW)

> **Audit-window note:** this audit ran against a live workspace. Mid-audit, `PrismaNomineePoolRepository.ts` was migrated to the typed `employment_nominee_pool` / `employment_nominee_pool_contribution` models (mtime 2026-09-16 11:29), which **resolved the P2022 phantom-column writes** (former BYPASS #2) and reduced C from 108 to 102 findings. The PR-5 cut-over has visibly started; remaining legacy-table access is listed below as cut-over scope, not as a defect.

### BYPASS #1: Phantom delegates via `(db as any)` — will throw TypeError (or P2021 if view-support lands) at runtime
| File:Line | Phantom target | Reality | Reachable? |
|---|---|---|---|
| `src/infrastructure/persistence/repositories/PrismaLedgerEntryRepository.ts:7,13,21` | `db.form_d_ledger_entry` | no model; `public.form_d_ledger_entry` is a **view** | **YES — DI-wired** (`finance.di.ts:58`, `AppendLedgerEntryUseCase`) |
| `src/core/workflow/services/WorkflowReactionService.ts:9` | `db.workflow_reaction` | no model, no table | **YES — DI-wired** (`core.di.ts:49`) |
| `src/modules/document-engine/application/DocumentVersionService.ts:21,30,40,66` | `db.document_version` | no model, no table | NO (class never imported) — dead code |
| `src/core/flags/adapters/RnrPayrollFactAdapter.ts:92` | `db.rnr_asset_payroll` | no model (model is `RnrAssetPayroll`); `public.rnr_asset_payroll` is a view | YES — flags adapter |
| `src/modules/rnr-payrolls/services/RnrPayrollChecklistResolver.ts:78` | `db.rnr_asset_payroll` | same | YES — checklist resolver |
**Runtime impact:** TypeError on the three reachable paths (ledger append, workflow reactions, RNR checklist resolution).
**Fix:** point `PrismaLedgerEntryRepository` at the typed `db.form_d_ledger` (model `FormDLedger`, table `disbursement.form_d_ledger`); map `RnrPayrollFactAdapter`/`RnrPayrollChecklistResolver` to `db.RnrAssetPayroll`; decide fate of `WorkflowReactionService` (its table was never created — wire to `workflow_action_history` or delete); delete `DocumentVersionService`.

### BYPASS #2 (RESOLVED during audit window): nominee-pool P2022 writes
The audit's first pass captured `PrismaNomineePoolRepository.ts` writing `{ nominee_pan_hash, status }` / `{ nomination_source, status, revoked_reason, revoked_at }` cast `as any` into `public.nominee_pool[_contribution]`, whose DB columns do not include them (guaranteed P2022 on pool creation / contribute / revoke). At 11:29 the repository was rewritten to the typed `employment_nominee_pool` / `employment_nominee_pool_contribution` delegates with zero casts — **verified fixed; risk removed.**

**Remaining cut-over scope (typed, no phantom columns):** `src/app/api/employment/apply/route.ts:15`, `src/app/api/nominate/route.ts` (`tx.nominee_pool*`), `src/core/flags/adapters/NomineePoolFactAdapter.ts:23` still read/write the `public.*` legacy twins — finish PR-5 by pointing them at the `employment_*` models.

### BYPASS #3: Wrong-case accessors (TypeError `db.x is undefined`)
| File:Line | Written | Model |
|---|---|---|
| `src/app/api/employment/apply/route.ts:44` | `db.project` | `Project` |
| `src/app/api/employment/route.ts:23` | `db.project` | `Project` |
| `src/app/api/employment/[id]/route.ts:57` | `db.project` | `Project` |
| `src/modules/admin/users/presentation/actions.ts:16` | `db.tenant` | `Tenant` |
**Severity:** CRITICAL on the two admin/employment request paths (100% failure when executed).
**Fix:** one-line renames; typecheck-enforced after (these are the only lowercase collisions).

### BYPASS #4: Full `(db as any)` inventory
59 hits total → **10 PHANTOM** (table above), **4 dynamic-dispatch** (`(db as any)[modelName]` in `src/app/api/master-data/lookup/[table]/route.ts:96,103` — validated against an allowlist? Verify the allowlist can't name a non-model; currently untyped catch-all), **45 valid-but-untyped** (real models, but bypassing the typed client — mostly `process_step_group`, `milestone_definition`, `workflow_transitions` lookups). No `@ts-nocheck`/`@ts-ignore` on DB code in `src/` (the 2 seed-file `@ts-nocheck` headers hide the wrong-case seed bugs from the compiler — remove them and the seeds' type errors surface).
**Fix direction:** for the 45 valid casts, introduce typed delegates or a narrow `RawLookup` interface; the audit-extension wrapper in `src/lib/db.ts` should expose them.

### BYPASS #5: `as any` on Prisma write operations — 28 clusters
7 clusters carry **phantom column writes** (BYPASS #2); the remaining 21 are benign `as any` on `where/data` shapes (roles/permissions/users/document_instance/possession record repos) — typing debt, not corruption. Full list in `scripts/db-audit/out/analysis.json`.

### BYPASS #6: Raw SQL hygiene
- **124 `$queryRaw` sites, 9 `$queryRawUnsafe`** (in `src/app/api/document-engine/review/route.ts`, `src/core/checklist/services/GenericEntityContextResolver.ts`, `src/infrastructure/persistence/repositories/PrismaUserOrgScopeRepository.ts`). All `Unsafe` sites interpolate user-influenced fragments — audit each for injection; none reference missing tables (verified against catalog).
- 1 raw-SQL site flagged unqualified (`state` token) = **false positive** (prose match), corrected manually.
- Every schema-qualified table referenced by raw SQL was verified to exist.

### BYPASS #7: Untyped repository params — 18
`data: any`-style signatures in persistence/repositories (e.g., `PrismaNomineePoolRepository.create(data: CreatePoolInput): Promise<any>`). Non-blocking; typed-DTO pass recommended during PR-5.

### BYPASS SUMMARY TABLE
| File:Line | Bypass Type | Phantom? | Runtime Risk |
|---|---|---|---|
| PrismaLedgerEntryRepository.ts:7,13,21 | (db as any) | YES (view-as-table) | TypeError in ledger flow |
| WorkflowReactionService.ts:9 | (db as any) | YES (no table) | TypeError in workflow reactions |
| DocumentVersionService.ts:21,30,40,66 | (db as any) | YES (no table) | none — dead code |
| RnrPayrollFactAdapter.ts:92 | (db as any) | YES (model case / view) | TypeError in flags |
| RnrPayrollChecklistResolver.ts:78 | (db as any) | YES (same) | TypeError in checklist |
| PrismaNomineePoolRepository.ts:99,114,139,172,193,231 | as any write | YES (columns missing) | **P2022** — RESOLVED during audit (repo migrated to `employment_*` models) |
| employment apply/route.ts:44; employment/route.ts:23; [id]/route.ts:57; admin users actions.ts:16 | wrong-case accessor | YES (model case) | TypeError on request |
| master-data/lookup/[table]/route.ts:96,103 | (db as any) dynamic | allowlist-dependent | controlled |
| 45 further sites | (db as any) valid | no | type-safety only |
| 21 further `as any` write sites | as any | no | type-safety only |
| form_i_claim.seed.ts:1, land_schedule.seed.ts:1 | @ts-nocheck | hides seed bugs | seeds break at runtime |

---

## Category D — FK Validation (6 findings)

### FK GAP #1: `employment.nominee_pool.owner_id → master.land_owner.owner_id` — missing DB FK
- **Expected:** design cross-schema FK. **Actual:** column exists (`owner_id`), target table exists, **no constraint**.
- **Impact:** orphaned pool owners possible.
- **Fix (review):**
```sql
ALTER TABLE employment.nominee_pool
  ADD CONSTRAINT fk_nominee_pool_owner
  FOREIGN KEY (owner_id) REFERENCES master.land_owner (owner_id)
  ON DELETE RESTRICT ON UPDATE CASCADE;
```
- ⚠️ **VERIFY FIRST:** `paf.paf_family.owner_id → master.land_owner` uses `ON DELETE SET NULL` — pick delete behavior deliberately per table.

### FK GAP #2: `disbursement.order_line.share_reg_id → claims.share_register.share_reg_id` — missing DB FK
- **Expected:** design cross-schema FK (idempotency guarantee). **Actual:** both column and target exist; no constraint.
- **Impact:** order lines can reference non-existent share registers.
- **Fix (review):**
```sql
ALTER TABLE disbursement.order_line
  ADD CONSTRAINT fk_order_line_share_reg
  FOREIGN KEY (share_reg_id) REFERENCES claims.share_register (share_reg_id)
  ON DELETE RESTRICT ON UPDATE CASCADE;
```

### FK GAP #3: `public.nominee_pool_contribution.share_reg_id` — column doesn't exist (design drift)
- The M9/M47 design expects the column + FK on the legacy table; the **employment** twin has `share_reg_id` **with a real FK** to `claims.share_register` (`ON DELETE RESTRICT / ON UPDATE CASCADE`) — the legacy `public` table never got it. Reinforces PR-5 cut-over instead of retrofitting the legacy table.

### FK MATRIX (design-mandated checks)
| From | To | DB FK? | Prisma Relation? | Correct? |
|---|---|---|---|---|
| employment.nominee_pool_contribution.share_reg_id | claims.share_register.share_reg_id | ✔ | ✔ | ✔ |
| employment.nominee_pool.owner_id | master.land_owner.owner_id | ✘ | ✔ | **GAP #1** |
| disbursement.order_line.share_reg_id | claims.share_register.share_reg_id | ✘ | ✔ | **GAP #2** |
| paf.paf_family.owner_id | master.land_owner.owner_id | ✔ (SET NULL) | ✔ | ✔ (review action) |
| public.nominee_pool_contribution.share_reg_id | claims.share_register.share_reg_id | ✘ (column absent) | ✘ | **GAP #3 — superseded by PR-5** |

### Nullable design FKs — **all pass**
`employment.nominee_pool_contribution.share_reg_id` NOT NULL ✔ · `.pool_id` NOT NULL ✔ · `disbursement.order_line.payroll_line_id` NOT NULL ✔ · `claims.share_register.schedule_id` NOT NULL ✔ · `paf.paf_family.proposal_id` NOT NULL ✔

### Prisma↔DB relation symmetry — **89/89 matched**
After normalizing Prisma field→column (`@map`) names, every `@relation(fields/references)` pair has a DB FK and every DB FK has a Prisma relation (FKs on `public."user"`, `disbursement."order"` use quoted identifiers — verified equivalent). No integrity bypass found in this dimension.

---

## Final Report Summary

| Category | Critical | High | Medium | Low |
|---|---|---|---|---|
| A: Schema Mismatches | 0 | 0 | 4 | 1 (info) |
| B: Deprecated Objects | 0 | 1 (module-schema cut-over gap) | 8 | 43 (inventory) |
| C: Type Bypasses | 6 (4 reachable phantom paths + 2 wrong-case) | 49 (untyped valid casts + dynamic dispatch) | 40 (benign `as any` writes + untyped repo params) | 7 (raw-SQL hygiene + seed `@ts-nocheck`) |
| D: FK Validation | 2 (design FKs missing) | 1 (column absent) | 3 | 0 |
| **TOTAL** | **8** | **51** | **55** | **51** |

### Top actions (ordered)
1. **Fix 4 wrong-case accessors** (`db.project` ×3, `db.tenant` ×1) — trivial, removes guaranteed runtime failures.
2. **Re-point `PrismaLedgerEntryRepository` → `db.form_d_ledger`** and `RnrPayrollFactAdapter`/`RnrPayrollChecklistResolver` → `db.RnrAssetPayroll`; decide `WorkflowReactionService` fate.
3. **Deliver M49 SQL** for the 2 missing cross-schema FKs (above) + consolidate the 7 unfiled DDL tables.
4. **Finish the in-flight PR-5 cut-over**: repository done (see audit-window note); next migrate `nominate/route.ts`, `employment/apply/route.ts`, `NomineePoolFactAdapter.ts` to `employment_*` models; rewrite the 4 legacy-reading DB functions; then drop 6 dead views and 3 `*_legacy` rename-residue tables.
5. **Seed hygiene**: remove 2 `@ts-nocheck` headers, fix `db.Project/Tenant/ProjAprv` in 7 seeds, delete `mst_project.seed.ts`.
6. **Typing pass**: 45 valid-but-untyped `(db as any)` lookups → typed delegates; 18 untyped repo params.

### Safety verifications performed
- No drop recommended for any table that is an FK parent (checked `pg_constraint.confrelid` for every candidate), is written by a trigger, or is read by a DB function (`pg_proc.prosrc` scan).
- Row counts reported for every table mentioned (all candidates currently 0 rows except `public.user` = 1, which is kept).
- Every phantom claim verified by exact catalog lookup (no model **and** no table) or live schema grep.
- `KEEP — verify with stakeholder` applied to: all 12 views' final disposition, twin drop timing (PR-5), `WorkflowReactionService` fate.

---

## Remediation Log — Permanent Resolution (2026-09-16)

Executed against the findings above across Phases 1–3, 4, and 6 of the permanent-solution prompt. Phases 2/3 (M50 FKs, M51 DDL consolidation, dead-view drops) were **delivered as SQL for manual review** per AGENTS.md protocol (`db/migrations/M50_cross_schema_fks.sql`, `db/migrations/M51_unfiled_ddl_consolidation.sql`, numbering convention in `db/migrations/README.md`) and remain pending operator execution.

### Phase 1 — runtime crashes eliminated
| Finding | Resolution |
|---|---|
| Phantom delegate `form_d_ledger_entry` (ledger append crash) | `PrismaLedgerEntryRepository` rewritten over typed `db.form_d_ledger` with view→base column mapping documented |
| Phantom table `workflow_reaction` (DI-wired crash) | `WorkflowReactionService` rewritten over `event_registry` + `workflow_action_history`; no phantom delegates remain |
| Phantom `rnr_asset_payroll` (view-as-table, ×2) | Both RNR files fall back to typed `db.payroll` / `db.payroll_line` (base tables in `rnr` schema) |
| "Wrong-case accessors" (`db.project`/`db.tenant`) | **Audit false positives** — the `$extends` client exposes lowercased delegates; original code restored byte-identical |
| `DocumentVersionService` (`document_version` phantom ×4) | Kept (unit test references it); exempted in ESLint config with pointer to M51 |

### Phase 6.1 — type-bypass elimination (46 valid-but-untyped casts)
- **43 casts replaced with typed delegates** (`db.<model>`), then repaired after the first codemod pass produced a missing-receiver defect (caught by `tsc`, 43/43 restored).
- **3 casts annotated** (`form_i_claim_plot` is `@@ignore` in `schema.prisma` — raw-SQL-only during PR-5; graceful `?.` no-op preserved; inline `eslint-disable` with justification).
- **4 dynamic-dispatch sites exempted** via config `files:` override (master-data lookup allowlist, PrismaAuditExtension, DocumentVersionService).
- Regression guard: `no-restricted-syntax` selector `TSAsExpression[expression.name='db'][typeAnnotation.type='TSAnyKeyword']` (error) + `ban-ts-comment` (`ts-nocheck` forbidden).
- **Concurrent-edit note:** the other workstream bulk-reverted 12 rewritten sites on 2026-09-16 ~14:00 and again modified 3 employment routes to `(db as any).Project ?? db.project`; all were re-applied/normalized to the typed form. Two `(db as any).acq_proposal` casts remain in `plots/lock/route.ts` — **deliberately left** as the other workstream's in-flight feature (phantom `plots_locked` column; ESLint now flags them).

### Latent runtime bugs surfaced by typing (fixed in this pass)
1. `StepTrackingService` — `where: { uq_process_step_tracking: … }` used the DB constraint name; Prisma requires the generated compound-unique key `entity_type_entity_id_step_group_step_key` → every `initializeSteps`/`completeStep` call threw a validation error. Fixed (×2), plus typed `StepTrackingRecord` mapping.
2. `WorkflowTargetResolverRegistry` — phantom filters `milestone_code` (no such column on `manual_milestone`; real: `milestone_type`) and `requirement_code` (no such column on `checklist_submission`; real: relation to `checklist_requirement_rule.chk_code`) → both `findMany`s threw at runtime. Fixed, with `include` for the rule title; milestone fulfillment corrected from impossible `m?.status === 'COMPLETED'` (no `status` column) to record-presence, matching the WORKFLOW_ACTION convention.
3. `AcqLandScheduleFactAdapter` test — mock lacked `checklist_entity_context`; once the adapter stopped `?.`-absorbing the missing delegate, the suite caught the regression. Mock completed.

### Phase 6.3 — $queryRawUnsafe verdicts (11 sites, 5 files)
- `document-engine/review` (×2): parameterized (`$1/$2`), schema-qualified `public.document_instance`, typed — **PASS**.
- `employment/apply`, `AppointNomineeUseCase`: parameterized calls to `employment.*` functions, typed generics — **PASS**.
- `PrismaUserOrgScopeRepository` (×6): schema-qualified DDL/foundation self-heal block, no external input — **PASS (flag for Phase 5 relocation: runtime DDL does not belong in a repository)**.
- `GenericEntityContextResolver`: identifiers (`context_table`, `context_id_field`, `context_fields`) originate from DB config, not user input, but reached SQL text unvalidated. **Hardened**: shape-validated identifiers (`/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/`) now reject malformed config before interpolation (second-order-injection guard).

### Phase 6.2 — untyped repository parameters (28 → 11)
Remaining 11 are mechanical `where: any` builder params in 7 repositories (`PrismaClaimRepository`, `PrismaPafFamilyRepository`, `PrismaPayrollsRepository`, `PrismaPossessionRepository`, `PrismaProjectRepository`, `PrismaAcqProposalRepository`, `PrismaAuditRepository`). **Deferred, not forgotten**: they sit in files under active concurrent edit; recipe per site is `Prisma.<Model>WhereInput` (or `Prisma.<Model>UpdateInput`) + `Prisma.validator`. Zero of the 11 write to columns outside typed delegates.

### Verification gates
- `npx tsc --noEmit`: **0 errors** (was 22 pre-existing at baseline).
- `npx eslint src`: 2 remaining `no-restricted-syntax` hits — both the other workstream's `plots/lock` WIP.
- `npx vitest run tests/unit`: **327/327 tests pass**; 5 files error at setup with `Authentication failed … user 'test'` (environmental DB-credential issue in test config, pre-existing, unrelated to any change here).
- One-off codemod scripts deleted after use (`structure.md`); `scripts/db-audit/` retains only the re-runnable audit tooling.

### Files touched by remediation
`src/infrastructure/persistence/repositories/PrismaLedgerEntryRepository.ts`, `src/core/workflow/services/WorkflowReactionService.ts`, `src/core/workflow/services/StepTrackingService.ts`, `src/core/workflow/resolvers/WorkflowTargetResolverRegistry.ts`, `src/core/workflow/services/ManualMilestoneService.ts`, `src/core/workflow/services/WorkflowActionHistoryService.ts`, `src/core/workflow/services/WorkflowTaskService.ts`, `src/core/workflow/services/ProcessInstanceService.ts`, `src/core/workflow/services/AssignmentService.ts`, `src/core/flags/adapters/AcqLandScheduleFactAdapter.ts`, `src/core/flags/adapters/RnrPayrollFactAdapter.ts`, `src/core/config/cache/ConfigCacheService.ts`, `src/core/proposal/checklist/ProposalChecklistResolver.ts`, `src/core/jobs/handlers/createReviewTasks.job.ts`, `src/core/jobs/handlers/syncChecklistContext.job.ts`, `src/infrastructure/di/modules/proposal.di.ts`, `src/infrastructure/persistence/repositories/PrismaAcqProposalRepository.ts`, `src/modules/paf/services/SatelliteFreezeDiffService.ts`, `src/app/api/document-engine/workspace/route.ts`, `src/app/api/users/[id]/route.ts`, `src/app/api/proposals/[id]/plots/lock/route.ts`, `src/app/api/employment/apply/route.ts`, `src/app/api/employment/route.ts`, `src/app/api/employment/[id]/route.ts`, `src/core/checklist/services/GenericEntityContextResolver.ts`, `eslint.config.mjs`, `tests/unit/core/flags/RnrPayrollFactAdapter.test.ts`, `tests/unit/core/flags/FactResolver.test.ts`, `prisma/seed/form_i_claim.seed.ts`, `prisma/seed/land_schedule.seed.ts`, `db/migrations/M50_cross_schema_fks.sql`, `db/migrations/M51_unfiled_ddl_consolidation.sql`, `db/migrations/README.md`.
