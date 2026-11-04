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



