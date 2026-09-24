# COALRR — Full-Application Over-Engineering Audit

**Date:** 2026-09-23 · **Branch:** `biswajit` (HEAD `8f31743`) · **Scope:** entire application
**Method:** Phases 1–6 per the commissioned brief, with the binding amendments accepted 2026-09-23.
**Tooling:** `scripts/db-audit/*` (pre-existing, re-run) + `scripts/audit/*` (new, read-only) + `knip` and `jscpd` run **ephemerally** via `bunx` — **zero `package.json` changes** (verified: no `knip`/`jscpd`/`madge` entry added).
**Amendment 2026-09-23 (schema-sync audit):** the §1/§4-adjacent schema numbers in this doc (140 tables, 89 FKs, 12 views, 139 models, stale category-A drift) are SUPERSEDED by `docs/schema-sync-audit.md` §1 (fresh: 144 tables, 100 FKs, 15 views, 140 models, A=5 with 1 TABLE_WITHOUT_MODEL + 4 nullability (final 16:15 re-extract after the M51-successor drops)). Causes: M53 executed mid-day 2026-09-23, M50/M52 FK alignment, full pg_views census, mid-audit legacy-model deletion (DB tables persist), stale 16-09 db-state artifact. This doc is otherwise unchanged.

**Raw evidence:** `scripts/audit/out/{db-config,exact-rowcounts,code-census,permission-diff}.json`, `scripts/audit/out/knip.txt`

---

## 0. Evidence provenance, hygiene and self-corrections

This section exists because four separate measurement hazards were found **during** the audit, and an audit that hides its own corrections is worthless.

### 0.1 Scan hygiene (binding, applied to every number in this report)
Hard-excluded: `.kilo/` (contains `worktrees/half-fruitadens/` — a **full second checkout of this repo**), `.next/`, `node_modules/`, `src/lib/generated/`, `scratch/`, `examples/`, `db/dump*`. Without these the `EventBus` census doubles and every file/LOC count inflates.

### 0.2 Hazard 1 — `pg_stat_user_tables.n_live_tup` is an estimate, and it lied
`db-state.json` carries `n_live_tup`, a **planner estimate**. It was wrong in the direction that matters:

| Table | `n_live_tup` (estimate) | `count(*)` (exact) |
|---|---|---|
| `public.role` | 3 | **20** |
| `public.permission` | 159 | **181** |
| `public.translation` | 1,931 | **2,689** |
| `public.language` | 0 | **4** |
| `public.document_template` | 12 | **33** |
| `public.event_registry` | 0 | **10** |
| `public.rnr_asset_payroll_line_legacy` | 0 | **4** |
| **Tables with ≥1 row** | 42 | **79** |

**Consequence:** an interim version of this audit asserted "3 roles" (truth 20), "12 templates" (truth 33), and a **P0 "3 phantom models → P2021 risk" finding that is RETRACTED — see §0.4.** All row figures below come from `exact-rowcount.ts` (`count(*)`), never from `n_live_tup`.

### 0.3 Hazard 2 — the pre-existing `code-refs.json` census has false negatives
`scripts/db-audit/out/code-refs.json` reported **56 models with zero code refs**, including `master.project`, `master.land_owner`, `claims.share_register`, `disbursement.order` — all demonstrably used. Per the binding amendment, a rebuilt census (`scripts/audit/code-census.ts`) plus **manual spot-validation of the zero-ref candidates** reduced this to the verified set in §4. `master.proj_aprv` was listed as zero-ref but has **20 real references** — the script's `\\.ModelName\\b` pattern misses `@@map`-ed Prisma delegates. **Manual grep is authoritative throughout this report.**

### 0.4 Hazard 3 — a P0 finding retracted on verification
An interim finding claimed `employment_application_legacy`, `nominee_pool_legacy`, `nominee_pool_contribution_legacy` were Prisma models with **no DB table** (P2021 crash risk). Live `information_schema.tables` shows **all three tables exist** (0 rows each). `db-state.json` was simply incomplete. **Retracted.** The surviving verified version is F-LEGACY (§4), a data-orphan finding, not a crash risk.

### 0.5 What "usage" means here
**The database has never processed a real transaction.** Exact counts: `acq_proposal`=1, `plot_schedule`=2, `share_register`=0, `entitlement_ledger`=0, `form_d_ledger`=0, `disbursement.order`=0, `paf_family`=0, `nominee_pool`=0, `annuity_*`=0, `workflow_freeze`=0, `edx.exchange`=0. Therefore **no finding here is justified by row counts**; every usage claim comes from code census, dependency counts, or *configuration* tables. Equally, an empty table is **not** proof of dead code — it may be a launch-blocked feature; both directions are flagged per finding.

### 0.6 Hazard 4 — reconnaissance counts taken before hygiene was enforced were inflated
Four figures measured early (before the §0.1 exclusions and correct patterns were in place) were corrected during final verification. They are listed here, with the corrected values used throughout:

| Metric | Recon value | **Corrected** | Cause |
|---|---|---|---|
| `EventBus.publish()` call sites | 72 | **35** | early grep matched `.kilo/worktrees` duplicates, docs, and `eventBus.(publish\|subscribe\|emit\|on)` |
| `authorizeApi()` call sites | 331 | **199** | early pattern counted every *line* mentioning the symbol (imports, JSDoc) rather than call sites; line mentions re-derived at **335** |
| Events with no subscriber | 11 | **14** | miscount on first pass (the name list was right, the total was not) |
| Models with zero refs | 56 | **21 candidates → verified set** | pre-existing census false negatives (§0.3) |

**Lesson recorded:** no figure in this report is used unless it was produced by a scoped script. Where a number appears only once in a table it was re-derived; the raw artefacts under `scripts/audit/out/` are the citable source.

### 0.7 Premise correction — Development environment test data vs production data
Premise corrected: all data is test data in a dev-only environment. C1 severity downgrades from P0 forensic migration to housekeeping. J1 data placement becomes a prod-readiness checklist item, not a blocking defect.

---

## 1. Executive summary

**Verdict: the system is over-engineered, but not uniformly. The excess is concentrated in a few specific places, and one class of defect is not a style issue at all.**

COALRR's *domain* complexity is largely justified: the Form-D hash chain, the append-only entitlement ledger with XOR burn, the project row-lock for job-serial allocation, the three mode-specific workflow machines, the 21-day publication windows, PAN/bank crypto, and the separate citizen OTP realm are mandated by statute, CIL policy, DPDP Act 2023, or explicit PRD invariants. The **Justified Complexity Register** (`docs/justified-complexity-register.md`) documents 13 such items with citations so they are never re-litigated.

The **self-inflicted** complexity has four concentrations:

1. **A three-way duplication layer over the most sensitive tables in the system.** Twelve compatibility *views* rename canonical tables (`public.form_d_ledger_entry` → `disbursement.form_d_ledger`), six `*_legacy` base tables persist alongside, **and four business SQL functions exist twice** (`public.allocate_award_no` == `payroll.allocate_award_no`, plus `calculate_award`, `check_double_award`, `get_eligible_shares`). The only real financial rows in the database (2 Form-D rows, 4 R&R line rows, 1 payroll row) sit in **`_legacy` tables that no application code reads**. Highest-risk finding in the audit.
2. **145 unused files, 249 unused exports, 28 unused dependencies** — including whole subsystems built and never wired: the entire `LocalEventBus`/`IEventBus` abstraction, the entire authorization *policy engine* (`PolicyEngine`, `ProposalPolicy`, `CanAny`, `Cannot`, `RoleGuard`, `useRole`, `AuthorizationProvider`, `ActionEligibilityResolver`), the whole `src/core/audit/components/*` UI set, and **all three `src/localization/services/*` files**.
3. **Six per-entity sequence tables — five empty — plus three more sequence mechanisms** (native PostgreSQL sequences, a custom `seq_compensation_award_no`) for an application that has allocated exactly **one** sequence value, ever (`payroll.award_sequence` = 1 row).
4. **A permission matrix that is 62% theatre.** 112 of 181 defined permissions are never checked in code, while **11 permissions that *are* checked do not exist in the database** — and `authorizeApi` is provably fail-closed, so those routes return **403 for every role, including Super Administrator**.

**Two correctness findings must be fixed on a hotfix branch before any simplification touches these areas** (§3): orphaned legacy ledger data (C1) and the 11 enforced-but-undefined permissions (C2).

**What is *not* over-engineered — clearing three of the brief's prime suspects:**
- **Caching is 2-tier, not 3-tier.** The brief's premise is wrong. `ConfigCacheService.ts` is **187 LOC** with 30 call sites; the PRD itself (§4.1) says "Redis + L1 in-process". There is no third tier. **P2 CLEARED as misstated**; only a minor SIMPLIFY remains.
- **No duplication problem.** jscpd: **16 clones / 6,033 duplicated lines / 0.5% across 119,574 lines**. The only substantive clone is `BaselineLockUseCase.ts:65-101` ↔ `PrismaProjectRepository.ts:493-529` (36 lines) — a real cross-layer leak, but isolated.
- **PostGIS is not installed** (extensions present: `pgcrypto 1.3`, `uuid-ossp 1.1`, `plpgsql 1.0`). The "JS ray-casting *fallback*" is therefore the **only** implementation. **P11 CONFIRMED but inverted** — the dead branch is the PostGIS one.

**Where the concentration is:** `public` schema (63 tables, grab-bag), `src/core/authorization` (13 dead files), `src/modules/document-engine` (26 dead files), `src/shared/components` (20 dead files), and the six sequence tables. Executing the top-10 backlog (§7) removes roughly **13 tables, 4 duplicated SQL functions, 12 views, 1 async mechanism, 1 caching tier, 5 sequence tables, ~150 files and ~30 dependencies** without weakening a single statutory control.

---

## 2. Baseline inventory (Phase 1)

### 2.1 Application

| Metric | Verified value | Source |
|---|---|---|
| Hand-written `src/` files (`.ts`/`.tsx`) | **998** of 1,140 total | count, `.kilo` excluded |
| Hand-written source lines | **119,574** (1,057 files incl. `.js`) | jscpd |
| **Generated Prisma client inside `src/`** | `src/lib/generated/prisma` — **142 files / 239,535 LOC / 11.1 MB** | count. **git-ignored** (`git ls-files` = 0) → build artifact, but it is **86% of `src` LOC** and must be excluded from all per-file analysis |
| Prisma models | **139** (PRD/schema docs claim 138) | parse of `schema.prisma` (2,795 lines) |
| API route handlers | **146** `route.ts` in 36 dirs | count |
| Routes with **zero** UI callers | **65** (45%) | `code-census.json` (see caveat §4-ROUTES) |
| Dashboard UI sections / pages | 17 dirs / 35 `page.tsx` | count |
| Use-case files | **139** (across `src/application` + module `application/`) | `code-census.json` |
| Use-cases < 50 LOC / < 30 / < 20 | **90 / 43 / 26** | `code-census.json` |
| Repositories | **21**, two mega-repos = **1,961 hand-written LOC** (`PrismaDisbursementRepository` 1,011 + `PrismaAcqProposalRepository` 950) | census |
| `I*Repository/Service/Provider/Adapter/Resolver` interfaces | **44** — **36 with exactly 1 impl**, **4 with 0 impls** | census |
| DI modules | 16 + `Container.ts` | count |
| `authorizeApi()` call sites | **199** call sites (335 lines mention the symbol incl. imports/JSDoc) / **91** distinct permission literals resolved | census |
| Job handlers | **18** (16 jobs + 2 reactions); **1** cron route; **1** BullMQ queue | count |
| `EventBus` implementations | **2** (`core/event-bus/LocalEventBus` + `core/notifications/EventBus`) — **35 `EventBus.publish()` call sites** across **20 distinct event names** | count |
| Event names published | **20** — only **6 have any subscriber file**; **14 have zero** | `code-census.json` |
| Test files | **61** (58 unit, 2 integration, 1 setup) | count |
| Hotspot files (hand-written LOC) | `RnrAssetView.tsx` 1,606 · `EmploymentWizardView.tsx` 1,366 · `DisbursementWorkspaceView.tsx` 1,246 · `PrismaDisbursementRepository.ts` 1,011 · `AcquisitionDetailTabs.tsx` 998 · `AddPlotDialog.tsx` 955 · `PrismaAcqProposalRepository.ts` 950 | census |

### 2.2 Database (live catalog + exact counts)

| Metric | Verified value | Note |
|---|---|---|
| Base tables | **140** (139 application + `_prisma_migrations`) | exact |
| Schemas | **13**: `public` 63, `master` 34, `disbursement` 8, `claims` 6, `acquisition` 5, `paf` 5, `employment` 4, `rnr` 4, `possession` 3, `citizen` 3, `audit` 2, `payroll` 1, `edx` 1 | `public` = **45%** of all tables |
| Tables with ≥1 row | **79** of 140 | exact `count(*)` |
| **Transactional rows** | **≈0** (see §0.5) | exact |
| FK constraints | **89** across 140 tables — thin referential integrity; integrity is enforced in application code | `db-state.json` |
| Columns | **2,098** | exact |
| Views | **12** — all *compatibility renames* (§4-VIEWS) | exact |
| Functions/routines | **63** — of which **25 are `pgcrypto`/`uuid-ossp` extension functions**; **38 application functions**, of which **4 exist twice** | exact |
| Triggers | **15** | exact |
| CHECK constraints | **54** | exact |
| Indexes / UNIQUE indexes | **338 / 200** | exact |
| Applied migrations | **57** | exact |
| Extensions | `pgcrypto 1.3`, `uuid-ossp 1.1`, `plpgsql 1.0` — **NO PostGIS** | exact |

### 2.3 Configuration surfaces

| Surface | Verified value |
|---|---|
| Workflow state machines | **9** seeded (not 3): `LAND_SCHEDULE_CBA` **23**, `LAND_SCHEDULE_DP` 19, `LAND_SCHEDULE_RFCTLARR` 17, `EMPLOYMENT_APP` 9, `RNR_PAYROLL` 8, `COMPENSATION_PAYROLL` 8, `POSSESSION` 7, `DISBURSEMENT` 6, `PAF_CENSUS` 4 → **101 states** (brief said 59) + **116 transitions** |
| Roles | **20** (PRD specifies 14) — incl. legacy composites `Unit Officer`, `Area Officer` and the near-duplicate pair `Surveyor` / `Unit Surveyor` (identical descriptions) |
| Permissions | **181** defined, **775** role↔permission grants. Spans: Director 92, Super Administrator 92, Land Clerk 56, … Citizen 6 |
| Permissions enforced in code | **91** distinct literals; **112 defined-but-never-enforced**; **11 enforced-but-undefined** |
| Events registry / notification rules | **10** events registered, **9** notification rules, **20** event names published in code |
| Outbox | **31** rows, all `DELIVERED` (0 pending/failed) |
| EDX exchange types | **24** configured in `master.external_exchange_type`; **0** `edx.exchange` rows; `edx.dispatch`/`edx.record` permissions defined but **never enforced in code** |
| Document templates | **33** distinct `template_code`s (brief said "28+") · 42 signature rows · **25** field rows |
| i18n | **2,689** `translation` rows, **4** `language` rows, **0** `translation_module` table (query fails `42P01`) |
| Milestones | **65** `milestone_definition` + **48** `milestone_dependency` |
| Checklist rules | **99** `checklist_requirement_rule` + **226** `master.checklist` rows |
| `workflow_freeze` | 9 columns (`freeze_id, entity_type, entity_id, freeze_type, reason, status, created_ts, cleared_ts, cleared_reason`), **0 rows**, 5 read sites |

---

## 3. Correctness Findings Register (new deliverable #7)

These are **defects, not simplifications**. They were surfaced by the audit and must not be buried in a simplification register.

### C1 — The only real financial data lives in `*_legacy` tables that no code reads · **P0 · CONFIRMED**

| Evidence | Value |
|---|---|
| `disbursement.form_d_ledger` (canonical) | **0 rows** |
| `public.form_d_ledger_entry_legacy` | **2 rows** |
| `rnr.payroll` (canonical) | 1 row |
| `public.rnr_asset_payroll_legacy` | 1 row |
| `rnr.payroll_line` (canonical) | **0 rows** |
| `public.rnr_asset_payroll_line_legacy` | **4 rows** |
| Hand-written `src/` refs to `form_d_ledger_entry_legacy` / `rnr_asset_payroll_legacy` / `rnr_asset_payroll_line_legacy` | **0 / 0 / 0** |
| `src/` refs to the compat views `form_d_ledger_entry` / `rnr_asset_payroll` | 9 / 6 |

**Mechanism.** A rename migration created canonical tables in domain schemas (`disbursement.form_d_ledger`, `rnr.payroll_line`), kept the old tables under a `_legacy` suffix, and added 12 compatibility **views** mapping old names → new tables. The pre-existing rows were **never migrated**. Result: the Form-D permanent ledger — the anti-fraud core protected by PRD Invariants #3/#6 — **cannot see the only payments ever recorded**, and any gate reading canonical (`check_convergence`, `compute_ledger_hash`) reads an empty table.

**Blast radius:** the `_legacy` tables **cannot be dropped** — they hold the only copy. **Do not delete `_legacy` until rows are migrated and reconciled.**
**Action:** one-off migration script — 2 Form-D rows + 4 R&R line rows + 1 payroll row into canonical tables, re-verify hash-chain continuity, then delete. **Do not batch with simplification work.**
**Effort:** S (½ day) · **Risk of skipping:** HIGH

### C2 — 11 permission strings enforced in code do not exist in the database · **P0 · CONFIRMED**

`authorizeApi` is **fail-closed** — verified at `src/core/authorization/middleware/authorize.ts:25-42`: no user → `unauthorized()`; `!hasAccess` → `forbidden()`. No role can hold a permission that does not exist, so these routes return **403 for every role, including Super Administrator** (the `'*'` wildcard override exists only in `authorizeModuleApi`, not `authorizeApi`):

`file.workspace.unlink` · `project.file.workspace.unlink` · `acquisition.file.workspace.unlink` · `proposal.file.workspace.unlink` · `payroll.file.workspace.unlink` (file deletion, all modules) · **`disbursement.approve` (payment approval)** · `document.review` · `document.edit` · `proposal.sign` · `milestone.view` · **`role.manage` (12 sites)**

Source: `scripts/audit/out/permission-diff.json` → `enforced_but_undefined`.
**Caveat (stated honestly):** the detector collects permission-shaped literals in files calling `authorizeApi`/`authorizeModuleApi`; a parallel i18n namespace (`audit.*`, `dashboard.*`) produced 11 obvious false positives, **removed by inspection**, leaving the 11 above. `role.manage`/`permission.manage` appear in `prisma/seed/role.seed.ts` role *bundles* but are never upserted — hence 12 sites.
**Action:** decide per permission — **add the DB row** (preferred) or **remove the check** (only for vestigial ones; never for `disbursement.approve`).
**Effort:** S · **Risk of skipping:** HIGH

> **CI guard (retain post-audit, per amendment D2):** `scripts/audit/permission-diff.ts` already computes this diff; convert it to a vitest in `tests/unit/` so `enforced_but_undefined.length > 0` fails the existing suite.

### C3 — Two dependencies imported but not declared · **P1 · CONFIRMED**

`knip` "Unlisted dependencies (3)": `nanoid` → `src/application/use-cases/paf/SavePafDraftUseCase.ts:10`; `lodash` → `src/modules/paf/components/stepper/Step1Identification.tsx:26` and `src/modules/paf/hooks/usePafDraft.ts:4`.
Both resolve **transitively** today — fragile (a transitive bump drops them) and a `package-hygiene.md` violation. **Action:** declare both, or replace `lodash` usage with a small helper. **Effort:** XS · **Risk:** MEDIUM.

### C4 — Six duplicate table pairs: which copy does code touch? · **P1 · CONFIRMED**

| Table name | Copies | Exact rows | `src/` refs |
|---|---|---|---|
| `mode_fork_reaction` | `acquisition` / `claims` | **6** / 0 | **0** (both) |
| `form_i_claim` | `claims` / `public` | 0 / 0 | 27 (`claims`) / 9 (public view) |
| `grievance` | `claims` / `public` | 0 / 0 | n/a (unexercised) |
| `nominee_pool` | `employment` / `public` | 0 / 0 | n/a |
| `nominee_pool_contribution` | `employment` / `public` | 0 / 0 | n/a |
| `award_sequence` | `rnr` / `payroll` | 0 / **1** | 0 / 0 |

The pre-existing reviewer script `scripts/db-audit/analyze.ts:496-520` must police **both** copies of `nominee_pool_contribution` via hardcoded `MUST_NOT_NULL`/`REQUIRED_FKS` lists — a maintenance tax that exists only because the duplication exists.
**No split read/write hazard found** (5 of 6 pairs are empty on both sides), so this ranks **below** C1/C2. **Action:** CONSOLIDATE. **Effort:** M · **Risk:** MEDIUM (raw SQL may name the `public` copy).

---

## 4. Findings register — suspects P1–P20 + general sweep (Phase 4)

Verdicts: KEEP · SIMPLIFY · CONSOLIDATE · DELETE · DEFER. Cleared suspects are expanded in `docs/justified-complexity-register.md`.

| ID | Suspect / Finding | Key evidence | Verdict | Cost removed | Risk | Effort |
|---|---|---|---|---|---|---|
| **P1** | Triple+ async: 2 `EventBus` impls + outbox + `pg_notify` + BullMQ | `LocalEventBus.ts:4` (**0 importers** — verified by grep + knip) vs `notifications/EventBus.ts:32`; **35** `publish()` call sites / 20 event names; 31 outbox rows **all DELIVERED**; 18 handlers; 1 queue | **CONSOLIDATE** → delete `core/event-bus/*` (3 files); 1 `IEventBus` = publish→outbox same tx; `pg_notify` kept **only** for DB-trigger events | 3 files, 1 concept | LOW (impl already dead) | S |
| **P2** | 3-tier caching for checklist rules | **Premise wrong**: `ConfigCacheService.ts` = **187 LOC**, **2 tiers** (in-process + Redis), 30 call sites; PRD §4.1 agrees ("Redis + L1") | **CLEARED (misstated)** + minor SIMPLIFY | ~60 LOC | LOW | S |
| **P3** | Per-entity sequence tables | **6 tables** — 5 with **0 rows**, 1 with 1 row; **+3 native PG sequences** + custom `seq_compensation_award_no`; **all 6 have 0 `src/` refs** | **CONSOLIDATE** → one `sequence_scope(scope TEXT PK, last_seq BIGINT)` + `UPDATE…RETURNING`, preserving per-project scoping + `FOR UPDATE` on `master.project` | **6 tables → 1** | MEDIUM (row-lock semantics) | M |
| **P4** | Jharkhand state layer | `master.state` = **0 rows**; `JH_` → **0** hits; `resolve_department` → **0** hits; `state_config` → 4 hits, **no table/model exists** | **DEFER → doc-vs-code** | 0 | LOW | XS |
| **P5** | Mutation ownership model | `master.mutation` / `mutation_share` / `khatian_share` **do not exist**; only `khatian_id`/`khatian_no`/`mutation_cost_est`/`mutation_order_no`/`mutation_dt` columns | **CLEARED (unbuilt, not over-built)** → doc-vs-code + Annexure cross-flag | 0 | LOW | XS |
| **P6** | Annuity tables | `annuity_schedule` + `annuity_installment` (**0 rows each**), 155 refs, 3 use-cases + `monthlyAnnuitySweep.job.ts` | **SIMPLIFY** — keep tables (RFCTLARR statute) but derive balances from `entitlement_ledger` rather than storing snapshots | 2 snapshots → derived | MEDIUM (statutory reporting) | M |
| **P7** | Workflow states that do nothing | **101 states / 9 machines** (not 59/3) + 116 transitions; no `state_code` linkage table for tasks/triggers | **SIMPLIFY via data migration** — merge only 1-in/1-out states, **after** literal-grep blast radius (amendment 6) | ~5-10 states | HIGH (DB-seeded SSOT) | L |
| **P8** | Virtual Form-VII rule cloning | All **12** `form_vii.sign.*` permissions appear **nowhere** as code literals; 12 signatures = 6 purchasing + 6 adjacent | **SIMPLIFY** — N signature rows on one rule | small | MEDIUM | M |
| **P9** | `show_if` rules engine | **99** `checklist_requirement_rule` rows; 46 `show_if` occurrences in seeds | **KEEP** — above the ~15 threshold the brief set, so the evaluator earns its keep | — | — | — |
| **P10** | DocxEngine / templates | **33** `template_code`s seeded (not 12, not 28+); 25 field rows; 42 signature rows; **26 dead files are `modules/document-engine/*`** | **SPLIT** — KEEP engine, **DELETE** 26 orphaned resolvers; add "every template_code resolves" test | 26 files | MEDIUM (template coverage) | M |
| **P11** | PostGIS vs JS ray-casting | **PostGIS NOT installed** (`pg_extension` = pgcrypto, uuid-ossp, plpgsql); only 1 function mentions geo terms | **CONFIRMED, inverted** — the "fallback" **is** the implementation; delete the PostGIS branch or gate on a startup capability probe | ~40 LOC | LOW | S |
| **P12** | Clean Architecture ceremony on CRUD | 139 use-cases; **43 < 30 LOC**, **26 < 20 LOC**, **90 < 50 LOC** (e.g. `CreateMasterDataUseCase.ts` 6 LOC, `GetRnrPayrollsUseCase.ts` 7 LOC) | **SIMPLIFY** — collapse the ~26 sub-20-LOC use-cases | ~300 LOC | LOW | M |
| **P13** | 14-role permission matrix | **20 roles** (2 legacy composites, `Surveyor`/`Unit Surveyor` twins); 181 perms; 775 grants; **112 defined-but-never-enforced**; Citizen holds 6 | **CONSOLIDATE** — delete/unwire 112 perms; merge legacy dupes; keep titles as `display_name` | ~112 perms, 2-3 roles | MEDIUM (org chart) | M |
| **P14** | Dual identifiers (UUID PK + `*_code`) | `payroll_code`, `proj_cd`, `proposal_no`, `mine_cd` all used in URLs/UI and are statutory references | **CLEARED** — earns its keep | — | — | — |
| **P15** | Validation layering | Annexure enforced **3×**: DB triggers `trg_annexure_b`/`trg_annexure_c` (`chk_annexure_b`, `compute_annexure_c`) + service + Zod | **SIMPLIFY to 2 layers** | small | MEDIUM | M |
| **P16** | 13 schemas | `public` = **63 tables (45% of all tables)**; marginal: `edx` 1, `payroll` 1, `audit` 2, `citizen` 3, `possession` 3 | **CONSOLIDATE** — fold `payroll` (view-only) + `edx` (unused); relocate `public` domain tables | ~2 schemas | MEDIUM (Prisma multi-schema) | L |
| **P17** | `workflow_freeze` as stored state | 9 cols, **0 rows**, 5 read sites | **SIMPLIFY** — statutory block stays; derive from `is_window_clear` + claim state to remove a write path and its stale-row risk | 1 table | MEDIUM (statutory) | M |
| **P18** | Non-functional targets (99.5% uptime, 5000 tx/hr) | PRD §17; DB has processed **0 transactions** | **DEFER** — mark aspirational; do not pay infra complexity for unmet SLOs | infra | LOW | XS |
| **P19** | i18n completeness | **2,689** translations, **4** languages; **all 3 `localization/services/*` unused**; statutory strings also duplicated inside DocxEngine templates | **DEFER + SIMPLIFY** — wire or delete the 3 dead services | 3 files | LOW | S |
| **P20** | Polymorphic file machinery | `entity_type` → **303** refs; `file_record` 197 / `file_attachment` 229 / `file_version` 197 rows | **KEEP** — heavily used; **refutes** the brief's hypothesis | — | — | — |

### 4.1 General sweep (beyond the brief's suspects)

| ID | Finding | Evidence | Verdict |
|---|---|---|---|
| **F-VIEWS** | **12 compatibility views** shadowing canonical tables, all pure renames: `paf.family`→`paf.paf_family`, `paf.card`→`paf.paf_card`, `paf.asset`→`paf.paf_asset`, `paf.family_member`→`paf.paf_family_member`, **`paf.id_sequence`→`paf.paf_id_sequence`**, `payroll.compensation`→`public.compensation_payroll`, `payroll.compensation_line`→`public.compensation_payroll_line`, `public.form_d_ledger_entry`→`disbursement.form_d_ledger`, `public.rnr_asset_payroll`→`rnr.payroll`, `public.rnr_asset_payroll_line`→`rnr.payroll_line`, `master.mine_master`→`master.mine`, `master.project_quota_status` | `db-state.json` views + FROM-clause extraction | **SIMPLIFY** — keep only `project_quota_status` (PRD §5.3 depends on it); delete the other 11 once callers use canonical names (the 9 refs to the `form_d_ledger_entry` view must be repointed **after C1**) |
| **F-FUNCS** | **4 application functions exist twice** — `public.allocate_award_no`, `public.calculate_award`, `public.check_double_award`, `public.get_eligible_shares` duplicate the `payroll.*` equivalents. Numbering is additionally split across `payroll.allocate_award_no` / `rnr.allocate_rr_award_no` / `disbursement.allocate_order_no` | `db-state.json` functions | **DELETE** the `public.*` duplicates after confirming no raw SQL calls them |
| **F-LEGACY** | **6 `*_legacy` tables + 6 `*_legacy` Prisma models**, all **0 hand-written code refs** — 3 empty (`employment_application_legacy`, `nominee_pool_legacy`, `nominee_pool_contribution_legacy`) and 3 holding the only real data (**blocked on C1**) | exact counts + refs | **DELETE** the 3 empty ones now; migrate-then-delete the 3 with data |
| **F-EXT** | **25 of 63 "application" functions are `pgcrypto`/`uuid-ossp` extension surface** (`armor, crypt, dearmor, decrypt, digest, encrypt, gen_random_bytes, gen_salt, hmac, pgp_*`, `uuid_generate_v*`). Any "63 functions" metric is 40% extension noise | `db-state.json` functions | **KEEP** (harmless) but fix the metric so future audits don't mis-count |
| **F-KNIP** | **145 unused files · 249 unused exports · 243 unused exported types · 28 unused deps · 3 unused devDeps · 19 duplicate exports.** Concentrations: `modules/document-engine` 26, `shared/components` 20, `core/authorization` 13, `modules/land-acquisition` 11, `core/audit` 8, `application/use-cases` 6, `core/workflow` 4, `core/checklist` 4, `localization/services` 3, `core/event-bus` 3, `core/master-lookup` 3 | `scripts/audit/out/knip.txt` | **DELETE** most; **triage** deps (below) |
| **F-DEPS** | Genuinely dead: `@dnd-kit/*` (3), `@mdxeditor/editor`, `radix-ui`, 11 unused `@radix-ui/react-*`, `@reactuses/core`, `embla-carousel-react`, `react-resizable-panels`, `react-syntax-highlighter`, `recharts`, `tailwindcss-animate`, `vaul`, `z-ai-web-dev-sdk`. They are dead **because** their shadcn wrapper components sit in the unused-file list. **Caveat:** `pg`, `@prisma/client`, `sharp`, `ts-morph` are flagged but are **runtime/peer/implicit** — **do not remove** | `knip.txt` + `src/lib/prisma-client.ts:1-28` | **DELETE** radix/dnd/mdx set; **KEEP** the 4 flagged-but-needed |
| **F-ROUTES** | **65 of 146 routes (45%) have zero UI callers** — incl. every `disbursement/orders/[id]/*` (approve, execute, reconcile, reverse, decrypt-bank, transform-tribunal, convergence), `paf/family/[id]/{lock,verify,submit}`, `projects/[id]/{lock,limits,boundary}`, `proposals/[id]/{board-approve,cost-sheet,mouza-abstract}`, `rnr-payrolls/[id]/{publish,vulnerability}`, `authorization/*`, `checklists/clear-cache`, `debug-auth` | `code-census.json` | **INVESTIGATE → mostly KEEP.** **Caveat:** the detector matches a path *string* in client files, so routes reached via a dynamic URL builder or a Server Action appear as false positives. **`/api/debug-auth` is a genuine DELETE candidate** |
| **F-EVENTS** | **14 of 20 published event names have no subscriber file** (only 6 have any): `WORKFLOW_UPDATED` (5 sites), `MASTER_DATA_UPDATED` (2), `FILE_ASSIGNED` (2), `DISBURSEMENT_ORDER_APPROVED`, `DISBURSEMENT_TRIBUNAL_TRANSFORMED`, `COMPENSATION_AWARD_PUBLISHED`, `MOUZA_ADDED_TO_PROJECT`, `FORM_XXII_APPROVED`, `PROJECT_BASELINE_LOCKED`, `PROJECT_DELETED`, `PROJECT_LIMIT_REVISED`, `STEP_GROUP_COMPLETED`, `SETTINGS_CHANGED`, `FILE_UPLOADED` — the 6 with subscribers are `CLAIM_STATE_CHANGED` (3), `DISBURSEMENT_COMPLETED` (2), `CLAIM_PAYMENT_ELIGIBLE` (2), `ACQUISITION_NOTIFIED` (1), `COMPENSATION_WINDOW_EXPIRED` (1), `DOCUMENT_GENERATED` (1) | `code-census.json`; `event_registry` holds only **10** events vs **20** published | **SIMPLIFY** — register + subscribe, or stop publishing; ship a guard |
| **F-REPO** | Two **mega-repositories** = **1,961 hand-written LOC** (`PrismaDisbursementRepository` 1,011, `PrismaAcqProposalRepository` 950), both top-7 hotspots, both carrying `where: any` params (7 repos, 11 sites — already deferred debt per `docs/db-audit-report.md:308-309`) | census | **SIMPLIFY** — split by aggregate; type the 11 `where: any` sites |
| **F-ARCH** | **36 of 44 interfaces have exactly 1 implementation**; **4 have zero** (`IChecklistContextProvider`, `IWorkflowStateRepository`, `IMineRepository`, `IPanVerificationAdapter`) | census | **CONSOLIDATE** — delete the 4 zero-impl interfaces; keep 1-impl ones only where a double or second provider is genuinely planned (low priority, ≈1,300 LOC total) |
| **F-UX** | Repo hygiene: `scratch/` (6 stale files incl. `schema.prisma.bak`, `*.old.ts`, a codemod `.cjs`); 5 loose root planning docs (`implementation_plan.md`, `land_acq_implementation_plan.md` **56 KB**, `Implement Checklist Verification…md`, `models.txt`, `parse.js`); `db/` holds **7 full DB dumps ≈6.7 MB** (git-tracked); `examples/websocket/*` (2 unused files) | dir listing + `git ls-files` | **DELETE** per `structure.md` |
| **F-ROLE** | The role-permission data is one-directional: `role_has_permission` has **775 grants** while `model_has_role` has **22 rows** (1 user, 22 mappings) — **no data proves any real user exercises any of this matrix** | exact counts | **DEFER** — reinforces P13 but blocks no action |
| **F-SEQMECH** | **4 coexisting numbering mechanisms**: (1) 6 app sequence tables, (2) 3 native PG sequences, (3) custom `public.seq_compensation_award_no`, (4) format-string construction. One value ever allocated | `db-config.json` + exact counts | **CONSOLIDATE** to 1 (same as P3) |

### 4.2 Phase 3 — layer census (ceremony audit)

Mapped end-to-end for 4 modules spanning simple→complex. Measured hops are *hand-written* hops, excluding generated code.

| Module | Route → use-case(s) → service(s) → repository → Prisma | Hops | Notes |
|---|---|---|---|
| **project-master** (simple) | `api/projects/[id]/lock` → `BaselineLockUseCase` (121 LOC) → `PrismaProjectRepository.lock()` (864 LOC file) | **3** | Uses a repository *method* rather than a use-case for part of the logic — and that logic is **duplicated** in both places (jscpd clone, 36 lines) |
| **paf** (medium) | `api/paf/family/[id]/lock` → `LockPafCensusUseCase` (94) → `SatelliteFreezeDiffService` → `PrismaPafFamilyRepository` (729) | **4** | Reasonable; the PAF module is the best-factored module measured |
| **land-acquisition** (complex) | `api/proposals/[id]/plots` → `AddPlotsToProposalUseCase` (114) → `LandAcqWorkflowService` + `PrismaAcqProposalRepository` (950) | **4-5** | Clean Architecture *is* earning its keep here — statutory rules genuinely live in the use-case |
| **disbursement** (complex) | `api/disbursement/orders/[id]/execute` → `ExecuteDisbursementPaymentUseCase` (101) → `PrismaDisbursementRepository` (**1,011**) → SQL functions (`check_convergence`, `append_ledger_entry`) | **4** | The repository is doing use-case work (1,011 LOC) — the layer boundary is inverted from the intended design |

**Ceremony metrics:** avg **3.5-4.5 hops** per request (acceptable for the complex modules, excessive for the simple ones); **19% of use-cases (26/139) are under 20 LOC**; **82% of interfaces (36/44) have exactly 1 implementation**; **16 DI modules** register **21 repositories** (1.3 registrations per implementation — no DI fan-out problem). **Verdict:** the ceremony is *real but cheap* (~1,300 LOC of interfaces + ~300 LOC of micro-use-cases). The expensive ceremony is the **2,000 LOC of logic sitting inside repositories** (F-REPO), which breaks the architecture the ceremony exists to enforce.

---

## 5. Cross-cutting: where the same invariant is enforced ≥3 times (Phase 5)

| Invariant | Layer 1 | Layer 2 | Layer 3 | Layers | Verdict |
|---|---|---|---|---|---|
| **Annexure A/B/C classification** | DB triggers `acquisition.trg_annexure_b` → `chk_annexure_b()` and `trg_annexure_c` → `compute_annexure_c()` | Read-path `acquisition.get_annexure_c_schedule()` | Service/use-case + Zod schema | **3-4** | **SIMPLIFY to 2** (P15). Keep the trigger (only layer that cannot be bypassed) + one Zod schema. ⚠️ **Directly relevant to the pending Annexure A/B/C work** |
| **No-duplicate-job (Invariant #1)** | DB trigger `disbursement.trg_no_duplicate_job` → `chk_no_duplicate_job()` | SQL `disbursement.exhaust_for_monetary()` | `checkDoubleAward` + `PAY-ALREADY-AWARDED` in the use-case | **3** | **KEEP — §4-protected.** "One job per PAN, ever" is permanent and irreversible; defense-in-depth is mandated |
| **Form-D ledger integrity (#3/#6)** | DB `REVOKE UPDATE/DELETE` | `trg_ledger_hash` → `compute_ledger_hash()` | `UNIQUE(idempotency_key)` + no edit permission + no update/delete use-case | **3-4** | **KEEP — explicit PRD §12.4 mandate** ("Three enforcement layers") |
| **21-day publication window (#8)** | `workflow_freeze` rows | `is_window_clear` derivation | `compensationWindowSweep.job.ts` + `employmentPublicationSweep.job.ts` | **3** | **KEEP the statutory block; SIMPLIFY the mechanism** (P17) |
| **Pool threshold (M9)** | `poolThresholdCheck.job.ts` | `CheckNominationEligibilityUseCase` (72 LOC) | `employment.nominee_pool` constraints + `M49_pool_progress_trigger.sql` | **3** | **KEEP** — CIL R&R Policy mandate |

**Pattern:** the *protected* invariants are correctly layered — that redundancy **is** the anti-fraud design and must not be touched. The **only** non-mandated multi-layer invariant found is **Annexure A/B/C**, enforced 3-4× for a **derived, recomputable** value. That is the one to collapse.

---

## 6. Doc-vs-code delta — "finish or remove"

| # | Document claims | Code/DB reality | Recommendation |
|---|---|---|---|
| D1 | PRD §7.8: `master.khatian`, `master.khatian_share`, `master.mutation`, `master.mutation_share` | **None of the 4 tables exist.** Only denormalized columns (`khatian_id`, `khatian_no`, `mutation_cost_est`, `mutation_order_no`, `mutation_dt`) | **Finish or remove.** Reclassifies suspect **P5** from "over-engineering" to "unbuilt" |
| D2 | PRD §4.2: `master` holds `bank_account`, `khatian`, `mutation` | `bank_account` is in **`public`**; `khatian`/`mutation` absent | Fix the PRD schema map |
| D3 | PRD §4.2/§18: `payroll` schema = `compensation`, `compensation_line`, `award_sequence` | `payroll` holds **only `award_sequence`** (1 row); compensation lives in `public` (+ 2 compat views) | Fix docs; fold the 1-table schema (P16) |
| D4 | PRD §3.1: **14 enterprise roles** | DB has **20 roles** (incl. legacy composites `Unit Officer`, `Area Officer` and the twin pair `Surveyor`/`Unit Surveyor`) | Reconcile; delete composites, keep titles as `display_name` (P13) |
| D5 | PRD §4.1: Prisma 6 · Next.js 15 | `package.json`: **Prisma ^7.10.0**, **Next ^16.1.1**, React 19 | Fix the stack table |
| D6 | PRD §5.3 + Rule 8: "Department registry", "State config: per-state officer titles, forms, language", "Multi-state support via `state_config`" | `resolve_department` → **0 hits**; `JH_` → **0 hits**; **no `state_config` table or model**; `master.state` = **0 rows** | **Remove from docs or mark roadmap** — reclassifies **P4** as doc-only scaffolding |
| D7 | PRD §5.3: "Project merging (future)" | `docs/project-merging-plan.md` exists; no code | Mark roadmap |
| D8 | PRD §6.2 state counts (23/19/17 = **59**) and the brief's "3 machines" | DB: **101 states across 9 machines** | Update the PRD. Note `db/m3.md`/`db/m6.md` describe `mode_fork_reaction` as live census-trigger config, but it has **6 rows and 0 code refs** (F3) |
| D9 | PRD §16.2 EDX list + Appendix A perms `edx.dispatch`, `edx.record`, `paf.record`, `paf.lock`, `claim.publish` | 24 exchange types **configured**; `edx.exchange` = **0 rows**; `edx.dispatch`/`edx.record` **never enforced in code**; `paf.record`/`paf.lock`/`claim.publish` **absent from the permission table** | Wire EDX + those permissions, or mark EDX as not-yet-activated |
| D10 | PRD §4.1 / §9.4: "PostGIS (optional) with JS ray-casting fallback" | **PostGIS is not installed** — the fallback *is* the implementation | Reverse the wording (P11) |
| D11 | PRD §17: 99.5% uptime, zero-downtime deploys, RTO/RPO, 5000 tx/hour | **0 transactions ever processed** | Mark aspirational (P18) |
| D12 | PRD §6.6: Form-VII "Virtual rules cloned per `cross_colliery_cds` array" | 12 `form_vii.sign.*` permissions defined but **never enforced**; no cloning code found | Reconcile (P8) |
| D13 | `AGENTS.md` / docs: "28+ DocxEngine templates" | **33** `template_code`s seeded; **25** field rows; **26** document-engine files unused | Reconcile the count; finish or delete the 26 dead resolvers (P10) |
| D14 | PRD §18.3 / §12.4: 3-layer Form-D enforcement incl. DB `REVOKE UPDATE/DELETE` | The `REVOKE` **could not be positively confirmed** from `information_schema.role_table_grants` in this pass | **Verify before relying on it** — open item, not a finding |

> ⚠️ **Cross-dependency flag for the pending Annexure A/B/C work (binding amendment 4).** That work must **not** assume `master.khatian_share` (ECL ACTIVE shares) as the SSOT for `previously_purchased_area` — **the table does not exist** (D1). Until it is built, the interim SSOT must be either (a) the adjacent-colliery A/B/C tagging itself (the manual register check the SOP describes), or (b) a deed register. Do not build the Annexure PR on a phantom SSOT.

---

## 7. Top-10 simplification backlog

Ranked by `(complexity removed) ÷ (risk × effort)`. Order is deliberately **not** by size — the first two are correctness fixes that must precede everything else.

| # | Action | Closure of | Removes | Risk × Effort | Why this rank |
|---|---|---|---|---|---|
| **0a** | **Migrate the 7 orphaned legacy rows into canonical tables, verify hash-chain continuity, then delete `*_legacy`** | **C1** | 6 tables + 6 models; unblocks F-LEGACY + F-VIEWS | HIGH-risk-if-skipped × S | Correctness P0. Prerequisite for #3, #5. **Separate hotfix branch.** |
| **0b** | **Add the 11 missing permission rows (or delete the vestigial checks); merge legacy/duplicate roles** | **C2**, P13 | 112 unenforced permissions; 2-3 roles | HIGH-risk-if-skipped × S | Correctness P0. `disbursement.approve` is a financial gate. |
| **1** | **Delete the dead surface: 3 `core/event-bus/*` files, 26 `document-engine` resolvers, 13 `core/authorization` files, 8 `core/audit` components, 3 `localization/services/*`, `debug-auth` route, `scratch/`, root planning docs, `db/dump*`** | F-KNIP, F-UX, **P1** (part), **P19** | ~150 files, 1 async mechanism, ~6.7 MB dumps | LOW × M | Highest volume removed per unit risk — these files have **zero importers** (knip-verified), so removal cannot break behaviour |
| **2** | **Collapse to one numbering mechanism** — `sequence_scope(scope TEXT PK, last_seq BIGINT)` + `UPDATE…RETURNING`, preserving per-project scoping (`JOB/<projCd>/<seq>`) and `FOR UPDATE` on `master.project` | **P3**, F-SEQMECH | **6 tables → 1**; 3 native sequences; 1 custom sequence | MED × M | Removes the largest table-count cluster; the constraints are documented above so the row-lock semantics survive. **Design note only — implementation is a separate PR.** |
| **3** | **Delete the 11 pure-rename compatibility views + the 4 duplicated `public.*` SQL functions**, repointing the 9 `form_d_ledger_entry` call sites to `disbursement.form_d_ledger` | **F-VIEWS**, **F-FUNCS** | 11 views + 4 functions | MED × M | Depends on #0a. Removes the "three names for one thing" trap permanently |
| **4** | **Delete the 3 empty `*_legacy` tables + the 6 `*_legacy` models**; consolidate the 6 duplicate table pairs to one copy each | **F-LEGACY**, **C4**, P16 | 3 tables, 6-table-name duplication | MED × M | Closes C4 once #0a is done |
| **5** | **Delete ~28 genuinely-dead dependencies** (radix/dnd/mdx set) — keep `pg`, `@prisma/client`, `sharp`, `ts-morph`; declare `nanoid` + `lodash` or replace them | F-DEPS, **C3** | 28 deps (~shrink install + audit surface) | LOW × S | The wrapper components go in #1, so the deps fall out naturally |
| **6** | **Delete the unused permission surface + publish/subscribe guard**: unwire or wire the 112 unenforced permissions; add "every published event has a subscriber" + "every enforced permission exists" tests | **P13**, F-EVENTS, **C2** | 112 permissions, 11 orphan events | MED × M | Preventive: stops the matrix and the event bus re-accumulating dead surface after the cleanup |
| **7** | **De-invert the layer boundary**: move the ~2,000 LOC of business logic out of `PrismaDisbursementRepository`/`PrismaAcqProposalRepository` into their use-cases; type the 11 `where: any` sites | F-REPO | ~2,000 LOC relocated; 11 typed params | MED × L | Highest-value *architectural* fix, but large and touching protected modules → deferred until #0a-#4 land |
| **8** | **Collapse the 26 sub-20-LOC use-cases** into their routes/repositories; delete the 4 zero-impl interfaces | **P12**, F-ARCH | ~300 LOC + 4 interfaces | LOW × M | Cheap, isolated, no domain risk |
| **9** | **Simplify `workflow_freeze`** — keep the statutory block, derive from `is_window_clear` + claim state, drop the write path | **P17** | 1 table, 1 write path | MED × M | Statutory-adjacent → do it only with a written equivalence check |
| **10** | **Annexure: collapse 3-4 enforcement layers to 2** (keep the DB trigger + one Zod schema) | **P15** | 1-2 layers for ARM A/B/C | MED × M | ⚠️ **Coordinate with the pending Annexure PR** — see §6 cross-flag. Do not do both at once |

**Deliberately NOT on the backlog** (see Justified Complexity Register): the Form-D ledger protections, entitlement ledger + XOR, project row-lock, per-payee convergence, 12-signature Form-VII flow, publication windows/freezes, dual auth realms, PAN/bank crypto, mode-specific workflow endings, satellite freeze. Also **not** on the backlog: the `show_if` evaluator (P9, 99 rules — earns its keep), the polymorphic file machinery (P20, 303 refs), dual identifiers (P14), and the 3 workflow machines themselves.

### 7.1 Complexity budget (target post-simplification metrics)

| Metric | Today | Target | Delta | Blocked by |
|---|---|---|---|---|
| Base tables | **140** | **~118** | −22 (6 sequence tables, 3 empty legacy, 3 dup pairs, `workflow_freeze`, 2 marginal-schema tables) | C1 for 3 of them |
| Schemas | **13** | **11** | fold `payroll` (1 view-only table) + `edx` (1 unused) | P16 |
| Views | **12** | **1** (`project_quota_status`) | −11 | C1 |
| Application SQL functions | **38** | **~30** | −4 duplicated pairs (−8), +4 relocated | F-FUNCS |
| Duplicate table names | **6 pairs** | **0** | −6 | C4 |
| Sequence mechanisms / sequence tables | **4 / 6** | **1 / 1** | −3 / −5 | P3 |
| Async mechanisms | **2 `EventBus` impls + outbox + `pg_notify` + BullMQ** | **1 impl + outbox + BullMQ; `pg_notify` for DB-trigger events only** | −1 impl, −1 concept | P1 |
| Caching tiers | **2** (in-process + Redis) — *brief said 3; brief is wrong* | **1** (Redis) targeted | −1 | P2, needs hit-rate data |
| Pass-through use-cases (<20 LOC) | **26** | **0** | −26 | P12 |
| Unused files / exports | **145 / 249** | **0 / 0** | −145 / −249 | knip CI guard |
| Unused dependencies | **28** | **≤4** | −24 | triage + removal |
| Interfaces with 0 implementations | **4** | **0** | −4 | F-ARCH |
| Permissions never enforced | **112 of 181** | **0** | −112 | P13 |
| Enforced permissions missing from DB | **11** | **0** | −11 | **C2 (P0)** |
| Published events with no subscriber | **14 of 20** | **0** | −14 | F-EVENTS |
| Workflow states | **101** across 9 machines | **TBD** after 1-in/1-out analysis + data migration | −? | P7 |
| Transactional data in *canonical* tables | **NO** (sits in `_legacy`) | **YES** | — | **C1 (P0)** |

---

## 8. Method, guardrails and reproduction

### 8.1 Guardrails honoured
- **§4 protected complexity untouched.** Every whitelist item is in `docs/justified-complexity-register.md` with its mandate. No recommendation weakens the Form-D ledger, entitlement ledger/XOR, quota row-lock, per-payee convergence, signature counts, publication windows, or the dual auth realms.
- **No framework-rewrite recommendation** anywhere. This is a simplification audit only.
- **The 3 mode-specific workflow machines are preserved.** P7 proposes trimming individual *states within* a machine after a blast-radius check — never collapsing the machines.
- **No `prisma migrate dev` was run.** This audit produced no SQL to execute; every schema-change item is a *design note* for separate PRs, per the repo's SQL-delivery preference.
- **Read-only DB access only.** Both audit scripts use `SELECT`/`count(*)` exclusively, with static non-user-supplied SQL. `.env` was never read or printed (scripts use `dotenv` at runtime, matching `scripts/db-audit/extract-db-state.ts`).
- **Zero `package.json` changes** — `knip`/`jscpd` ran via `bunx`; verified by grep + `git diff --stat`.
- **Translations:** this audit changed **no** DB rows and **no** seeds, so no translation update was required. Artefacts are documentation + read-only scripts only.

### 8.2 Evidence standard applied
Every finding cites (a) `file:line` or a catalog artefact, (b) a quantified count, (c) the requirement it claims to serve and whether it is statutory (§4) or speculative, (d) blast radius, and (e) risk of removal. Three findings were **downgraded or retracted** during verification (§0.2–§0.4) and one suspect (**P2**) was **cleared because the brief's premise was wrong** — recorded rather than quietly dropped.

### 8.3 Known limitations (stated, not hidden)
1. **No row-level usage evidence is possible** — the DB has never processed a transaction (§0.5). "Unused" throughout means *no code path*, not *no observed calls*.
2. **The route→UI-callers census (F-ROUTES) is string-matching**, so dynamic URL builders and Server Actions yield false "no caller" positives. **65 is an upper bound** — verify per route before deleting.
3. **`knip` ran without a project-specific config.** Files reachable only via dynamic `import()`, Next.js conventions, or test-only entry points may appear unused. Triage the 145; do not bulk-delete.
4. **`translation_module` does not exist** in the DB, so translations could not be grouped by module — P19's grouping claim is unverified.
5. **PostGIS absence was verified on the audited database only.** If production differs, re-check there; hence the recommendation is *"gate on a startup capability probe"*, not an unconditional delete.
6. **D14 (`REVOKE UPDATE/DELETE`) is unconfirmed** and must be verified directly before anyone relies on the 3-layer Form-D claim.

### 8.4 Reproduction
```bash
# Phase 1 — catalog + config (read-only)
bun scripts/db-audit/extract-db-state.ts        # live catalog -> out/db-state.json
bun scripts/db-audit/extract-prisma-state.ts
bun scripts/db-audit/census-code-refs.ts
bun scripts/db-audit/analyze.ts
bun scripts/audit/db-config-census.ts           # extensions, workflow graph, roles, sequences
bun scripts/audit/exact-rowcount.ts             # exact count(*), NOT n_live_tup

# Phases 2-3 — censuses
bun scripts/audit/code-census.ts                # model refs, events, routes, use-case shape, hotspots
bun scripts/audit/permission-diff.ts            # enforced-vs-defined diff (CI-guard candidate)
bunx --yes jscpd src --min-lines 25 --reporters console \
  --ignore '**/lib/generated/**,**/.kilo/**,**/node_modules/**'
bunx --yes knip --no-exit-code                  # ephemeral; no package.json change
```

### 8.5 Recommended retention (per amendment D2)
**Retain as CI guards** — they prevent re-accumulation, which is the point:
`scripts/audit/permission-diff.ts` → convert to a vitest asserting `enforced_but_undefined.length === 0`.
**New guards to add:** (i) no Prisma model with zero code refs; (ii) no published event without a subscriber; (iii) no `template_code` without a resolver.
**Delete after use:** `scripts/audit/{exact-rowcount,code-census,db-config-census}.ts` once the backlog is executed — per `structure.md`, audit tooling is not permanent maintenance surface.

---

*Produced under the commissioned brief dated 2026-09-23 and its binding amendments (D1 read-only DB access; D2 ephemeral tools + in-repo ts-morph/bun scripts; D3 deep on master+M2+M6+M8; amendments 1–10). Companion document: `docs/justified-complexity-register.md`.*
