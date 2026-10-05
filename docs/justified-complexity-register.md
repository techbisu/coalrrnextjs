# COALRR — Justified Complexity Register

**Purpose:** the permanent answer to *"why is this so complicated?"* for every piece of COALRR complexity that is **mandated**, not invented. Hand this to any future reviewer so these items are never re-litigated. Companion to `docs/over-engineering-audit.md`.

**Rule of use:** if a change touches an item below, it requires a **formal change request citing the mandate** (PRD section, statute, or policy) — not a simplification PR.

---

## 1. §4 statutorily/policy-mandated complexity — DO NOT FLAG, DO NOT WEAKEN

| # | Complexity | Mandate | Code / DB evidence | Verified state |
|---|---|---|---|---|
| **J1** | Form-D hash chain + `UNIQUE(idempotency_key)` + DB `REVOKE UPDATE/DELETE` | Financial anti-fraud; **PRD Invariants #3, #6**; PRD §12.4 "three enforcement layers" | `disbursement.form_d_ledger`; trigger `trg_ledger_hash` → `compute_ledger_hash()`; `disbursement.trg_no_duplicate_job` | ⚠️ **Ledger table is EMPTY while the legacy copy holds the only 2 rows — see audit C1.** The *mechanism* is justified; its data placement is broken |
| **J2** | Append-only entitlement ledger + XOR burn (money-vs-job) | CIL R&R Policy; **PRD Invariants #1, #2** | `disbursement.entitlement_ledger`; `disbursement.exhaust_for_monetary()`, `chk_no_duplicate_job()` | Correct by design; 3 layers (trigger + SQL + use-case) is *mandated* depth |
| **J3** | Row-lock on `master.project` for job-serial allocation | Quota race condition; **PRD Invariant #7**; test scenario #2 | `employment.job_serial_sequence`; `FOR UPDATE` semantics in the appointment transaction | Preserved as a **hard constraint** on P3's consolidation (audit §7 #2) |
| **J4** | Per-payee convergence guard (per-order, per-line, never global) | **PRD Invariant #5**; PRD §12.2 | `disbursement.check_convergence()`; `ExecuteDisbursementPaymentUseCase` | Correctly per-line; must not be replaced by a global gate |
| **J5** | 12-signature Form-VII cross-colliery flow + void-on-reject reset | Statutory SOP joint reconciliation | 12 `form_vii.sign.*` permissions seed role bundles; `InitiateCrossCollieryVerificationUseCase` | Mandated. **However** the 12 signature *permissions* are never enforced in code — a wiring gap, not a design flaw (audit D12/P8) |
| **J6** | 21-day publication windows + `workflow_freeze` | Statutory; **PRD Invariant #8** | `disbursement.workflow_freeze`; `compensationWindowSweep.job.ts`; `employmentPublicationSweep.job.ts` | Statutory block is non-negotiable. P17 proposes simplifying only the *storage mechanism* — never the window |
| **J7** | Separate citizen (OTP) realm vs enterprise (session) realm | Security separation of public vs internal | `citizen.account/session/consent` vs `public.auth_session` + `otp_session`; separate login flows | **Never merge.** Audit made no such recommendation |
| **J8** | PAN HMAC-SHA256 + bank AES-256-GCM + decrypt audit | **DPDP Act 2023** compliance; PRD §19.2 | `pgcrypto` extension; `pan_hash`/`pan_last4`; `bank_account`; `disbursement.decrypt_bank` permission exists | Mandated. Note `disbursement.decrypt_bank` is **defined but never enforced in code** — see audit C2/D9 |
| **J9** | Mode-specific workflow endings (CBA gazette chain / RFCTLARR S-19 / DP deed) | **Different statutes**; PRD §6.2–6.3 | 3 DB-seeded machines: `LAND_SCHEDULE_CBA` (23), `LAND_SCHEDULE_DP` (19), `LAND_SCHEDULE_RFCTLARR` (17) | **Never collapse into one parameterised machine.** Machines are DB-seeded SSOT by design decision |
| **J10** | Satellite freeze at notification date | Anti-fraud mandate (post-S-9 structure claims); PRD §6.4 | `master.satellite_freeze`; `SatelliteFreezeDiffService`; `possession.check_freeze_diff()`; tested in `tests/unit/modules/land-acquisition/SatelliteFreezeService.test.ts` | Mandated |
| **J11** | Append-only supersession chains on financial records | Audit-trail requirement; PRD §12.4, §18.3 | `paf_asset.superseded_by`; `form_d_ledger.prev_hash`; append-only entitlement ledger | Mandated |
| **J12** | The three mode-keyed state machines as *DB-seeded* config (not code) | Architectural decision: machines are SSOT, editable without deploy | `public.workflow_states` (**101 rows**), `public.workflow_transitions` (**116 rows**); `module-codes.config.ts` `resolveWorkflowCode()` fail-loud | Mandated. Any state merge (P7) is a **data migration**, not a code edit |
| **J13** | Citizen/enterprise identity separation also implies **separate auth middleware and tables** | Same as J7 | `auth_session` (7 rows) vs `otp_session` (8 rows); `citizen.get_capabilities()` | Mandated |
| **J14** | Epoch-**seconds** BigInt timestamp convention: single-origin `nowEpoch()` helper + the `aprvCd` millisecond carve-out | Data-integrity mandate (every `*_ts` DDL default is `EXTRACT(EPOCH …)::BIGINT`); **DEC-7** | `src/shared/utils/epoch.ts` — `nowEpoch()` deliberately computes `ms` in a local so the DEC-7 lint selector (which bans `Date.now()` nested inside `BigInt(...)`) never flags the sanctioned origin; `PrismaProjectRepository` `aprvCd` business-key generator keeps millisecond entropy behind an **inline** lint disable (file-wide suppression forbidden) | Mandated. Simplification PRs must not remove either carve-out; both carry inline justification comments citing DEC-7 |

---

## 2. Suspects CLEARED as not-over-engineered (verified, not assumed)

These were prime suspects in the audit brief. Each was checked against measured evidence and **cleared** — they belong here rather than being quietly dropped.

| Suspect | Brief's hypothesis | Measured reality | Verdict |
|---|---|---|---|
| **P9 — `show_if` rules engine** | "If <~15 rules, a mode-keyed config object is simpler than a rule evaluator" | **99** `checklist_requirement_rule` rows; **46** `show_if` occurrences in the seed layer | **KEEP.** At ~99 rules the evaluator earns its keep — the brief's own threshold test is passed |
| **P14 — Dual identifiers (UUID PK + `*_code`)** | "Count entities carrying both where the code is never used in lookup/UI" | `payroll_code`, `proj_cd`, `proposal_no`, `mine_cd` are used in routes/URLs/UI and are **statutory document references** (award, gazette) | **KEEP.** A court/gazette reference cannot be a UUID |
| **P20 — Polymorphic file machinery** | "Count `entity_type`s actually used; is polymorphism earning its keep vs typed FK columns?" | `entity_type` → **303** refs in hand-written code; `file_record` **197** rows, `file_attachment` **229**, `file_version` **197** | **KEEP.** Heaviest-used subsystem measured. Typed FKs would need a column per entity type across ~15 entities |
| **P2 — 3-tier caching** | "3-tier caching: L1 process + L2 Redis + `ConfigCacheService`" | `ConfigCacheService.ts` = **187 LOC**, **2 tiers**, 30 call sites; PRD §4.1 independently says "Redis + L1 in-process". **There is no third tier** | **CLEARED AS MISSTATED.** A minor SIMPLIFY remains, but the premise was wrong |
| **P5 — Mutation ownership model** | "`master.mutation` + `mutation_share` + `khatian_share.status` + partial unique index … is in-DB share-ownership modelling consumed by any query?" | **The tables do not exist.** Only denormalized columns (`khatian_id`, `khatian_no`, `mutation_cost_est`, `mutation_order_no`, `mutation_dt`) | **CLEARED — UNBUILT, not over-built.** Reclassified to doc-vs-code delta (D1) |
| **P4 — Jharkhand state-awareness layer** | "Is any JH path reachable with real data today? Built ahead of a confirmed rollout?" | `master.state` = **0 rows**; `JH_` → **0** hits; `resolve_department` → **0** hits; **no `state_config` table or model exists** | **CLEARED — doc-only scaffolding.** Reclassified to doc-vs-code delta (D6). Nothing to delete in code |
| **P11 — Geofence PostGIS vs JS fallback** | "Is PostGIS actually enabled? If yes, is the fallback dead-in-prod code maintained for a hypothetical?" | **PostGIS is NOT installed.** `pg_extension` = `pgcrypto 1.3`, `uuid-ossp 1.1`, `plpgsql 1.0`. Exactly **one** function references geo terms (`possession.check_freeze_diff`) | **CONFIRMED but INVERTED** — the JS ray-casting "fallback" is the **only** implementation; the dead branch is the PostGIS one. Recommendation: *gate on a capability probe*, not delete *(production may differ — audit §8.3(5))* |
| **P1 — duplicate async mechanisms** (partly cleared) | "Does the **notifications** EventBus duplicate `pg_notify` consumers?" | The two `EventBus` classes are **not** two live mechanisms: `core/event-bus/LocalEventBus.ts` has **zero importers** (knip + manual grep) | **PARTLY CLEARED.** It is not "three mechanisms all maintained" but **one live mechanism + one dead abstraction** — making the fix *cheaper* than the brief assumed (delete, don't merge) |
| **The workflow machines themselves** | "Collapsing the three acquisition-mode workflows into one parameterized machine" | 3 distinct statutes, different terminal states, different required roles | **PROTECTED (J9/J12).** Restated because P7 sits adjacent to it |

---

## 3. Complexity that is real but *cheap* — keep, do not fund a cleanup

| Item | Measured cost | Why it stays |
|---|---|---|
| 36 single-implementation repository/service interfaces | ≈1,300 LOC of declarations across 44 files | Declaration-only cost. Deleting them risks churn across 16 DI modules for a rounding-error LOC win, and several are genuine multi-provider seams (mail/SMS/storage) |
| 16 DI modules + `Container.ts` | 39 files in `src/infrastructure` | 1.3 registrations per implementation — **no fan-out problem**. The container is not the source of any measured complexity |
| Defensive DB triggers | 15 triggers, 54 CHECK constraints | Cheap insurance — and for J1/J2/J6 it **is** the mandate |
| The `show_if` evaluator (P9) | 99 rules served | Passes its own threshold test |
| Zod schema layer | — | Correct per `validation.md`. **But** knip found 19 duplicate exports incl. `ProjectSchema`/`CreateProjectSchema`, `PafAssetSchema`/`AddAssetSchema`, `FamilyMemberSchema`/`AddMemberSchema` — the **aliases** are worth consolidating (cheap, low risk); the layer is not |

---

## 4. Change-request protocol for this register

1. Any PR touching a **J1–J13** item must cite the mandate **and** include a written **equivalence argument** (what statutory/fraud behaviour is preserved, and how it was verified). "Cleaner code" is not a valid argument.
2. Any PR touching **P7** (workflow states) must be a **DB data migration**, with a literal-grep blast-radius report for each retired state name across `src/` (excluding `src/lib/generated` and `.kilo`), plus a rollback script.
3. Any PR touching **J7/J13** (auth realms) is out of scope for simplification and requires security sign-off.
4. **Before any simplification PR starts in the ledger/disbursement area, audit finding C1 must be closed** — the canonical Form-D and R&R tables are currently empty while the only data sits in `_legacy`. Refactoring around an empty ledger bakes in wrong assumptions.
5. **Open verification item (D14):** confirm the `REVOKE UPDATE/DELETE` on `disbursement.form_d_ledger` and `disbursement.entitlement_ledger` directly (per-table role grants) before relying on the 3-layer claim in J1.

---

## 5. Register maintenance

- **Owner:** architecture review. **Re-verify** whenever `prisma/schema.prisma`, `src/core/config/module-codes.config.ts`, or the workflow seeds change.
- **Do not relocate these items** into a simplification backlog on the basis of low row counts — the database has never processed a transaction, so row counts are not evidence of anything (audit §0.2, §0.5).
- If an item is genuinely retired, move it to a **"Retired mandates"** section with the change-request reference — never delete the row. The citation history is the value of this document.

---

## 6. Cross-references

| Register item | Audit finding | Note |
|---|---|---|
| J1 (Form-D ledger) | **C1 (P0)** | Mechanism is justified; **data placement is broken** — fix C1 first |
| J5 (12 signatures) | P8, D12 | Signature *count* mandated; the 12 signature *permissions* are never enforced — wiring gap |
| J6 (publication windows) | P17 | Window is mandated; only the `workflow_freeze` *storage* mechanism is proposed for simplification |
| J8 (PAN/bank crypto) | C2, D9 | Mandated; `disbursement.decrypt_bank` is defined but never enforced in code |
| J9/J12 (mode machines) | P7, D8 | Machines preserved; only individual states within them are candidates for merging (data migration) |
