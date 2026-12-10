---
phase: 16
plan: "01"
type: execute
wave: 1
depends_on: []
files_modified:
  - db/migrations/M114_employment_production_readiness_ddl.sql
  - db/migrations/README.md
  - prisma/schema.prisma
autonomous: false
gap_closure: false

must_haves:
  truths:
    - "employment.nominee_pool.chk_pool_status allows 'APPLICATION_SUBMITTED' alongside 'FORMING', 'THRESHOLD_MET', 'CONSUMED', and 'CANCELLED'."
    - "employment.fn_update_pool_progress() (bound via M49 trg_pool_progress) preserves 'APPLICATION_SUBMITTED', 'CONSUMED', and 'CANCELLED' statuses and never reverts an active submitted pool back to 'THRESHOLD_MET'."
    - "employment.application.chk_app_state permits 'ACCEPTED' and 'PROPOSAL_DRAFTED' alongside the canonical Part B2 8-state machine ('FORM_V_SUBMITTED' -> 'ACCEPTED' -> 'UNIT_VERIFICATION' -> 'PROPOSAL_DRAFTED' -> 'AREA_VERIFICATION' -> 'HQ_SCREENING' -> 'WEBSITE_PUBLICATION' -> 'APPOINTED' and 'REJECTED'), removes obsolete 'POOLING'/'THRESHOLD_MET', and adds/ensures nullable proposal_details and appointment_data JSONB columns."
    - "Partial unique indexes uq_emp_app_pool_active (on employment.application(pool_id) WHERE state NOT IN ('REJECTED')) and uq_entitlement_ledger_job_consumed_pan (on disbursement.entitlement_ledger(payee_pan_hash) WHERE delta_type = 'JOB_CONSUMED') prevent concurrent double-submission and duplicate cross-project job consumption."
    - "User has reviewed and executed M114 manually in PostgreSQL (DEC-1), and prisma/schema.prisma + Prisma Client are synchronized via npx prisma db pull && npx prisma generate."
  artifacts:
    - "db/migrations/M114_employment_production_readiness_ddl.sql"
    - "db/migrations/README.md"
    - "prisma/schema.prisma"
  key_links:
    - "M114 constraint & index names (chk_pool_status, chk_app_state, uq_emp_app_pool_active, uq_entitlement_ledger_job_consumed_pan, proposal_details) establish the DB guarantees consumed by Plans 16.03, 16.04, 16.05, and 16.06."
    - "Manual execution checkpoint completes before Wave 2 runtime tests or Wave 3 persistence/apply updates execute against live PostgreSQL."
---

# Plan 16.01: DB Schema Foundation SQL (`M114`) & Prisma Sync

<objective>
Author and verify the foundational database DDL migration (`M114_employment_production_readiness_ddl.sql`) closing live PostgreSQL gaps identified in `RESEARCH.md`: missing `'APPLICATION_SUBMITTED'` in `chk_pool_status`, `M49` trigger regression in `fn_update_pool_progress()`, missing `'ACCEPTED'` and `'PROPOSAL_DRAFTED'` in `chk_app_state`, missing `proposal_details` JSONB storage, and missing partial unique indexes for active pool applications (`uq_emp_app_pool_active`) and single job-per-PAN ledger consumption (`uq_entitlement_ledger_job_consumed_pan`).

Purpose: Establish fail-closed database constraints and unique partial indexes per `DEC-1` before backend workflow, gate, and persistence layers depend on them.
Output: `db/migrations/M114_employment_production_readiness_ddl.sql`, updated `db/migrations/README.md`, and synchronized `prisma/schema.prisma` post-manual execution.
</objective>

<context>
Load these files for context:
- .gsd/phases/16/RESEARCH.md (Discrepancies D2, D3)
- .agents/rules/database.md
- AGENTS.md (SQL delivery preference DEC-1, FK naming BR-19, Zero Phantom Tables)
- db/migrations/M49_pool_progress_trigger.sql
- db/migrations/README.md
- prisma/schema.prisma (models `employment_nominee_pool`, `application`, `entitlement_ledger`)
</context>

<tasks>

<task type="auto">
  <name>Author M114_employment_production_readiness_ddl.sql and register in db/migrations/README.md</name>
  <files>
    db/migrations/M114_employment_production_readiness_ddl.sql
    db/migrations/README.md
  </files>
  <action>
    1. Create `db/migrations/M114_employment_production_readiness_ddl.sql` wrapped in an explicit `BEGIN; ... COMMIT;` transaction with preflight invariant checks (`DO $$ ... END $$`) that fail loudly with `RAISE EXCEPTION` if unexpected dirty rows exist:
       - Check 1: Assert `SELECT COUNT(*) FROM employment.application WHERE state IN ('POOLING', 'THRESHOLD_MET')` = `0`.
       - Check 2: Assert zero duplicate active pool applications (`SELECT pool_id FROM employment.application WHERE state NOT IN ('REJECTED') GROUP BY pool_id HAVING COUNT(*) > 1`).
       - Check 3: Assert zero duplicate `JOB_CONSUMED` PAN rows (`SELECT payee_pan_hash FROM disbursement.entitlement_ledger WHERE delta_type = 'JOB_CONSUMED' AND payee_pan_hash IS NOT NULL GROUP BY payee_pan_hash HAVING COUNT(*) > 1`).
       - Check 4: Record and preserve existing `master._migrations` or migration tracking conventions matching `M109`/README if applicable.
    2. Update `employment.nominee_pool.chk_pool_status`:
       - `ALTER TABLE employment.nominee_pool DROP CONSTRAINT IF EXISTS chk_pool_status;`
       - `ALTER TABLE employment.nominee_pool ADD CONSTRAINT chk_pool_status CHECK (status IN ('FORMING', 'THRESHOLD_MET', 'APPLICATION_SUBMITTED', 'CONSUMED', 'CANCELLED'));`
    3. Replace `employment.fn_update_pool_progress()` (preserving `M49` `trg_pool_progress` trigger binding without breaking existing contributions math):
       - Inspect existing `M49_pool_progress_trigger.sql` logic verbatim and update the status calculation branch so when `v_current_status IN ('CONSUMED', 'CANCELLED', 'APPLICATION_SUBMITTED')`, `status` is **never** overwritten back to `'FORMING'` or `'THRESHOLD_MET'` (preserving `'APPLICATION_SUBMITTED'`), while still recomputing `pooled_acreage` accurately if contributions change. Keep `apply_button_unlocked` strictly tied to `pooled_acreage >= v_threshold AND v_all_poss_taken` (false once `CONSUMED`/`CANCELLED`).
    4. Update `employment.application`:
       - `ALTER TABLE employment.application ADD COLUMN IF NOT EXISTS proposal_details JSONB;`
       - `ALTER TABLE employment.application ADD COLUMN IF NOT EXISTS appointment_data JSONB;`
       - Drop existing state constraint (inspect live constraint name safely in `pg_constraint` or drop `chk_app_state` / `application_state_check` inside an idempotent `DO $$` block scanning `pg_constraint` on `employment.application` for check constraints on `state`), then add:
         `ALTER TABLE employment.application ADD CONSTRAINT chk_app_state CHECK (state IN ('FORM_V_SUBMITTED', 'ACCEPTED', 'UNIT_VERIFICATION', 'PROPOSAL_DRAFTED', 'AREA_VERIFICATION', 'HQ_SCREENING', 'WEBSITE_PUBLICATION', 'APPOINTED', 'REJECTED'));`
    5. Create partial unique indexes:
       - `CREATE UNIQUE INDEX IF NOT EXISTS uq_emp_app_pool_active ON employment.application (pool_id) WHERE state NOT IN ('REJECTED');`
       - `CREATE UNIQUE INDEX IF NOT EXISTS uq_entitlement_ledger_job_consumed_pan ON disbursement.entitlement_ledger (payee_pan_hash) WHERE delta_type = 'JOB_CONSUMED' AND payee_pan_hash IS NOT NULL;`
    6. Add an entry for `M114_employment_production_readiness_ddl.sql` to `db/migrations/README.md` (noting any reserved gap `M110–M113` if unallocated in README so sequence history remains transparent).
  </action>
  <verify>
    `node -e "const fs=require('fs'); const sql=fs.readFileSync('db/migrations/M114_employment_production_readiness_ddl.sql','utf8'); const req=['BEGIN;','COMMIT;','APPLICATION_SUBMITTED','PROPOSAL_DRAFTED','ACCEPTED','proposal_details','appointment_data','uq_emp_app_pool_active','uq_entitlement_ledger_job_consumed_pan','fn_update_pool_progress','chk_pool_status','chk_app_state']; const missing=req.filter(k=>!sql.includes(k)); if(missing.length){console.error('Missing:',missing); process.exit(1);} console.log('M114 DDL verified');"` -> passes cleanly with exit 0.
  </verify>
  <done>`M114_employment_production_readiness_ddl.sql` contains preflight checks, updated pool/app CHECK constraints, preserved `APPLICATION_SUBMITTED` trigger behavior, `proposal_details` column, both partial unique indexes, and is documented in `db/migrations/README.md`.</done>
</task>

<task type="checkpoint:human-verify">
  <name>Manual DB execution of M114 & Prisma schema synchronization (DEC-1)</name>
  <files>
    prisma/schema.prisma
  </files>
  <action>
    Per project SQL delivery rule (`DEC-1`), pause for user manual review and execution of `db/migrations/M114_employment_production_readiness_ddl.sql` against PostgreSQL.
    After user confirms SQL execution, run read-only catalog verification + Prisma sync:
    1. Verify constraints and partial unique indexes exist cleanly (`pg_constraint` for `chk_pool_status` & `chk_app_state`; `pg_indexes` for `uq_emp_app_pool_active` & `uq_entitlement_ledger_job_consumed_pan`; `pg_proc` for `fn_update_pool_progress`).
    2. Run `npx prisma db pull && npx prisma generate` to sync `prisma/schema.prisma` (`proposal_details Json?` on `application`) and regenerate `@/lib/generated/prisma/client`.
    3. Confirm `npx tsc --noEmit` stays green with the regenerated Prisma client.
  </action>
  <verify>
    `npx prisma validate && npx tsc --noEmit` -> passes after user confirms `M114` execution and `npx prisma db pull && npx prisma generate` completes cleanly.
  </verify>
  <done>User confirmed manual execution of `M114`, live DB catalog shows updated constraints/trigger/partial unique indexes, and `prisma/schema.prisma` + generated client are synced with zero TypeScript errors.</done>
</task>

</tasks>

<verification>
1. `db/migrations/M114_employment_production_readiness_ddl.sql` exists, uses transaction boundaries + preflight assertions, and is registered in `db/migrations/README.md`.
2. User confirmed `M114` executed cleanly on PostgreSQL and `npx prisma db pull && npx prisma generate` regenerated `prisma/schema.prisma` with `proposal_details`.
</verification>

<success_criteria>
Live PostgreSQL enforces `APPLICATION_SUBMITTED` pool status, 8 canonical `application.state` values including `ACCEPTED` and `PROPOSAL_DRAFTED`, `proposal_details` column, `uq_emp_app_pool_active`, and `uq_entitlement_ledger_job_consumed_pan`, and Prisma types reflect the live schema.
</success_criteria>

<output>
After completion, create `.gsd/phases/16/16-01-SUMMARY.md`
</output>
