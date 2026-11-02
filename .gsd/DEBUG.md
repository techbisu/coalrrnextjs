# Debugger Log: Route Proposal Forward Dialog & 400 Routing Action

## Issue
In the Land Acquisition proposal module:
1. "Route Proposal Forward" dialog Step 1 shows mode buttons (AUTO, SUGGEST, OVERRIDE) and only text "Target: Next statutory stage in workflow chain.", with no target phase/stage name and no candidate assignee/desk select options.
2. Submitting triggers `POST /api/workflow/routing-action` returning 400 Bad Request.

## Findings
1. Component: `src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx`, invoked in `src/modules/land-acquisition/components/AcquisitionDetailTabs.tsx`.
2. Cause of Blank Preview in Step 1:
   - `route-preview` API (`src/app/api/workflow/route-preview/[moduleCode]/[entityType]/[entityId]/route.ts`) checks scope using `proposal.area_cd` and `proposal.mine_cd`. But `acqProposalRepository.getProposalById` returns a `Proposal` domain aggregate whose getters are `areaOffice` and `collieryCode`. `area_cd` and `mine_cd` are undefined, causing a 403 Forbidden rejection for all Area and Unit users.
   - For HQ users, when `transition === 'forward'`, `processInstanceService.getCurrentStepGroup(instance.current_phase, ['LAND_SCHEDULE'])` queries `where: { group_code: instance.current_phase }`. When `current_phase` is an FSM state code like `'Drafting'`, it returns null because `'Drafting'` is stored in `workflow_state_code`, not `group_code`, causing a 400 error ("Current phase has no forward target").
   - `UnifiedRoutingActionDialog.tsx` ignores `isError` / `error` from TanStack Query. When `route-preview` fails, `route` is undefined, `desks = []`, `assignees = []`. The JSX renders the fallback string "Target: Next statutory stage in workflow chain."
   - The dialog JSX never renders `route?.targetState` or any target stage name even if successful.
   - User select options only render when `mode === 'SUGGEST'` AND `assignees.length > 0`. Because `assignees` is empty, no user selection renders.
3. Cause of 400 Bad Request on `POST /api/workflow/routing-action`:
   - In `UnifiedRoutingActionDialog.tsx`, lines 181-184: `else if (route?.targetState) { payload.toState = route.targetState; payload.targetPhase = route.targetState; }`. Because `route` is undefined, `payload.toState` and `payload.targetPhase` are omitted entirely from the submitted body.
   - `ExecuteRoutingActionSchema` marks `toState` and `targetPhase` as optional, so client-side and API-level Zod safeParse passes.
   - `RoutingActionService.ts` lines 368-374 enforces: `const targetStateOrPhase = params.targetPhase || params.toState || params.toGroup; if (!targetStateOrPhase) return Fail({ statusCode: 400, message: 'Target state or group must be specified for formal workflow routing.' })`.
   - The service returns 400 Bad Request.


# Debugger Log: Forbidden: entity is outside user's organization scope (BR-23)

## Issue
Console Error: `Forbidden: entity is outside user's organization scope (BR-23)` at `updateChecklistSubmission (src/app/actions/checklist.actions.ts:70:11)`.

## Root Cause
1. `src/app/actions/checklist.actions.ts` called `Container.updateChecklistSubmissionUseCase!.execute({ ...parseResult.data, moduleCode, userId: user.id })` without passing the authenticated `user` object (roles, permissions, scope).
2. Consequently, `req.user` was `undefined` inside `UpdateChecklistSubmissionUseCase.ts`. The fallback privilege check `resolveActorPermissionNames(req.userId)` only queried `role_has_permission` and skipped `model_has_permission` (direct grants), causing privileged users to fail `isPrivileged` detection and fall into the scope gate.
3. In `UserScopeService.buildEffectiveScope(scopes)`:
   - It only inspected `scopes[0]`, discarding secondary active scope assignments (e.g. UNIT officers assigned to multiple mines or multiple areas).
   - It did not filter out expired scopes (`effective_to` in the past), so an expired first row shadowed valid active scopes.
4. In `UpdateChecklistSubmissionUseCase.ts`:
   - UNIT scope checking failed to account for adjacent colliery participation via `proposal.cross_colliery_cds` (adjacent signatory desks in CBA/RFCTLARR/DP preparation).
   - Area-wide unit assignments (`mine_cd: null`) had empty mine arrays and were erroneously rejected.
   - Entity type normalization was missing, causing non-canonical aliases to bypass or fail scope resolution.
   - `plot_schedule` checkable IDs did not resolve to their parent `acq_proposal`.

## Fix
1. Updated `src/app/actions/checklist.actions.ts`, `src/app/api/proposals/[id]/checklist/[requirementId]/route.ts`, and `src/app/api/schedules/[id]/checklist/route.ts` to pass `user: { roles: user.roles, permissions: user.permissions, scope: user.scope }` into `execute()`.
2. Enhanced `UserScopeService.buildEffectiveScope()` to filter expired rows, elevate any active HQ scope to HQ, aggregate all active areas for AREA level, and preserve all active mines across areas for UNIT level (`unitsByArea`).
3. Enhanced `actor-permissions.ts` `resolveActorPermissionNames()` to query both `role_has_permission` and `model_has_permission`.
4. Enhanced `UpdateChecklistSubmissionUseCase.ts` to:
   - Normalize checkable entity types via `normalizeCheckableEntityType()`.
   - Resolve `plot_schedule` checkable IDs to their parent `acq_proposal`.
   - Support `cross_colliery_cds` adjacent mine validation for UNIT officers.
   - Support area-wide unit assignments (`matchedAreaKey` with empty `unitMines`).
   - Validate scopes across `ACQ_LAND_SCHEDULE`, `PROJECT`, `COMPENSATION_PAYROLL`, and `FORM_I_CLAIM`.
5. Added comprehensive test coverage in `tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts` (all 13 tests passed green; 0 type errors in `npx tsc --noEmit`).
