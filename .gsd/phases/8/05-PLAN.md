---
phase: 8
plan: "05"
wave: 4
depends_on: ["03", "04"]
files_modified:
  - src/modules/land-acquisition/workflow/index.ts
  - src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts
  - tests/integration/workflow/m2-to-m3-handoff.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "When Module 2 proposal reaches terminal state (Published or APPROVED), onTransition hook automatically executes."
    - "Plot schedules update to acq_status = 'PUBLISHED' upon terminal state entry."
    - "Annexure B plots are strictly excluded from share register population and release (BR-9)."
    - "PopulateShareRegisterUseCase and LockShareRegisterUseCase atomically populate and lock claims.share_register."
    - "Released plots are immediately queryable and claimable in Module 3 (/claims/share-register, /claims/new, and citizen portal)."
  artifacts:
    - "src/modules/land-acquisition/workflow/index.ts implements onTransition terminal hook executing share register population and locking."
    - "src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts sets acq_status = 'PUBLISHED' and locks share register slices."
    - "tests/integration/workflow/m2-to-m3-handoff.test.ts executes full end-to-end lifecycle verification from M2 proposal origination to M3 claim availability."
---

# Plan 8.05: Terminal Hand-off Gate to Module 3 (Claims & Citizen Integration) & End-to-End Verification

<objective>
Implement and verify the complete terminal hand-off gate linking Module 2 (Land Acquisition Proposals) to Module 3 (Claims & Share Register). Wire the `onTransition` lifecycle hook in `src/modules/land-acquisition/workflow/index.ts` so that when a proposal reaches `PUBLISHED` or `APPROVED`, all unencumbered plots (strictly excluding Annexure B) transition to `acq_status = 'PUBLISHED'`, and `claims.share_register` is populated and locked. Provide end-to-end integration verification ensuring plots are immediately claimable in `/claims/new` and the citizen portal.

Purpose: Guarantee seamless statutory transition from land acquisition completion to displaced citizen entitlement intake, closing the loop between land acquisition publishing, share register locking, and claim filing without manual intervention or orphaned plots.
Output: Wired plugin terminal hook, aligned `ReleasePlotsToM3UseCase.ts`, and end-to-end integration test suite in `tests/integration/workflow/m2-to-m3-handoff.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 8 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-3, DEC-6, DEC-38, DEC-40)
- .agent-memory/business-rules.md (BR-9, BR-21, BR-29)
- src/modules/land-acquisition/workflow/index.ts
- src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts
- src/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase.ts
- src/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase.ts
- src/app/api/claims/share-register/route.ts
- src/app/api/citizen/capabilities/route.ts
</context>

<tasks>

<task type="auto">
  <name>Wire Terminal Transition Hook & Harmonize ReleasePlotsToM3UseCase</name>
  <files>
    src/modules/land-acquisition/workflow/index.ts
    src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts
  </files>
  <action>
    1. In `src/modules/land-acquisition/workflow/index.ts`:
       - Define `onTransition` hook for `landAcquisitionCbaPlugin`, `landAcquisitionDpPlugin`, and `landAcquisitionRfctlarrPlugin`:
         - Detect terminal state: `actionDTO.toState === 'Published'` or `actionDTO.toState === 'APPROVED'`.
         - When terminal state is entered:
           a. Query all active plot schedules for `proposal_id = actionDTO.processId` (or entity_id) where `del_ts IS NULL` and `NOT (annexure_state = 'B')`.
           b. Update all matching plots to `acq_status = 'PUBLISHED'`, updating `updt_ts` and `updt_by`.
           c. Obtain `PopulateShareRegisterUseCase` and execute `populateShareRegisterUseCase.execute({ proposal_id: entityId, actor: String(actionDTO.actorId) })`.
           d. Obtain `LockShareRegisterUseCase` and execute `lockShareRegisterUseCase.execute({ proposal_id: entityId, actor: String(actionDTO.actorId) })`.
           e. Update `acq_proposal.overall_status = 'PUBLISHED'`.
           f. Emit outbox event `PLOTS_RELEASED_TO_M3` via `EventBus`.
       - Define `onReturn` hook:
         - Invoke `workflowReturnInvalidationService.handlePhaseTransition(...)` to mark downstream documents `STALE` while preserving form data.
    2. In `src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts`:
       - Harmonize line 146: set `acq_status = 'PUBLISHED'` (aligning with requirement and DB enum instead of intermediate 'CLAIMABLE').
       - Ensure Annexure B plots remain strictly excluded from share register population.

    AVOID: Allowing Annexure B plots to leak into claims.share_register or be marked as PUBLISHED.
    USE: Atomic transaction boundary and explicit `NOT: { annexure_state: 'B' }` filtering.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Terminal hooks are wired into land acquisition plugins, `ReleasePlotsToM3UseCase` sets `acq_status = 'PUBLISHED'`, and TypeScript compiles cleanly.
  </done>
</task>

<task type="auto">
  <name>Verify M3 Claim Intake Availability Across Endpoints</name>
  <files>
    src/modules/land-acquisition/workflow/index.ts
    src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts
  </files>
  <action>
    Verify and assert contract alignment across all Module 3 claim consumption points:
    1. `/api/claims/share-register`:
       - Verify that `STATUTORY_POPULATE_STATES_BY_MODE` recognizes the terminal state and allows read/write inspection.
       - Ensure locked share register records are returned with `share_status = 'UNCLAIMED'` (for citizens) or `'AUTO_CLAIMED'` (for government departments).
    2. `/api/citizen/capabilities`:
       - Verify that `citizen.owner_id ? shareRegisterRepository.findByOwnerId(citizen.owner_id)` surfaces the populated share register entries to the citizen portal.
    3. `/claims/new`:
       - Verify that internal claim registry views can view the verified land plots and associated share registers for Form-I claim tracking.

    AVOID: Modifying citizen authentication or bypassing realm separation (DEC-3, DEC-38).
    USE: Clean repository abstractions via `shareRegisterRepository` and `claimRepository`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    All M3 claim intake contracts are verified aligned with the terminal hand-off gate.
  </done>
</task>

<task type="auto">
  <name>Author End-to-End M2 to M3 Integration Test Suite</name>
  <files>
    tests/integration/workflow/m2-to-m3-handoff.test.ts
  </files>
  <action>
    Author comprehensive integration test in `tests/integration/workflow/m2-to-m3-handoff.test.ts`:
    1. Setup test proposal in `Drafting` state with 3 plot schedules:
       - Plot 1: Annexure C (Available: 2.5000 ac, Total: 2.5000 ac, Prior: 0 ac) -> $B + C \equiv T$.
       - Plot 2: Annexure B (Prior Purchased: 1.0000 ac, Total: 1.0000 ac, Available: 0 ac) -> $B + C \equiv T$.
       - Plot 3: Annexure C (Available: 1.5000 ac, Total: 2.0000 ac, Prior: 0.5000 ac) -> $B + C \equiv T$.
    2. Execute pre-forward drafting gate (`draftingRequirementsCleared`) -> asserts pass.
    3. Test Multi-Tier Routing: Forward Unit -> Area Vetting -> HQ Vetting -> CMD Sanction.
    4. Test Milestone Progression: Complete Sec 4, Sec 7, Sec 9, Sec 11 milestones in sequence.
    5. Trigger Terminal Publication transition to `PUBLISHED`:
       - Verify `onTransition` fires.
       - Assert Plot 1 and Plot 3 are updated to `acq_status = 'PUBLISHED'`.
       - Assert Plot 2 (Annexure B) is NOT updated to `PUBLISHED` and NOT populated into share register.
       - Assert `claims.share_register` contains entries for Plot 1 and Plot 3 with `locked_at` timestamp.
       - Assert plots are claimable in Module 3.

    AVOID: Partial tests that do not assert the exclusion of Annexure B plots.
    USE: Comprehensive transaction rollback or clean isolated test fixtures.
  </action>
  <verify>
    npx vitest run tests/integration/workflow/m2-to-m3-handoff.test.ts
  </verify>
  <done>
    `tests/integration/workflow/m2-to-m3-handoff.test.ts` passes with 100% assertions satisfied.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] Terminal publication transition automatically updates plot schedules to `acq_status = 'PUBLISHED'`.
- [ ] Annexure B plots are strictly excluded from share register and publication.
- [ ] `claims.share_register` is populated and locked atomically.
- [ ] `npx vitest run tests/integration/workflow/m2-to-m3-handoff.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] End-to-end hand-off gate verified from M2 proposal publishing to M3 claim availability.
- [ ] Schema memory snapshot verified fresh (`npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`).
</success_criteria>

