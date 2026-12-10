---
phase: 16
plan: "04"
type: execute
wave: 2
depends_on:
  - "16.01"
  - "16.02"
files_modified:
  - src/core/workflow/flows/employment.flow.ts
  - src/modules/employment/workflow/index.ts
  - db/migrations/M115_simplify_appoint_nominee_proc.sql
  - db/migrations/README.md
autonomous: false
gap_closure: false

must_haves:
  truths:
    - "employment.flow.ts implements the canonical Part B2 8-state machine (FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED, plus REJECTED and unguarded RETURN/REJECT edges), removes POOLING, THRESHOLD_MET, the manual POOLING->THRESHOLD_MET edge, and the 3 duplicate FORWARD clones alongside APPLY_FORM_V, PUBLISH_NOTICE, and APPOINT."
    - "Every forward edge in employment.flow.ts attaches strict guards from Plan 16.03 and restricts actors exclusively to operational roles (UNIT, AREA, HQ LAND_OFFICER_LRE, GM_LRE — with APPOINT strictly limited to GM_LRE; zero Admin/Director/CMD/Board roles)."
    - "handleEmploymentTransition in src/modules/employment/workflow/index.ts invokes employment.appoint_nominee() inside ctx.tx upon APPOINT -> APPOINTED (passing post_title, unit_cd, joining_date from transition metadata), checks row.out_success + jobSerialAllocated parity (throwing on failure to trigger Spine tx rollback), emits canonical milestone_type 'APPOINTMENT_ISSUED' with outcome 'COMPLETED', and persists structured guard/justification audit metadata."
    - "M115_simplify_appoint_nominee_proc.sql updates employment.appoint_nominee() in PostgreSQL to strip redundant duplicate 8-gate SQL checks, validate v_app.state = 'WEBSITE_PUBLICATION' (Part B2 predecessor of APPOINTED, NOT PROPOSAL_DRAFTED), keep total_emp_sanctioned FOR UPDATE + allocate_job_serial + AREA_CONSUMED/JOB_CONSUMED ledger inserts + pool/contribution CONSUMED updates + write appointment_data JSONB (p_post_title, p_unit_cd, p_joining_date) without mutating employment.application.state (single-writer Spine owns state), remove EXCEPTION WHEN OTHERS, and return (TRUE, v_serial_code, v_seq, NULL, NULL) or RAISE EXCEPTION."
    - "User has manually reviewed and executed M115 against PostgreSQL (DEC-1) before Wave 3 runtime verification begins."
  artifacts:
    - "src/core/workflow/flows/employment.flow.ts"
    - "src/modules/employment/workflow/index.ts"
    - "db/migrations/M115_simplify_appoint_nominee_proc.sql"
    - "db/migrations/README.md"
  key_links:
    - "employment.flow.ts guard identifiers (formAUploaded, oneJobPerPanCleared, br02XorCleared, pattaPossession, checklistComplete, screeningCommitteeCleared, boardSanctionsCleared, gazettePublished, eightGatesPass, medicalPassed, policeCleared) match Plan 16.03 GUARD_REGISTRY verbatim."
    - "handleEmploymentTransition (index.ts) + M115 appoint_nominee() form the single atomic APPOINT execution path invoked via WorkflowSpineEngine.route() in Wave 3 Plans 16.05 and 16.06."
---

# Plan 16.04: Workflow Flow Machine Realignment, Atomic Spine Appoint & `M115` Stored Proc

<objective>
Realign `employment.flow.ts` to the canonical Part B2 8-state statutory pipeline (`FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED`), wire atomic `employment.appoint_nominee()` invocation inside `handleEmploymentTransition` (`ctx.tx`) passing `(post_title, unit_cd, joining_date)` with Spine remaining single-writer of `application.state`, and ship `M115_simplify_appoint_nominee_proc.sql` validating `'WEBSITE_PUBLICATION'`, writing `appointment_data`, and removing duplicate gates + `state` write + `EXCEPTION WHEN OTHERS`.

Purpose: Eliminate dual/duplicate workflow edges, enforce single-writer ownership over `employment.application.state`, and establish transactional rollback integrity between Spine and PostgreSQL stored procedure `appoint_nominee()`.
Output: Realigned `employment.flow.ts`, atomic `handleEmploymentTransition` in `modules/employment/workflow/index.ts`, `M115_simplify_appoint_nominee_proc.sql`, updated `db/migrations/README.md`, and confirmed manual DB execution.
</objective>

<context>
Load these files for context:
- .gsd/phases/16/RESEARCH.md (Discrepancy D4; Sections 3.1, 3.2, 4.1, 4.2)
- .agents/rules/workflow-state-naming.md
- .agents/rules/database.md
- AGENTS.md (Mandatory User Scope Boundary, Single Source of Truth RBAC, SQL delivery preference DEC-1)
- db/migrations/M40_employment_verification_m10.sql (`appoint_nominee` definition)
- src/core/workflow/flows/employment.flow.ts
- src/modules/employment/workflow/index.ts
- src/core/config/employment.config.ts
- src/core/workflow/spine/guards.ts (from Plan 16.03)
</context>

<tasks>

<task type="auto">
  <name>Realign employment.flow.ts to 8 canonical states, remove duplicate FORWARD clones & attach fail-closed guards</name>
  <files>
    src/core/workflow/flows/employment.flow.ts
  </files>
  <action>
    1. Replace states in `src/core/workflow/flows/employment.flow.ts` with canonical Part B2 `UPPER_SNAKE_CASE` states:
       - `FORM_V_SUBMITTED` (initial)
       - `ACCEPTED` (intake accepted after Form-A / 1-Job-per-PAN / XOR checks)
       - `UNIT_VERIFICATION` (bio-data locked from this state onwards)
       - `PROPOSAL_DRAFTED` (Unit advisory posting recommendation pre-Area forwarding)
       - `AREA_VERIFICATION`
       - `HQ_SCREENING`
       - `WEBSITE_PUBLICATION` (21-day freeze + pre-appointment notice stage)
       - `APPOINTED` (terminal)
       - `REJECTED` (terminal)
       Delete `'POOLING'` and `'THRESHOLD_MET'` from `employment.flow.ts` completely (`M9` pool lifecycle lives strictly on `nominee_pool.status`).
    2. Delete obsolete/duplicate edges:
       - Remove the manual `POOLING -> THRESHOLD_MET` edge (`:98–104`).
       - Remove the 3 duplicate `FORWARD` edges alongside `APPLY_FORM_V` (`:113–120`), `PUBLISH_NOTICE` (`:156–164`), and `APPOINT` (`:173–180`) so there is exactly ONE deterministic forward action per transition step.
    3. Define canonical Part B2 transitions with fail-closed guards (using exact names registered in Plan 16.03) and canonical operational roles (`BR-55` / `AGENTS.md` — NO `'Admin'`, NO `'DirectorPersonnel'`, NO `'CMD'`):
       - `FORM_V_SUBMITTED --[ACCEPT]--> ACCEPTED`: Unit/Area intake (`formAUploaded`, `oneJobPerPanCleared`, `br02XorCleared`)
       - `ACCEPTED --[START_UNIT_VERIFICATION / FORWARD]--> UNIT_VERIFICATION`: Unit Officer (no permissive bypass; locks core nominee bio-data on entry)
       - `UNIT_VERIFICATION --[DRAFT_PROPOSAL]--> PROPOSAL_DRAFTED`: Unit Officer (`pattaPossession`)
       - `PROPOSAL_DRAFTED --[FORWARD]--> AREA_VERIFICATION`: Unit/Area Officer (`checklistComplete` [`UNIT_VERIFICATION`], `pattaPossession`, `screeningCommitteeCleared`)
       - `AREA_VERIFICATION --[FORWARD]--> HQ_SCREENING`: Area Officer (`checklistComplete` [`AREA_SCRUTINY`])
       - `HQ_SCREENING --[PUBLISH_NOTICE]--> WEBSITE_PUBLICATION`: HQ L&RE (`LAND_OFFICER_LRE`, `GM_LRE`) (`checklistComplete` [`HQ_SANCTION`], `boardSanctionsCleared`, `gazettePublished`)
       - `WEBSITE_PUBLICATION --[APPOINT]--> APPOINTED`: strictly `['GM_LRE']` ONLY (`eightGatesPass`, `medicalPassed`, `policeCleared`, `br02XorCleared`)
       - Backward `RETURN` edges (`UNIT_VERIFICATION -> ACCEPTED`, `PROPOSAL_DRAFTED -> UNIT_VERIFICATION`, `AREA_VERIFICATION -> PROPOSAL_DRAFTED`, `HQ_SCREENING -> AREA_VERIFICATION`, `WEBSITE_PUBLICATION -> HQ_SCREENING`) with **no guards on `RETURN`**.
       - Explicit `REJECT` edges from non-terminal states -> `REJECTED` requiring justification (`>= 20 chars` per `BR-29`), with **no guards on `REJECT`**.
    4. Assert every guard identifier referenced in `employment.flow.ts` matches `GUARD_REGISTRY` (`src/core/workflow/spine/guards.ts` from Plan `16.03`) verbatim (`formAUploaded`, `oneJobPerPanCleared`, `br02XorCleared`, `pattaPossession`, `checklistComplete`, `screeningCommitteeCleared`, `boardSanctionsCleared`, `gazettePublished`, `eightGatesPass`, `medicalPassed`, `policeCleared`).
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const s=fs.readFileSync('src/core/workflow/flows/employment.flow.ts','utf8'); if(s.includes('POOLING')||s.includes('THRESHOLD_MET')||!s.includes('ACCEPTED')||!s.includes('PROPOSAL_DRAFTED')){process.exit(1);} console.log('employment.flow.ts verified');"` -> passes cleanly.
  </verify>
  <done>`employment.flow.ts` enforces the clean 8-state pipeline (`ACCEPTED`, `PROPOSAL_DRAFTED`), removes `POOLING`/`THRESHOLD_MET` and duplicate `FORWARD` clones, binds every forward edge to Spine guards, and enforces `GM_LRE`-only appointment.</done>
</task>

<task type="auto">
  <name>Wire atomic appoint_nominee() in handleEmploymentTransition & author M115_simplify_appoint_nominee_proc.sql</name>
  <files>
    src/modules/employment/workflow/index.ts
    db/migrations/M115_simplify_appoint_nominee_proc.sql
    db/migrations/README.md
  </files>
  <action>
    1. Update `handleEmploymentTransition` in `src/modules/employment/workflow/index.ts` (preserving Wave 1 `c.share_acres` fix in `handleEmploymentCustomTasks`):
       - When `toState === 'APPOINTED'` (`action === 'APPOINT'`):
         a. Extract `(post_title, unit_cd, joining_date)` from transition metadata/payload (validated via `AppointNomineeSchema` — fail loudly if missing) and inside `ctx.tx` call `SELECT * FROM employment.appoint_nominee($1::uuid, $2::varchar, $3::varchar, $4::varchar, $5::varchar)` (using parameterized `ctx.tx.$queryRaw` with `applicationId`, `post_title`, `unit_cd`, `joining_date`, `ctx.actorId` aligned cleanly with `M115` signature).
         b. Validate the returned row strictly: if `!row || !row.out_success || !row.out_serial_code`, `throw new Error(row?.out_message || 'Atomic appoint_nominee failed')` so `WorkflowSpineEngine.route()` aborts the transaction cleanly and reverts `process.current_state` & `application.state`! Verify `jobSerialAllocated` holds inside `ctx.tx`.
         c. Verify single-writer principle: `WorkflowSpineEngine.route()` writes `application.state = 'APPOINTED'`, while `appoint_nominee()` writes `job_serial_no`, `appointment_data` JSONB (`post_title`, `unit_cd`, `joining_date`), `nominee_pool.status = 'CONSUMED'`, `nominee_pool_contribution.status = 'CONSUMED'`, and `disbursement.entitlement_ledger` (`JOB_CONSUMED` & `AREA_CONSUMED`).
         d. Record milestone completion using canonical `milestone_type: employmentConfig.milestoneCodes.APPOINTMENT_ISSUED` (`'APPOINTMENT_ISSUED'`) and `outcome: 'COMPLETED'` (fixing `:83` invalid `'APPOINTED'`/`'ACHIEVED'`).
         e. Ensure transition justification / guard evaluation summary is captured cleanly in `audit.activity_log` / workflow metadata inside `ctx.tx`.
    2. Author `db/migrations/M115_simplify_appoint_nominee_proc.sql` wrapped in `BEGIN; ... COMMIT;`:
       - `CREATE OR REPLACE FUNCTION employment.appoint_nominee(...)` preserving clean signature & return tuple `(out_success BOOLEAN, out_serial_code VARCHAR, out_sequence INTEGER, out_ledger_id UUID, out_message TEXT)` (check exact `M40` signature compatibility cleanly and update callers identically):
         - Keep `SELECT ... FOR UPDATE` on `employment.application`, `employment.nominee_pool`, and `master.project` (`total_emp_sanctioned ... FOR UPDATE` locking project row cleanly for sequential `JOB/<proj_cd>/<seq>` counter generation via `allocate_job_serial`).
         - Validate **`v_app.state = 'WEBSITE_PUBLICATION'`** (the immediate predecessor of `'APPOINTED'` in Part B2, NOT `'PROPOSAL_DRAFTED'`!) — failing loudly via `RAISE EXCEPTION` (`P0001`) if not `'WEBSITE_PUBLICATION'`.
         - Keep atomic serial allocation + `disbursement.entitlement_ledger` inserts (`AREA_CONSUMED` + `JOB_CONSUMED` relying on `uq_entitlement_ledger_job_consumed_pan` + existing trigger) + `employment.nominee_pool` update (`status = 'CONSUMED'`, `apply_button_unlocked = FALSE`) + `employment.nominee_pool_contribution` update (`status = 'CONSUMED'`) + update ONLY `job_serial_no`, **`appointment_data`** (JSONB `{ post_title: p_post_title, unit_cd: p_unit_cd, joining_date: p_joining_date, appointed_at_epoch, appointed_by }`), `updt_by`, `updt_ts` on `employment.application` (**DO NOT write `state = 'APPOINTED'` inside the SQL proc — Spine owns `application.state`!**) and return `(TRUE, v_serial_code, v_seq, v_ledger_id, NULL)` cleanly.
         - Remove duplicated 8 inline gates from SQL proc (gates already executed fail-closed in `WorkflowSpineEngine.route()` + `CheckApplicationGatesUseCase`, keeping structural project-lock, PAN uniqueness, and `WEBSITE_PUBLICATION` pre-state invariant checks).
         - **CRITICAL (RESEARCH.md D4):** Remove `EXCEPTION WHEN OTHERS THEN RETURN QUERY SELECT FALSE, ...` (`M40:515–516`) so errors raise PostgreSQL exceptions and trigger immediate rollback inside Spine's `db.$transaction`.
    3. Register `M115_simplify_appoint_nominee_proc.sql` in `db/migrations/README.md`.
  </action>
  <verify>
    `npx tsc --noEmit && node -e "const fs=require('fs'); const idx=fs.readFileSync('src/modules/employment/workflow/index.ts','utf8'); const sql=fs.readFileSync('db/migrations/M115_simplify_appoint_nominee_proc.sql','utf8'); if(idx.includes('ACHIEVED')||!idx.includes('APPOINTMENT_ISSUED')||!idx.includes('out_success')||sql.includes('WHEN OTHERS')||!sql.includes('WEBSITE_PUBLICATION')||!sql.includes('appointment_data')){process.exit(1);} console.log('Atomic Spine Appoint & M115 verified');"` -> passes cleanly.
  </verify>
  <done>`handleEmploymentTransition` executes `appoint_nominee()` inside `ctx.tx`, checks `out_success`, records canonical `'APPOINTMENT_ISSUED'` / `'COMPLETED'`, and `M115` strips duplicate gates, removes `application.state` write, and removes `EXCEPTION WHEN OTHERS`.</done>
</task>

<task type="checkpoint:human-verify">
  <name>Manual DB execution of M115_simplify_appoint_nominee_proc.sql (DEC-1)</name>
  <files>
    db/migrations/M115_simplify_appoint_nominee_proc.sql
  </files>
  <action>
    Per project SQL delivery rule (`DEC-1`), pause for user manual review and execution of `db/migrations/M115_simplify_appoint_nominee_proc.sql` against PostgreSQL before Wave 3 use-case/route refactoring begins.
    After user confirms SQL execution, run read-only `pg_proc` inspection confirming `employment.appoint_nominee` contains no `WHEN OTHERS` exception swallow, asserts `WEBSITE_PUBLICATION`, writes `appointment_data`, and does not mutate `application.state` directly.
  </action>
  <verify>
    `npx tsc --noEmit && npx prisma validate` -> passes cleanly after user confirms `M115` execution in PostgreSQL.
  </verify>
  <done>User confirmed manual execution of `M115` in PostgreSQL and `employment.appoint_nominee` is live with single-writer state compliance and atomic rollback behavior.</done>
</task>

</tasks>

<verification>
1. `employment.flow.ts` has 0 occurrences of `POOLING`, `THRESHOLD_MET`, or duplicate `FORWARD` edges on `APPLY_FORM_V`, `PUBLISH_NOTICE`, and `APPOINT`.
2. `M115_simplify_appoint_nominee_proc.sql` is registered in `db/migrations/README.md`, reviewed, and executed cleanly before Wave 3 starts.
</verification>

<success_criteria>
Workflow state machine cleanly models all 8 canonical states (`ACCEPTED`, `PROPOSAL_DRAFTED`), `WorkflowSpineEngine.route()` owns `application.state = 'APPOINTED'` while invoking simplified `appoint_nominee()` atomically inside `ctx.tx`, and PostgreSQL rollback semantics hold cleanly.
</success_criteria>

<output>
After completion, create `.gsd/phases/16/16-04-SUMMARY.md`
</output>
