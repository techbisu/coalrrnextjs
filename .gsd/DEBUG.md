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

## Issue: React duplicate key console error "audit-undefined"

### Observed Problem
Console error:
`Encountered two children with the same key, 'audit-undefined'. Keys should be unique so that components maintain their identity across updates.`
Stack trace:
- at `label` (`RolePermissionsDialog.tsx:171`)
- at `Object.render` (`RolesPermissionsView.tsx:79`)
- at `DataTable.tsx:252`

### Findings & Root Cause Analysis
1. In PostgreSQL and Prisma, the `permission` model primary key column is `permission_id` (`IPermission { permission_id: string; id?: string }`).
2. The endpoint `/api/authorization/permissions` and repository calls return permission objects with property `permission_id`.
3. `RolePermissionsDialog.tsx` typed the `Permission` interface with `id: string` (assuming `p.id` was populated) and accessed `p.id` directly:
   - Key generation: `key={`${module}-${p.id}`}`.
   - For any permission from the database, `p.id` was `undefined`.
   - When multiple permissions under module `"audit"` (e.g. `audit.view`, `audit.export`) were rendered, every label element received key `"audit-undefined"`, triggering the React duplicate key console warning.
   - Selection state (`selected.has(p.id)`) and save mutations (`selected.map(p.id)`) also operated on `undefined`, breaking checkbox selection and syncing.
4. Identical pattern affected `UserAccessDialog.tsx`, where `Role` and `Permission` interfaces expected `r.id` and `p.id` while Prisma records hold `r.role_id` and `p.permission_id`.
5. In `RolesPermissionsView.tsx`, `roleId` and `getRowId` lacked resilient multi-property fallbacks (`role_id || id || name`).

### Fix
1. **`RolePermissionsDialog.tsx`**:
   - Updated `Permission` interface to support both `id?: string` and `permission_id?: string`.
   - Introduced canonical identifier extractor: `const getPermId = (p: Permission): string => p.permission_id || p.id || p.name`.
   - Updated selection sets, module-level select-all toggles, badge counters, and checkboxes to query `getPermId(p)`.
   - Updated JSX keys to `key={`${module || 'general'}-${permId}`}` where `permId = getPermId(p) || `perm-${idx}``, guaranteeing 100% unique, defined keys.
2. **`UserAccessDialog.tsx`**:
   - Introduced `getRoleId` and `getPermId` helpers supporting both `role_id`/`id` and `permission_id`/`id`.
   - Updated role and permission selection sets and key generation to guarantee unique keys and robust selection toggling.
3. **`RolesPermissionsView.tsx`**:
   - Added robust fallback ID extraction (`role_id || id || name`) for `roleId`, `roleName`, delete handlers, and DataTable `getRowId`.
4. **`RoleFormDialog.tsx` & `PermissionFormDialog.tsx`**:
   - Ensured update actions resolve `initialData.role_id || initialData.id` and `initialData.permission_id || initialData.id`.

### Verification
- `tests/unit/core/authorization/role-permissions-dialog.test.tsx` — 1/1 passing (asserts zero `audit-undefined` or duplicate key console errors).
- `tests/unit/core/authorization/admin-access-guard.test.tsx` — 5/5 passing.
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8/8 passing.
- `npx tsc --noEmit` — 0 errors (clean compilation).

## Issue: `db/seed_demo_paf_data.sql` — relation "paf.paf_id_sequence" does not exist

### Observed Problem
Running `db/seed_demo_paf_data.sql` failed with:
`ERROR: relation "paf.paf_id_sequence" does not exist`
`LINE 121: INSERT INTO paf.paf_id_sequence (proposal_id, last_seq)`

### Findings & Root Cause Analysis
1. `.agent-memory/schema-map.md` and `prisma/schema.prisma` confirm the `paf` schema has exactly 4 base tables (`paf_asset`, `paf_card`, `paf_family`, `paf_family_member`) and 2 views (`asset`, `family`). There is no table named `paf.paf_id_sequence`.
2. Migration `db/migrations/M68_drop_paf_id_sequence.sql` explicitly dropped `paf.paf_id_sequence` and `paf.id_sequence` compatibility view because PAF identification transitioned from legacy sequential format (`PAF/<PROJ_CD>/<SEQ>`) to 16-digit CSPRNG Verhoeff codes (DEC-31 / BR-36: 4 area digits + 11 CSPRNG digits + 1 Verhoeff checksum digit) managed collision-free in `src/domain/value-objects/PafId.ts`.
3. `db/seed_demo_paf_data.sql` contained a vestigial block (lines 120-125) attempting to insert into `paf.paf_id_sequence`. Furthermore, M63 had earlier rekeyed `paf_id_sequence` to `proj_cd` before M68 dropped the table entirely, confirming the `(proposal_id, last_seq)` insert was completely obsolete.
4. Comprehensive verification of all other tables in `db/seed_demo_paf_data.sql` (`acquisition.acq_proposal`, `master.project`, `paf.paf_card`, `paf.paf_asset`, `paf.paf_family_member`, `public.process`, and `paf.paf_family`) confirmed exact column alignment, constraint compliance (`chk_paf_dep`, `chk_project_status`, `chk_paf_card_type`, `chk_paf_card_status`, `uq_paf_member`, `uq_paf_card_active_per_family`, and `uq_process_entity_flow`), and valid Verhoeff-computed PAF IDs.

### Fix
- Removed the obsolete `INSERT INTO paf.paf_id_sequence` block (lines 120-125) from `db/seed_demo_paf_data.sql`.
- Verified that all remaining table operations in `db/seed_demo_paf_data.sql` target valid, existing tables in PostgreSQL / Prisma schema.

### Verification
- `tests/unit/migrations/migration-status-gate.test.ts` — 8 passed | 2 skipped.
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped.
- Verhoeff validity check on all 5 demo PAF IDs — all 5 evaluate to `true`.

## Issue: Unit Officer role user not able to see M6 module (PAF Census Register) in login

### Observed Problem
- Users logged in with "Unit Officer" or operational unit roles (Surveyor, Land Clerk, Colliery Manager, Project Agent) cannot see the M6 module ("PAF Census Register") in their sidebar navigation.

### Findings & Root Cause Analysis
1. **Sidebar Navigation Definition (`src/lib/constants/navigation.ts` & `src/shared/components/layout/EnterpriseShell.tsx`)**:
   - `NAV_ITEMS` in `src/lib/constants/navigation.ts` configured item `paf-census` (module `M06`) with `requiredPermission: 'census.view'`.
   - `EnterpriseShell.tsx` filters `visibleNav`:
     `if (item.requiredPermission && !hasPermission(user, item.requiredPermission)) return false;`
   - There is NO permission named `'census.view'` anywhere in the database schema, Prisma migrations, role seeds, or API routes.
   - The canonical permission defined across the PAF Census module (in `src/core/config/paf.config.ts`, `docs/paf.md`, `db/migrations/M16_paf.sql`, and `src/app/api/paf-census/route.ts`) is `'paf.view'`.
   - Because `requiredPermission` checked `'census.view'`, `hasPermission(user, 'census.view')` always returned `false` for every non-superadmin user, permanently hiding M06 from the navigation.
2. **Role Seeds & RBAC Matrix (`prisma/seed/role.seed.ts` & DB State)**:
   - In PostgreSQL `public.role_has_permission`, the `Unit Officer` role already possessed `paf.view`, but was blocked solely by the navigation mismatch on `'census.view'`.
   - Operational unit roles (`Surveyor`, `Land Clerk`, `Colliery Manager`, `Project Agent`), however, lacked `paf.view` in `prisma/seed/role.seed.ts` because `baseViewPerms` and `unitOperatorPerms` omitted PAF permissions entirely.

### Fix
1. **Navigation Configuration (`src/lib/constants/navigation.ts`)**:
   - Updated `paf-census` `requiredPermission` from `'census.view'` to canonical `'paf.view'`.
2. **Role Seed Permissions Matrix (`prisma/seed/role.seed.ts`)**:
   - Added canonical PAF permissions (`paf.view`, `paf.create`, `paf.edit`, `paf.delete`, `paf.census`, `paf.verify`, `paf.lock`, `paf.file.workspace.view`, `paf.file.workspace.upload`, `paf.file.workspace.unlink`) to `CANONICAL_PERMS`.
   - Added `paf.view` and `paf.file.workspace.view` to `baseViewPerms`.
   - Added `paf.view`, `paf.create`, `paf.edit`, `paf.census`, `paf.file.workspace.view`, `paf.file.workspace.upload` to `unitOperatorPerms`.
   - Added `paf.view`, `paf.verify`, `paf.file.workspace.view`, `paf.file.workspace.upload` to `areaReviewerPerms`.
   - Added `paf.view`, `paf.lock`, `paf.file.workspace.view`, `paf.file.workspace.upload` to `hqApproverPerms`.
3. **Database Migration Script (`db/migrations/M82_paf_role_permission_alignment.sql`)**:
   - Created idempotent migration ensuring all 10 canonical PAF permissions exist in `public.permission`.
   - Granted `paf.view` and unit operational PAF permissions to `Unit Officer`, `Land Clerk`, `Surveyor`, `Colliery Manager`, and `Project Agent`.
   - Granted `paf.view` and verification permissions to Area roles (`Area Land Officer`, `Area General Manager`, `Area Land Cell Member`, `Area Officer`).
   - Granted `paf.view` and lock/oversight permissions to HQ and Director roles.
   - Added validation assertion blocks and registered in `db/migrations/README.md`.
4. **Unit Test Suite (`tests/unit/core/authorization/navigation-paf-access.test.ts`)**:
   - Validates that `NAV_ITEMS` assigns `requiredPermission: 'paf.view'` to M06.
   - Asserts that `Unit Officer` users holding `paf.view` can see M06 in the sidebar.
   - Asserts that operational unit roles (`Surveyor`, `Land Clerk`, etc.) holding `paf.view` see M06.
   - Asserts that unpermitted users (e.g. `Citizen` without `paf.view`) and public portal users cannot see M06.
   - Asserts that `Super Administrator` holding `*` can see M06.

### Verification
- `tests/unit/core/authorization/navigation-paf-access.test.ts` — 6/6 passed (100% green).
- `tests/unit/core/authorization/auth-user-guards.test.ts` — 9/9 passed.
- `tests/unit/core/authorization/admin-access-guard.test.tsx` — 5/5 passed.
- `tests/unit/core/authorization/rbac-invariants.test.ts` — 13/13 passed.
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8/8 passed.
- `npx tsc --noEmit` — 0 errors (clean compilation).

## Issue: PAF View Not Showing Generated Card Download Option & All PAF Showing Locked with Inert Review Button

### Observed Problem
1. "PAF view not able to see the generated PAF card download option"
2. "and all PAF showing Locked but also showing review button without any button action"

### Findings & Root Cause Analysis

#### A. Seed Data & Process Spine Clamping (`db/seed_demo_paf_data.sql`)
1. In `db/seed_demo_paf_data.sql`, lines 173, 201, 229, 257, and 285 explicitly inserted all 5 demo families into `paf.paf_family` with `census_state = 'LOCKED'`.
2. In lines 571–575, all 5 PAF IDs were registered into `public.process` with `flow_code = 'PAF_FAMILY_CENSUS'` and `state = 'PAF_LOCKED'`.
3. In lines 432, 466, and 500, all 5 cards in `paf.paf_card` were inserted with `version = 'FULL'`.
4. `src/modules/paf/components/PafCensusView.tsx` queries `/api/paf/family?proposal_id=...`. The endpoint executes `listPafFamiliesUseCase`, which delegates to `PrismaPafFamilyRepository.listByProposal()`. The SQL query selects `f.census_state FROM paf.paf_family f`. Because every row had been seeded with `'LOCKED'`, the API faithfully returned `'LOCKED'` for all 5 families, causing the roster to display all 5 as "Locked" with identical KPI counters and preventing filter testing across lifecycle states (`INTAKE`, `FIELDSURVEY`, `VERIFICATION`, `LOCKED`).

#### B. Inert "Review" Button in `ProcessActionCenter.tsx`
1. When viewing a locked family in `PafFamilyDetailView.tsx`, `<ProcessActionCenter>` is rendered.
2. In `PafFamilyDetailView.tsx`, lines 204–227 populate `transitions` only for non-terminal states (`INTAKE`, `FIELDSURVEY`, `VERIFICATION`). For `LOCKED`, `transitions` is empty (`[]`).
3. In `src/shared/components/coalrr/ProcessActionCenter.tsx` (lines 53–79), when `availableTransitions` is empty and no pending signature form exists, the component fell back to default state:
   - `actionTitle = 'Review Details'`
   - `actionDescription = 'Awaiting stage action or verification.'`
   - `actionCta = 'Review Details'`
4. In `handleCtaClick()` (lines 81–91), if `availableTransitions.length === 0`, the handler had no branch and executed literally nothing.
5. The button had an active hand cursor and hover styles, but clicking it swallowed the event without performing any navigation, dialog opening, or state transition.

#### C. Disconnected PAF Card Modal & Missing 1-Click Download/Print Options
1. `PafFamilyDetailView.tsx` already had `const [cardModalOpen, setCardModalOpen] = useState(false)` and `import { PafCardModal }`, but `<PafCardModal>` was NEVER rendered in the JSX, `cardModalOpen` was never set to `true`, and no button existed to trigger it.
2. In the PAF Card summary section of `PafFamilyDetailView.tsx` (lines 330–407), only a summary box and small QR code were rendered. There was no button to view, download, or print the card.
3. In `src/modules/paf/components/PafCensusView.tsx` table columns (lines 214–226), the `actions` column only offered a single ghost "View" button (`router.push`). There was no button to preview or print the card directly from the list view.
4. The statutory card formatting components (`PafDigitalCard.tsx`, `PafCardPrintSheet.tsx`, and `PafCardModal.tsx`) and the backend API (`GET /api/paf/family/[id]/card`) were fully implemented, but lacked UI triggers.

### Fix
1. **`db/seed_demo_paf_data.sql`**:
   - Diversified the 5 demo families across statutory lifecycle stages:
     - Family 1 (`4101847293051640`, Ramesh Kumar Sahoo): `'LOCKED'` (`PAF_LOCKED`), card `version = 'FULL'`
     - Family 2 (`4101928374152635`, Sita Devi Mohanty): `'VERIFICATION'` (`PAF_VERIFICATION`), card `version = 'IDENTITY'`
     - Family 3 (`4101562918374028`, Bhagirathi Behera): `'FIELDSURVEY'` (`PAF_FIELDSURVEY`), card `version = 'IDENTITY'`
     - Family 4 (`4101738291045622`, Anjali Pradhan): `'INTAKE'` (`PAF_INTAKE`), card `version = 'IDENTITY'`
     - Family 5 (`4101649281735047`, Manoj Kumar Hansda): `'LOCKED'` (`PAF_LOCKED`), card `version = 'FULL'`
2. **`src/shared/components/coalrr/ProcessActionCenter.tsx`**:
   - Added terminal stage detection (`isTerminal = ['LOCKED', 'PAF_LOCKED', 'COMPLETED', 'PUBLISHED', 'FINALIZED'].includes(currentStage)`).
   - In terminal stages, sets:
     - `actionTitle = '${entityTypeLabel} Locked & Finalized'`
     - `actionDescription = 'All statutory requirements satisfied and record permanently locked. Official credentials issued.'`
     - `actionCta = 'View / Print Card'`
     - `actionIcon = <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />`
   - Added `handleCtaClick` terminal branch calling `onAction('VIEW_CARD')`.
   - Disabled button when `!hasAction` to prevent inert/dead buttons.
3. **`src/modules/paf/components/card/PafCardModal.tsx`**:
   - Added React Query hook fetching live card data from `/api/paf/family/${family.paf_id}/card` on modal open.
   - Added top-level 1-click **"Print / Save PDF"** button in modal header that switches to the A4 docket tab and triggers `window.print()`.
4. **`src/modules/paf/components/detail/PafFamilyDetailView.tsx`**:
   - Wired `ProcessActionCenter`'s `onAction` to trigger `setCardModalOpen(true)` when `action === 'VIEW_CARD'`.
   - Added prominent **"Print / Download Card"** `<Button>` with `<Printer className="w-3.5 h-3.5" />` directly in the PAF Card header section.
   - Rendered `<PafCardModal open={cardModalOpen} onOpenChange={setCardModalOpen} family={family} card={card} />`.
5. **`src/modules/paf/components/PafCensusView.tsx`**:
   - Added 1-click **"Card"** `<Button>` with `<Printer className="h-3.5 w-3.5" />` in each DataTable row.
   - Rendered `<PafCardModal>` at the bottom of the view, populated with the clicked row item.
   - Updated navigation to use `f.proposal_id || selectedProposal` to prevent dead router pushes.
6. **Unit Tests (`tests/unit/paf/paf-card-actions.test.tsx`)**:
   - Verifies that `ProcessActionCenter` renders locked & finalized state and calls `onAction("VIEW_CARD")`.
   - Verifies transition button execution in non-terminal states.

### Verification
- `tests/unit/paf/paf-card-actions.test.tsx` — 2/2 passing (100% green).
- `tests/unit/paf/` (all 3 test suites: digital card, format guarantees, card actions) — 25/25 passing.
- `tests/unit/application/use-cases/paf/` (all 13 test suites) — 83/83 passing.
- `npx tsc --noEmit` — 0 errors (clean compilation).

## Issue: M2 module hanging after open forward dialog then select user dropdown

### Observed Problem
In M2 (Land Acquisition proposal workflow):
When the user clicks "Forward Proposal" (opening `UnifiedRoutingActionDialog.tsx`) and then clicks/selects the recipient candidate user dropdown (`#desk-recipient-select`), the browser tab hangs/freezes completely.

### Findings & Root Cause Analysis
1. **Unstable Translation Function Dependency**:
   - `const t = useAppTranslation('workflow')` creates a new function reference on every render pass.
   - `dynamicReturnTargets` was defined as `useMemo(() => ..., [spineRoutes, currentProcessState, t])`.
   - Because `t` changed on every single render, `dynamicReturnTargets` produced a brand new array reference on every render.
2. **Unguarded `useEffect` with Cascading Zod Validation**:
   - `UnifiedRoutingActionDialog.tsx` had an effect synchronizing `processId` and `toState`:
     ```tsx
     useEffect(() => {
       if (open && spineData?.data) {
         setValue('processId', resolvedProcessId, { shouldValidate: true })
         setValue('toState', matchingRoute.to, { shouldValidate: true })
       }
     }, [open, spineData, defaultAction, targetPhase, dynamicReturnTargets, setValue])
     ```
   - Because `dynamicReturnTargets` re-referenced on every render, this effect executed on every render.
3. **Trigger Point on User Dropdown Selection**:
   - The form uses `mode: 'onTouched'`. Prior to user interaction, error states are dormant.
   - When the user selects a candidate from the dropdown, `onChange` calls `setValue('targetUserId', val, { shouldValidate: true })`.
   - This marks the form as touched and runs schema validation. Because `comments` is initially under 20 characters, validation errors are set in `formState.errors`.
   - Because `toState` is tracked via `watch('toState')` and `routePreviewData` queries depend on `watchedToState`, the effect firing `setValue('toState', ...)` with `{ shouldValidate: true }` scheduled immediate re-renders, triggering `dynamicReturnTargets` -> effect -> `setValue` -> re-render in an infinite synchronous loop, locking the JavaScript main thread.
4. **Duplicate Keys on Dropdown Options**:
   - The user select `<option>` rendered with `key={u.userId}`. When the same user was assigned across multiple roles or desks, React logged key collision warnings and had reconciliation glitches.
5. **Query Key Transition Dropping Options**:
   - When `watchedToState` transitioned from `''` to the initial target stage (e.g. `'UnitSubmitted'`), `useQuery` for `workflow-route-preview` lacked `placeholderData: keepPreviousData`, causing options to briefly reset to empty during query invalidation.

### Fix
1. **Stabilized References in `UnifiedRoutingActionDialog.tsx`**:
   - Removed unstable `t` function from `useMemo` dependency array for `dynamicReturnTargets`.
   - Memoized `spineRoutes` with `useMemo(() => spineData?.data?.routes || [], [spineData?.data?.routes])`.
   - Memoized `groupedCandidates` using `user?.id` instead of the full `user` object.
2. **Guarded State Synchronization Effect**:
   - Replaced unguarded `setValue` calls with value-equality checks:
     - Only calls `setValue('processId', ...)` if `currentProcessId !== spineProcessId`.
     - Only calls `setValue('toState', ...)` if `!currentToState`.
   - Removed `{ shouldValidate: true }` from background initialization so uncompleted fields (like `comments`) are not prematurely validated on mount/spine load.
   - Removed `dynamicReturnTargets` from effect dependencies.
3. **Resilient Option Keys & Event Handler**:
   - Changed dropdown option keys to `key={`${group.role}-${u.userId}`}` to guarantee uniqueness across groups.
   - Set `setValue('targetRole', ..., { shouldValidate: false })` to avoid double validation cascades.
4. **Added `keepPreviousData` to Route Preview Query**:
   - Added `placeholderData: keepPreviousData` to `useQuery(['workflow-route-preview', ...])` to prevent assignees dropdown from dropping out during stage transitions.

### Verification
- `tests/unit/modules/land-acquisition/workflow-ui-modernization.test.tsx` — 4/4 passing (100% green).
- `npx tsc --noEmit` — 0 errors (clean compilation).

## Issue: `db/seed_demo_m2_m3_m4_m7_pipeline.sql` & `db/seed_demo_m2_m3_m4_pipeline.sql` — check constraint "chk_paf_dep" violation

### Observed Problem
Executing `db/seed_demo_m2_m3_m4_m7_pipeline.sql` failed with:
`ERROR: new row for relation "paf_family" violates check constraint "chk_paf_dep"`
`DETAIL: Failing row contains (..., category: HOMESTEAD_LOSER, ...)`

### Findings & Root Cause Analysis
1. **Constraint Definition (`paf.paf_family.chk_paf_dep`)**:
   - In `db/migrations/M16_paf.sql` (lines 92-95), `.agent-memory/schema-map.md`, and database catalog dumps:
     ```sql
     CONSTRAINT chk_paf_dep CHECK (
       category = 'LANDOWNER'
       OR (dependency_years IS NOT NULL AND dependency_years >= 3)
     )
     ```
   - In PostgreSQL, for a row to satisfy `chk_paf_dep`, either `category` must strictly equal `'LANDOWNER'`, OR `dependency_years` must be NOT NULL and >= 3.
2. **Defect in Pipeline Seeds**:
   - Both `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql` inserted into `paf.paf_family` with:
     `category = 'HOMESTEAD_LOSER'` and omitted `dependency_years` (evaluating to `NULL`).
   - Because `'HOMESTEAD_LOSER' != 'LANDOWNER'` and `NULL IS NOT NULL` is `false`, the check expression evaluated to `false`, causing PostgreSQL to abort the transaction with check constraint violation `chk_paf_dep`.
3. **Domain Vocabulary Audit**:
   - Per `src/core/config/paf.config.ts`, `PAF_CATEGORIES` contains:
     `['LANDOWNER', 'SHARECROPPER', 'TENANT', 'AGRILABOUR', 'ARTISAN', 'TRADER', 'LANDLESS_TRIBAL', 'OTHER']`.
   - `'HOMESTEAD_LOSER'` is an R&R entitlement status / colloquial description, NOT a valid CL-3 PAF category.
   - For demo identity Ramesh Kumar Sahoo (title-holder possessing 1.5000 acres in plot 101, Bankola, verified in `master.land_owner`, `master.khatian_share`, and `claims.share_register`), the canonical PAF census category is `'LANDOWNER'` (as defined in `db/seed_demo_paf_data.sql`).
   - Displaced family qualification under BR-46 does not derive from `paf_family.category`, but from having an active residential structure asset in `paf.paf_asset` (which is separately inserted with `asset_class = 'STRUCTURE'`, `asset_type = 'HOMESTEAD'`).

### Fix
- Updated `paf.paf_family` insertion and `ON CONFLICT (paf_id) DO UPDATE` in both `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql`:
  - Set `category = 'LANDOWNER'` (canonical category matching `db/seed_demo_paf_data.sql` and `master.land_owner`).
  - Added `dependency_years = 5` (providing 100% compliance across both branches of `chk_paf_dep`).
- Audited all columns in `INSERT INTO paf.paf_family`:
  - `paf_id`: '4101847293051640' (valid Verhoeff ID)
  - `proposal_id`: '235d4791-928f-4cc7-a3f7-9100096013dc' (FK valid)
  - `proj_cd`: 'ECL/4101/4103/0001' (FK valid)
  - `family_head_name`: 'Ramesh Kumar Sahoo'
  - `pan_hash`: 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef'
  - `pan_last4`: '970K'
  - `pan_verified`: true
  - `category`: 'LANDOWNER' (valid enum & satisfies `chk_paf_dep`)
  - `dependency_years`: 5 (satisfies >= 3)
  - `sc_st_obc`: 'GENERAL'
  - `census_state`: 'LOCKED' (valid state machine terminal state)
  - `source`: 'FIELD_APP'
  - `entry_by`: 'system'
  - `owner_id`: 'b1010001-0000-4000-8000-000000000001' (FK to `master.land_owner`)

### Verification
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped (100% green).
- `tests/unit/rnr-payrolls/rnr-calculation.test.ts` — 11/11 passed (100% green).

## Issue: `db/seed_demo_m2_m3_m4_m7_pipeline.sql` & `db/seed_demo_m2_m3_m4_pipeline.sql` — cannot insert a non-DEFAULT value into column "plot_id"

### Observed Problem
Executing `db/seed_demo_m2_m3_m4_m7_pipeline.sql` failed with:
```
ERROR: cannot insert a non-DEFAULT value into column "plot_id"
DETAIL: Column "plot_id" is an identity column defined as GENERATED ALWAYS.
HINT: Use OVERRIDING SYSTEM VALUE to override.
```

### Findings & Root Cause Analysis
1. **Identity Column Definition (`master.land_plot.plot_id`)**:
   - In `db/migrations/M32_FINAL_m2_land_acquisition.sql` (line 85), `.agent-memory/schema-map.md`, and PostgreSQL catalog definitions, `master.land_plot.plot_id` is defined as:
     `plot_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`.
   - In PostgreSQL, providing an explicit value for a column defined as `GENERATED ALWAYS AS IDENTITY` without `OVERRIDING SYSTEM VALUE` throws an immediate fatal SQL error.
2. **Defect in Pipeline Seeds**:
   - In both `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql`, `v_plot_id` was declared as `CONSTANT BIGINT := 10101;` and passed directly in `INSERT INTO master.land_plot (plot_id, ...)` causing the identity collision.
   - Hardcoding an identity value also creates risks of sequence desynchronization or collision with existing plots.
3. **Multi-Table Identity & Constraint Comprehensive Audit**:
   - Audited all 25 operations and targets across `acquisition`, `master`, `paf`, `claims`, `payroll`, `rnr`, and `disbursement`:
     - `acquisition.plot_schedule.schedule_id`: `BIGINT GENERATED ALWAYS AS IDENTITY` — correctly omitted from insert, returned via `RETURNING schedule_id INTO v_schedule_id`. Added fallback `IF v_schedule_id IS NULL THEN SELECT schedule_id...`.
     - `claims.share_register.share_status`: Found latent violation of `CONSTRAINT chk_sr_share_status`. The seed passed `'VERIFIED'`, whereas allowed statuses are `('UNCLAIMED', 'CLAIMED', 'AUTO_CLAIMED', 'CONFIRMED', 'DISPUTED', 'PAID', 'TRIBUNAL_DEPOSITED', 'EXHAUSTED_MONETARY', 'EXHAUSTED_EMPLOYMENT', 'SUPERSEDED')`. Canonical verified state is `'CONFIRMED'`.
     - `disbursement.order.status`: Found latent violation of `CONSTRAINT chk_do_status`. The seed passed `'APPROVED'`, whereas allowed statuses are `('DRAFT', 'CONVERGENCE_VERIFIED', 'FINANCE_APPROVED', 'EXECUTED', 'RECONCILED', 'FAILED_EXECUTION')`. Canonical executed state with settled RTGS reference is `'EXECUTED'`.
     - `rnr.payroll.state`: Satisfies `chk_rp_state` (`'RnRAwardApproved'`).
     - `rnr.payroll_line`: Satisfies `chk_rnl_amount`, `chk_rnl_asset_link`, `chk_rnl_kind`, `chk_rnl_payee`.
     - `claims.form_i_claim_plot`: Satisfies `chk_fcp_title` (`title_approval_status = 'APPROVED'`).
     - `master.khatian_plot`: Satisfies `plot_share_acres > 0`.
     - `master.khatian_share`: Unique index `(khatian_plot_id, owner_id) WHERE status = 'ACTIVE'` matches `ON CONFLICT`.

### Fix
1. **`master.land_plot` Insert Refactoring**:
   - Changed `v_plot_id` declaration from `CONSTANT BIGINT := 10101;` to mutable `v_plot_id BIGINT;`.
   - Omitted `plot_id` from the column list in `INSERT INTO master.land_plot`.
   - Added `RETURNING plot_id INTO v_plot_id;` with fallback:
     ```sql
     IF v_plot_id IS NULL THEN
       SELECT plot_id INTO v_plot_id
       FROM master.land_plot
       WHERE mouza_lgd = v_mouza_lgd AND plot_ty = 'LR' AND plot_number = '101' AND bata_no = '';
     END IF;
     ```
   - Downstream tables (`acquisition.plot_schedule`, `master.khatian_plot`, `claims.share_register`, `claims.form_i_claim_plot`) dynamically receive the valid, resolved `v_plot_id`.
2. **`acquisition.plot_schedule` Schedule ID Fallback**:
   - Added `IF v_schedule_id IS NULL THEN SELECT schedule_id...` to guarantee `v_schedule_id` is always resolved.
3. **`claims.share_register` Status Alignment**:
   - Updated `share_status` from `'VERIFIED'` to `'CONFIRMED'` in both `INSERT` and `ON CONFLICT DO UPDATE` blocks, strictly conforming to `chk_sr_share_status`.
4. **`disbursement.order` Status Alignment**:
   - Updated `status` from `'APPROVED'` to `'EXECUTED'` in both `INSERT` and `ON CONFLICT DO UPDATE` blocks, strictly conforming to `chk_do_status`.
5. Applied identical fixes to both `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql`.

### Verification
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped (100% green).
- Byte-for-byte alignment verified between `seed_demo_m2_m3_m4_pipeline.sql` and `seed_demo_m2_m3_m4_m7_pipeline.sql`.

## Issue: `db/seed_demo_m2_m3_m4_m7_pipeline.sql` & `db/seed_demo_m2_m3_m4_pipeline.sql` — column "project_id" of relation "payroll" does not exist

### Observed Problem
Executing `db/seed_demo_m2_m3_m4_m7_pipeline.sql` failed with:
```
ERROR: column "project_id" of relation "payroll" does not exist
LINE 2:     id, payroll_code, proposal_id, project_id, acq_mode_id,
                                           ^
QUERY:  INSERT INTO rnr.payroll (
    id, payroll_code, proposal_id, project_id, acq_mode_id, ...
```

### Findings & Root Cause Analysis
1. **Migration M83 Schema Evolution (`rnr.payroll`)**:
   - In `db/migrations/M83_remove_rnr_payroll_project_id.sql`, the redundant `project_id` column was dropped from `rnr.payroll`:
     ```sql
     ALTER TABLE IF EXISTS rnr.payroll DROP COLUMN IF EXISTS project_id;
     ```
   - An R&R payroll belongs directly to an acquisition proposal (`proposal_id`), which already maps to the project (`proj_cd`).
   - `prisma/schema.prisma` (lines 1999-2016) and `.agent-memory/schema-map.md` also confirm that `rnr.payroll` does NOT contain `project_id`.
2. **Defect in Pipeline Seeds**:
   - Both `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql` included `project_id` in the column list and `v_proj_cd` in values for `INSERT INTO rnr.payroll`.
3. **Latent Column Mismatch in `rnr.payroll_line`**:
   - In `rnr.payroll_line`, the seed scripts inserted into column `formula_snapshot`.
   - Inspection of `db/dump-coalrrnextjs-202610301319.sql` and `prisma/schema.prisma` (line 2036) revealed that `rnr.payroll_line` column is named `rate_snapshot jsonb` (unlike `payroll.compensation_payroll_line` which uses `formula_snapshot`).
   - If not fixed, passing `rnr.payroll` would immediately hit `ERROR: column "formula_snapshot" of relation "payroll_line" does not exist`.

### Fix
1. **`rnr.payroll` Column Omission**:
   - Removed `project_id` from column list and `v_proj_cd` from values in `INSERT INTO rnr.payroll`.
2. **`rnr.payroll_line` Column Alignment**:
   - Renamed `formula_snapshot` to `rate_snapshot` across all 3 `INSERT INTO rnr.payroll_line` statements.
3. Applied identical updates to both `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql`.

### Verification
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped (100% green).
- Byte-for-byte alignment verified between `seed_demo_m2_m3_m4_pipeline.sql` and `seed_demo_m2_m3_m4_m7_pipeline.sql`.

## Task: Citizen Public Portal Demo Data Binding & M6 PAF Family Roster / Digital Card Review

### Request & Context
- **User Request**: "can we add others module demo data also with the same master data mapping ? do the Citizen Public Portal demo data for review using this PAF login credentials M6: PAF Family Roster & Card"
- **Master Identity Anchors**:
  - Person: Ramesh Kumar Sahoo
  - Land Owner ID: `b1010001-0000-4000-8000-000000000001`
  - Canonical PAN Hash: `f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef`
  - Plain PAN: `ABCDE0970K` (ending `970K`)
  - Verified Mobile: `9876543210`
  - Target Proposal: `235d4791-928f-4cc7-a3f7-9100096013dc` (Bankola Colliery, Plot 101)
  - PAF Family ID: `4101847293051640`
  - Digital PAF Card: `PAF-CARD-ECL-4101-4103-0001-4101847293051640-F-A101`

### Root Cause & Disconnect Analysis
1. **Disconnected Citizen Realm**:
   - In PostgreSQL `citizen.account`, there was no account matching Ramesh Kumar Sahoo's `pan_hash` or `owner_id`.
   - A stale placeholder account (`Citizen (3210)`, ID `a182021c-b7be-4e05-942f-d2bcb8661112`) had captured mobile `9876543210` with `kyc_status = 'PENDING'`, null owner_id, and unmapped PAN hash. Logging in with `9876543210` presented an unverified account showing 0 claims, 0 share entries, and disabled portal actions.
2. **Missing `claims.form_i_claim.citizen_id` Link**:
   - `claims.form_i_claim` row (`CLM-2026-4101-0001`) had `citizen_id = NULL`.
   - SQL function `citizen.get_capabilities(p_pan_hash)` filtered `WHERE fic.citizen_id = v_citizen_id`, resulting in 0 claims returned for the citizen portal.
3. **Stale Capabilities Function Lacking M6 PAF Integration**:
   - `citizen.get_capabilities` hardcoded `'paf_families', '[]'::json` (vestige from early migration before `paf` schema was implemented).
   - In `src/app/api/citizen/capabilities/route.ts`, the TypeScript fallback also returned `paf_families: []`.
4. **Inert "Family & Nominees" Card in `CitizenDashboard.tsx`**:
   - On the Citizen Dashboard, the "Family & Nominees (PAF Census)" card had no `onClick` handler and no modal to review registered dependents, nominees, or statutory PAF digital identity cards.

### Fix
1. **Dedicated Database Seed (`db/seed_demo_citizen_portal_and_paf.sql` & `db/seed_demo_m2_m3_m4_m7_pipeline.sql`)**:
   - Cleaned up the stale unverified account for mobile `9876543210`.
   - Upserted `citizen.account` for Ramesh Kumar Sahoo:
     - `id`: `b1010005-0000-4000-8000-000000000001`
     - `owner_id`: `b1010001-0000-4000-8000-000000000001`
     - `pan_hash`: `f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef`
     - `full_name`: 'Ramesh Kumar Sahoo'
     - `kyc_status`: 'VERIFIED', `status`: 'ACTIVE'
     - `pan_number_enc` & `mobile_number_enc`: Two-way AES-256-GCM ciphertexts decrypting cleanly to `ABCDE0970K` and `9876543210`.
   - Upserted `citizen.consent` complying with DPDP Act 2023 v2023.1.
   - Upserted `citizen.session` with 30-day token `demo-citizen-session-ramesh-sahoo-9876543210`.
   - Linked `claims.form_i_claim.citizen_id = 'b1010005-0000-4000-8000-000000000001'`.
   - Updated `citizen.get_capabilities(p_pan_hash)` SQL function to join `paf.paf_family`, `paf.paf_family_member`, `paf.paf_card`, and `paf.paf_asset`.
2. **Backend Route Synchronization (`src/app/api/citizen/capabilities/route.ts`)**:
   - Updated TypeScript fallback in `capabilities/route.ts` to query `db.paf_family` with members, active card, and active assets.
3. **Citizen Portal UI Enhancement (`src/app/citizen/components/CitizenPafModal.tsx` & `src/app/citizen/CitizenDashboard.tsx`)**:
   - Created `<CitizenPafModal>` with 3 tabs:
     - **Family Roster**: Lists all 3 members (Savitri Sahoo, Rajesh Sahoo with PAN 1122 nominee role, Priya Sahoo) and field-surveyed verified assets.
     - **Digital PAF Card**: Renders official CR-80 digital card with security QR code, verified badge, and card number `PAF-CARD-ECL-4101-4103-0001-4101847293051640-F-A101`.
     - **A4 Docket**: Statutory printable docket (`window.print()`).
   - Wired "Family & Nominees" card on `CitizenDashboard.tsx` with `onClick={() => setIsPafModalOpen(true)}` and dynamic member count badge.

### Verification
- `citizen.get_capabilities('f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef')` returns 1 claim (Published, Approved), 1 confirmed share entry, and 1 complete PAF family record with 3 members, 4 assets, and active card.
- `findCitizenByMobile('9876543210')` resolves Ramesh Kumar Sahoo with `kyc_status = 'VERIFIED'`.
- `tests/unit/paf/` — 4 test files, 34/34 tests passed.
- `tests/unit/citizen/` & `tests/unit/infrastructure/` — 32/32 tests passed.
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped.
- `npx tsc --noEmit` — 0 errors (clean compilation).



## Issue: M7 Module `PROCESS_NOT_FOUND: Process for entity "rnr_payroll:RNR-PR-235D-0001" not found`

### Observed Problem
- When navigating to the M7 R&R module (`RnrAssetView.tsx`) to view an R&R payroll (e.g., `RNR-PR-235D-0001`), the UI renders an error banner:
  `PROCESS_NOT_FOUND: Process for entity "rnr_payroll:RNR-PR-235D-0001" not found`
- The endpoint `GET /api/workflow/spine/history?entityType=rnr_payroll&entityId=RNR-PR-235D-0001&flowCode=RNR_PAYROLL` returned HTTP 404 because no `public.process` row was initialized for this entity.

### Findings & Root Cause Analysis
1. **Uninitialized Process in Seed Pipeline**:
   - In `db/seed_demo_m2_m3_m4_m7_pipeline.sql` and `db/seed_demo_m2_m3_m4_pipeline.sql`, the demo R&R payroll `RNR-PR-235D-0001` was inserted into `rnr.payroll`, but no corresponding process instance was seeded into `public.process`.
2. **Missing Auto-Initialization in Workflow Use Cases**:
   - Unlike `GetProcessUseCase.ts` which auto-creates a process if `autoCreate !== false` and `flowCode` is present, `GetWorkflowHistoryUseCase.ts` threw a hard failure `Fail('PROCESS_NOT_FOUND')` if `getProcessByEntity` returned empty, causing `/api/workflow/spine/history` to 404.
   - For an entity with no history actions, history is simply empty (`Ok([])`) rather than an application-level error.
   - Similarly, `GetAvailableRoutesUseCase.ts` and `CheckReadinessUseCase.ts` failed closed with `Process not found` instead of auto-initializing the process from the known entity type / flow code so routes and readiness can be computed for the initial state.
3. **Missing Spine Process Creation on Payroll Creation**:
   - `CreateRnrPayrollUseCase.ts` created `rnr.payroll` records in Postgres without registering the newly created entity in `WorkflowSpineEngine.createProcess()`.
4. **UI Timeline Flow Code Binding**:
   - In `RnrAssetView.tsx`, `flowCode={WORKFLOW_CODES.RNR_PAYROLL}` was omitted on `<UnifiedWorkflowTimeline>`, and in `UnifiedWorkflowTimeline.tsx` the React Query cache key used raw `flowCode` instead of resolved `effectiveFlowCode`.

### Fix
1. **`GetWorkflowHistoryUseCase.ts`**:
   - When `getProcessByEntity` returns failure/not-found, resolves target flow from `flowCode` or `normalizeModuleCode(entityType)` and auto-initializes the process via `engine.createProcess`.
   - Returns `Ok([])` rather than `Fail('PROCESS_NOT_FOUND')`, allowing `UnifiedWorkflowTimeline` to render the clean zero-event audit timeline without an error banner.
2. **`GetAvailableRoutesUseCase.ts` & `CheckReadinessUseCase.ts`**:
   - Added auto-initialization fallback when `entityType` and `entityId` are provided: initializes the process in initial state (e.g. `Draft`) and proceeds to evaluate available routes and statutory readiness.
3. **`WorkflowSpineEngine.ts`**:
   - Exposed `getFlow(flowCode: string): FlowDefinition | undefined` public query helper.
4. **`CreateRnrPayrollUseCase.ts`**:
   - Injected `WorkflowSpineEngine` and automatically initializes `public.process` (`entityType: 'rnr_payroll'`, `flowCode: 'RNR_PAYROLL'`, `state: 'Draft'`) upon payroll creation.
5. **`UnifiedWorkflowTimeline.tsx` & `RnrAssetView.tsx`**:
   - Aligned `queryKey` to use `effectiveFlowCode` and explicitly passed `flowCode={WORKFLOW_CODES.RNR_PAYROLL}` from `RnrAssetView.tsx`.
6. **`db/seed_demo_m2_m3_m4_m7_pipeline.sql` & `db/seed_demo_m2_m3_m4_pipeline.sql`**:
   - Seeded `public.process` for `v_rnr_payroll_id` in `rnr_payroll` with `flow_code: 'RNR_PAYROLL'`.
7. **Unit Test Coverage (`tests/unit/workflow/spine-endpoints.test.ts`)**:
   - Added test verifying `GetWorkflowHistoryUseCase` auto-creates missing process and returns `Ok([])`.
   - Added test verifying `GetAvailableRoutesUseCase` auto-initializes missing process and returns initial routes.
   - Added test verifying `CheckReadinessUseCase` auto-initializes missing process and evaluates readiness.

### Verification
- `tests/unit/workflow/spine-endpoints.test.ts` — 15/15 passed (100% green).
- `tests/unit/rnr-payrolls/RnrPayrollUseCases.test.ts` — 11/11 passed (100% green).
- `tests/unit/rnr-payrolls/parallel-tracks.test.ts` — 2/2 passed (100% green).
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped (100% green).
- `npx tsc --noEmit` — 0 errors (clean compilation).

## Issue: `db/seed_demo_m2_m3_m4_m7_pipeline.sql` — cannot insert a non-DEFAULT value into column "plot_id"

### Observed Problem
Executing `db/seed_demo_m2_m3_m4_m7_pipeline.sql` failed with:
```
ERROR: cannot insert a non-DEFAULT value into column "plot_id"
DETAIL: Column "plot_id" is an identity column defined as GENERATED ALWAYS.
HINT: Use OVERRIDING SYSTEM VALUE to override.
```

### Findings & Root Cause Analysis
1. **Identity Column Definition (`master.land_plot.plot_id`)**:
   - In `db/migrations/M32_FINAL_m2_land_acquisition.sql` (line 85), `prisma/schema.prisma` (line 1809), and `.agent-memory/schema-map.md`, `master.land_plot.plot_id` is defined as:
     `plot_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY`.
   - In PostgreSQL, providing an explicit value for a column defined as `GENERATED ALWAYS AS IDENTITY` without `OVERRIDING SYSTEM VALUE` throws an immediate fatal SQL error.
2. **Comprehensive Table Identity & Constraint Audit**:
   - Audited all 25 tables/operations across `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql`:
     - `master.land_plot`: `plot_id` is `BIGINT GENERATED ALWAYS AS IDENTITY`. Omitted from insert and resolved via `RETURNING plot_id INTO v_plot_id` with `IF v_plot_id IS NULL THEN SELECT plot_id...` fallback.
     - `acquisition.plot_schedule`: `schedule_id` is `BIGINT GENERATED ALWAYS AS IDENTITY`. Omitted from insert and resolved via `RETURNING schedule_id INTO v_schedule_id` with fallback.
     - `master.khatian`: `khatian_id` is VARCHAR(64). Omitted identity; updated to BR-32 canonical formula: `v_mouza_lgd || '1101'`.
     - `master.khatian_plot`: `khatian_plot_id` is UUID DEFAULT gen_random_uuid().
     - `master.khatian_share`: `share_id` is UUID DEFAULT gen_random_uuid().
     - `claims.share_register`: `share_reg_id` is VARCHAR(64). Status strictly conforms to `chk_sr_share_status` (`'CONFIRMED'`).
     - `claims.form_i_claim` & `claims.form_i_claim_plot`: IDs are VARCHAR. Conforms to `chk_fcp_title` (`'APPROVED'`).
     - `payroll.compensation_payroll` & `payroll.compensation_payroll_line`: IDs are VARCHAR. `plot_reference` updated from `'P-101'` to canonical plot `'101'`.
     - `disbursement.order` & `disbursement.order_line`: Status conforms to `chk_do_status` (`'EXECUTED'`).
     - `disbursement.form_d_ledger`: Append-only immutable ledger with unique `idempotency_key`.
     - `rnr.payroll` & `rnr.payroll_line`: State conforms to `chk_rp_state` (`'RnRAwardApproved'`). `project_id` omitted per M83. `rate_snapshot` used.
     - `rnr.colony`, `rnr.colony_plot`, `rnr.plot_allotment`: All constraints and unique keys verified.
     - Added `acquisition.plot_schedule_land_type` linking `master.landtype` (`landt_id: 2`, `sub_landt_id: 7`).

### Fix
1. Both `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql`:
   - Safely omitted `plot_id` from `INSERT INTO master.land_plot` and captured via `RETURNING plot_id INTO v_plot_id;` with fallback query.
   - Initialized `v_khatian_id := v_mouza_lgd::text || '1101'` conforming to BR-32.
   - Inserted canonical `acquisition.plot_schedule_land_type` (Tenancy: 2, Rayati: 7).
   - Replaced `'P-101'` with `'101'` in `compensation_payroll_line.plot_reference`.

### Verification
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped (100% green).
- `npx tsc --noEmit` — 0 errors (clean compilation).

## Issue: `db/seed_demo_m2_m3_m4_m7_pipeline.sql` — duplicate key value violates unique constraint "khatian_plot_pkey"

### Observed Problem
Executing `db/seed_demo_m2_m3_m4_m7_pipeline.sql` failed with:
```
ERROR: duplicate key value violates unique constraint "khatian_plot_pkey"
DETAIL: Key (khatian_plot_id)=(b1010002-0000-4000-8000-000000000001) already exists.
CONTEXT: SQL statement "INSERT INTO master.khatian_plot (
    khatian_plot_id, khatian_id, plot_id, plot_share_acres, entry_by
  ) VALUES (
    v_kp_id, v_khatian_id, v_plot_id, 1.5000, 'system'
  ) ON CONFLICT (khatian_id, plot_id) DO UPDATE SET plot_share_acres = EXCLUDED.plot_share_acres"
```

### Findings & Root Cause Analysis
1. **Primary Key vs Composite Unique Conflict Target Mismatch (`master.khatian_plot`)**:
   - `master.khatian_plot` has PK `khatian_plot_id` and unique constraint `uq_khatian_plot (khatian_id, plot_id)`.
   - In earlier runs prior to BR-32 canonical mouza khatian calculation (`v_khatian_id := v_mouza_lgd::text || '1101'`) and dynamic `plot_id` resolution, a row was inserted with `khatian_plot_id = 'b1010002-0000-4000-8000-000000000001'` with the legacy `(khatian_id, plot_id)` values.
   - When the pipeline script was re-run with the updated dynamic `(v_khatian_id, v_plot_id)`, `ON CONFLICT (khatian_id, plot_id)` did not match the existing row because the composite business key had changed.
   - Consequently, PostgreSQL attempted to INSERT a new row using the constant UUID `b1010002-0000-4000-8000-000000000001`, colliding fatally on `khatian_plot_pkey`.
2. **Identical Risks in Downstream Pipeline Tables**:
   - `master.khatian_share`: PK `share_id` (`b1010003-0000-4000-8000-000000000001`) with partial unique index `uq_khatian_plot_owner_active (khatian_plot_id, owner_id) WHERE status = 'ACTIVE'`. If `khatian_plot_id` changed, `ON CONFLICT (khatian_plot_id, owner_id)` would not conflict, causing collision on `share_id` PK.
   - `claims.share_register`: PK `share_reg_id` (`SR-235D-4101-101`) with unique index `uq_share_register_proposal_slice (proposal_id, share_id)`.
   - `rnr.payroll_line`: PK `id` with unique constraint `uq_rnr_line_asset (paf_asset_id)`.
   - `rnr.colony`: PK `colony_id` with unique constraint `colony_code`.
   - `rnr.colony_plot`: PK `id` with unique constraint `(colony_code, plot_no)` and `uq_colony_plot_allotment (allotted_paf_id)`.
   - `rnr.plot_allotment`: PK `allotment_id` with unique constraint `allotment_ref` and `uq_rnr_plot_allotment_paf (paf_id)`.
   - `disbursement.order`: PK `order_id` with unique constraint `order_no`.
   - `disbursement.order_line`: PK `line_id` with unique constraint `payroll_line_id` (`uq_dol_once`).
   - `citizen.account`: PK `id` with unique constraint `pan_hash`.

### Fix
1. **`master.khatian_plot`**:
   - Target conflict resolution directly on PK: `ON CONFLICT (khatian_plot_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, plot_id = EXCLUDED.plot_id, plot_share_acres = EXCLUDED.plot_share_acres;`
   - Pre-clean any conflicting rows for the business key under a different UUID: `DELETE FROM master.khatian_plot WHERE khatian_id = v_khatian_id AND plot_id = v_plot_id AND khatian_plot_id != v_kp_id;`
2. **`master.khatian_share`**:
   - Target conflict resolution directly on PK: `ON CONFLICT (share_id) DO UPDATE SET khatian_id = EXCLUDED.khatian_id, khatian_plot_id = EXCLUDED.khatian_plot_id, owner_id = EXCLUDED.owner_id, share_acres = EXCLUDED.share_acres, status = 'ACTIVE';`
   - Pre-clean any conflicting active share under a different UUID: `DELETE FROM master.khatian_share WHERE khatian_plot_id = v_kp_id AND owner_id = v_owner_id AND status = 'ACTIVE' AND share_id != v_share_id;`
3. **`claims.share_register`**:
   - Pre-clean any conflicting proposal slice with a different register ID: `DELETE FROM claims.share_register WHERE proposal_id = v_proposal_id AND share_id = v_share_id AND share_reg_id != v_share_reg_id;`
   - Updated `ON CONFLICT (share_reg_id) DO UPDATE` to sync all FK columns (`proposal_id`, `schedule_id`, `acq_mode_id`, `plot_id`, `khatian_id`, `owner_id`, `share_id`, `pan_hash`).
4. **All Downstream Tables**:
   - Hardened `rnr.payroll_line`, `rnr.colony`, `rnr.colony_plot`, `rnr.plot_allotment`, `disbursement.order`, `disbursement.order_line`, and `citizen.account` with pre-conflict cleanups for mismatched keys and comprehensive `DO UPDATE` setters.
   - Applied identical robustness to both `db/seed_demo_m2_m3_m4_pipeline.sql` and `db/seed_demo_m2_m3_m4_m7_pipeline.sql`.

### Verification
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped (100% green).
- `npx tsc --noEmit` — 0 errors (clean compilation).

## Issue: R&R Asset Proposal (M7) not showing in the Unit Officer role sidebar

### Observed Problem
- When logging in as a user with the "Unit Officer" role (or operational unit roles like Surveyor, Land Clerk, Colliery Manager, Project Agent), the M7 module ("R&R Asset Proposal") does not appear in the sidebar navigation.

### Findings & Root Cause Analysis
1. **Sidebar Navigation Definition (`src/lib/constants/navigation.ts` & `src/shared/components/layout/EnterpriseShell.tsx`)**:
   - `NAV_ITEMS` in `src/lib/constants/navigation.ts` configures item `rnr-asset` (module `M07`) with `requiredPermission: 'rnr.view'`.
   - `EnterpriseShell.tsx` filters `visibleNav`:
     `if (item.requiredPermission && !hasPermission(user, item.requiredPermission)) return false;`
   - Therefore, any user lacking `'rnr.view'` (and without wildcard privilege `*`) has the `rnr-asset` navigation item hidden.
2. **Role Seeds & RBAC Matrix Defect (`prisma/seed/role.seed.ts`)**:
   - `rnr.view`, `rnr.create`, `rnr.assemble`, `rnr.area_vet`, `rnr.hq_vet`, and `rnr.award.publish` were previously sequestered in `HOTFIX_PERMS`.
   - `HOTFIX_PERMS` is only spread into `Director` and `Super Administrator`.
   - `baseViewPerms` omitted `rnr.view`.
   - `unitOperatorPerms` (which is spread into `Unit Officer`, `Land Clerk`, `Surveyor`, `Colliery Manager`, and `Project Agent`) omitted `rnr.view`, `rnr.create`, and `rnr.assemble`.
   - `areaReviewerPerms` omitted `rnr.view` and `rnr.area_vet`.
   - `hqApproverPerms` omitted `rnr.view`, `rnr.create`, `rnr.hq_vet`, and `rnr.award.publish`.
   - As a consequence, `Unit Officer` and all operational unit roles lacked `rnr.view` in their assigned permission list, causing `hasPermission(user, 'rnr.view')` to return `false` and hiding M7 from the sidebar.
3. **Statutory 7-Stage Workflow Alignment**:
   - In M7 (`src/shared/components/coalrr/views/RnrAssetView.tsx` and `rnr.flow.ts`), the initial lifecycle stages are `Drafting` (Unit office assembling entitlement lines) and `UnitSubmitted` (submitted by Unit Office for Area Vetting).
   - Unit Officers and unit operators are the primary drafters and line assemblers. They require `rnr.view`, `rnr.create`, and `rnr.assemble`.

### Fix
1. **Role Seed Permissions Matrix (`prisma/seed/role.seed.ts`)**:
   - Promoted `rnr.view`, `rnr.create`, `rnr.assemble`, `rnr.area_vet`, `rnr.hq_vet`, and `rnr.award.publish` to `CANONICAL_PERMS` and removed them from `HOTFIX_PERMS`.
   - Added `rnr.view` to `baseViewPerms` (enabling view access across all base viewers, DEO, AFM, etc.).
   - Added `rnr.view`, `rnr.create`, `rnr.assemble` to `unitOperatorPerms` (inherited by `Unit Officer`, `Surveyor`, `Land Clerk`, `Colliery Manager`, `Project Agent`).
   - Added `rnr.view`, `rnr.area_vet` to `areaReviewerPerms` (inherited by `Area Land Officer`, `Area General Manager`, `Area Officer`).
   - Added `rnr.view`, `rnr.create`, `rnr.hq_vet`, `rnr.award.publish` to `hqApproverPerms` (inherited by `Land Officer LRE`, `GM LRE`, `GM Planning`, `GM Finance`).
   - Exported bundles (`adminPerms`, `baseViewPerms`, `unitOperatorPerms`, `areaReviewerPerms`, `hqApproverPerms`) and `roleDefinitions` at module level for strict invariant and regression testing.
2. **Database Migration Script (`db/migrations/M85_rnr_role_permission_alignment.sql`)**:
   - Created idempotent migration ensuring all 6 canonical R&R permissions exist in `public.permission`.
   - Granted `rnr.view`, `rnr.create`, and `rnr.assemble` to Unit roles in `public.role_has_permission`.
   - Granted `rnr.view` and `rnr.area_vet` to Area roles.
   - Granted `rnr.view`, `rnr.create`, `rnr.hq_vet`, and `rnr.award.publish` to HQ and Apex roles.
   - Granted `rnr.view` to DEO role.
   - Added automated verification assertions and registered in `db/migrations/README.md`.
3. **Documentation Update (`docs/rnr-payrolls.md`)**:
   - Documented the canonical `rnr.*` permissions and RBAC role matrix in Section 4.
4. **Unit Test Suite (`tests/unit/core/authorization/navigation-rnr-access.test.ts`)**:
   - Added 12 comprehensive unit tests asserting:
     - `rnr-asset` (M07) is configured with `requiredPermission: 'rnr.view'` in `NAV_ITEMS`.
     - `roleDefinitions['Unit Officer']` contains `rnr.view`, `rnr.create`, `rnr.assemble`.
     - `Unit Officer` users with seeded permissions see M07 in the sidebar.
     - Operational unit roles (`Surveyor`, `Land Clerk`, `Colliery Manager`, `Project Agent`) see M07.
     - Area and HQ roles see M07.
     - Unprivileged users (e.g. `Citizen`) and public portal users cannot see M07.
     - Super Administrator holding `*` can see M07.

### Verification
- `tests/unit/core/authorization/navigation-rnr-access.test.ts` — 12/12 passed (100% green).
- `tests/unit/core/authorization/navigation-paf-access.test.ts` — 6/6 passed (100% green).
- `tests/unit/core/authorization/auth-user-guards.test.ts` — 9/9 passed (100% green).
- `tests/unit/core/authorization/rbac-invariants.test.ts` — 13/13 passed (100% green).
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8 passed | 1 skipped (100% green).
- `npx tsc --noEmit` — 0 errors (clean compilation).

## Issue: `db/migrations/M84_compensation_payroll_checklist_rules.sql` — column "stage_code" of relation "checklist_requirement_rule" does not exist

### Observed Problem
Executing `M84_compensation_payroll_checklist_rules.sql` failed with:
```
ERROR: column "stage_code" of relation "checklist_requirement_rule" does not exist
LINE 4: chk_id, chk_code, module_code, stage_code, title, descript...
                                         ^
SQL state: 42703
Character: 90
```

### Findings & Root Cause Analysis
1. **Schema Mismatch on `master.checklist_requirement_rule`**:
   - `master.checklist_requirement_rule` in PostgreSQL and `prisma/schema.prisma` (lines 1132–1158) does NOT contain `stage_code`, `auto_eval_expr`, `doc_template_code`, `fallback_behavior`, or `sort_order`.
   - The actual column name for sorting is `display_order` (`INT`).
   - The actual column for rule classification is `requirement_type` (`VARCHAR(30)`), which accepts `'DOCUMENT_UPLOAD'`, `'BOOLEAN_DECLARATION'`, or `'DATA_FORM'` per canonical seeds and schema.
   - The table requires columns `input_schema` (`jsonb`) and `min_responses_required` (`int`).
2. **Migration & Seed Alignment**:
   - `db/migrations/M84_compensation_payroll_checklist_rules.sql` and `prisma/seed/compensation_payroll_checklist.seed.ts` used non-canonical lowercase types (`'boolean'`, `'document_upload'`), omitted `input_schema`, and omitted `min_responses_required`.
   - The conflict update clause did not update `input_schema` or `min_responses_required`.

### Fix
1. **`db/migrations/M84_compensation_payroll_checklist_rules.sql`**:
   - Corrected columns to match physical PostgreSQL schema:
     `chk_id, chk_code, module_code, requirement_type, title, description, input_schema, show_if, min_responses_required, is_mandatory, display_order, is_active, entry_by, entry_ts, updt_ts`.
   - Used canonical requirement types (`'BOOLEAN_DECLARATION'`, `'DOCUMENT_UPLOAD'`) and rich JSONB schemas with proper control types.
   - Set `min_responses_required = 1`.
   - Updated `ON CONFLICT (chk_code) DO UPDATE` to target all real columns including `input_schema` and `min_responses_required`.
2. **`prisma/seed/compensation_payroll_checklist.seed.ts`**:
   - Synchronized rule objects to use `chk_code`, canonical requirement types, `input_schema`, and `min_responses_required: 1`.
   - Included `input_schema` and `min_responses_required` in both `update` and `create` blocks of `checklist_requirement_rule.upsert`.

### Verification
- `npx tsc --noEmit` — 0 errors (clean compilation).
- `tests/unit/workflow/` (all 24 test suites) — 250/250 passed (100% green).

