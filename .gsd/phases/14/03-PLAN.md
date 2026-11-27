---
phase: 14
plan: "03"
type: execute
wave: 2
depends_on:
  - "14.01"
files_modified:
  - src/core/workflow/flows/possession.flow.ts
  - src/core/workflow/spine/guards.ts
  - src/modules/possession/workflow/possession.guards.ts
  - src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts
  - src/shared/components/coalrr/views/StageProgressLine.tsx
  - tests/unit/workflow/flows.test.ts
  - tests/unit/workflow/operational-spine-integration.test.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "src/core/workflow/flows/possession.flow.ts defines the exact 7 uppercase states matching WORKFLOW_STATES.POSSESSION and public.workflow_states (AWAITING_DISPATCH, DISPATCHED, CAPTURED, GEOTAG_VERIFIED, SIGNED_LOCKED, INCOMPLETE, REJECTED) and SOP §9 transitions — removing the dead 9-state PascalCase machine."
    - "src/core/workflow/spine/guards.ts geodesicValidated selects pillars, gps_trace, closure_error_meters, geofence_valid on client.record (fixing the undefined rec.pillars bug), and src/modules/possession/workflow/possession.guards.ts queries client.record (fixing client.possession_record) + checks live active encroachments in zeroEncroachments."
    - "AdvancePossessionWorkflowUseCase validates against the canonical 7-state possessionFlow and real possession.record schema fields."
    - "StageProgressLine renders the 5 sequential possession progress stages cleanly plus branch badge indicators when currentStateCode is INCOMPLETE or REJECTED instead of returning null on findIndex(-1)."
  artifacts:
    - "src/core/workflow/flows/possession.flow.ts"
    - "src/core/workflow/spine/guards.ts"
    - "src/modules/possession/workflow/possession.guards.ts"
    - "src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts"
    - "src/shared/components/coalrr/views/StageProgressLine.tsx"
    - "tests/unit/workflow/flows.test.ts"
    - "tests/unit/workflow/operational-spine-integration.test.ts"
---

# Plan 14.03: 7-State Machine Reconciliation, Spine Guard Fixes & Stage Progress UI

<objective>
Eliminate the split-brain 9-state PascalCase vs 7-state UPPER_SNAKE state machines (`F5`), fix broken `possession.record` column/model queries in both workflow guard modules, and reconcile `StageProgressLine`, `AdvancePossessionWorkflowUseCase`, and workflow unit tests.
</objective>

<context>
Load these files for context:
- src/core/workflow/config/workflow-states.config.ts (WORKFLOW_STATES.POSSESSION)
- src/core/workflow/flows/possession.flow.ts
- src/core/workflow/spine/guards.ts
- src/modules/possession/workflow/possession.guards.ts
- src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts
- src/shared/components/coalrr/views/StageProgressLine.tsx
- tests/unit/workflow/flows.test.ts
- tests/unit/workflow/operational-spine-integration.test.ts
- docs/gap/M5_Physical_Possession_Production_Review_SOP.md (Section 9)
</context>

<tasks>

<task type="auto">
  <name>Reconcile possessionFlow to canonical 7-state SOP §9 machine</name>
  <files>
    src/core/workflow/flows/possession.flow.ts
  </files>
  <action>
    Replace the 9 PascalCase states (`PendingSurvey..SignedLocked/Superseded`) in `src/core/workflow/flows/possession.flow.ts` with the canonical 7 states imported from `WORKFLOW_STATES.POSSESSION` (`@/core/workflow/config/workflow-states.config`):
    - `AWAITING_DISPATCH` (initial, role `'Colliery Surveyor'`)
    - `DISPATCHED` (role `'Field Officer'`)
    - `CAPTURED` (role `'Field Officer'`)
    - `GEOTAG_VERIFIED` (role `'Colliery Surveyor'`)
    - `SIGNED_LOCKED` (terminal, role `'Mine Manager'`)
    - `INCOMPLETE` (non-terminal exception state: structure standing / landowner not vacated)
    - `REJECTED` (non-terminal exception state: geodesic/closure failure -> re-capture)
    Define transitions matching SOP §9 verbatim:
    - `DISPATCH_TEAM`: `AWAITING_DISPATCH` -> `DISPATCHED` (permission `'possession.dispatch'`)
    - `SUBMIT_FIELD_CAPTURE`: `DISPATCHED` -> `CAPTURED` (permission `'possession.capture'`)
    - `FLAG_INCOMPLETE`: `DISPATCHED` -> `INCOMPLETE` (and `CAPTURED` -> `INCOMPLETE`, `requiresRemarks: true`)
    - `RE_CAPTURE_FROM_INCOMPLETE`: `INCOMPLETE` -> `CAPTURED` (and `INCOMPLETE` -> `DISPATCHED`)
    - `VERIFY_GEOTAG`: `CAPTURED` -> `GEOTAG_VERIFIED` (guards `['geodesicValidated', 'zeroEncroachments']`, permission `'possession.verify_geotag'`)
    - `REJECT_GEOTAG`: `CAPTURED` -> `REJECTED` (`requiresRemarks: true`)
    - `RE_CAPTURE_FROM_REJECTED`: `REJECTED` -> `CAPTURED` (and `REJECTED` -> `DISPATCHED`)
    - `SIGN_AND_LOCK`: `GEOTAG_VERIFIED` -> `SIGNED_LOCKED` (guards `['geodesicValidated', 'zeroEncroachments']`, permission `'possession.sign_manager'`)
    Preserve the `POSSESSION_STATES` and `possessionFlow` exports so `src/core/workflow/spine/registry.ts` requires zero modification.

    AVOID: Leaving any PascalCase state keys (`PendingSurvey`, `PillarsErected`, `SignedLocked`) or non-canonical roles (`ProjectOfficer`, `DistrictCollector`).
    USE: `WORKFLOW_STATES.POSSESSION` constants (`MODULE_CODES.POSSESSION`).
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `POSSESSION_STATES` and `possessionFlow.states` contain strictly the 7 canonical uppercase states (`AWAITING_DISPATCH`, `DISPATCHED`, `CAPTURED`, `GEOTAG_VERIFIED`, `SIGNED_LOCKED`, `INCOMPLETE`, `REJECTED`).
  </done>
</task>

<task type="auto">
  <name>Fix geodesicValidated & zeroEncroachments DB queries and align AdvancePossessionWorkflowUseCase</name>
  <files>
    src/core/workflow/spine/guards.ts
    src/modules/possession/workflow/possession.guards.ts
    src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts
  </files>
  <action>
    1. Fix `src/core/workflow/spine/guards.ts` (`geodesicValidated` around lines 394-439):
       - Query `client?.record?.findUnique` selecting `{ pillars: true, gps_trace: true, closure_error_meters: true, geofence_valid: true }` (NEVER selecting only `{ gps_trace: true }` then reading `rec.pillars`).
       - Resolve pillar sequence from `ctx.meta?.pillars ?? rec?.pillars ?? rec?.gps_trace`; call `BoundaryDemarcationService.verifyPillarSequence(pillars)` and fail closed if closure error `> 0.50`m or GPS accuracy `> 3.0`m (`DEC-35` / `BR-45`), or if neither pillars nor valid trace exist.
    2. Fix `src/modules/possession/workflow/possession.guards.ts`:
       - Replace `client?.possession_record?.findUnique` with `client?.record?.findUnique` (`possession.record` model name in Prisma is `record`, NOT `possession_record`) selecting `{ pillars: true, gps_trace: true, closure_error_meters: true, schedule_ids: true, proposal_id: true }`, enforcing `BoundaryDemarcationService.verifyPillarSequence(...)` `<= 0.50m`.
       - Upgrade `zeroEncroachments`: in addition to `ctx.meta?.activeEncroachments`, query `client?.encroachment?.count` (checking `eviction_status: { notIn: RESOLVED_EVICTION_STATUSES }` — `'DEMOLISHED_VACATED'`, `'CLOSED'`) when `ctx.entityId` is passed so DB encroachments can never be bypassed via empty metadata.
    3. Reconcile `src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts` so its valid states, transition names, and DB field selects/updates use canonical 7 states (`WORKFLOW_STATES.POSSESSION`) and real `possession.record` schema columns (`pillars`, `closure_error_meters`, `geofence_valid`).

    AVOID: Querying non-existent Prisma delegate `client.possession_record` or passing transitions with zero GPS trace as `{ passed: true }`.
    USE: `client.record` and `BoundaryDemarcationService`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Both `spine/guards.ts` and `possession.guards.ts` read real `possession.record` (`record`) columns cleanly, and `AdvancePossessionWorkflowUseCase` executes 7-state transitions without column/model mismatch.
  </done>
</task>

<task type="auto">
  <name>Update StageProgressLine branch rendering & workflow unit tests for 7-state POSSESSION flow</name>
  <files>
    src/shared/components/coalrr/views/StageProgressLine.tsx
    tests/unit/workflow/flows.test.ts
    tests/unit/workflow/operational-spine-integration.test.ts
  </files>
  <action>
    1. Inspect and update `src/shared/components/coalrr/views/StageProgressLine.tsx`:
       - Handle workflows where branch/exception states (`INCOMPLETE`, `REJECTED`, `RETURNED`) coexist with linear progression steps so `StageProgressLine` displays the 5 core linear steps (`AWAITING_DISPATCH` -> `DISPATCHED` -> `CAPTURED` -> `GEOTAG_VERIFIED` -> `SIGNED_LOCKED`) and renders a clear contextual warning/exception pill when `currentStateCode` is `'INCOMPLETE'` or `'REJECTED'` instead of breaking on `findIndex < 0` or returning `null`.
    2. Update `tests/unit/workflow/flows.test.ts` (line 57 asserting 9 states -> assert canonical 7 `POSSESSION_STATES` & reconciled flow count) and `tests/unit/workflow/operational-spine-integration.test.ts` (replace legacy `PendingSurvey`..`SignedLocked` state transitions in M5 section with `AWAITING_DISPATCH` -> `DISPATCHED` -> `CAPTURED` -> `GEOTAG_VERIFIED` -> `SIGNED_LOCKED` + `INCOMPLETE`/`REJECTED` branch guards and `client.record` mock expectation).

    AVOID: Weakening workflow test assertions; keep strict assertions for geodesic `> 0.50m` failure and encroachment block.
    USE: Canonical `POSSESSION_STATES` and `WORKFLOW_STATES.POSSESSION`.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/flows.test.ts tests/unit/workflow/operational-spine-integration.test.ts
  </verify>
  <done>
    `flows.test.ts` and `operational-spine-integration.test.ts` pass 100%, and `StageProgressLine` never returns `null` for `POSSESSION` states including `INCOMPLETE` and `REJECTED`.
  </done>
</task>

</tasks>

<verification>
- `npx tsc --noEmit` exits 0.
- `npx vitest run tests/unit/workflow/flows.test.ts tests/unit/workflow/operational-spine-integration.test.ts` passes cleanly.
</verification>

<success_criteria>
- Dead 9-state PascalCase machine retired everywhere; single 7-state `POSSESSION` machine active across DB, `possessionFlow`, guards, `StageProgressLine`, and tests.
- Geodesic (`<= 0.50m`) and zero-encroachment guards query real `possession.record` (`record`) columns cleanly.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/03-SUMMARY.md`.
</output>
