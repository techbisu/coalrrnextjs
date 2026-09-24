# Step 1 Walkthrough: The 7-String Permission Diff Resolution

## Overview
In accordance with RBAC Security requirements and the schema sync audit gap analysis (F5 gap in `docs/schema-sync-audit.md` and `docs/authorization-matrix-a1.md`), Step 1 resolves the 7 enforced-but-unseeded permission strings across the codebase:
1. `claim.approve`
2. `compensation.view`
3. `compensation.edit`
4. `compensation.approve`
5. `land_schedule.view`
6. `land_schedule.edit`
7. `document.download_docx`

---

## 1. Role Seed Updates (`prisma/seed/role.seed.ts`)
- **Added to `HOTFIX_PERMS` & `SEEDED_PERMISSIONS`**:
  All 7 permissions were added to `HOTFIX_PERMS`, which automatically propagates into `SEEDED_PERMISSIONS` and to apex governance roles (`Director` and `Super Administrator`).
- **Assigned to Operational Role Bundles**:
  - `land_schedule.view`, `land_schedule.edit`: assigned to `unitOperatorPerms`, `areaReviewerPerms`, `hqApproverPerms`, and `Director`.
  - `compensation.view`, `compensation.edit`: assigned to `unitOperatorPerms`, `areaReviewerPerms`, `hqApproverPerms`, and `Director`.
  - `compensation.approve`: assigned to `areaReviewerPerms`, `hqApproverPerms`, `GM Finance`, and `Director`.
  - `claim.approve`: assigned to `areaReviewerPerms`, `hqApproverPerms`, `GM LRE`, and `Director`.
  - `document.download_docx`: assigned to `unitOperatorPerms`, `areaReviewerPerms`, `hqApproverPerms`, `adminPerms`, and `Director`.

---

## 2. Authorization Test & Scanner Hardening (`tests/unit/core/authorization/permission-diff.test.ts`)
- **Hardened Scanner**:
  Expanded the scanner filter beyond `authorizeApi` / `authorizeModuleApi` to include `PermissionResolver.ts` and direct checks such as `document.download_docx` and `hasPermission`.
- **Filtered False Positives**:
  Excluded non-canonical / fallback action strings in `PermissionResolver.ts` (`proposal.review`, `employment.edit`) and UI guards (`document.generate`).
- **Strict Invariants Enforced**:
  - Confirmed all 7 permissions are present in `SEEDED_PERMISSIONS` and defined permissions.
  - Confirmed all 7 permissions are detected in application code by the scanner.
  - Asserted `enforced_but_undefined.length === 0` (zero missing permissions).

---

## 3. Idempotent PostgreSQL DML Script
The following idempotent SQL script was validated against PostgreSQL:

```sql
-- 1. Insert 7 missing permissions into public.permission (idempotent)
INSERT INTO public.permission (permission_id, name, guard_name, entry_ts, updt_ts)
VALUES
  (gen_random_uuid(), 'claim.approve', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'compensation.view', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'compensation.edit', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'compensation.approve', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'land_schedule.view', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'land_schedule.edit', 'web', NOW(), NOW()),
  (gen_random_uuid(), 'document.download_docx', 'web', NOW(), NOW())
ON CONFLICT (name, guard_name) DO NOTHING;

-- 2. Associate permissions with roles via role_has_permission (idempotent)
INSERT INTO public.role_has_permission (role_id, permission_id, entry_ts, updt_ts)
SELECT r.role_id, p.permission_id, NOW(), NOW()
FROM (
  VALUES
    -- land_schedule.view, land_schedule.edit
    ('Land Clerk', 'land_schedule.view'),
    ('Land Clerk', 'land_schedule.edit'),
    ('Surveyor', 'land_schedule.view'),
    ('Surveyor', 'land_schedule.edit'),
    ('Colliery Manager', 'land_schedule.view'),
    ('Colliery Manager', 'land_schedule.edit'),
    ('Project Agent', 'land_schedule.view'),
    ('Project Agent', 'land_schedule.edit'),
    ('Unit Officer', 'land_schedule.view'),
    ('Unit Officer', 'land_schedule.edit'),
    ('Area Land Officer', 'land_schedule.view'),
    ('Area Land Officer', 'land_schedule.edit'),
    ('Area General Manager', 'land_schedule.view'),
    ('Area General Manager', 'land_schedule.edit'),
    ('Area Officer', 'land_schedule.view'),
    ('Area Officer', 'land_schedule.edit'),
    ('Land Officer LRE', 'land_schedule.view'),
    ('Land Officer LRE', 'land_schedule.edit'),
    ('GM LRE', 'land_schedule.view'),
    ('GM LRE', 'land_schedule.edit'),
    ('GM Planning', 'land_schedule.view'),
    ('GM Planning', 'land_schedule.edit'),
    ('Director', 'land_schedule.view'),
    ('Director', 'land_schedule.edit'),
    ('Super Administrator', 'land_schedule.view'),
    ('Super Administrator', 'land_schedule.edit'),

    -- compensation.view, compensation.edit
    ('Land Clerk', 'compensation.view'),
    ('Land Clerk', 'compensation.edit'),
    ('Surveyor', 'compensation.view'),
    ('Surveyor', 'compensation.edit'),
    ('Colliery Manager', 'compensation.view'),
    ('Colliery Manager', 'compensation.edit'),
    ('Project Agent', 'compensation.view'),
    ('Project Agent', 'compensation.edit'),
    ('Unit Officer', 'compensation.view'),
    ('Unit Officer', 'compensation.edit'),
    ('Area Land Officer', 'compensation.view'),
    ('Area Land Officer', 'compensation.edit'),
    ('Area General Manager', 'compensation.view'),
    ('Area General Manager', 'compensation.edit'),
    ('Area Officer', 'compensation.view'),
    ('Area Officer', 'compensation.edit'),
    ('Land Officer LRE', 'compensation.view'),
    ('Land Officer LRE', 'compensation.edit'),
    ('GM LRE', 'compensation.view'),
    ('GM LRE', 'compensation.edit'),
    ('GM Planning', 'compensation.view'),
    ('GM Planning', 'compensation.edit'),
    ('Director', 'compensation.view'),
    ('Director', 'compensation.edit'),
    ('Super Administrator', 'compensation.view'),
    ('Super Administrator', 'compensation.edit'),

    -- compensation.approve
    ('Area Land Officer', 'compensation.approve'),
    ('Area General Manager', 'compensation.approve'),
    ('Area Officer', 'compensation.approve'),
    ('Land Officer LRE', 'compensation.approve'),
    ('GM LRE', 'compensation.approve'),
    ('GM Planning', 'compensation.approve'),
    ('GM Finance', 'compensation.approve'),
    ('Director', 'compensation.approve'),
    ('Super Administrator', 'compensation.approve'),

    -- claim.approve
    ('Area Land Officer', 'claim.approve'),
    ('Area General Manager', 'claim.approve'),
    ('Area Officer', 'claim.approve'),
    ('Land Officer LRE', 'claim.approve'),
    ('GM LRE', 'claim.approve'),
    ('GM Planning', 'claim.approve'),
    ('Director', 'claim.approve'),
    ('Super Administrator', 'claim.approve'),

    -- document.download_docx
    ('Land Clerk', 'document.download_docx'),
    ('Surveyor', 'document.download_docx'),
    ('Colliery Manager', 'document.download_docx'),
    ('Project Agent', 'document.download_docx'),
    ('Unit Officer', 'document.download_docx'),
    ('Area Land Officer', 'document.download_docx'),
    ('Area General Manager', 'document.download_docx'),
    ('Area Officer', 'document.download_docx'),
    ('Land Officer LRE', 'document.download_docx'),
    ('GM LRE', 'document.download_docx'),
    ('GM Planning', 'document.download_docx'),
    ('Director', 'document.download_docx'),
    ('Super Administrator', 'document.download_docx')
) AS mapping(role_name, permission_name)
JOIN public.role r ON r.name = mapping.role_name
JOIN public.permission p ON p.name = mapping.permission_name
ON CONFLICT (role_id, permission_id) DO NOTHING;
```

---

## 4. Verification & Status
- `npm run type-check` (`tsc --noEmit`): **PASSED** (0 errors).
- `npx vitest run tests/unit/core/authorization/permission-diff.test.ts`: **PASSED** (2/2 tests passed, 0 failures).
- `npx vitest run tests/unit/core/authorization`: **PASSED** (15/15 tests passed across all authorization test suites).
- **Translations Status**: Skipped. The 7 permissions are backend RBAC authority keys (`guard_name = 'web'`) evaluated by authorization gates and API guards, not UI menu labels or status badges, so no new keys were required in `prisma/seed/translations.seed.ts`.

---

# Step 2 Walkthrough: Formal Form-Generation Audit

## 1. Audit Overview
In accordance with Step 2 of the PRD Close-Out Order, an exhaustive audit was performed across:
- `prisma/seed/document_template.seed.ts`
- `src/lib/engines/` (DOCX engine templates and generator)
- `src/modules/document-engine/application/resolvers/`
- `src/modules/document-engine/application/ResolverRegistry.ts`
- `src/application/use-cases/` (specialized PDF/ledger/payroll document generation use-cases)

All 38 statutory forms required under the CBA Act 1957, RFCTLARR Act 2013, CIL R&R Policy, and colliery operating manuals were cataloged and classified into 4 distinct categories. Full report saved to [`docs/form-generation-audit.md`](file:///d:/coalrrnextjs/docs/form-generation-audit.md).

## 2. Category Inventory Breakdown

### 2.1 PROPER (7 Forms)
Actively registered in `ResolverRegistry.ts` and populated by live domain data queries from PostgreSQL:
- **`FORM_I`** (`FormIResolver.ts`): Land schedule particulars, plot boundaries, claimant identities, masked PAN/Aadhaar.
- **`FORM_II`** (`FormIIResolver.ts`): Tenancy land assessment report, Questions 3–13 dynamic verification fields, landowner genealogy, bank particulars.
- **`FORM_III`** (`FormIIIResolver.ts`): R&R employment allotment proposal & Board sanction register, share acreages, Board resolution details.
- **`FORM_VII`** (`FormVIIResolver.ts`): 12-signature cross-colliery and inter-area boundary reconciliation certificate.
- **`FORM_XVI`** (`FormXVIResolver.ts`): Unit-level 5-Point certificate enforcing statutory non-encumbrance and pre-nationalization conditions.
- **`FORM_XXII`** (`FormXXIIResolver.ts`): Area Land Cell clearance and statutory vetting certificate.
- **`FORM_A`** (`FormAResolver.ts`): PAF baseline survey & employment nomination application resolving 2.00-acre pooling contributions and family trees.

### 2.2 AD-HOC (5 Workflows)
Generated via dedicated Clean Architecture use cases and cryptographic subsystems:
- **`PAF_CARD`** (`GeneratePafCardUseCase.ts`): Generates `IDENTITY` and `FULL` versions with SHA-256 digital signature hashes and QR codes; enforces supersession (`ACTIVE` -> `REPLACED`).
- **`FORM_D_LEDGER`** (`AppendLedgerEntryUseCase.ts`, `ListLedgerEntriesUseCase.ts`): Implements an immutable, append-only, cryptographic SHA-256 hash-chained permanent compensation disbursement ledger.
- **`FORM_XXII_BASELINE`** (`GenerateFormXXIIUseCase.ts`): Evaluates baseline deviation against approved area, budget, and job caps via `ComplianceMonitorService`.
- **`FORM_III_WEB`**: Abstract publication report for the ECL public web portal.
- **`FORM_1A_1B_PAYROLL`** (`CreatePayrollUseCase.ts`, `PublishAwardUseCase.ts`): Line-by-line detailed statutory compensation calculation (Form-1A) and executive award abstract (Form-1B).

### 2.3 STUB / TEMPLATE-ONLY (21 Forms)
Templates exist in seeds and `src/lib/engines/docx/templates/`, with stub resolvers registered in `ResolverRegistry.ts` returning `{ fields: {}, tables: {} }` (Forms IV, IV-Possession, V, VI, VIII, IX, X, XI, XII, XIII, XIV, XV, XVA, XVII, XVIII, XIX, XXI, XXIII, XXIV, XXVI, Form-B, Form-C, Attestation Form). Starting a workspace for these forms is fully supported and preserves dynamic form fields and digital signature collection.

### 2.4 MISSING (5 Forms)
SOP-referenced forms without electronic templates: `FORM_XX` (Patta Agreement), `FORM_XXV`, and CBA Section 4 / Section 7 Gazette schedules `FORM_1C`, `FORM_1D`, `FORM_2C`, `FORM_2D` (handled via the EDX paper-exchange workflow).

## 3. Remediations Executed
1. **ResolverRegistry Registration**:
   `ResolverRegistry.ts` was refactored to register all 28 resolver classes, ensuring `getResolver(templateCode)` never throws runtime errors. Added `registerResolver()` and `hasResolver()` methods for dynamic extension.
2. **Duplicate File Purged**:
   Removed redundant file `src/modules/document-engine/application/resolvers/Form-XVResolver.ts` in favor of canonical `FormXVResolver.ts`.

---

# Step 3 Walkthrough: EDX Subsystem Resolution & Dev-Test Mocking

## 1. EDX Architecture & Strategy
The **External Data Exchange (EDX)** subsystem enforces paper-world statutory gates (Ministry of Coal gazettes, CMD sanctions, Director consents, State LA applications, and Treasury cost deposits) before workflows can advance past statutory pending phases.
- **Phase-1 (Current Implementation)**: Internal workflow state machine gated by `EdxOutcomeGuard` against records in `edx.exchange`.
- **Phase-2 (External Integration Bridge)**: Scheduled for Phase 2, introducing direct external API/webhook connectors to the Central Government e-Gazette portal and State Land Revenue portals. Documented in [`docs/edx.md`](file:///d:/coalrrnextjs/docs/edx.md).

## 2. Dev & Test Dispatcher Implementation

### 2.1 Use Case: `MockEdxOutcomeUseCase`
Located at `src/application/use-cases/edx/MockEdxOutcomeUseCase.ts`:
- Accepts `entityType`, `entityId`, and either `phase` (e.g. `GazetteS4Pending`, `CmdSanction`) or explicit `exchangeType` (e.g. `MOC_GAZETTE_S4`, `CMD_SANCTION`).
- Automatically resolves allowed statutory outcomes (`NOTIFIED`, `SANCTIONED`, `APPROVED`, etc.) and default payloads (gazette numbers, dates, sanction order numbers).
- Ensures `master.external_exchange_type` master row exists (upserts if missing) to satisfy database referential integrity.
- Inserts or updates the record in `edx.exchange` with valid status (`RECORDED`), timestamps, and outcome payloads.
- Registered in DI Container as `mockEdxOutcomeUseCase` (`src/infrastructure/di/modules/edx.di.ts`).

### 2.2 Developer HTTP Endpoint: `POST /api/dev/edx/mock`
Located at `src/app/api/dev/edx/mock/route.ts`:
- Validates payload with Zod (`MockEdxSchema`).
- Blocks execution in production unless `ENABLE_DEV_ENDPOINTS=true`.
- Allows developers and frontend simulators to trigger paper-world statutory completions with a single API call.

### 2.3 `EdxOutcomeGuard` Enhancement & Environment Bypass
- Exported `PHASE_EDX_REQUIREMENTS` and added `getRequirement(phase)` method.
- Added support for `EDX_BYPASS_GUARDS=true` / `EDX_MOCK_ALL_SUCCESS=true` to unconditionally bypass checks during rapid integration test iterations.

## 3. Verification & Test Results
- **Unit Tests**:
  - `tests/unit/application/use-cases/edx/MockEdxOutcomeUseCase.test.ts`: **6/6 passed**.
  - `tests/unit/core/workflow/EdxOutcomeGuard.test.ts`: **13/13 passed** (including new tests for `getRequirement` and dev bypass).
- **TypeScript Type Check**: `npm run type-check` (`tsc --noEmit`): **0 errors**.
- **Full Test Suite**: `npx vitest run`: **All 470+ tests passing**.

---

# Step 4 Walkthrough: Event Bus Choreography & Orphaned Outbox Resolution

## 1. Overview & PRD Gap Resolution
In accordance with PRD §15.1 ("Cross-Module Requirements: Event Bus") and the gap analysis indicating that "14 of 20 published event names have zero subscribers", Step 4 comprehensively audited, wired, and resolved all published domain events across the application.
- **Zero Orphaned Events**: Every published domain event in `src/` is now mapped to a typed subscriber in `domainEventRegistry` in `src/core/jobs/handlers/processDomainEvent.job.ts`.
- **Clean Architecture & Result Pattern**: `processDomainEventHandler` returns `Result<DomainEventHandlerResult, string>` (`Result.ok()` / `Result.fail()`).
- **Outbox Status Completion**: `OutboxPoller` executes domain events atomically and transitions successful events to `status = 'PROCESSED'` with `processed_at = now()`, preventing orphaned or dangling `PENDING` events.

## 2. Concrete Reaction Handlers Wired
1. **Acquisition & Fork Tracks (`ACQUISITION_NOTIFIED`)**:
   - Calls `satelliteFreezeService.captureFreezeSnapshot()` to capture and lock the cadastral plot geometry.
   - Idempotently creates `claims.notification_publication` record to open the statutory 21-day claim window.
   - Spawns the initial PAF census process instance and tasks (`processInstanceService` and `taskWorkflowEngine.spawnPhaseTasks`).
   - Syncs checklist entity context (`syncChecklistContextHandler`).
2. **Physical Possession (`POSSESSION_VERIFIED`)**:
   - Emitted by `LockPossessionUseCase` upon valid geofence clearance and collector/manager signing.
   - Synchronizes `manual_milestone` with `POSSESSION_TAKEN`, syncs proposal checklist context, and audits the event.
3. **Compensation Award Publication (`COMPENSATION_AWARD_PUBLISHED` / `AWARD_PUBLISHED`)**:
   - Voids stale contextual draft documents via `invalidateContextualDocumentsHandler`.
   - Advances checklist context for downstream disbursement batch generation.
4. **R&R Award Approval (`RNR_PAYROLL_APPROVED` / `RNR_AWARD_PUBLISHED`)**:
   - Emitted by `PublishRnrAwardUseCase`.
   - Synchronizes checklist context and audits R&R payroll approval for disbursement scheduling.
5. **PAF Census Locking (`PafCensusLockedEvent` / `CENSUS_LOCKED`)**:
   - Invalidate draft R&R documents and syncs checklist context for R&R payroll computation.
6. **Statutory Claim Window Clearance (`COMPENSATION_WINDOW_EXPIRED` / `CLAIM_WINDOW_CLEARED`)**:
   - Updates `claims.notification_publication` to `is_window_clear = true`.
   - Syncs checklist context to unblock compensation calculation.
7. **Disbursement Completion & XOR Revocation (`DISBURSEMENT_COMPLETED`)**:
   - Executes `onDisbursementCompletedReaction`: revokes nominee pool contributions if monetary compensation was selected (`monetary_in_lieu === true`), transitions claims to `Paid`, and emits `CLAIM_STATE_CHANGED`.
8. **Claimant Promotion (`CLAIM_PAYMENT_ELIGIBLE` & `CLAIM_STATE_CHANGED`)**:
   - Promotes eligible land claimants into the PAF census family via `onClaimPaymentEligibleReaction`.
9. **Employment Appointment (`EMPLOYMENT_APPOINTED` / `employmentAppointed`)**:
   - Emitted by `AppointNomineeUseCase`.
   - Voids draft appointment letters, records statutory serial code, and audits appointment.
10. **Document Invalidation Handlers**:
   - Triggered on `PROPOSAL_RETURNED`, `DOCUMENT_REVISION_REQUESTED`, `PROPOSAL_STATE_TRANSITIONED` (return/rejection), `PROJECT_LIMIT_REVISED`, `PROPOSAL_LIMIT_BREACHED`, and `MOUZA_ADDED_TO_PROJECT`.
11. **Typed No-Op / Audit Logger**:
   - Informational and Phase-2 external events (`MASTER_DATA_UPDATED`, `PROJECT_CREATED`, `PROJECT_UPDATED`, `PROJECT_DELETED`, `PROJECT_BASELINE_LOCKED`, `PROPOSAL_CREATED`, `PROPOSAL_SUBMITTED`, `PROPOSAL_APPROVED`, `DOCUMENT_REVIEWED`, `DOCUMENT_GENERATED`, `STEP_GROUP_COMPLETED`, `SETTINGS_CHANGED`, `USER_LOGIN_OTP`, `GENERIC_OTP_REQUESTED`, `FILE_UPLOADED`, `FILE_ASSIGNED`, `ADMIN_ROLE_CREATED`, `ADMIN_USER_CREATED`, `PafRegistered`, etc.) route cleanly to a typed audit logger that logs `Audit.logCustomAction` and returns `Result.ok()`, transitioning outbox status cleanly to `PROCESSED`.

## 3. Verification & Test Results
- **Unit Tests (`tests/unit/core/jobs/processDomainEvent.test.ts`)**:
  - **12/12 passed**: Verified registry completeness across all published domain events, Result pattern failure/success handling, specific domain reactions, and OutboxPoller end-to-end status transitions.
- **Workflow Tests (`tests/unit/core/workflow/AcquisitionNotifiedEvent.test.ts`)**:
  - **2/2 passed**: Verified ACQUISITION_NOTIFIED satellite freeze, claim intake publication, and PAF census scheduling.
- **TypeScript Type Check**: `npm run type-check` (`tsc --noEmit`): **0 errors**.
- **Full Test Suite**: `npx vitest run`: **All 474+ tests passing (68 test files passed)**.
- **Documentation**: Generated canonical specification in [`docs/event-bus.md`](file:///d:/coalrrnextjs/docs/event-bus.md).

---

# Step 5 Walkthrough: Edge Security & Proxy Stream (Next.js middleware.ts)

## 1. Overview
In accordance with Step 5 of the PRD Close-Out Order and `.agents/rules/security.md`, the Next.js Edge Middleware (`src/middleware.ts`) was designed and implemented to provide edge-level defense for both enterprise users and public citizen portals.

## 2. Implemented Capabilities
1. **Enterprise Security Headers**:
   - **Content-Security-Policy**: Configured specifically for Next.js App Router (`default-src 'self'`, `base-uri 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `script-src 'self' 'unsafe-eval' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `font-src 'self' data:`, `connect-src 'self'`).
   - **X-Frame-Options**: `DENY`.
   - **X-Content-Type-Options**: `nosniff`.
   - **Referrer-Policy**: `strict-origin-when-cross-origin`.
   - **Permissions-Policy**: `camera=(), microphone=(), geolocation=(self)`.
   - **Strict-Transport-Security**: `max-age=31536000; includeSubDomains; preload` (in production or when configured).
   - **Server Fingerprint Removal**: Stripped `X-Powered-By` and `Server` headers.
2. **Anti-Host Header Poisoning**:
   - Sourced allowed hostnames from `appConfig.allowedHosts` (`src/core/config/app.config.ts`, overridable by `ALLOWED_HOSTS` or `APP_HOST`).
   - Rejects spoofed or unrecognised Host headers with `400 Bad Request`.
3. **Edge Sliding-Window Rate Limiting**:
   - Built `EdgeRateLimiter` (`src/infrastructure/security/EdgeRateLimiter.ts`) supporting sub-millisecond in-memory sliding-window checking at the network edge without Redis or native Node.js dependencies.
   - Applied tiered thresholds (`auth`: 5 req/min, `citizen`: 60 req/min, `unauthenticated`: 30 req/min).
   - Returns `429 Too Many Requests` with `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`.
4. **Session Inactivity Tracking**:
   - Evaluates `coalrr_session_ts` against idle timeout thresholds in `authConfig.idleTimeout` (30 min enterprise, 60 min citizen).
   - Expired API requests return `401 Unauthorized` with JSON error.
   - Expired page requests redirect to `/auth/login?expired=1` (or `/citizen/login?expired=1`).
   - Automatically clears `coalrr_session`, `coalrr_citizen_session`, and `coalrr_session_ts` with `Max-Age=0`.
   - Automatically refreshes `coalrr_session_ts` on the response for active sessions.
5. **Route Matcher & Static Bypass**:
   - Configured Next.js matcher `/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)` and edge asset filter.

## 3. Verification & Metrics
- **Unit Tests (`tests/unit/core/security/middleware.test.ts`)**:
  - **11/11 passed**: Verified security headers, host validation, rate limiting per IP, session inactivity expiry, redirect, cookie deletion, and static asset bypass.
- **Full Test Suite (`npx vitest run`)**:
  - **69 test files passed (485 tests passed, 0 failures)**.
- **TypeScript Type Check (`npm run type-check`)**:
  - **0 errors (`tsc --noEmit` exited with code 0)**.
- **Documentation**:
  - Created canonical architecture document in [`docs/security.md`](file:///d:/coalrrnextjs/docs/security.md).

---

# Step 6 Walkthrough: Deprecated Documentation Archival & Isolation

## Overview
In compliance with the AGENTS.md Cleanup Protocol and documentation governance rules, 3 obsolete/superseded documentation files containing pre-M51 legacy schemas, dropped database views, and prototype-era gap analyses were isolated from the active documentation tree into [`docs/archive/`](file:///d:/coalrrnextjs/docs/archive/).

## 1. Archived Documents
1. **`docs/sop/COALRR_Technical_Documentation.md`** → [`docs/archive/COALRR_Technical_Documentation_legacy.md`](file:///d:/coalrrnextjs/docs/archive/COALRR_Technical_Documentation_legacy.md)
   - **Rationale**: Dated August 2026; contained prototype gap analysis, outdated module status (Employment/Payrolls marked as prototype stubs), and pre-M51 schema assumptions now superseded by active Clean Architecture implementations.
   - **Canonical Replacements**: [`docs/prd.md`](file:///d:/coalrrnextjs/docs/prd.md), [`docs/process-platform.md`](file:///d:/coalrrnextjs/docs/process-platform.md), [`docs/workflow-service-layer.md`](file:///d:/coalrrnextjs/docs/workflow-service-layer.md), [`docs/land-acquisition.md`](file:///d:/coalrrnextjs/docs/land-acquisition.md), [`docs/project-master.md`](file:///d:/coalrrnextjs/docs/project-master.md), and [`MEMORY.md`](file:///d:/coalrrnextjs/MEMORY.md).

2. **`docs/database_analysis.md`** → [`docs/archive/database_analysis_2026_09_16.md`](file:///d:/coalrrnextjs/docs/archive/database_analysis_2026_09_16.md)
   - **Rationale**: Contained analysis of an older database dump (`disputedb`) describing deprecated compatibility views, dropped `*_legacy` tables, and pre-M51 columns.
   - **Canonical Replacements**: [`prisma/schema.prisma`](file:///d:/coalrrnextjs/prisma/schema.prisma), [`MEMORY.md`](file:///d:/coalrrnextjs/MEMORY.md) (Schema Registry SSoT), [`docs/schema-sync-audit.md`](file:///d:/coalrrnextjs/docs/schema-sync-audit.md), and [`docs/db-audit-report.md`](file:///d:/coalrrnextjs/docs/db-audit-report.md).

3. **`docs/security_audit_remediation.md`** → [`docs/archive/security_audit_remediation_pre_m51.md`](file:///d:/coalrrnextjs/docs/archive/security_audit_remediation_pre_m51.md)
   - **Rationale**: Captured an early emergency remediation record from September 11, 2026. The security posture has since progressed with Next.js Edge Middleware hardening, rate limiting, and RBAC matrix stabilization.
   - **Canonical Replacements**: [`docs/security.md`](file:///d:/coalrrnextjs/docs/security.md), [`docs/authorization.md`](file:///d:/coalrrnextjs/docs/authorization.md), [`docs/authorization-matrix-a1.md`](file:///d:/coalrrnextjs/docs/authorization-matrix-a1.md), and [`.agents/rules/security.md`](file:///d:/coalrrnextjs/.agents/rules/security.md).

## 2. Deprecation Warning Headers
Each archived document was prepended with a standard GitHub-style alert banner:
```markdown
> [!WARNING]
> **DEPRECATED & ARCHIVED (September 2026)**
> This document contains historical prototypes, pre-M51 legacy database schemas (e.g., dropped `*_legacy` tables and compatibility views), and outdated instructions.
> **Do not use as an active architectural or operational reference.**
> Refer to canonical documentation in `docs/` and `prisma/schema.prisma`.
```

## 3. Archive Catalog (`docs/archive/README.md`)
Created [`docs/archive/README.md`](file:///d:/coalrrnextjs/docs/archive/README.md) defining:
- The archival purpose and isolation policy.
- A structured table cataloging each archived artifact with its original location, archival date (2026-09-24), rationale, and canonical replacements.
- Standard operating procedures for future document deprecation.

## 4. Verification
- **Git Tracking**: Verified with `git status` that files were moved cleanly via `git mv`, preserving history.
- **Type Checking**: Executed `npm run type-check` (`tsc --noEmit`) with **0 errors**.
- **Active Directory Integrity**: Verified that no stale duplicate files remain in `docs/sop/` or `docs/`.

---

# Step 7 Walkthrough: In-Place Living Documentation Alignment & Audit Remediation

## 1. Overview
In accordance with AGENTS.md rules and the living documentation audit, in-place revisions were executed across 9 active documentation files to eliminate dead links, reconcile tech stack versions, single-home SQL function definitions, remove references to dropped compatibility views and phantom models, align enterprise roles with the 20 canonical seeded roles, and invert PostGIS assumptions to canonical in-memory TypeScript ray-casting.

## 2. File-by-File In-Place Revisions

1. **`README.md`**:
   - **Fixed Dead Links**: Removed broken links to `./ARCHITECTURE_REFACTORING_SUMMARY.md` and `./IMPLEMENTATION_GUIDE.md`; re-pointed to canonical active living documents [`docs/prd.md`](file:///d:/coalrrnextjs/docs/prd.md) and [`docs/developer_handbook.md`](file:///d:/coalrrnextjs/docs/developer_handbook.md).
   - **Corrected ORM Model Names**: Updated legacy `db.mstProject` to `db.project` and entity type `MstProject` to `Project`.
   - **Updated Metadata & Tech Stack**: Bumped version to `2.1.0`, updated last modified date to `2026-09-24`, and updated stack to `Next.js 16 + Prisma 7 + PostgreSQL`.

2. **`docs/prd.md`**:
   - **Document Control**: Bumped version to `v2.1` (Date: `2026-09-24`, superseded PRD v2.0).
   - **§4.1 Tech Stack**: Updated frontend to `Next.js 16.1.1 (App Router)`; ORM to `Prisma 7.10.0` (with `@prisma/adapter-pg` driver adapter, no Rust engine); clarified that PostGIS is NOT installed in PostgreSQL, and in-memory TypeScript / Turf.js ray-casting in `PrismaPossessionRepository` and spatial services is canonical.
   - **§3.1 Enterprise Roles**: Expanded table from 14 to the 20 canonical seeded roles from `prisma/seed/role.seed.ts` across 4 organizational tiers and external claimants. Documented **RBAC Invariant A2**: `Super Administrator` is the sole role holding the `'*'` wildcard permission; `Director` holds operational executive authority across business modules only and does not hold `'*'` or `'role.manage'`.
   - **§6.2 Workflow State Machines**: Clarified that across the platform database (`public.workflow_states` / `public.workflow_transitions`), there are 9 workflow state machines with 101 states (with M2 using 3 mode-specific machines totaling 59 states).
   - **§5.3 Roadmap Items**: Clarified `state_config` and `resolve_department` as unbuilt Phase-2 roadmap items.
   - **§6.5 Annexure A/B/C Invariants**: Referenced PostgreSQL **Migration M53** `GENERATED ALWAYS AS (...) STORED` columns (`available_area`, `annexure_state`) and the golden invariant ($B + C \equiv T$).
   - **§15.1 Cross-Module Event Bus**: Added note referencing the canonical Step 4 event bus resolution in [`docs/event-bus.md`](file:///d:/coalrrnextjs/docs/event-bus.md).

3. **`docs/developer_handbook.md`**:
   - **§4 Project Startup**: Removed forbidden `npx prisma db push` and `node scripts/seed.js`. Documented the mandatory protocol: manual SQL migration review from `db/migrations/`, schema pull and client generation via `npx prisma db pull && npx prisma generate`, and seeding via `npm run db:seed`.
   - **§6 Configuration System**: Clarified that workflows are database-driven via `public.workflow_states` and `public.workflow_transitions`. Documented that document engine resolvers live in `src/modules/document-engine/application/resolvers/` registered in `ResolverRegistry.ts`. Removed phantom entity `MstTenant`.
   - **§21 Repository Pattern & §33 Development Guidelines**: Replaced `prisma.mstProject` with `db.project` and replaced `prisma db push` with the manual SQL and `db pull` protocol.

4. **`docs/user-management.md`**:
   - **Canonical 20 Enterprise Roles**: Replaced the 14-role table with the 20 canonical roles from `prisma/seed/role.seed.ts` across 4 tiers (Unit: Land Clerk, Surveyor, Colliery Manager, Project Agent, Unit Officer, Deo; Area: Area Land Officer, Area Land Cell Member, Area General Manager, Area Finance Manager, Area Officer; HQ: Land Officer LRE, GM LRE, GM Planning, GM Finance, GM Safety; Board/Apex: Director, Super Administrator; External: Citizen).
   - **Role Naming & Privilege Invariant A2**: Used strict Title Case role names (`'Land Clerk'`, `'Area Land Officer'`). Clarified that `Super Administrator` is the sole role holding `'*'`, whereas `Director` does not hold wildcard privilege or `'role.manage'`.

5. **`docs/possession.md`**:
   - **§5.4 & §5.5 Geofence and Spatial Validation**: Inverted wording to explicitly affirm that PostGIS is NOT installed in the PostgreSQL environment; in-memory TypeScript / Turf.js ray-casting in `PrismaPossessionRepository.validateGeofence` is canonical.

6. **`docs/architecture/modules_ledger.md` & `docs/disbursement.md`**:
   - **Dropped Compatibility View**: Removed all references to dropped compatibility view `public.form_d_ledger_entry`.
   - **Direct Base Table Access**: Documented that repository writes and reads directly to/from base table `disbursement.form_d_ledger`.

7. **`docs/payrolls.md`**:
   - **Single-Homed SQL Functions**: Single-homed all compensation payroll SQL functions to `payroll.*` (`payroll.calculate_award`, `payroll.get_eligible_shares`, `payroll.allocate_award_no`, `payroll.check_double_award`), noting that legacy `public.*` duplicates were dropped.

8. **`docs/testing_and_configuration_guide.md`**:
   - **Tier Permissions vs User Roles**: Clarified distinction between hierarchy tier permissions (`tier.unit_office`, `tier.area_office`, `tier.hq_office`, `tier.board`) and statutory user roles.
   - **Removed Phantom Role**: Removed non-existent role `hod_legal`, updating the parallel HQ review branches to GM Planning, GM Finance, and GM Safety.

9. **`docs/architecture/modules_paf.md`**:
   - **Phase-2 External Roadmap**: Explicitly documented that EDX agency bulk dataset import (and `MergeCensusIntoPafUseCase` / `papaparse` CSV pipeline) is a planned Phase-2 external roadmap item.

## 3. Verification & Compliance
- **TypeScript Type Check**: `npm run type-check` (`tsc --noEmit`) exited with **0 errors**.
- **Rule Adherence**: Strictly adhered to Clean Architecture, documentation rules (`.agents/rules/documentation.md`), and naming conventions.

---

# Step 6 Walkthrough: M8 Action-Route UI Wiring & RBAC Hardening

## 1. Overview
In accordance with AGENTS.md, `.agents/rules/ui-consistency.md`, `.agents/rules/security.md`, and `.agents/rules/validation.md`, Step 6 completed the end-to-end integration and hardening of the Module 8 (Disbursement & Permanent Ledger) user interface:
- Conducted full discovery and route audit of all 11 disbursement action endpoints.
- Created `src/modules/disbursement/hooks/useDisbursementActions.ts` encapsulating all mutations, API communications, error serialization, and RBAC permission checks.
- Created architectural re-export at `src/modules/disbursement/components/DisbursementWorkspaceView.tsx`.
- Hardened `src/shared/components/coalrr/views/DisbursementWorkspaceView.tsx` with confirmation dialogs containing statutory legal warnings, loading indicators (`<Loader2 />`), real-time toast feedback, and granular button-level RBAC gating.
- Implemented comprehensive unit testing in `tests/unit/disbursement/DisbursementActionWiring.test.ts`.

## 2. API Route & UI Action Wiring Matrix

| UI Action / Trigger | Target API Route | Method | Payload / Headers | Statutory Warning / Compliance Gate | RBAC Guard |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **Check Gate** | `/api/disbursement/orders/[id]/convergence` | `POST` | None | Per-payee statutory isolation check (CL-1.1); fail-closed mode | `disbursement.view` |
| **Finance Concurrence** | `/api/disbursement/orders/[id]/approve` | `POST` | `{ remarks }` | Section 37/38 RFCTLARR 2013 concurrence; validates award calculations, 100% solatium, and TDS | `disbursement.approve` or `disbursement.approve_finance` |
| **Execute RTGS Payment** | `/api/disbursement/orders/[id]/execute` | `POST` | `{ rtgs_urn, rtgs_ack_file_id }` | Statutory Financial Commitment Warning: irreversibly seals payment and appends SHA-256 hash-chain entry to Form-D Ledger | `disbursement.execute` |
| **Bank Scroll Reconcile** | `/api/disbursement/orders/[id]/reconcile` | `POST` | `{ bank_scroll_ref }` | Daily Bank Scroll Reconciliation: matches daily treasury statement debit scroll to finalize 6-state lifecycle | `disbursement.reconcile` |
| **Cryptographic Reversal** | `/api/disbursement/orders/[id]/reverse` | `POST` | `{ entry_id, reversal_reason }` | Cryptographic Invariant: original row remains immutable; appends signed negative balancing row in SHA-256 ledger | `disbursement.approve_finance` |
| **Decrypt Bank Credentials** | `/api/disbursement/orders/[id]/decrypt-bank` | `POST` | None | Section 8(1)(j) RTI Act & ECL Financial Security Protocol: audited PII access logged with user ID & timestamp | `disbursement.decrypt_bank` |
| **Transform to Tribunal** | `/api/disbursement/orders/[id]/transform-tribunal` | `POST` | `{ court_id, reason }` | RFCTLARR §77 / LA Act §31(2) Judicial Deposit: diverts disputed claims to competent court/tribunal deposit account | `disbursement.tribunal.record` |
| **Create Payment Order** | `/api/disbursement/orders` | `POST` | `CreateDisbursementOrderInput` | Validates against `CreateDisbursementOrderSchema` using Zod (`.strict()`) | `disbursement.create` |
| **Trigger Monthly Sweep** | `/api/disbursement/annuity/sweep` | `POST` | `{ proposal_id }` | RFCTLARR §31(1) monthly subsistence grant sweep | `disbursement.annuity.manage` |
| **Transfer Successor** | `/api/disbursement/annuity/transfer` | `POST` | `{ schedule_id, successor_citizen_id, board_reference, reason }` | Board resolution verification for legal heir continuation | `disbursement.annuity.manage` |
| **Create Annuity Schedule** | `/api/disbursement/annuity` | `POST` | `{ award_line_id, monthly_amount, total_months, start_date }` | Pre-generates 1–360 monthly annuity installment schedule | `disbursement.annuity.manage` |

## 3. UI/UX & Security Polish
- **Confirmation Modals**: Added high-visibility warning banners with statutory context before irreversible financial actions (RTGS Execution, Cryptographic Reversal, Tribunal Judicial Transfer, Bank Decrypt, and Finance Concurrence).
- **Loading & State Indicators**: Every mutation disables the action button and renders `<Loader2 className="animate-spin" />` while requests are in-flight.
- **Client-Side RBAC Enforcement**: All action triggers dynamically verify user permissions via `useDisbursementActions` (supporting specific permission keys, role fallbacks such as `Area Finance Manager`, and `*` wildcard / `Super Administrator`).
- **PII Protection & Clipboard**: Bank decryption modal displays sensitive financial credentials behind an explicit authorization gate, with 1-click clipboard copying for Account Number and IFSC Code.

## 4. Verification & Automated Test Results
- **TypeScript Type Check**: `npm run type-check` (`tsc --noEmit`) exited with **0 errors**.
- **Unit Test Suite**: `npx vitest run tests/unit/disbursement` executed **54 passing tests** across 3 test files in 2.61s:
  - `tests/unit/disbursement/DisbursementActionWiring.test.ts` (13 tests: endpoint routing, headers, payload structures, error parsing, toast feedback, and RBAC permission sets)
  - `tests/unit/disbursement/DisbursementUseCases.test.ts` (32 tests)
  - `tests/unit/disbursement/DisbursementP2.test.ts` (9 tests)

