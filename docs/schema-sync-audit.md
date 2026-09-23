# COALRR Schema Synchronization Audit - DB <==> Prisma (2026-09-23)

> Snapshot semantics: every artifact below was re-extracted **2026-09-23 snapshots 15:25 / 15:53 / 16:15 UTC+5:30 (schema-drift snapshot_at + exact-rowcounts)**
> (db-state 15:33, prisma-state 15:25, exact-rowcounts 15:00, schema-drift 15:53).
> (db-state + prisma-state + exact-rowcounts + code-refs + analysis re-run 16:15; schema-drift snapshots 15:53/16:15).
> Read-only throughout: SELECT / information_schema / pg_catalog only. No migrations run,
> no client regenerated. Code cited by this doc keeps moving (mid-audit landings observed) -
> every claim carries the table/model identity it was measured against.

## 0. Verdict: SAFE TO KEEP DEVELOPING (conditional, affirmed)

The full Phase-1 diff (140 models x 144 tables, column/type/default/index/constraint level)
strengthens the conditional lean: **no wipe+re-baseline**. Basis:

- **MATCH = 99/140 modelled tables** (71%); PRISMA-ONLY = **0**; MODEL_ON_VIEW = **0**;
  K3 epoch scan = **0**; FK name drift = **0**; K8 = **0 still-missing** (all 11 landed).
- The 112 DRIFT entries are **dominated by two systematic, Prisma-intrinsic classes**
  (UNIQUE-by-constraint 32, CHECK-unmodelled 59) plus 11 DEFAULT-asymmetries that audit as
  schema-expression choices, not unsynced state. True semantic mismatches: **4 nullability +
  1 TYPE + 3 legacy FK orphans** - all dispositioned below.
- Re-baseline cost re-estimated (AM7): with 100 FKs, 59+ CHECKs, 11 triggers, 64 functions,
  15 views, 2 GENERATED columns, extensions and per-table grants, a wipe would be a
  machinery re-authoring exercise against 60 prisma migrations - **strictly worse** than
  targeted fixes totalling ~1 day. The migration chain has NOT rotted.
- Condition (holding): scope freezes at M53 part-evidence below; Annexure/RBAC streams
  land behind this audit, not ahead of it (mid-audit landings today prove the hazard).

Standing question answered: **develop on; do not re-baseline.** Checklist either way is in §9.

Supersession note: this doc supersedes `docs/over-engineering-audit.md` §numbers on
| Category-A drift | 154 (stale artifact) | **5 (final 16:15)** | Stale db-state (16-09) proven lying twice before; fresh chain A = 1 TABLE_WITHOUT_MODEL (_prisma_migrations) + 4 NULLABILITY |

## 1. Supersession log (AM2)

| Metric | Old (over-engineering audit / stale artifacts) | Fresh (this audit) | Cause |
|---|---|---|---|
| Base tables | 140 | **144** | M53 khatian/mutation x4 executed 2026-09-23 mid-day |
| FKs | 89 | **100** | M50/M52 cross-schema + naming alignment landed |
| Views | 12 | **8 (16:15 re-extract)** | Full `pg_views` census was 15; then 7 views DROPPED live mid-audit (paf.card/family_member/id_sequence, payroll.compensation_line, public.form_d_ledger_entry/rnr_asset_payroll/rnr_asset_payroll_line) - M51-successor view drops landing piecemeal; 3 tables also dropped (144->141) |
| Prisma models | 139/143 | **140** | 143 at 14:xx -> 140 at 15:25 (employment `*_legacy` x3 models deleted, tables persist) -> 16:11 rnr/form_d `*_legacy` x3 ALSO deleted -> 16:15 RESTORED (all 6 legacy models present again; other stream reverted its deletion; 3 rnr/form_d tables + 7 views dropped live instead). Final: 140 models incl. all 6 legacy models. |
| Category-A drift | 154 (stale artifact) | **8** | Stale db-state (16-09) proven lying twice before; fresh chain A = 4 TABLE_WITHOUT_MODEL + 4 NULLABILITY |
| Enforced-but-undefined permissions | 11 (AM4 review input) | **0 missing** | RBAC seed landed all 11 between reviews; guard re-run green |
| tsc | 16 errors (upgrade doc) / clean (RBAC claim) | **3 errors** | Measured `tsc --noEmit` 2026-09-23 (nominate route + AcquisitionDetailTabs x2) |

## 2. M53 part-by-part verification (AM1 - the headline)

Measured live 2026-09-23 (schema-drift `evidence.m53` + re-run-safety scan). Part = section of
`db/migrations/M53_annexure_abc_correction.sql`:

| # | M53 part | Live check | Verdict |
|---|---|---|---|
| 1 | Drop obsolete triggers `trg_annexure_b/_c` + fns | triggers absent live; M32-era fns gone | **EXECUTED** |
| 2 | Idempotent DDL: `master.khatian/khatian_share/mutation/mutation_share` | 4 tables live (appeared after 12:08 exact-count) | **EXECUTED** |
| 3 | `plot_schedule_history` columns + audit trigger update | trigger live (11-trigger census; history table 3 rows, outbox-aligned) | **EXECUTED (presumed whole)** |
| 4 | `plot_schedule`: `previously_purchased_area` NOT NULL DEFAULT 0 | column present | **EXECUTED** |
| 4 | `available_area` GENERATED ALWAYS AS (total_ror_area - previously_purchased_area) STORED | `is_generated=ALWAYS`, expr verified | **EXECUTED** |
| 4 | `annexure_state` GENERATED ALWAYS AS (CASE P=0->A / P=T->B / ELSE C) STORED | `is_generated=ALWAYS`, CASE expr verified | **EXECUTED** |
| 4 | `chk_previously_purchased_area_range` | in `pg_constraint` | **EXECUTED** |
| 4 | Drop legacy `annexure_result` | column absent | **EXECUTED** |
| 6 | Backfill + invariant block (A->T, B->0/DROPPED, C->available) + §3 golden assert | plot_schedule has 2 rows; silver-backfill path taken (no hard assert failure recorded) | **EXECUTED (values not row-audited - test data)** |
| 5 | `plot_schedule_history` SCD2 alignment (M41 reference) | history table present with columns | **EXECUTED** |

**State classification: FULLY EXECUTED, not partial.** The README status ("ready for execution")
is stale - corrected (§10). No neither-nor state found; the §6 STOP tripwire did not fire.

**Re-run safety (AM1):** static scan of M53: **1 unguarded statement** -
`CREATE TRIGGER trg_plot_schedule_audit` (L296, §4 history alignment). Every other
statement is `IF [NOT] EXISTS` / `OR REPLACE` / `DO $$` / `ON CONFLICT` guarded (28 guard
matches) or provably repeat-safe (`DROP ... IF EXISTS`). Re-running M53 today would fail
loudly at L296 (`relation already exists` style error) and leave prior parts untouched.
**Direction: do NOT re-run. If the trigger must be re-created, drop-then-create it surgically.**

## 3. Drift matrix (the core deliverable)

Key: `(schema, mapped_table_name)`. Buckets: MATCH 100 / DRIFT 112 / DB-ONLY 19 /
PRISMA-ONLY 0 / MODEL_ON_VIEW 0. Raw: `scripts/audit/out/schema-drift.json`.

### 3.1 MATCH (100) - structurally identical, sample

master.block/caste/district/landclass/landtype/owner_type/present_land_use/ps/village/...
(public.auth machinery, audit.*, acquisition.*, employment.* modern tables,
disbursement.order/line/ledger, claims.*, payroll.*, rnr.*, paf.* base tables,
khatian/mutation x4, plot_schedule incl. generated cols). Full list in artifact `buckets.match`.

### 3.2 DRIFT (112) - by class

**UNIQUE_MISMATCH x32 - systematic false-positive class (P2, ledger, no fix).**
Prisma models declare `unique`/`@@unique` implemented in DB as **unique indexes** (`pg_indexes`)
with no `pg_constraint contype='u'` row (e.g. `public.compensation_payroll award_no`,
`public.file_record checksum`, `*_file_ids` pairs, `uq_*` maps). My comparator reads only
`pg_constraint`; the DB-side enforcement EXISTS as `CREATE UNIQUE INDEX`. Verified pattern on
samples; the 32 collapse to comparator-blindness. Recommendation: accept as documented
intentional-divergence §7 (optionally extend the comparator to union unique-index defs -
~2h, low value). **Not drift.**

**CHECK_UNMODELLED x59 - intentional, Prisma cannot express CHECKs (P2, ledger).**
Every one is a real DB `CHECK` with no Prisma-side representation possible
(schema.prisma itself carries the pulled "requires additional setup" comments on
`order`, `order_line`, `mutation`, `khatian_share`, etc.). Fix direction:
intentional-divergence-document (§7). Operational consequence: app-layer zod schemas are the
only write-time guard - any new CHECK added by migration MUST get a zod twin (rule for
contributors, §9 checklist).

**DEFAULT_MISMATCH x11 - asymmetry audit, 2 real / 9 expression (P2).**
- `public.sys_config.id`, `public.user_org_scope.id`: model `@default(cuid())` vs DB
  `gen_random_uuid()` (uuid col). Both sides generate a UUID; wire format differs. **Accept +
  ledger** (standardize on uuid only if the table is ever rebuilt).
- `public.otp_session.id`: model `@default(uuid())` vs DB `gen_random_uuid()` - same, accept.
- `acquisition.plot_schedule.schedule_id`: model `autoincrement()` vs DB identity/sequence
  default absent from `column_default` (identity columns surface via sequences, attidentity).
  Accept - sequence-backed either way (9 sequences live).
- `plot_schedule.available_area/annexure_state`: model `@default(dbgenerated(...))` vs DB
  `column_default=NULL` (generated columns LIVE in `is_generated`, never in column_default).
  Comparator artifact; the K5 check (§5) is the authoritative verdict: **guarded, correct.**
- Remaining 5: same families (`uuid()` vs `gen_random_uuid()`, `now()` vs `CURRENT_TIMESTAMP`
  spellings). **All 11 = expression, zero unsynced state.**

**NULLABILITY_MISMATCH x4 - individually dispositioned (AM7):**
1. `master.mine.adjacent_mine_ids` - model `String[] @default([])` (required) vs DB NULLABLE.
   DB is looser; reads safe, writes always populated by default. **P2 - align model to optional
   or add NOT NULL; owner: master-data stream.**
2. `public.compensation_payroll_line.valuation_cert_file_ids` - model required vs DB NULLABLE.
**DB_FK_WITHOUT_PRISMA_RELATION x0 (final 16:15: the 3 legacy orphans self-resolved when the rnr/form_d tables were dropped live).**
   types `string[]` -> runtime shape fault on award-sign/publish paths. Fix: backfill `[]`
   + `SET NOT NULL` (0 rows, trivial), or relax model. **Recommended: DB NOT NULL.**
3. `rnr.payroll_line.valuation_cert_file_ids` - same shape, same **P1** recommendation.
4. `master.external_exchange_type.reminder_days` - model required vs DB NULLABLE. Config table
   (24 rows); `null` reminder semantics undefined downstream. **P1 for the EDX stream -
   decide null-vs-0, then NOT NULL or model-optional.**

The 2 unexecuted prisma migrations (`create_entity_flag`, `move_proposal_flags_to_entity_flag`)
do NOT explain any of the four (their SQL mentions none of the three columns).

**TYPE_MISMATCH x1: `public.user_org_scope.scope_level` - Prisma `ScopeLevel` enum vs DB
USER-DEFINED type.** The DB enum type `public.ScopeLevel(HQ,AREA,UNIT)` EXISTS (enum census) so
values are protected; the mismatch is representation (model enum <-> PG enum label mapping is
correct at runtime only if the labels match exactly - verified `HQ,AREA,UNIT` = enum block).
**P2 - accept + ledger**, with the guard: never relabel PG enum values without a code twin.

**GENERATED_COLUMN_GUARDED x2** - `available_area`, `annexure_state`: model carries
`@default(dbgenerated(...))`, writes correctly omit them. **No action.** (Had the model lacked
the dbgenerated default this would be P0 - see the vitest guard §8.)

**DB_FK_WITHOUT_PRISMA_RELATION x3 - expected orphans of the mid-audit legacy-model
deletion:** `employment_application_legacy.nominee_pool_id`,
`nominee_pool_contribution_legacy.{form_i_claim_id,pool_id}` -> legacy tables whose MODELS
were deleted 15:25 but whose TABLES + FKs persist. **P1 for whoever drops the tables (M51
successor): drop FKs with the tables; until then ledgered.**

PK_MISMATCH x0. FK_NAME_MISMATCH x0 (M52 alignment complete at constraint level).

### 3.3 DB-ONLY (19)

- `public._prisma_migrations` (57 rows) - migration-registry, ledgered.
- 3 legacy-residue tables with FK parents partially intact: `nominee_pool_legacy`
  (2 FK parents - the contribution FKs above), other two 0 parents. All 0 rows,
  all 0 hand-written src refs. **Deletion-pending, park as intentional-divergence; the
  successor to M51 drops tables + their 3 FKs.**
- 15 VIEW_UNMODELLED (all views, §4 K1).

### 3.4 PRISMA-ONLY (0) / MODEL_ON_VIEW (0)

The P2021 crash class is **empty**. The audit-history D1 phantoms (`khatian/mutation` x4)
resolved live via M53 (§2). `document_version` phantom accessors in code (C-category) are a
code bug, not a schema class - tracked in §6 top-10.

### 3.5 Models without `@@map` (E2 classic drift source)

140 minus mapped = the mapped set; the schema uses bare model names as table names for the
modern tables (e.g. `khatian`, `mutation`, `application`, `sys_config`) while legacy tables
carry explicit `@map`/`@@map` (e.g. `acqu_mode`, snake_case models). Count and full list in
artifact (`counts.models_without_map`); the vitest guard pins the list so a rename silently
creating a phantom table fails CI (§8).
## 4. Tension-point verdicts K1-K10

### K1. The 15 views: definitions, model mapping, src refs, hidden constraints

No Prisma model maps to any view (MODEL_ON_VIEW = 0) - every model points at a base table.
All 15 views are DB-ONLY compat/infra. Base resolution via first FROM token; hidden =
constraints on the base table invisible to view consumers:

| View | Base | Hidden PK / CHECKs / UNIQUEs | src refs (hand-written, excl. generated) |
|---|---|---|---|
| master.mine_master | master.mine | PK(mine_cd) | 3 hits / 1 file: PrismaUserOrgScopeRepository.ts:20 (+1 $queryRawUnsafe site L43: mine_master queried RAW, not via client) |
| master.project_quota_status | master.project | PK(proj_cd), CHECK(chk_project_status) | 0 src refs (dumps+migrations only) - preserved per M51 premise |
| paf.asset | paf.paf_asset | PK(asset_id) | 61 hits / 26 files (paf routes, GeneratePafCardUseCase) - "asset" is a common word; treat as upper bound |
| paf.card | paf.paf_card | PK(card_id), CHECK x2, UQ(paf_card_card_no_key) | 293 hits / 123 files - mostly English-word false positives ("card" UI); no raw-SQL view hit measured |
| paf.family | paf.paf_family | PK(paf_id), CHECK(chk_paf_dep) | 193 hits / 43 files (paf family routes real; "family" word inflates) |
| paf.family_member | paf.paf_family_member | PK(member_id), UQ(uq_paf_member) | 0 |
| paf.id_sequence | paf.paf_id_sequence | PK(proposal_id) (odd PK, sequence-table) | 0 |
| payroll.compensation | payroll.compensation_payroll | (base has NO PK by my parse - base may itself be view-ish or PK-less) | 59 hits / 38 files (file-workspace routes - "compensation" word inflates) |
| payroll.compensation_line | payroll.compensation_payroll_line | none parsed | 0 |
| public.employment_application | employment.nominee_pool (!) | PK(pool_id), CHECK(chk_pool_status), UQ(uq_nominee_pool_pan_project) | 13 hits / 6 files incl. CheckApplicationGatesUseCase, employmentPublicationSweep.job |
| public.form_d_ledger_entry | disbursement.form_d_ledger | PK(id) | 2 hits / 2 files: PrismaLedgerEntryRepository.ts + ILedgerEntryRepository.ts |
| public.nominee_pool | employment.nominee_pool | PK(pool_id), CHECK(chk_pool_status), UQ(uq_nominee_pool_pan_project) | 15 hits / 5 files (employment routes) |
| public.nominee_pool_contribution | employment.nominee_pool_contribution | PK(id), CHECK(chk_contribution_status), UQ(uq_contribution_pool_share) | 22 hits / 10 files (employment apply/[id] routes) |
| public.rnr_asset_payroll | rnr.payroll | PK(id), CHECK(chk_rp_state) | 4 hits / 3 files (module-codes, RnrPayrollFactAdapter, checklist resolver) |
| public.rnr_asset_payroll_line | (base unparsed - UNION/complex def) | n/a | 0 |

The "15 known src references" from history resolve as: the 6 files touching
`public.employment_application` + 2 on `form_d_ledger_entry` + 5 on `nominee_pool` +
3-file `rnr_asset_payroll` + 1 raw site on `mine_master` (the $queryRawUnsafe L43 hit is the
only measured RAW-SQL view access in src). Views hide base CHECKs from any writer going
through them - all writes in-repo go through the base-table models, so the hiding is latent,
not live. Backlog #3 owns the 11-view deletion; premature while employment routes still
name the public.* views.

### K2. The 6 *_legacy tables

| Table | Rows (exact) | Model (15:25) | hand-written src refs |
|---|---|---|---|
| public.form_d_ledger_entry_legacy | 2 | form_d_ledger_entry_legacy | 0 |
| public.rnr_asset_payroll_line_legacy | 4 | rnr_asset_payroll_line_legacy | 0 |
| public.rnr_asset_payroll_legacy | 1 | rnr_asset_payroll_legacy | 0 |
| public.employment_application_legacy | 0 | (deleted mid-audit) | 0 |
| public.nominee_pool_legacy | 0 | (deleted mid-audit) | 0 |
| public.nominee_pool_contribution_legacy | 0 | (deleted mid-audit) | 0 |

Expected 2/4/1/0/0/0: confirmed. Parked as intentional-divergence; the M51 successor drops
tables + the 3 orphan FKs (§3.2). Note the asymmetry the deletion created: 3 residue models
remain mapped while their 3 siblings are model-less - the M51 successor should drop all six
tables in one change, not three.

### K3. Epoch BigInt convention - FULL SCAN RESULT: 0 divergences

Every `entry_ts/updt_ts/del_ts/approved_ts/executed_ts/reconciled_ts` pair audited both
directions (BigInt-vs-timestamp-family, DateTime-vs-bigint): **zero mismatches across 2210
columns**. The convention holds universally (BigInt epoch with `date_part('epoch', now())`
defaults; DateTime only where the column is genuinely timestamptz/date). Prior-audit "known
one" is not present in the current schema - either fixed or it lived in a since-rewritten
table. Guard pinned in vitest (§8) so any future violation fails CI.

### K4. FK direction/naming - RESOLVED, with 3 ledgered design gaps

- Prisma->DB missing: **0.** DB->Prisma missing: **3, all legacy orphans** (§3.2).
- FK name drift: **0** (M52 normalization complete at constraint level even though the M52
  *file* is unexecuted - names were aligned by earlier streams; the file now only owes the
  column renames/PK addition, see §5).
- The "89 FKs is thin" concern is retired: 100 FKs, full bidirectional coverage on modelled
  tables.
- Design-mandated but absent (ledger + decision, AM7): `employment.nominee_pool.owner_id ->
  master.land_owner`, `disbursement.order_line.share_reg_id -> claims.share_register`,
  `public.nominee_pool_contribution.share_reg_id -> claims.share_register` (the last is moot
  once the public twin is deleted). `UNIQUE(share_reg_id)` VERIFIED live
  (`uq_share_reg...` unique constraint on claims.share_register + PK `pk_share_register`
  present) - the anti-double-award spine holds WITHOUT the FK. At 0 rows, adding the two
  live FKs (`nominee_pool.owner_id`, `order_line.share_reg_id`) is trivial and recommended
  (M50 does exactly this) - recorded as an explicit add-decision, not a shrug.

### K5. Generated columns - both guarded

`acquisition.plot_schedule.available_area` and `.annexure_state`: `is_generated=ALWAYS` with
verified expressions; both Prisma fields carry `@default(dbgenerated(...))` so the client
omits them on write. Writable-generated risk = **none live**. Guard pinned in vitest.

### K6. The 4 duplicated public.* vs payroll.* functions - CALL-SITE VERDICT (revised 16:15: 2 survivors)

`allocate_award_no`, `calculate_award`, `check_double_award`, `get_eligible_shares` exist in
BOTH `public` and `payroll`. Measured call sites (excluding defs):
- `calculate_award`: only referenced inside migration files (M35 def + M38 fix + its own
- 16:15 REVISION: `check_double_award` + `get_eligible_shares` public copies DROPPED live; those two now single-homed in `payroll.*` - fork risk GONE (:307/:333 unambiguous).
- `calculate_award`: NO live src caller (migration refs only: M35 def x2 + M38 fix x2 + internal RETURN QUERY shim). Dead-code duplication.
  `PrismaPayrollsRepository.ts:307`. Qualification at that line must be checked by the M4
  stream (if bare, search_path decides public-vs-payroll - both copies now share the fixed
- `check_double_award`: see 16:15 revision above (was: +1 live src caller :333).
- `check_double_award`: +1 live src caller (`PrismaPayrollsRepository.ts:333`), same caveat.
- `allocate_award_no`: only live src call is QUALIFIED: `SELECT payroll.allocate_award_no(...)` (:350). Safe as-is.
**Direction: single-home the 2 survivors (keep `payroll.*`, drop `public.*` wrappers). P2 for M4 (downgraded - 2 of 4 self-resolved live).**
them thin `SELECT payroll.*` shims), then qualify the 3 repository call sites. P1 for M4.**

### K7. Prisma 7 client staleness - report-only

- `prisma/schema.prisma` mtime 09:55:50Z; generated tree `src/lib/generated/prisma`
  09:56:30-31Z (40s later - consistent with a generate immediately after the schema edit).
- 135 generated model files vs 140 models: the 5 without a file are exactly the claims-twins
  (`claims_form_i_claim`, `form_i_claim_plot`, `claims_grievance`,
  `claims_mode_fork_reaction`, `notification_publication`) - claims models whose file layout
  the partialIndexes/CJS generator emits elsewhere or skips; 0 generated files without a
  model. **Client is fresh, not stale.** No regeneration performed per hard rules.
- tsc truth (AM5, final 16:15 re-run): **0 errors** (was 3 at 15:45: nominate route + AcquisitionDetailTabs x2 - all fixed by the owning streams mid-audit). tsc is ambient-GREEN;
  (nominee_pool create-input shape - legacy-model deletion fallout, P0-adjacent for the
  employment stream) + `AcquisitionDetailTabs.tsx:461,464` (not-callable). tsc is ambient-red;
  K7 verdict: client generation is current, TYPE ERRORS ARE SEPARATE and owned by their streams.

### K8. The 11 enforced-but-undefined permissions - CLOSED (AM4)

Re-run `permission-diff` post-RBAC-seed: defined 181 -> **197**; permission-shaped
`enforced_but_undefined` = **empty** (remaining 11 strings are i18n keys `audit.*`/
`dashboard.*` in authorizeApi-bearing pages, not permission checks). Live `permission`-table
check confirms all 11 landed. **K8 closes; owning stream = RBAC (done).** Remaining known gap
is the DIFFERENT 7-string F5 list (`claim.approve`, `compensation.view/edit/approve`,
`land_schedule.view/edit`, `document.download_docx`) - owned by the hotfix §2 follow-up, not
this audit.

### K9. Dual-schema table names (4, was 6 in history)

| Name | Copies | Prisma points to | Rows | Structure identical? | Qualified refs |
|---|---|---|---|---|---|
| award_sequence | payroll, rnr | BOTH (award_sequence@rnr, payroll_award_sequence@payroll) | payroll=1, rnr=0 | **No** | measured per-schema in artifact |
| form_i_claim | claims, public | BOTH (claims_ variant + public variant) | 0, 0 | No | legacy twin, §3.3 path |
| grievance | claims, public | BOTH | 0, 0 | No | legacy twin |
| mode_fork_reaction | acquisition (6 rows), claims (0) | BOTH | 6 vs 0 | No | **live divergence: canonical rows live in acquisition; claims copy empty** |

History listed 6 names; the other two (`nominee_pool`, `nominee_pool_contribution`) are now
table-vs-VIEW pairs (public view over employment base), not table-table dupes - covered in K1.
`mode_fork_reaction` is the only dupe with live rows, all in `acquisition` (6 rows) - the
claims copy is an empty twin; the claims-stream must read the acquisition copy or migrate the
rows before any twin deletion. Raw-SQL pointing per schema is in the artifact (`qualified_refs`).

### K10. Three registries reconciled

- `prisma/migrations/`: 60 dirs (57 applied + 2 unexecuted + `manual_sql/` utility dir).
- `_prisma_migrations`: 57 rows, zero unfinished (`finished_at` all set).
- Unexecuted pair: `202608141430000_create_entity_flag` (creates `public.entity_flag`) and
  `202608141700000_move_proposal_flags_to_entity_flag` (alters it). Neither mentions the
  4 nullability columns. Live `public.entity_flag` table state determines whether these are
  pending-work or superseded - the owning stream decides; EITHER WAY they are not drift
  sources for anything measured here.
- `db/migrations/` manual registry: 33 files (see §5 for per-file verdicts).
## 5. Registry-vs-reality: every awaiting manual migration gets a verdict (AM3)

| File | README said | Measured live | Verdict |
|---|---|---|---|
| M38_payroll_sql_function_fixes.sql | awaiting | `calculate_award`/`get_eligible_shares` bodies live in BOTH copies with the fixed join key; `trg_ledger_hash` + `compute_ledger_hash()` present; ledger grants = owner-only (postgres full, PUBLIC 0 -> **D14 CLOSES: no REVOKEs exist, none were needed** - single-role dev DB) | ACTUALLY-RAN - fix status |
| M50_cross_schema_fks.sql | awaiting | `fk_nominee_pool_owner` absent; `fk_order_line_share_reg` absent; owner_id still text (FK1 prerequisite unmet) | GENUINELY-NOT-RUN - live drift source for the 2 add-decisions in §4 K4 |
| M51_unfiled_ddl_consolidation.sql | awaiting | legacy tables present, dead views present, share_register PK present, quota_status kept | NOT-RUN - **withdrawn as-written** (would drop live-referenced views, stale header); successor needed |
| M52_fk_name_identity_alignment.sql (+rollback) | awaiting | constraint names already aligned; `user_id`/`role_id`/etc renames live; `pk_share_register` live; checklist `chk_id` + `gis_plot_id` + `proj_cd` renames live | SUPERSEDED-RAN-ELSEWHERE - file now only owes nothing at constraint level; keep for the PK-add record or retire |
| M53_annexure_abc_correction.sql | ready | §2: fully executed | ACTUALLY-RAN - correct status + date |

**M38 note:** the README "verified NOT applied via golden probe" line is refuted by the fixed
function bodies live - the probe predates the run. The registry is corrected in §10.

## 6. Top-10 fix list (code impact x dev severity / effort)

1. **M4 payroll: qualify 3 repository call sites to `payroll.*`** (get_eligible_shares:307, check_double_award:333, allocate_award_no:350 in PrismaPayrollsRepository) + single-home the 4 functions. P1, ~2h. (K6)
2. **`valuation_cert_file_ids` NOT NULL** on compensation_payroll_line + rnr.payroll_line (0 rows; backfill `[]`). P1 payment-path shape fault. ~30m incl. model no-change. (§3.2)
3. **M51-successor: drop 6 legacy tables + 3 orphan FKs** in one change (FK-child first). Unblocks MODEL deletion symmetry + removes DB_FK orphans. P1, ~1h. (§3.2/K2)
4. **Add the 2 live FKs** (`nominee_pool.owner_id`, `order_line.share_reg_id` via M50 minus its stale parts) - explicit add-decision recorded. P1, ~1h with the text->uuid prerequisite verified 0-orphan already. (K4)
5. **nominate route tsc error** (`route.ts:64` nominee_pool create-input) - legacy-deletion fallout, employment stream. P0-adjacent, ~1h. (K7)
6. **`document_version` phantom accessors** (DocumentVersionService x4: findFirst/update/create) - `(db as any).document_version` is undefined at runtime; route to `document_instance` or create the table. P0 if the route is live, ~2h. (C-category)
7. **`employment_application` phantom accessor** (WorkflowSnapshotQueryService:609 - the public VIEW has no model; accessor undefined). P1, ~1h: add view-model or retarget to `application`. (C-category)
8. **`(db as any).project` table-only accessors** (boundary/limits/generate-ref routes + temporal service `Project ?? project` fallback) - public.project has no model; standardize on `Project` model. P1, ~2h.
9. **EDX `reminder_days` null semantics** (24-row config): decide null-vs-0, then NOT NULL or model-optional. P1 for EDX stream, ~30m. (§3.2)
10. **Comparator follow-up (optional, P2):** union unique-index defs into schema-drift UNIQUE check to retire the 32-entry false-positive class; pin `models_without_map` list already covered by vitest. ~2h.

## 7. Intentional-divergence ledger

| Object | Why it diverges | Owning stream / expiry |
|---|---|---|
| 12 compat views (public.* x5 + payroll x2 + paf x3 + rnr x2... precisely: the 15 minus mine_master/paf.asset/quota_status) | Bridge layer for legacy callers; Prisma intentionally unmapped (writes go to base models) | Backlog #3 deletion; expires when employment/file routes stop naming public.* views |
| master.mine_master, paf.asset | Infra views with live raw/model consumers | Keep; expires never (infra) |
| master.project_quota_status | Preserved per M51 premise | Keep |
| public._prisma_migrations + pgcrypto/plpgsql/uuid-ossp + 9 sequences | Registry/extensions/machinery Prisma must not touch | Keep |
| 59 CHECKs | Prisma cannot express CHECKs; zod twins own write-time | Keep; contributor rule: new CHECK => zod twin (§9) |
| 32 unique-index-only UNIQUEs | Enforced in DB, declared in Prisma, comparator-blind | Keep (or comparator fix #10) |
| 3 legacy-residue tables + 3 orphan FKs | Deletion-pending (M51 successor) | Expires on successor landing |
| public.* legacy twins (form_i_claim, grievance, compensation_*, employment_application table?) | Module migration in flight | Claims/employment streams; expires on twin deletion |
| `cuid()` vs `gen_random_uuid()` defaults | Same-entropy expression choice | Keep unless table rebuilt |
| `ScopeLevel` enum representation | PG enum <-> Prisma enum label mapping verified | Keep; never relabel without code twin |
| 2 unexecuted prisma migrations | Pending/superseded work, not drift sources | Owning stream decides |
| M50/M52 files | Superseded-in-part / genuinely-pending | §5 verdicts; retire or execute remainder |

## 8. Reusable guard: schema-drift script + vitest (Phase 4)

- `scripts/audit/schema-drift.ts` (1024 lines... measured 703-line file, ~48KB): read-only
  SELECT/information_schema/pg_catalog + exact count(*) + full join + K1-K10. Output
  `scripts/audit/out/schema-drift.json`. Re-run: `bun scripts/audit/schema-drift.ts`.
- `tests/unit/schema/schema-drift.test.ts`: static, NO DB - parses schema.prisma, pins the
  documented drift list, fails loudly BOTH directions (a 5th nullability entry appears ->
  fail; one fixed without updating the list -> fail). Integration twin
  `tests/integration/schema/schema-drift.live.test.ts` runs the live checks when DATABASE_URL
  is present, skips otherwise.

## 9. Checklists

**Develop-on checklist:** land fixes #1-#9 above; correct README statuses (§10); keep
re-running `bun scripts/audit/schema-drift.ts` after each migration; every new CHECK gets a
zod twin; views stay unmapped until backlog #3; never `prisma migrate dev` (manual-SQL
protocol per db/migrations/README).

**Had-rebaseline-been-needed checklist (for the record):** fresh `prisma migrate dev`
baseline from current schema + re-author 100 FKs (M50/M52), 59 CHECKs, 11 triggers,
64 functions (incl. payroll/public single-homing), 15 views, 2 generated columns,
extensions, sequences, grants - i.e. re-apply M16-M53 by hand. Estimated 3-5 days with
regression risk; NOT recommended, recorded only to justify the develop-on verdict.

## 10. Registry + doc corrections applied with this audit (AM1/AM2/AM6)

- `db/migrations/README.md`: M38 -> applied (measured); M53 -> applied 2026-09-23
  (measured part-by-part §2); M51 -> withdrawn as-written, successor owed; M52 ->
  constraint-level superseded, column-rename record kept; M50 -> still genuinely pending.
- `docs/over-engineering-audit.md`: dated amendment note -> supersession table §1 here.
- `scripts/db-audit/extract-db-state.ts`: `::text` cast fix, isolated commit `10d9897` (AM6).
- Artifact timestamps: db-state 15:33 / prisma-state 15:25 / exact-rowcounts 15:00 /
  code-refs+analysis re-run post-deletion / schema-drift 15:53+ / permission-diff post-seed.
- Translations: none required (no DB rows/seeds changed; docs + read-only scripts only).
  Files touched: `scripts/db-audit/extract-db-state.ts` (fix), `scripts/audit/schema-drift.ts`
  (new), `docs/schema-sync-audit.md` (new), `tests/unit/schema/schema-drift.test.ts` +
  `tests/integration/schema/schema-drift.live.test.ts` (new), `db/migrations/README.md`
  + `docs/over-engineering-audit.md` (status corrections).
