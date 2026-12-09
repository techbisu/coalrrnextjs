# Form-I Citizen Claim Submission — End-to-End Workflow Documentation

This document provides a comprehensive starting-to-ending technical summary of how the **Form-I Citizen Claim Submission Wizard** operates across all layers of the application (Frontend UI, API Routes, Dependency Injection, Application UseCases, Repositories, and Database Persistence).

---

## 🏗️ Architecture & Sequence Overview

```mermaid
sequenceDiagram
    autonumber
    actor Landowner as 👤 Citizen / Landowner
    participant UI as 🖥️ FormIWizardView (React)
    participant Route as ⚡ POST /api/claims (API Route)
    participant Container as 🔌 DI Container
    participant UseCase as 🧠 SubmitClaimUseCase
    participant PlotRepo as 📊 PrismaPlotRepository
    participant ClaimRepo as 🗄️ PrismaClaimRepository
    participant DB as 🐘 PostgreSQL Database

    Landowner->>UI: 1. Fills Wizard (Aadhaar, Plot, Share, Bank) & Submits
    UI->>Route: 2. POST /api/claims { aadhaarNumber, plot_id, own_share_acres... }
    Route->>Container: 3. Calls Container.submitClaimUseCase.execute(payload)
    Container->>UseCase: 4. Executes UseCase business logic
    UseCase->>PlotRepo: 5. findById(plot_id) -> Query acquisition.plot_schedule
    PlotRepo-->>UseCase: 6. Returns plot acquired area (acres)
    UseCase->>UseCase: 7. Validates: own_share <= plot.to_be_acquired_area
    UseCase->>UseCase: 8. Security: Hashes Aadhaar (SHA-256 -> citizen_id_hash)
    UseCase->>ClaimRepo: 9. findByCitizenAndPlot(citizen_id_hash, plot_id)
    ClaimRepo-->>UseCase: 10. Ensures zero duplicate claim
    UseCase->>UseCase: 11. Calculates 21-day transparency window SLA & claim_code
    UseCase->>ClaimRepo: 12. create(claimData)
    ClaimRepo->>DB: 13. INSERT INTO public.form_i_claim
    DB-->>ClaimRepo: 14. Record Created
    ClaimRepo-->>UseCase: 15. Returns created Claim entity
    UseCase-->>Route: 16. Returns OkResult({ claim_code, state, transparency_window_ends_at })
    Route-->>UI: 17. 200 OK JSON Response
    UI->>Landowner: 18. Toast Success & Refreshes Claims Table
```

---

## 🔍 Detailed Component & Layer Mapping

### 1. 🖥️ Frontend (UI Layer & Portal Boundary)

The Form-I lifecycle enforces a strict architectural boundary between citizen applicants and internal ECL officers:

- **Citizen Public Portal** ([`src/app/citizen/CitizenDashboard.tsx`](file:///d:/coalrrnextjs/src/app/citizen/CitizenDashboard.tsx)):
  - Dedicated portal for authenticated land losers and citizens (`isCitizen = true`).
  - Provides the exclusive intake surface for **filing new Form-I claims** (`canApply = true`).
  - Launches the 5-step [`FormIWizardView`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/FormIWizardView.tsx) in `mode="wizard"`.

- **Internal ECL Administration Panel** ([`src/app/(dashboard)/claims/page.tsx`](file:///d:/coalrrnextjs/src/app/(dashboard)/claims/page.tsx) + [`ClaimsPageClient.tsx`](file:///d:/coalrrnextjs/src/app/(dashboard)/claims/ClaimsPageClient.tsx)):
  - Dedicated management workspace for ECL officers with `claim.view` permission.
  - Enforces `allowApply={false}` and `canApply = false`: the **"New Form-I Claim"** apply button and wizard intake form are **strictly hidden and inaccessible** in the internal dashboard.
  - Serves as the administrative **Claims Registry**:
    - **Tab 1: Form-1 Claims Registry**: Search, filter by status/project, scrutiny, view/review details, and batch statutory PDF/ZIP export.
    - **Tab 2: Form 2 Inquiry Registry**: Batch inquiry generation for approved Form-1 claims.
    - **Tab 3: Form 3 Allotment Registry**: R&R allotment records.
    - **Header Bridge**: Direct link to the Proposal Share Register (`/claims/share-register`).

- **Wizard Component**: [`FormIWizardView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/FormIWizardView.tsx)
  - Accepts `allowApply?: boolean` (defaults to `isCitizen`).
  - Wraps [`WizardShell`](file:///d:/coalrrnextjs/src/shared/components/coalrr/WizardShell.tsx) with a 5-step user journey:
    1. **Identity Step**: Aadhaar 12-digit input ➔ Mobile OTP verification simulation.
    2. **Plot Selection Step**: Selects plot schedule loaded from `acquisition.plot_schedule`.
    3. **Share & Bank Step**: Input land share in acres (`own_share_acres`), opt monetary compensation switch (`opted_monetary_in_lieu_of_employment`), and RTGS Bank details.
    4. **Documents Step**: Uploads First-Class Magistrate Affidavit, Parcha/Title deeds, and Bank passbook via [`DocumentUploader`](file:///d:/coalrrnextjs/src/shared/components/coalrr/DocumentUploader.tsx).
    5. **Review & Submit Step**: Summary review ➔ Triggers `POST /api/claims`.

---

### 2. ⚡ Backend API Route Layer
- **Route File**: [`src/app/api/claims/route.ts`](file:///d:/COALRR/coalrrnextjs/src/app/api/claims/route.ts)
- **POST Handler**:
  - Parses JSON request body.
  - Delegates execution to the Clean Architecture Dependency Injection container:
    ```ts
    const result = await Container.submitClaimUseCase.execute(body)
    ```
  - Returns `200 OK` on success or `400/500 Error` on validation failure.

---

### 3. 🔌 Dependency Injection Layer
- **DI Module**: [`src/infrastructure/di/modules/land.di.ts`](file:///d:/COALRR/coalrrnextjs/src/infrastructure/di/modules/land.di.ts)
  - Instantiates persistence repositories (`PrismaClaimRepository`, `PrismaPlotRepository`).
  - Injects repositories into `SubmitClaimUseCase`.
  - Registered globally in [`Container.ts`](file:///d:/COALRR/coalrrnextjs/src/infrastructure/di/Container.ts) under `Container.submitClaimUseCase`.

---

### 4. 🧠 Application UseCase (Business Rules)
- **File**: [`src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts`](file:///d:/COALRR/coalrrnextjs/src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts)
- **Business Validations Executed**:
  1. **Mandatory Input Check**: Validates `aadhaarNumber`, `claimant_name`, `plot_id`, `own_share_acres`.
  2. **Plot Schedule Verification**: Queries `IPlotRepository.findById(plot_id)` against `acquisition.plot_schedule`. Rejects if plot is not in approved notification schedule.
  3. **Plot Capacity Check**: Validates `own_share_acres > 0` AND `own_share_acres <= plot.to_be_acquired_area`. Prevents over-claiming plot acreage.
  4. **Identity Hashing (Privacy & Security)**: Computes SHA-256 hash of 12-digit Aadhaar number (`citizen_id_hash = SHA256(aadhaarNumber)`). Plaintext Aadhaar is never persisted.
  5. **Duplicate Prevention**: Checks `IClaimRepository.findByCitizenAndPlot(citizen_id_hash, plot_id)`. Rejects duplicate claim submissions by the same citizen on the same plot.
  6. **SLA & State Generation**:
     - Formats unique `claim_code` (`FORM1-YYYY-XXXX`).
     - Sets `state = 'TitleScrutiny'`.
     - Calculates 21-day statutory transparency window SLA (`submitted_at + 21 days`).

---

### 5. 🗄️ Database & Persistence Layer
- **Repository Implementation**: [`src/infrastructure/persistence/repositories/PrismaClaimRepository.ts`](file:///d:/COALRR/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaClaimRepository.ts)
- **Prisma Model**: `model form_i_claim` in [`prisma/schema.prisma`](file:///d:/COALRR/coalrrnextjs/prisma/schema.prisma)
- **PostgreSQL Table**: `public.form_i_claim`
- **Stored Fields**:
  - `id` (UUID Primary Key)
  - `claim_code` (String, e.g. `FORM1-2026-8493`)
  - `plot_id` (BigInt FK ➔ `acquisition.plot_schedule`)
  - `citizen_id_hash` (SHA-256 String)
  - `claimant_name` (String)
  - `own_share_acres` (Decimal 10,4)
  - `opted_monetary_in_lieu_of_employment` (Boolean)
  - `bank_account_number` (String)
  - `bank_ifsc` (String)
  - `state` (Default `'TitleScrutiny'`)
  - `submitted_at` (Timestamp)
  - `transparency_window_ends_at` (Timestamp, 21 days from submit)

---

### 6. 🧾 UNVERIFIED Track (Claimant Absent from the Share Register) & Re-file

When the claimant's PAN has no eligible slice in the ROR-derived share register, the citizen is not blocked: they may file a claim on the **UNVERIFIED** track, which an authorised officer must adjudicate before any money moves. The system never fabricates `claims.share_register` / `master.khatian_share` rows from a citizen declaration.

**Intake (`POST /api/claims`)**
- `ownership_source = 'UNREGISTERED_CLAIMANT'` selects the track. The false-claim liability declaration (`false_claim_declaration_accepted`, Q16) and at least one title-proof document are mandatory (`claims.title_proof_required_for_unregistered_claim`).
- The claim is created with `share_reg_id = NULL`, `match_status = 'UNVERIFIED'`, and `match_detail` recording the track, proof document ids and any `supersedes_claim_id`.
- A register MISMATCH without an explicit track choice fails with `claims.no_register_match_choose_track`.
- Statutory gates 1–3 (plot active in `plot_schedule`, proposal statutorily notified, share register locked) and the per-citizen-per-plot dedupe still apply.
- Quota: at most `CLAIM_UNVERIFIED_OPEN_QUOTA` (3) open UNVERIFIED claims per PAN per proposal (`claims.unverified_claim_quota_exceeded`). Rejected claims do not count.

**Adjudication (`POST /api/claims/[id]/adjudicate`, permission `claim.adjudicate`)**
- The officer selects an existing `UNCLAIMED` slice on the same plot whose owner matches the claimant PAN, and may not award more acres than the slice carries (`claims.adjudication_area_exceeds_slice`).
- `AdjudicateUnverifiedClaimUseCase` only validates and then delegates to `ApproveClaimUseCase` with an `adjudication` payload. The slice link (`share_register.claim_id`, `claim_source = 'CITIZEN'`, `share_status = 'CLAIMED'`), `match_status = 'MATCH'`, `match_score = 1`, `match_detail.adjudication`, owner/bank sync and the `TitleCleared` transition all happen in **one transaction**, so a failed approval rolls the link back and cannot leave a half-linked claim.
- No slice available ⇒ `claims.share_register_amendment_required` (surveyor/register amendment). Register-first modes (CBA, RFCTLARR) are refused the same way.

**Rejection & re-file (`POST /api/claims/[id]/reject`, permission `claim.reject`)**
- Requires a reason from `CLAIM_REJECTION_REASONS` plus remarks; blocked once the claim is `PaymentEligible` or a payroll line exists (`claims.rejection_blocked_after_payment_eligibility`, `claims.claim_already_finalised`).
- Sets `state = 'Rejected'`, `match_status = 'REJECTED'`, releases any linked slice back to `UNCLAIMED` and publishes `CLAIM_REJECTED`.
- A rejected citizen may re-file a fresh Form-I. `Rejected` / `Withdrawn` / `CANCELLED` are exempt from the active-claim dedupe index (mirrors `uq_form_i_claim_active_share_reg`), and the new claim may pass `supersedes_claim_id`.
- The superseded claim is loaded by id and must belong to the same `citizen_id_hash`, cover the same plot and be inactive (`claims.invalid_supersedes_claim`) — no `findFirst` match on citizen+plot.

**Payment lockout** — An UNVERIFIED claim can never be paid: `ApproveClaimUseCase` and `MaterializeClaimUseCase` refuse it (`claims.adjudication_required`), `AddPayrollLineUseCase` refuses it before the `PaymentEligible` check, `CreateDisbursementBatchUseCase` resolves Pillar 2 from the claim record (never from the request payload), and the 4-way convergence gate fails Pillar 2 (`CLAIM_NOT_PAYMENT_ELIGIBLE`) for any claim whose `match_status = 'UNVERIFIED'`. The order-based path is closed in the database too: migration **M105** redefines `disbursement.check_convergence` so Pillar 2 requires `match_status IS DISTINCT FROM 'UNVERIFIED'` in both the `claims` and legacy `public` branches. Upstream, `form3WindowExpirySweep` refuses to clear a Form-III window (and therefore to promote to `PaymentEligible`) while the claim is UNVERIFIED, reporting it in `blocked_by_adjudication_count`.

---

## 📊 End-to-End File Map

| Layer | File Path | Role |
| :--- | :--- | :--- |
| **UI Page** | [`src/app/(dashboard)/claims/page.tsx`](file:///d:/COALRR/coalrrnextjs/src/app/(dashboard)/claims/page.tsx) | Page route rendering claims view |
| **UI View** | [`src/shared/components/coalrr/views/FormIWizardView.tsx`](file:///d:/COALRR/coalrrnextjs/src/shared/components/coalrr/views/FormIWizardView.tsx) | Multi-step Form-I wizard component |
| **API Route** | [`src/app/api/claims/route.ts`](file:///d:/COALRR/coalrrnextjs/src/app/api/claims/route.ts) | HTTP POST handler |
| **DI Container** | [`src/infrastructure/di/Container.ts`](file:///d:/COALRR/coalrrnextjs/src/infrastructure/di/Container.ts) | Dependency injection registry |
| **Use Case** | [`src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts`](file:///d:/COALRR/coalrrnextjs/src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts) | Application business logic |
| **Adjudication Use Case** | [`src/application/use-cases/land-acquisition/claims/AdjudicateUnverifiedClaimUseCase.ts`](file:///d:/COALRR/coalrrnextjs/src/application/use-cases/land-acquisition/claims/AdjudicateUnverifiedClaimUseCase.ts) | Validates and links a register slice for an UNVERIFIED claim |
| **Rejection Use Case** | [`src/application/use-cases/land-acquisition/claims/RejectClaimUseCase.ts`](file:///d:/COALRR/coalrrnextjs/src/application/use-cases/land-acquisition/claims/RejectClaimUseCase.ts) | Audited rejection + slice release for re-file |
| **Adjudicate API** | [`src/app/api/claims/[id]/adjudicate/route.ts`](file:///d:/COALRR/coalrrnextjs/src/app/api/claims/[id]/adjudicate/route.ts) | Officer adjudication endpoint (`claim.adjudicate`) |
| **Reject API** | [`src/app/api/claims/[id]/reject/route.ts`](file:///d:/COALRR/coalrrnextjs/src/app/api/claims/[id]/reject/route.ts) | Officer rejection endpoint (`claim.reject`) |
| **Claim Repository** | [`src/infrastructure/persistence/repositories/PrismaClaimRepository.ts`](file:///d:/COALRR/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaClaimRepository.ts) | Database operations on `form_i_claim` |
| **Plot Repository** | [`src/infrastructure/persistence/repositories/PrismaPlotRepository.ts`](file:///d:/COALRR/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaPlotRepository.ts) | Database operations on `acquisition.plot_schedule` |
| **Schema** | [`prisma/schema.prisma`](file:///d:/COALRR/coalrrnextjs/prisma/schema.prisma) | Prisma ORM database models |

---

### 7. 📄 Signed Form-I Upload & Lock Semantics (`PUT /api/claims/[id]`)

- Initial wizard submission without a signed copy creates the claim in `CLAIM_STATES.DRAFTING` with `signed_form_i_doc_id = NULL`.
- In `FormIUploadWorkspaceModal`, uploading the scanned PDF via `DocumentUploader` stages the `file_record` (`module="SIGNED_FORM_I"`) without attaching it as submitted until the user explicitly clicks **Submit Signed Document**.
- `PrismaClaimRepository` (`findById`, `findAll`, `findByCitizen`) resolves `signed_form_i_doc_id` via `resolveSignedFormIDocId` (`src/shared/utils/claim.utils.ts`): the persisted `claims.form_i_claim.signed_form_i_doc_id` column is authoritative, and `file_attachment` fallback is ignored while the claim is in a draft state (`DRAFTING` / `DRAFT`).
- Clicking **Submit Signed Document** sends `PUT /api/claims/[id]` with `{ signed_form_i_doc_id }` only. `UpdateDraftClaimUseCase` verifies citizen ownership (IDOR guard), strict Zod allowlist (`updateDraftClaimSchema`), and lock state (`ecl_approval_status !== APPROVED`, `claim.signed_form_i_doc_id` not yet persisted, and state in `SIGNED_UPLOAD_ALLOWED_STATES`), transitions `state` to `CLAIM_STATES.UNIT_SUBMITTED`, preserves existing `statutory_declarations`, syncs the `SIGNED_FORM_I` `file_attachment`, and records an audit log via `Audit.logCustomAction`.
- Once `signed_form_i_doc_id` is persisted, all further edits and re-uploads are locked (`400 Claim is locked and cannot be edited`).

---

### 8. 🛡️ Citizen Portal Visibility Gates (Payment Progress & 21-Day SLA)

- **21-Day Statutory SLA (`isClaimPublicNoticePublished`)**: Newly submitted Form-I claims (`DRAFTING`, `UNIT_SUBMITTED`, `TITLE_SCRUTINY`, `TITLE_CLEARED`) have not yet had a Form-III public notice published. `CitizenDashboardColumns`, `CitizenDashboard`, `CitizenCapabilitiesService`, `ClaimTypes`, `FormIWizardView`, `GET /api/claims/publish-form-iii`, and `GET /api/citizen/claims/form-iii-batch` suppress the 21-day SLA countdown until the claim reaches `PUBLISHED` (or downstream post-publication states).
- **Payment Progress (`GET /api/citizen/payment-status`, `GET /api/citizen/claims/[id]/payment-status`)**: Payment status and the `Payment Progress` action button remain hidden (`disbursement_status: null`) until the claim has an actual linked disbursement order or an approved/published compensation payroll award line (`isPublishedPayrollAwardState`), and never fall back to orders belonging to other claims.

---

## 🔒 API Authorization (P0 Security Hardening)

| Endpoint | Guard | Notes |
| :--- | :--- | :--- |
| `GET /api/claims/[id]/download` | `getCurrentCitizen()` (ownership-checked) **or** `authorizeApi('claim.view')` | Mirrors the authorization of `GET /api/claims/[id]`: a citizen session may only download Form-I for its own claim (`citizen_id_hash` / `entry_by` match); staff require `claim.view`. |
| `GET /api/claims/land-loser/lookup` | `authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])` | KYC existence lookup (PAN/Aadhaar/EPIC) is no longer anonymous — uses the same claims-module permission array as `POST /api/claims`. |

Permission keys are seeded RBAC values (see `src/core/authorization/seed/seedRolesAndPermissions.ts`); no hardcoded role names are used.
