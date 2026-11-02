# Debugging Log

## Issue
Prisma connection pool timeout error:
`prisma:error timeout exceeded when trying to connect`
`[WorkflowRealtimeSSE] Polling error: Error: timeout exceeded when trying to connect at async Timeout._onTimeout (src\app\api\workflow\realtime\stream\route.ts:71:34)`

## Findings & Root Cause Analysis
1. **Database Status**: PostgreSQL is running and accepting connections. Verified via `db.$queryRawUnsafe('SELECT 1 as res')`.
2. **Root Cause**:
   - `src/app/api/workflow/realtime/stream/route.ts` used `setInterval(async () => { ... }, 2000)`. Because setInterval triggers blindly every 2 seconds without waiting for async query resolution, any slow query or connection delay resulted in overlapping queries stacking up on the event loop.
   - The SSE stream lacked a `cancel()` handler on the `ReadableStream`. On client disconnection or route navigation, if the abort event was delayed or unobserved, the `setInterval` remained active indefinitely in Node memory, leaking background polling queries.
   - Multiple UI components (`useWorkflowSnapshot`, `SectionStatusCards`, etc.) each opened independent SSE streams to `/api/workflow/realtime/stream`, leading to concurrent polling ticks competing for Prisma's `@prisma/adapter-pg` pool.
   - The default pool max was configured to 10 connections (`max: 10`) with a 5000ms connection timeout (`connectionTimeoutMillis: 5000`). Once the pool was saturated, any query waiting >5s threw `prisma:error timeout exceeded when trying to connect`.
   - On pool timeout error, the interval caught the error and immediately fired another query 2 seconds later without backoff, sustaining pool starvation.

## Fix
1. **SSE Handler Refactoring (`src/app/api/workflow/realtime/stream/route.ts`)**:
   - Converted blind `setInterval` to recursive `setTimeout` loop: the next poll is only scheduled AFTER the current query batch completes or errors out, preventing overlapping queries.
   - Added `cancel()` handler to `ReadableStream` alongside `req.signal.onabort`, ensuring timer is cleared immediately on client disconnection.
   - Added early check for `req.signal.aborted`.
   - Added exponential backoff (from 3s up to 15s) when a database connection timeout occurs, preventing log flooding and allowing the connection pool to recover.
   - Increased baseline polling interval from 2000ms to 3000ms.
2. **Database Pool Configuration (`src/core/config/database.config.ts`)**:
   - Raised default pool `max` from 10 to 20 when `DATABASE_POOL_MAX` is unset.
   - Raised default `connectionTimeoutMillis` from 5,000ms to 10,000ms to tolerate brief concurrent burst loads.

## Issue: Proposal `9db04091-4a0a-4b04-8685-84f9d0357c20` (Direct Purchase, State: Drafting)
User raised 3 specific questions:
1. "why not showing all unit & area office user in the dropdown?"
2. "the forms Generated but still showing unsatisfied"
3. "then where this proposal forwarded after submit forward?"

### 1. Dropdown Assignee Resolution (`TransitionRouter.ts`)
- **Root Cause**:
  - `TransitionRouter.ts` resolved desks for `UnitSubmitted` based strictly on literal role name matching `'UnitOffice'` / `'Unit Officer'`.
  - In COALRR RBAC, `unit_office` and `area_office` are tier permissions (`tier.unit_office`, `tier.area_office`). Real colliery personnel hold operational roles (`Colliery Manager`, `Project Agent`, `Surveyor`, `Land Clerk`). None literally matched `'Unit Office'`, yielding empty assignees (`vacant: true`).
- **Fix**:
  - In `TransitionRouter.usersForDesk()`, when desk is a tier desk (`unitoffice`, `areaoffice`, `hqoffice`), expanded lookup to all roles having that tier permission in `role_has_permission` (with canonical role fallbacks).
  - Captured each user's primary operational role from `model_has_role` and mapped it to `assignee.role` so the dropdown displays their actual title (e.g. `Rajesh Sharma (Colliery Manager)`).
  - Scoped users strictly by active `user_org_scopes` (`area_cd` + `mine_cd`).

### 2. Generated Forms Showing Unsatisfied (`FORM_XVI` & `FORM_VII`)
- **Root Cause**:
  - **Statutory 2-Step Gate (`GENERATE` + `SIGN`)**: Under `proposal_checklist.seed.ts`, `completion_rule: "DOCUMENT_GENERATED_AND_SIGNED"` requires both document generation AND statutory digital signatures. Generating DOCX/PDF satisfies step 1 only; document status remains `DRAFT` and checklist status remains `in_progress` until signatures are applied.
  - **`contextId` Omission Bug in `DocumentWorkspaceModal.tsx`**: Proposal `9db04091-4a0a-4b04-8685-84f9d0357c20` has adjacent mine `4113`. `GetChecklistStatusUseCase` checks completion for `contextId: "4113"`. However, `DocumentWorkspaceModal.tsx` omitted `contextId` from the POST body to `/api/document-engine/workspace`, saving instances with `context_id: null`. The checklist adapter could never match the instance for mine `4113`.
  - **Acquisition Mode Affinity Mismatch**: In `workspace/route.ts` and `DocumentSignatureRequirementResolver.ts`, when `currentState` is `'Drafting'`, the mode prefix was evaluated as `'drafting'` rather than `'dp'`. This caused all 12 CBA reconciliation signature rules (including Area GM, Adjacent Project Agent, etc.) to load for a Direct Purchase proposal instead of the 2 DP preparation signatures (`purchasing_land_clerk`, `purchasing_survey_officer`).
  - **Drafting State Matching**: Signature rules in `document_template_signature` are keyed by process phase (`DP_PREPARATION`). When in `'Drafting'`, exact state match failed to match `DP_PREPARATION`.
- **Fix**:
  - `DocumentWorkspaceModal.tsx`: Passed `contextId: contextId || undefined` in both initial POST and `pollWorkspace` calls, and added `contextId` to `useEffect` dependencies.
  - `workspace/route.ts`: Resolved acquisition mode (`'dp'`) from `targetStatus.workflowCode` or proposal metadata. Mapped `Drafting` to match `${currentMode}_preparation` at rank 0, and filtered out foreign mode signature rules (`cba_*` rules during DP).
  - `DocumentSignatureRequirementResolver.ts`: Added `modeOverride` parameter, mapped `Drafting` to `${currentMode}_preparation` for active mode, and discarded foreign mode rules.
  - `GeneratedDocumentChecklistAdapter.ts`: Detected active mode from instance/rule and passed to `DocumentSignatureRequirementResolver`.
  - `GetChecklistStatusUseCase.ts`: Passed detected mode based on `acqModeId` to `resolveStatusWithContext`.

### 3. Statutory Workflow Pipeline Trace (`LAND_SCHEDULE_DP`)
- **Target State from `Drafting`**: `UnitSubmitted` (Action: `FORWARD`, guarded by `checklistComplete`).
- **What Desk `UnitSubmitted` Represents**:
  - Colliery / Unit Office of acquiring mine (`4103`).
  - Accessible by officers holding `tier.unit_office` (`Colliery Manager`, `Project Agent`, `Surveyor`, `Land Clerk`).
  - Actions: If adjacent mines exist (`cross_colliery_cds = ["4113"]`), forward to `CrossCollieryVerification` (desk: Adjacent Colliery Surveyor at mine `4113`). If no adjacent mines, forward directly to `Reconciled`.
- **Full 19-State Pipeline**:
  1. `Drafting` (Unit Surveyor)
  2. `UnitSubmitted` (Colliery Manager / Unit Office)
  3. `CrossCollieryVerification` (Adjacent Colliery Surveyor, Mine `4113`)
  4. `Reconciled` (Colliery Manager / Unit Office)
  5. `AreaVetting` (Area Land Officer, Area `4101`)
  6. `HQVetting` (GM LRE, Corporate HQ)
  7. `DirectorConsentPending` (Director Technical)
  8. `CmdSanctionPending` (CMD) — Action `SANCTION` (requires dossier seal)
  9. `AdministrativeApproval` (GM LRE)
  10. `DocketIssued` (GM LRE)
  11. `NegotiationInProgress` (Colliery Committee / Area Land Officer)
  12. `RateFinalized` (Area Land Officer)
  13. `DeedExecutionPending` (Area Land Officer)
  14. `DeedExecuted` (Area Land Officer — Sub-Registrar registration)
  15. `CompensationPending` (Area Finance — RTGS payment)
  16. `MutationPending` (Area Land Officer — Revenue mutation petition)
  17. `Published` (Terminal State — Title Vested in ECL)
  (Auxiliary branch states: `BoardEscalation`, `CourtDisputeSettlement`)

# Debugger Log: Document Workspace API Freeze & Generation Status Synchronization (Root Cause Deep-Dive)

## Observed Issue
1. When DocxEngine workspace is open, submitting additional form details and clicking the "Sign" button causes the application APIs to hang/freeze. After closing the workspace modal, the queued APIs immediately respond.
2. The document generate status in the checklist/workspace does not update.

## Root Cause
1. **HTTP/1.1 Socket Saturation from SSE Stream Proliferation**:
   - In HTTP/1.1 development environments (Next.js localhost dev server), browsers (Chromium/WebKit/Gecko) enforce a hard limit of **6 concurrent TCP connections per origin**.
   - On the proposal page, `useWorkflowSnapshot`, `ProposalHeaderSection`, `SectionStatusCards`, and `GenericChecklistWorkspace` each independently instantiated separate `new EventSource('/api/workflow/realtime/stream?entityType=...&entityId=...')`.
   - `FilePreview.tsx` in `DocumentWorkspaceModal` also opened an untargeted `new EventSource('/api/workflow/realtime/stream')`.
   - Together with the preview `<iframe src="/api/files/[fileId]/download?preview=true">`, these 5 persistent SSE connections consumed all 6 available TCP sockets in the browser.
   - When the user clicked "Save & Update Document" or "Sign", the browser placed outgoing `fetch()` requests (`/api/document-engine/save-form`, `/api/document-engine/sign`, `/api/checklists/status`) into a **Stalled / Pending Socket Queue**.
   - Closing the workspace modal unmounted `FilePreview`, terminating its `EventSource` and removing the iframe. This immediately freed 2 TCP sockets in the browser pool, allowing the stalled API calls to transmit and complete.

2. **Fingerprint Verification Hash Divergence & Missing Version Persistence**:
   - In `GenerateDocumentUseCase.ts`, `currentPayloadHash` was calculated from `resolvedData` *before* signature stamps were injected.
   - `GenerateDocumentUseCase.ts` never persisted `resolver_version` into `document_instance`.
   - When `GeneratedDocumentChecklistAdapter.ts` verified `expectedFingerprint === storedFingerprint`, it recomputed the resolver payload hash using `final_fields_json || resolver_fields_json`. Because `final_fields_json` contained the newly injected signature stamps, the recomputed hash differed from `currentPayloadHash`.
   - `expectedFingerprint === storedFingerprint` evaluated to `false`, forcibly resetting `docStatus` to `'DRAFT'` ("Document Verification (Fingerprint Mismatch)") and preventing the checklist step from transitioning to `complete`.

## Fix
1. **Singleton Realtime Connection Pool (`RealtimeConnectionPool`)**:
   - Created `src/shared/utils/realtime-client.ts`, which multiplexes multiple subscriptions across identical stream URLs onto **ONE single `EventSource`** connection.
   - Refactored `useWorkflowSnapshot.ts`, `ProposalHeaderSection.tsx`, `SectionStatusCards.tsx`, and `GenericChecklistWorkspace.tsx` to subscribe via `realtimePool`.
   - Eliminated the redundant untargeted `EventSource` from `FilePreview.tsx`.
   - Reduced concurrent SSE connections from 5 down to 1, guaranteeing 4 to 5 free browser TCP sockets at all times.
2. **Cryptographic Fingerprint & Field Synchronization**:
   - Updated `GenerateDocumentUseCase.ts` to persist `resolver_version: currentPayloadHash`, `resolver_fields_json: resolvedData.fields as any`, and `final_fields_json: resolvedData.fields as any`.
   - Updated `GeneratedDocumentChecklistAdapter.ts` to prioritize `instance.resolver_version` and raw `resolver_fields_json` for hash evaluation, guaranteeing 100% cryptographic equality.
3. **Optimized Preview Workflow**:
   - Updated `src/app/api/document-engine/workspace/route.ts` to return `pdf_file_id`.
   - Updated `DocumentWorkspaceModal.tsx` to prefer pre-baked `pdf_file_id` for previewing and avoid redundant Word-to-PDF conversions.

## Verification
- `tests/unit/core/realtime/RealtimeConnectionPool.test.ts` — 2/2 passing (100% green)
- `tests/unit/documents/DocumentWorkspaceGenerationFix.test.ts` — 2/2 passing (100% green)
- `tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts` — 6/6 passing (100% green)
- `tests/unit/documents/file-download-route.test.ts` — 18/18 passing (100% green)
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8/8 passing (100% green)
- `npx tsc --noEmit` — 0 errors (clean compilation)

## Issue: GET /api/workflow/routing-history 403 Forbidden for Proposal 9db04091-4a0a-4b04-8685-84f9d0357c20

### Observed Problem
- When browsing proposal details or rendering `WorkflowTimelineFeed` / `RoutingHistoryDrawer`, client requests to `GET /api/workflow/routing-history?entityType=acq_land_schedule&entityId=9db04091-4a0a-4b04-8685-84f9d0357c20` return HTTP 403 (Forbidden).

### Hypothesis & Reproduction
- **Hypothesis**: `src/app/api/workflow/routing-history/route.ts` guarded the endpoint with a singular administrative permission `authorizeApi('workflow.view')`. Regular colliery and area officers (such as Surveyors, Colliery Managers, Land Clerks) hold entity/domain permissions (`proposal.view`, `acquisition.view`, `project.view`, etc.) and tier permissions, but NOT administrative `workflow.view`.
- **Reproduction**: Created unit test `tests/unit/workflow/RoutingHistoryRoute.test.ts`. Verified that an authenticated proposal user holding `['proposal.view', 'acquisition.view']` failed with status 403 Forbidden on `GET /api/workflow/routing-history`.

### Root Cause
- Workflow UI components (`WorkflowTimelineFeed.tsx` and `RoutingHistoryDrawer.tsx`) are cross-cutting UI elements embedded across domain pages (proposals, projects, land acquisitions, payrolls).
- Gating workflow history, summary, and action endpoints behind administrative `'workflow.view'` alone excluded all operational users who legitimately access and review those entities.

### Fix
1. Updated `src/app/api/workflow/routing-history/route.ts` to authorize domain view permissions alongside workflow:
   `['workflow.view', 'proposal.view', 'acquisition.view', 'project.view', 'payroll.view', 'claim.view', 'paf.view', 'possession.view', 'dashboard.view', '*']`.
2. Updated related workflow endpoints with corresponding domain view or action permissions:
   - `src/app/api/workflow/header-summary/route.ts`: Broadened to domain view array.
   - `src/app/api/workflow/routing-action/route.ts`: Broadened to transition/action permissions (`['workflow.view', 'workflow.transition', 'proposal.edit', 'proposal.approve', 'proposal.return', 'acquisition.edit', 'project.edit', 'payroll.edit', 'claim.edit', '*']`).
   - `src/app/api/workflow/routing-action/[id]/route.ts`: Broadened to domain view/action array.
   - `src/app/api/workflow/routing-action/[id]/re-execute/route.ts`: Broadened to transition/action permissions.
   - `src/app/api/workflow/inbox/route.ts`: Broadened to inbox view array (`['workflow.view', 'proposal.view', 'payroll.view', 'project.view', 'claim.view', 'dashboard.view', '*']`).
   - `src/app/api/workflow/config/route.ts`: Broadened to `['workflow.view', 'proposal.view', 'dashboard.view', '*']`.

### Verification
- `tests/unit/workflow/RoutingHistoryRoute.test.ts` — 5/5 passing (100% green)
- `tests/unit/workflow/spine-endpoints.test.ts` — 12/12 passing (100% green)
- `npx tsc --noEmit` — 0 errors (clean compilation)
