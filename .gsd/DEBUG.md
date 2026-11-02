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

## Deep-Dive Follow-Up & Final Remediation: Multi-Scope Fidelity (BR-23)
1. **Multi-Scope Truncation in Session Layer**:
   - `src/lib/auth.ts` (`getCurrentUser` and `createSession`) previously invoked `userOrgScopeRepositoryExport.getActiveScopeByUserId(userId)`, which queried `db.user_org_scope.findFirst(...)`.
   - Even though `UserScopeService.buildEffectiveScope()` was updated to aggregate multiple active scopes, passing a single-element array `[activeScope]` dropped all secondary colliery/area assignments of the active user.
   - Resolution: Added `getActiveScopesByUserId(userId: string): Promise<user_org_scope[]>` to `IUserOrgScopeRepository` and `PrismaUserOrgScopeRepository` using `findMany({ where: { user_id, effective_to: null } })`, and updated `src/lib/auth.ts` to pass the complete active scopes array.
2. **Business Rule Registration (BR-23)**:
   - Added formal entry for `BR-23: Statutory Organization Scope Isolation Gate` into `.agent-memory/business-rules.md` (DEC-3, DEC-4 compliant).
3. **Verification**:
   - `tests/unit/core/checklist/ChecklistAuditAndIntegrity.test.ts` — 13/13 passing
   - `tests/unit/actions/checklist.actions.test.ts` — 6/6 passing
   - `tests/unit/application/OrgQueryService.test.ts` — 4/4 passing
   - `tests/unit/memory/schema-memory-fresh.test.ts` — 8/8 passing
   - `npx tsc --noEmit` — 0 errors


# Debugger Log: DP Proposal Adjacent Colliery Display & Form-VII Auto-Population

## Issue
1. Newly created Direct Purchase (DP) proposal displays "Isolated Colliery (None Applicable)" on the Section Status Card even though adjacent collieries are selectable.
2. After selecting an adjacent colliery via "Update Adjacent Mines", the Section Status Card still showed the stale "Isolated Colliery" message until hard refresh.
3. Form-VII document generation (`FORM_VII`) and the workspace document fields did not auto-populate the selected Adjacent Colliery Name and Adjacent Area Name.

## Root Cause
1. **Empty `cross_colliery_cds` on Proposal Creation**:
   - `master.mine` defines contiguous mine boundaries in `adjacent_mine_ids: string[]`. However, `CreateProposalUseCase` and `CreateProposalDialog` never populated adjacent mines during creation, causing `acq_proposal.cross_colliery_cds` to default to `[]`.
2. **False "Isolated Colliery" Resolution**:
   - In `SectionRegistry.ts` (lines 252-254 & 266-267):
     `if (entity.proposal_id || entity.mine_cd ...) return Array.isArray(entity.cross_colliery_cds)`
     evaluated to `true` for all proposals (since the Postgres JSON column defaults to `[]`).
     Because `cds.length === 0`, line 267 returned `'Isolated Colliery (None Applicable)'`, falsely declaring every newly created proposal as an "Isolated Colliery".
3. **Stale Query Cache in Section Status Card**:
   - `UpdateAdjacentMinesDialog.tsx` invalidated `['workflow-snapshot']`, `['proposal-detail']`, and `['proposal']`, but omitted `['proposal-section-status']`. TanStack Query continued serving the cached status card with the old value.
4. **FormVIIResolver Ignored `cross_colliery_cds`**:
   - `FormVIIResolver.ts` only looked for `formData.AdjacentCollieryName` from the workspace input or `context.adjacentCollieryName`. It completely ignored `proposal.cross_colliery_cds` persisted on `acq_proposal`.
5. **Empty Initial Workspace Form Data**:
   - `src/app/api/document-engine/workspace/route.ts` returned empty `instance.form_data` when first opened, leaving the Form-VII form input blank and generated docx showing `'[Adjacent Colliery Name]'`.
6. **DI Circular Dependency**:
   - Top-level imports of `storageProvider` from `@/infrastructure/di/modules/file.di` in `FormIResolver.ts` and `FormAResolver.ts`, and `uploadFileUseCase`/`deleteFileUseCase` in `GenerateDocumentUseCase.ts`, caused circular initialization of `ResolverRegistry` during module loading.

## Fix
1. **Auto-Inherit Adjacent Mines on Proposal Creation**:
   - Updated `CreateProposalUseCase.ts` and `PrismaAcqProposalRepository.ts` to inspect `master.mine.adjacent_mine_ids` for `targetCollieryCode` when creating a proposal, populating `cross_colliery_cds` when present.
2. **Section Status Cache Invalidation**:
   - Updated `UpdateAdjacentMinesDialog.tsx` to invalidate `['proposal-section-status', schedule.id]` and `['proposal-section-status']` on successful mutation.
3. **FormVIIResolver Auto-Population**:
   - Enhanced `FormVIIResolver.ts` to fallback to `proposal.cross_colliery_cds`, query mine names and area names via `IDocumentQueryService` (`getMineMaster` and `getAreaMaster`), properly parse composite names (`"Mine (Area)"`), and infer `AdjacentAreaName` whenever `AdjacentCollieryName` is chosen.
4. **Workspace Form Data Pre-Population**:
   - Updated `src/app/api/document-engine/workspace/route.ts` to pre-populate `instance.form_data` with resolved `AdjacentCollieryName` and `AdjacentAreaName`.
5. **Circular Dependency Elimination**:
   - Replaced top-level DI imports in `FormIResolver.ts`, `FormAResolver.ts`, and `GenerateDocumentUseCase.ts` with lazy dynamic imports.

## Verification
- `tests/unit/documents/FormVIIAdjacentColliery.test.ts` — 4/4 passing (100% green)
- `tests/unit/documents/audit.test.ts` — 3/3 passing
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8/8 passing
- `npx tsc --noEmit` — 0 errors

# Debugger Log: Proposal Forwarding Diagnostic (Proposal 9db04091-4a0a-4b04-8685-84f9d0357c20)

## Issues Reported
1. "Unsatisfied mandatory checklist items: 2 item(s) pending approval (Form-XVI — Five-Point Certificate, Form-VII — Cross-Colliery Reconciliation)"
2. "Designated Desk Recipient (Optional) (blank)"

## Root Cause & Diagnosis
1. **Unsatisfied Mandatory Checklist Items (`Form-XVI` and `Form-VII`)**:
   - Proposal `9db04091-4a0a-4b04-8685-84f9d0357c20` is a Direct Purchase proposal (`acq_mode_id = 6`, `workflow_code = 'LAND_SCHEDULE_DP'`) in workflow state `'Drafting'` (`overall_status = 'Drafting'`).
   - The forward transition from `'Drafting'` to `'UnitSubmitted'` is guarded by `checklistComplete` (`landAcquisitionDPFlow`).
   - `ChecklistVerificationService` evaluates mandatory rules for the current statutory stage (`INIT`).
   - `FORM_XVI` has `requirement_type = 'generated_document'`, `template_code = 'FORM_XVI'`, and is mandatory for modes [1, 2, 6].
   - `FORM_VII` has `requirement_type = 'generated_document'`, `template_code = 'FORM_VII'`, and is mandatory because `cross_colliery_cds` is populated with `["4113"]` (`is_cross_colliery = true`), cloning a virtual requirement for adjacent mine `4113`.
   - In `GeneratedDocumentChecklistAdapter`, a `generated_document` item is satisfied only when its document instance is generated (docx + pdf) and all required stage signatures are applied.
   - For this proposal, 0 submissions / document instances exist for `FORM_XVI` and `FORM_VII` (all other 17 items are SUBMITTED). The guard literally reports: `${res.unsatisfiedCount} item(s) pending approval` whenever any mandatory item is unsatisfied.
   - User 5 (Unit Surveyor) can generate both documents and sign as Surveyor, but Form-XVI additionally requires signatures from Colliery Manager and Project Agent, while Form-VII requires the Purchasing Land Clerk signature.

2. **Blank Designated Desk Recipient**:
   - Route preview evaluates the forward transition from `'Drafting'` to `'UnitSubmitted'`.
   - In `landAcquisitionDPFlow.states['UnitSubmitted']`, `assignedRole = 'UnitOffice'`.
   - `TransitionRouter` scopes the desk to `{ level: 'UNIT', areaCd: '4101', mineCd: '4103' }` and calls `usersForDesk('UnitOffice', scope)`.
   - `usersForDesk` normalizes `'UnitOffice'` to match role `'Unit Officer'`.
   - In the database, NO user holds the role `'Unit Officer'` (unit management users hold `'Colliery Manager'` or `'Project Agent'`).
   - Furthermore, no Colliery Manager or Project Agent has an active `user_org_scopes` row for `mine_cd = '4103'` and `area_cd = '4101'`.
   - Consequently, `TransitionRouter` marks the desk as `vacant: true` with `assignees = []`, and the UI dropdown only offers `-- Automatic Desk Assignment (Unpinned) --`. (Selecting a designated desk recipient is optional, but no individual recipient can be pinned without matching users).


# Debugger Log: Document Workspace API Freeze & Generation Status Synchronization

## Issue
1. When Document Workspace is open, submitting additional form details and clicking the "Sign" button causes the application API to stop responding. After closing the workspace modal, the APIs immediately respond.
2. The document generate status in the checklist/workspace does not update.

## Root Cause
1. **Redundant Synchronous Generation Cascade & Browser Connection Starvation**:
   - `PrepareFileDownloadUseCase.ts` only checked `docInstance?.generated_pdf_id || docInstance?.generated_pdf_path` for `pdfTarget`. Because `GenerateDocumentUseCase.ts` stores the generated PDF in `docInstance.pdf_file_id`, `pdfTarget` evaluated to `undefined` on every single preview request.
   - Consequently, both the `FilePreview.tsx` status probe (`HEAD` request) and the document preview `iframe` fell back to `PdfService.convertToPdf(buffer)`, spawning LibreOffice (`soffice.exe`) conversion processes.
   - `LibreOfficeConversionAdapter` enforces a concurrency limiter of `Semaphore(2)`.
   - When the user clicked "Save & Update Document" (additional form details), `DynamicForm` triggered `handleGenerate()`, dispatching a generation job.
   - When the user clicked "Sign", `SignDocumentUseCase.ts` dispatched a generation job synchronously in development, and then `handleSignDocument` immediately triggered a redundant second call to `handleGenerate()`.
   - All these concurrent conversions queued against the 2-slot semaphore. In HTTP/1.1 localhost development, browser connection limits (max 6 TCP connections per host) became completely exhausted by long-running preview and generation requests. Any subsequent application API call hung in pending state.
   - Closing the workspace modal unmounted the dialog and destroyed the preview `iframe`, aborting the pending HTTP request and immediately unblocking the browser's connection pool, making the queued APIs finally respond.

2. **Document Generate Status Mismatch & Checklist Invalidation Failure**:
   - `GeneratedDocumentChecklistAdapter.ts` defined `isPdfCompleted` as `Boolean(instance && instance.pdf_file_id && instance.pdf_status === 'COMPLETED')`. However, `GenerateDocumentUseCase.ts` updates `pdf_status` to `'READY'`, never `'COMPLETED'`. Thus, `isPdfCompleted` and `isDocGenerated` were always `false`.
   - SHA-256 Tamper Fingerprint Mismatch: `GenerateDocumentUseCase.ts` computed `pdf_fingerprint` and watermarking using `instance.status`. During generation, `instance.status` was `'GENERATING'`. Later, `generateDocumentJob.ts` updated `instance.status` to `'COMPLETED'` in the database. When `GeneratedDocumentChecklistAdapter.ts` verified `storedFingerprint === expectedFingerprint`, the check failed (`'GENERATING' !== 'COMPLETED'`), forcibly resetting `docStatus` to `'DRAFT'` and `genStep.status` to `'PENDING'` ("Document Verification (Fingerprint Mismatch)").
   - Missing Cache Invalidation: `DocumentWorkspaceModal.tsx` did not invalidate TanStack Query cache on form save, generation, or signing; `GenericChecklistWorkspace` only refetched upon closing (`if (!open) refetch()`).
   - Missing SSE Matcher: `generateDocumentJob.ts` emitted `DOCUMENT_GENERATED` with `applicationId` instead of `entity_id` and `checkable_id`, causing the realtime SSE stream route (`/api/workflow/realtime/stream`) filter to discard the event.

## Fix
1. **Pre-Baked PDF Reuse in `PrepareFileDownloadUseCase.ts`**:
   - Updated `pdfTarget` and `isPreBakedInstancePdf` to inspect `docInstance.pdf_file_id`. When the pre-baked PDF exists, it is served directly from storage, completely bypassing `PdfService.convertToPdf` and the LibreOffice semaphore.
2. **Lightweight HEAD Route in `/api/files/[fileId]/download/route.ts`**:
   - Exported an explicit `HEAD` handler that reads metadata without executing the heavy GET download/conversion pipeline.
3. **Cryptographic Fingerprint & Status Synchronization in `GenerateDocumentUseCase.ts`**:
   - Computed `targetDocStatus` (`'COMPLETED'` when signed or no signatures required; `'DRAFT'` otherwise) and used it consistently across fingerprint computation, watermark QR baking, and repository persistence.
   - Saved `resolver_fields_json` alongside `final_fields_json` to guarantee canonical resolver payload hash equality.
4. **Adapter Status & Fingerprint Alignment in `GeneratedDocumentChecklistAdapter.ts`**:
   - Updated `isPdfCompleted` to accept both `'READY'` and `'COMPLETED'`.
   - Updated `resolverPayloadHash` to conditionally include fields/tables matching canonical empty representations.
5. **Workflow Return Invalidation Alignment in `WorkflowReturnInvalidationService.ts`**:
   - Updated `isDocEligible` to check `doc.pdf_status === 'READY' || doc.pdf_status === 'COMPLETED'`.
6. **Eliminated Redundant Generation Cascade & Added Cache Invalidation in `DocumentWorkspaceModal.tsx`**:
   - Added TanStack Query `invalidateParentCaches()` on form save, document generation, signing, polling completion, and modal close.
   - Updated `SignDocumentUseCase.ts` and `POST /api/document-engine/generate` to return refreshed `fileId` and `pdfFileId`.
   - Updated `handleSignDocument` to refresh preview directly from the sign response without making a redundant second `handleGenerate()` request.
   - Enhanced `pollWorkspace` to poll recursively while status is `'QUEUED'` or `'GENERATING'`.
7. **Realtime Event Alignment in `generateDocumentJob.ts` and `GenericChecklistWorkspace.tsx`**:
   - Added `entity_id` and `checkable_id` to `DOCUMENT_GENERATED` outbox payload.
   - Added `DOCUMENT_GENERATED` and `DOCUMENT_PDF_READY` event listeners in `GenericChecklistWorkspace.tsx`.

## Verification
- `tests/unit/documents/DocumentWorkspaceGenerationFix.test.ts` — 2/2 passing
- `tests/unit/core/checklist/GeneratedDocumentChecklistAdapter.test.ts` — 6/6 passing
- `tests/unit/document-engine/signature-integrity-gate.test.ts` — 7/7 passing
- `tests/unit/core/checklist/DocumentChecklistLifecycleSync.test.ts` — 8/8 passing
- `tests/unit/documents/FormVIIAdjacentColliery.test.ts` — 4/4 passing
- `tests/unit/documents/file-download-route.test.ts` — 18/18 passing
- `tests/unit/modules/document-engine/SaveDocumentFormUseCase.test.ts` — 7/7 passing
- `tests/unit/memory/schema-memory-fresh.test.ts` — 8/8 passing
- `npx tsc --noEmit` — 0 errors (clean compilation)
