---
phase: 16
plan: "01"
completed_at: 2026-12-10T12:48:00+05:30
status: complete
---

# Summary: Plan 16.01 — DB Schema Foundation SQL (`M114`) & Prisma Sync

## Results
- **2 / 2 tasks completed** (Task 1 DDL & registry update + Task 2 `DEC-1` manual PostgreSQL execution, live catalog verification, Prisma sync, and TypeScript verification).
- **Zero git commits/pushes executed** (withheld per caller directive).
- **Translations**: `skipped` — DB DDL, migration registry, and Prisma schema sync only (no UI or translation keys modified; scheduled for Wave 4 Plan `16.07`).

---

## Tasks Completed

| Task | Description | Status | Key Artifacts |
|------|-------------|--------|---------------|
| 1 | Author `M114_employment_production_readiness_ddl.sql` & register in `db/migrations/README.md` | ✅ | `db/migrations/M114_employment_production_readiness_ddl.sql`, `db/migrations/README.md` |
| 2 | Manual DB execution (`DEC-1`), live catalog verification, Prisma schema sync & validation | ✅ | `prisma/schema.prisma`, `@/lib/generated/prisma/client`, `.gsd/ROADMAP.md`, `.gsd/STATE.md` |

---

## Deviations & Remediation Applied

1. **[Rule 2 - Missing Critical] Widened `employment.nominee_pool.status` from `VARCHAR(20)` to `VARCHAR(32)`**
   - `'APPLICATION_SUBMITTED'` is 21 characters, while live `employment.nominee_pool.status` was `VARCHAR(20)`.
   - Widened safely inside the same transaction by dropping and recreating the dependent compatibility view `public.nominee_pool` (verbatim), partial unique index `uq_nominee_pool_proj_pan_active`, and column-list trigger `trg_nominee_candidate_not_appointed` (mirroring `DEC-8` / `M113`).
2. **[Rule 2 - Missing Critical] Aligned `employment.application.state` column `DEFAULT` to `'FORM_V_SUBMITTED'`**
   - Replaced obsolete `DEFAULT 'POOLING'` with `'FORM_V_SUBMITTED'` so inserts omitting `state` conform to the new Part B2 `chk_app_state` constraint.
3. **[Rule 1 - Bug] Replaced `v_con RECORD` with scalar `v_con_name TEXT` in dynamic constraint-drop loops**
   - Initial manual execution hit `SQLSTATE 42703` (`record "v_con" has no field "conname"`) on the `employment.application` `DO $$` constraint-drop block and rolled back cleanly.
   - Replaced `v_con RECORD` / `v_con.conname` in both `employment.nominee_pool` and `employment.application` `DO $$` blocks with scalar `v_con_name TEXT` (`SELECT con.conname::text`) preceded by explicit `DROP CONSTRAINT IF EXISTS chk_app_state` / `application_state_check`; subsequent manual execution succeeded and committed.
4. **[Rule 1 - Bug / Prisma Introspection Guard] Preserved 1:N `employment_nominee_pool.application[]` cardinality**
   - `prisma db pull` initially inferred `pool_id @unique(...)` and flipped `employment_nominee_pool.application` from `application[]` to `application?`, causing `tsc` errors across API routes, repositories, and document resolvers that access `pool.application?.[0]` or `Array.isArray(pool.application)`.
   - Modeled `uq_emp_app_pool_active` in `prisma/schema.prisma` as `@@index([pool_id], map: "uq_emp_app_pool_active", where: raw("((state)::text <> 'REJECTED'::text)"))` (enforced as a native partial unique index in PostgreSQL via `M114`), preserving `application application[]` and keeping all pre-existing `where: raw(...)` clauses intact.
5. **Git commit policy**: No `git commit` or `git push` executed per caller directive.

---

## Files Changed
- `db/migrations/M114_employment_production_readiness_ddl.sql` — Created transactional DDL migration (`BEGIN; ... COMMIT;`) with fail-closed preflight assertions, `nominee_pool.status` `VARCHAR(32)` widening + `chk_pool_status`, updated `employment.fn_update_pool_progress()` preserving `'APPLICATION_SUBMITTED'` / `'CONSUMED'` / `'CANCELLED'` and `chk_threshold_met`, `employment.application.proposal_details` + `appointment_data` JSONB + `DEFAULT 'FORM_V_SUBMITTED'` + Part B2 `chk_app_state`, partial unique indexes `uq_emp_app_pool_active` & `uq_entitlement_ledger_job_consumed_pan`, and post-DDL assertion block.
- `db/migrations/README.md` — Registered `M114` (`✅ APPLIED 2026-12-10, manual`) and added transparent `M110–M113 → M114` sequence note.
- `prisma/schema.prisma` — Synchronized via `prisma db pull` with `uq_entitlement_ledger_job_consumed_pan`, `employment_nominee_pool.status @db.VarChar(32)`, `application.state @default("FORM_V_SUBMITTED")`, `application.proposal_details Json?`, and `@@index` for `uq_emp_app_pool_active` preserving 1:N `application[]`.
- `.gsd/ROADMAP.md` & `.gsd/STATE.md` — Marked `16-01` & `16-02` `[x]`, updated Phase 16 progress to `🚧 | 2/8 | 25%`, and set Wave 1 complete / Wave 2 ready.

---

## Verification

### 1. Live PostgreSQL Catalog Verification (`npx tsx -`, `BypassSandbox: true`, read-only `SELECT` only)
- `employment.nominee_pool.status`: `character varying(32)`, `NOT NULL`, `DEFAULT 'FORMING'::character varying`
- `employment.application`: `appointment_data` (`jsonb`, nullable), `proposal_details` (`jsonb`, nullable), `state` (`character varying(40)`, `NOT NULL`, `DEFAULT 'FORM_V_SUBMITTED'::character varying`)
- `chk_pool_status`: `CHECK (((status)::text = ANY ((ARRAY['FORMING'::character varying, 'THRESHOLD_MET'::character varying, 'APPLICATION_SUBMITTED'::character varying, 'CONSUMED'::character varying, 'CANCELLED'::character varying])::text[])))`
- `chk_app_state`: `CHECK (((state)::text = ANY ((ARRAY['FORM_V_SUBMITTED'::character varying, 'ACCEPTED'::character varying, 'UNIT_VERIFICATION'::character varying, 'PROPOSAL_DRAFTED'::character varying, 'AREA_VERIFICATION'::character varying, 'HQ_SCREENING'::character varying, 'WEBSITE_PUBLICATION'::character varying, 'APPOINTED'::character varying, 'REJECTED'::character varying])::text[])))`
- `chk_threshold_met` & `chk_nominee_pool_acreage_non_negative` & `chk_app_gender`: all preserved
- Partial unique indexes live:
  - `uq_emp_app_pool_active` (`ON employment.application USING btree (pool_id) WHERE ((state)::text <> 'REJECTED'::text)`)
  - `uq_entitlement_ledger_job_consumed_pan` (`ON disbursement.entitlement_ledger USING btree (payee_pan_hash) WHERE (((delta_type)::text = 'JOB_CONSUMED'::text) AND (payee_pan_hash IS NOT NULL))`)
  - `uq_nominee_pool_proj_pan_active` (preserved)
- `employment.fn_update_pool_progress()` + `trg_pool_progress` (`AFTER INSERT/UPDATE/DELETE` on `employment.nominee_pool_contribution`): `fn_has_app_submitted: true`, `fn_has_cancelled: true`

### 2. Static, Prisma, Gate & TypeScript Checks (All Exit Code `0`)
- Plan `16-01` Task 1 DDL verification (`node -e`): `M114 DDL verified` ✅
- Delimiter & scalar loop check (`node -e`): `SQL delimiters balanced (dollar-dollar count=14) & scalar v_con_name verified` ✅
- `npx prisma validate`: `The schema at prisma\schema.prisma is valid 🚀` ✅
- `npx vitest run tests/unit/migrations/migration-status-gate.test.ts -t "all registry entries have a recognised status"`: `1 passed | 9 skipped (10)` ✅
- `npx tsc --noEmit --pretty false`: Exit code `0` (zero TypeScript errors across codebase with regenerated `@/lib/generated/prisma/client` showing `proposal_details` and `application: Prisma.$applicationPayload<ExtArgs>[]`) ✅
