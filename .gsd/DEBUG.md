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

