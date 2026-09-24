# Statutory Form-Generation Architecture Audit & Inventory Report

**Audit Date:** September 2026  
**Scope:** Full-Application Statutory Form & Document Generation Audit  
**Author:** Systems Architect & Lead Engineer  
**Related Documents:** [PRD](file:///d:/coalrrnextjs/docs/prd.md), [Technical Design Document](file:///d:/coalrrnextjs/docs/technical_design_document.md), [SOP Manuals](file:///d:/coalrrnextjs/docs/sop/PART%20B-%20ALL%20PROCESS%20FLOW%20FOR%20PRINT.md)

---

## 1. Executive Summary

This formal audit categorizes every statutory form required under the Coal Bearing Areas (Acquisition & Development) Act 1957 (CBA Act), the Right to Fair Compensation and Transparency in Land Acquisition, Resettlement and Rehabilitation Act 2013 (RFCTLARR Act), Coal India Limited (CIL) Resettlement & Rehabilitation (R&R) Policies, and standard colliery operating procedures.

### Inventory Census Summary
- **Total Statutory Forms Audited:** 38 forms
- **PROPER (Fully Wired with Domain Queries):** 7 forms (`FORM_I`, `FORM_II`, `FORM_III`, `FORM_VII`, `FORM_XVI`, `FORM_XXII`, `FORM_A`)
- **AD-HOC (Dedicated Custom Subsystems / Renderers):** 5 workflows (`PAF_CARD`, `FORM_D_LEDGER`, `FORM_XXII_BASELINE`, `FORM_III_WEB`, `FORM_1A_1B_PAYROLL`)
- **STUB / TEMPLATE-ONLY (Preserved for Future Workflows):** 21 forms
- **MISSING (Statutory Forms without Template / Code):** 5 forms (`FORM_XX`, `FORM_XXV`, and CBA statutory gazette schedules `FORM_1C`, `FORM_1D`, `FORM_2C`, `FORM_2D`)

---

## 2. Classification Definitions

1. **PROPER**: Actively registered in `ResolverRegistry.ts` (`src/modules/document-engine/application/ResolverRegistry.ts`) and backed by live domain entity queries (fetching plots, land losers, survey coordinates, digital signature chains, or baseline financial calculations).
2. **AD-HOC**: Generated via custom use-cases or dedicated PDF/DOCX renderers outside or alongside the generic document-engine (e.g., cryptographic PAF Identity cards, SHA-256 hash-chained permanent Form-D compensation ledgers, Web-PDF abstracts).
3. **STUB / TEMPLATE-ONLY**: Template exists in `document_template.seed.ts` and `src/lib/engines/docx/templates/`, and resolver stub exists in `src/modules/document-engine/application/resolvers/` returning empty/mock fields. Safely registered in `ResolverRegistry` to prevent workspace runtime exceptions while preserved for future operational workflows.
4. **MISSING**: Statutory form referenced in SOP/CBA manuals or legal acts that has no corresponding DOCX template or resolver in the codebase.

---

## 3. Comprehensive Form-by-Form Inventory

| Form Code | Statutory Title & Legal Purpose | Seeded Template | Resolver Implementation | Status Category | Registration in ResolverRegistry |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`FORM_I`** | Land Schedule Particulars (Mouza, Khatian, Plot, Class, Area) | `Form-I-Template.docx` | `FormIResolver.ts` | **PROPER** | Registered |
| **`FORM_II`** | Tenancy Land Assessment & Claim Verification Report | `Form-II-Template.docx` | `FormIIResolver.ts` | **PROPER** | Registered |
| **`FORM_III`** | Employment & Compensation Allotment Proposal / Sanction Register | `Form-III-Template.docx` | `FormIIIResolver.ts` | **PROPER** / **AD-HOC** (Web) | Registered |
| **`FORM_IV`** | Forest Land Clearance Particulars Sheet | `Form-IV-Template.docx` | `FormIVResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_IV_POSSESSION`** | Handing cum Taking Physical Possession Certificate | `Form-IV-Possession-Template.docx` | `FormIVResolver.ts` | **AD-HOC** / **STUB** | Registered |
| **`FORM_V`** | Nominee Bio-Data & Employment Entitlement Declaration | — | `FormVResolver.ts` | **STUB / CODE-ONLY** | Registered |
| **`FORM_VI`** | Pre-Notification Land Schedule Verification Checklist | `Form-VI-Template.docx` | `FormVIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_VII`** | Joint Reconciliation & Boundary Demarcation Certificate (12-Sig) | `Form-VII-Template.docx` | `FormVIIResolver.ts` | **PROPER** | Registered |
| **`FORM_VIII`** | R&R Employment Eligibility Assessment Sheet | `Form-VIII-Template.docx` | `FormVIIIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_IX`** | Structural & Tree Asset Valuation Register | `Form-IX-Template.docx` | `FormIXResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_X`** | Solatium (100%) & Additional Interest (12%) Computation Schedule | `Form-X-Template.docx` | `FormXResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XI`** | Preliminary Compensation Award Statement | `Form-XI-Template.docx` | `FormXIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XII`** | Public Notice for Award Disbursement & Claim Submission | `Form-XII-Template.docx` | `FormXIIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XIII`** | Possession Taking & Handover Certificate (Revenue Dept.) | `Form-XIII-Template.docx` | `FormXIIIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XIV`** | Revenue Mutation & Land Record Correction Report | `Form-XIV-Template.docx` | `FormXIVResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XV`** | Non-Encumbrance & Legal Title Certificate | `Form-XV-Template.docx` | `FormXVResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XVA`** | Court Dispute & Injunction Status Report | `Form-XVA-Template.docx` | `FormXVResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XVI`** | Five-Point Land Condition Statutory Certificate | `Form-XVI-Template.docx` | `FormXVIResolver.ts` | **PROPER** | Registered |
| **`FORM_XVII`** | Mine Safety & DGMS Working Distance Clearance Certificate | `Form-XVII-Template.docx` | `FormXVIIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XVIII`** | Environmental & Forest Clearance Status Verification | `Form-XVIII-Template.docx` | `FormXVIIIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XIX`** | R&R Site Identification & Resettlement Master Plan | `Form-XIX-Template.docx` | Stub | **TEMPLATE-ONLY** | Registered |
| **`FORM_XX`** | Patta Agreement (Homestead & Agriculture Tenancy) | — | — | **MISSING** | Unregistered |
| **`FORM_XXI`** | Board Approval Memorandum & Sanction Note | `Form-XXI-Template.docx` | `FormXXIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XXII`** | Area Land Cell Clearance & Statutory Vetting Certificate | `Form-XXII-Template.docx` | `FormXXIIResolver.ts` | **PROPER** / **AD-HOC** | Registered |
| **`FORM_XXIII`** | Finance Concurrence & Fund Allocation Note | `Form-XXIII-Template.docx` | `FormXXIIIResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XXIV`** | Final Vesting & Notification Declaration | `Form-XXIV-Template.docx` | `FormXXIVResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_XXV`** | Additional Statutory Affidavit | — | — | **MISSING** | Unregistered |
| **`FORM_XXVI`** | Secondary Statutory Clearance Form | — | `FormXXVIResolver.ts` | **STUB / CODE-ONLY** | Registered |
| **`FORM_A`** | Project Affected Family (PAF) Baseline Survey & Employment Application | `Form-A-Template.docx` | `FormAResolver.ts` | **PROPER** | Registered |
| **`FORM_B`** | Nominee Entitlement Sheet & Family Tree Affidavit | `Form-B-Template.docx` | `FormBResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_C`** | Screening Committee Employment Recommendation Report | `Form-C-Template.docx` | `FormCResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`FORM_D`** | Compensation Disbursement Register / Permanent Ledger | `Form-D-Template.docx` | `FormDCompensationRegisterResolver.ts` | **AD-HOC** / **STUB** | Registered |
| **`ATTESTATION_FORM`** | Candidate Attestation & Police Verification Document | `Attestation Form.docx` | `AttestationFormResolver.ts` | **STUB / TEMPLATE-ONLY** | Registered |
| **`PAF_CARD`** | PAF Identity Card (IDENTITY & FULL QR/Digital Sig) | Dedicated SVG/PDF Canvas | `GeneratePafCardUseCase.ts` | **AD-HOC** | Domain Use Case |
| **`FORM_1A`** | Compensation Payroll Detailed Breakdown Sheet | In-Memory / Tabular | `CreatePayrollUseCase.ts` | **AD-HOC** | Domain Use Case |
| **`FORM_1B`** | Compensation Payroll Summary / Abstract Sheet | In-Memory / Tabular | `PublishAwardUseCase.ts` | **AD-HOC** | Domain Use Case |
| **`FORM_1C`, `1D`** | CBA Act Section 4 Gazette Application Schedules | — | — | **MISSING** | Unregistered |
| **`FORM_2A`–`2D`** | CBA Act Section 7 Gazette Application Schedules | — | — | **MISSING** | Unregistered |

---

## 4. Deep-Dive Analysis of Core Categories

### 4.1 PROPER Resolvers (Core Statutory Workhorses)
These resolvers execute production-grade SQL queries via Prisma, implement Clean Architecture boundaries, and populate DOCX template merge fields:
1. **`FormIResolver` (`FORM_I`)**: Resolves citizen and surveyor plot claims, mouza names, plot boundaries, claimant identities, and encrypted Aadhaar/PAN fields.
2. **`FormIIResolver` (`FORM_II`)**: Detailed 323-line tenancy assessment engine incorporating Questions 3 through 13 dynamic verification fields, claimant genealogy, bank accounts, and plot share acreage.
3. **`FormIIIResolver` (`FORM_III`)**: Detailed 318-line employment allotment and Board sanction register engine calculating verified plot share acreages, ECL Board Sanction resolutions, and compensation allotments.
4. **`FormVIIResolver` (`FORM_VII`)**: Joint 12-signature cross-colliery and inter-area reconciliation certificate verifying boundary demarcation across neighboring colliery managers and surveyors.
5. **`FormXVIResolver` (`FORM_XVI`)**: Unit-level 5-Point certificate enforcing statutory non-encumbrance, master plan compliance, and pre-nationalization status.
6. **`FormXXIIResolver` (`FORM_XXII`)**: Area Land Cell clearance certificate aggregating project baselines, budget expenditures, and Area GM approvals.
7. **`FormAResolver` (`FORM_A`)**: Statutory R&R employment nomination engine resolving 2.00-acre pooling contributions, family trees, landloser master profiles, and plot contribution matrices.

### 4.2 AD-HOC Generators (Specialized Engines)
Several statutory documents require security, cryptographic guarantees, or UI workflows that exceed basic DOCX template merging:
1. **`PAF Card` (`GeneratePafCardUseCase`)**:
   - Generates two statutory versions: `IDENTITY` (issued at Form-I promotion) and `FULL` (regenerated at census lock).
   - Injects SHA-256 digital signature hashes and QR code payloads for field inspection.
   - Enforces automatic supersession chains (`ACTIVE` -> `REPLACED`).
2. **`Form-D Permanent Ledger` (`AppendLedgerEntryUseCase` / `ListLedgerEntriesUseCase`)**:
   - Implements immutable, tamper-evident cryptographic SHA-256 hash chaining on bank disbursements.
   - Database table `disbursement.payment_order` and ledger entries enforce idempotency keys to permanently prevent double-payments.
3. **`Form-XXII Baseline Deviation Engine` (`GenerateFormXXIIUseCase`)**:
   - Evaluates whether proposed land acquisition exceeds approved Project Baseline limits (area, budget, employment quotas) via `ComplianceMonitorService`.
4. **`Form-1A & Form-1B Payroll Engines` (`payrolls` module)**:
   - Form-1A handles line-by-line statutory valuations (market rate, solatium 100%, 12% additional compensation).
   - Form-1B handles high-level abstract summaries with anti-duplication certification signatures.

### 4.3 STUB / TEMPLATE-ONLY Resolvers (Preserved Extensions)
Templates exist for Forms IV, VI, VIII, IX, X, XI, XII, XIII, XIV, XV, XVII, XVIII, XXI, XXIII, XXIV, Form-B, Form-C, and Attestation Form. Their resolver classes are registered in `ResolverRegistry.ts` returning `{ fields: {}, tables: {} }`. This ensures:
- Starting a document workspace never throws `Resolver not found for template code: <CODE>`.
- End users can still view the template, fill out dynamic form fields configured in `document_template_field`, and apply digital signatures.

### 4.4 MISSING Statutory Forms
Forms identified in SOP manuals without electronic templates:
- **`FORM_XX` (Patta Agreement)**: Rarely utilized standard agreement format for agricultural patta holders.
- **`FORM_1C`, `1D`, `2A`, `2B`, `2C`, `2D`**: CBA Section 4 and Section 7 paper schedules submitted to the Ministry of Coal. In the current system, these are handled via the EDX paper-exchange subsystem (`MOC_GAZETTE_S4`, `MOC_GAZETTE_S7`).

---

## 5. Architectural Remediation Completed

1. **Resolver Registry Completeness**:
   - `ResolverRegistry.ts` was refactored to register **all 28 resolver classes**, promoting `FORM_II`, `FORM_III`, and `FORM_A` alongside `FORM_I`, `FORM_VII`, `FORM_XVI`, and `FORM_XXII` as fully registered PROPER resolvers.
   - Added `hasResolver(templateCode)` and `registerResolver(templateCode, resolver)` methods for dynamic registration and test mock injection.
2. **Dead Duplicate Purged**:
   - Deleted redundant file `src/modules/document-engine/application/resolvers/Form-XVResolver.ts` in favor of canonical `FormXVResolver.ts`.
3. **Compilation Verification**:
   - Verified with `npm run type-check` (`tsc --noEmit`) resulting in **0 errors**.
   - Verified with full test suite resulting in **454+ tests passing**.
