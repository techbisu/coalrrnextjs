# Phase 10 Plan 01 Summary: Form-V and Form-VI Document Engine Hydration & Download API

## 1. Executive Summary

Executed Wave 1 of Phase 10 (Plan 10.01), implementing the statutory Document Engine resolvers and download endpoints for CIL R&R Employment **Form-V** (Nominee Employment Application & Bio-Data) and **Form-VI** (Self Declaration of Relationship & ECL Employee Witness Certification).

Both resolvers handle dual persona paths seamlessly:
- **PAF Nominee**: Auto-populates PAF personal details from PAF family records, land owner records, or verified citizen profile.
- **External Nominee**: Nominees are NOT restricted to PAF members; supports external candidates nominated by landowners with direct resolution from `employment.nominee_pool`, `citizen.account`, or application data.

## 2. Key Changes & Implemented Artifacts

### 2.1 FormVResolver (`src/modules/document-engine/application/resolvers/FormVResolver.ts`)
- Implements `IDocumentResolver`.
- Resolves by `application_id`, `application_code`, or `pool_id`.
- Populates all 20 CIL statutory fields:
  1. `NomineeName` / `CandidateName`
  2. `FatherHusbandName` / `FatherName`
  3. `PermanentAddress`
  4. `PresentAddress`
  5. `NomineeDob` (DD/MM/YYYY) and `NomineeDobWords` (English words)
  6. `NomineeGender` (Male / Female / Transgender)
  7. `NomineeCategory` (General / SC / ST / OBC)
  8. `NomineeEducation`
  9. `TechnicalQualification`
  10. `WorkExperience`
  11. `IdentificationMarks`
  12. `VoterEpicNo`
  13. `NomineePan`
  14. `NomineeAadhaarMasked` (masked `XXXX-XXXX-1234`)
  15. `MaritalStatus`
  16. `NomineePhone`
  17. `RelativeInEcl`
  18. `ProjectName` & `AreaName`
  19. `ApplicationCode`
  20. `DateOfApplication`
- Hydrates statutory `LandScheduleTable` (with aliases `NominatedPlots`, `Plots`, `NomineePlotTable`) including `SlNo`, `NomineeName`, `LandownerName`, `RelationWithNominee`, `Mouza`, `JLNo`, `KhatianNo`, `PlotNo`, `TotalAreaAcres`, `AcquiredAreaAcres`, `ContributedAreaAcres`, `ShareRatio`, `DirectPurchaseArea`, `CBAArea`, `LAArea`, and `Remarks`.
- Prepopulates anti-fraud statutory declarations (past sales, past compensation, past employment in ECL, court disputes, and encumbrances).

### 2.2 FormVIResolver (`src/modules/document-engine/application/resolvers/FormVIResolver.ts`)
- Implements `IDocumentResolver`.
- Populates candidate relationship self-declarations (`CandidateName`, `NomineeFatherName`, present and permanent address components: village, post office, police station, district, state).
- Formats relationship description with participating landlosers.
- Embeds statutory affirmations:
  - `NeverEmployedDeclaration`: affirmation of no prior CIL/subsidiary appointment against land.
  - `XorMutualExclusivityAcknowledgment`: statutory affirmation that no cash compensation in lieu of employment has been drawn on pooled plots (BR-2 / BR-44).
- Hydrates 2 permanent ECL employee witness fields (`Witness1Name`, `Witness1Designation`, `Witness1UmNo`, `Witness1PlaceOfPosting` and `Witness2*`) with standard underscore blanks (`____________________`) when pending wet ink capture.

### 2.3 DocxGeneratorEngine Enhancements (`src/lib/engines/docx/generator.ts`)
- Preprocessing for `FORM-V-Template.docx`: image module conversion for `{NomineePhoto}`, dynamic row loop replacement for `{#LandScheduleTable}` in Table 1.
- Preprocessing for `Form-VI-Template.docx`: second-occurrence witness placeholder disambiguation (`Witness2Name`, `Witness2Designation`, `Witness2UMNo`, `Witness2PlaceOfPosting`).

### 2.4 Resolver Registration & DI (`src/modules/document-engine/application/ResolverRegistry.ts`, `src/infrastructure/di/modules/document-engine.di.ts`)
- Registered `FORM_V` and `FORM_VI` in `ResolverRegistry`.
- Exported `formVResolver` and `formVIResolver` from `document-engine.di.ts`.

### 2.5 Dual-Authorized Download API Routes
- `src/app/api/employment/documents/download-form-v/route.ts`
- `src/app/api/employment/documents/download-form-vi/route.ts`
- Strict dual-authorization:
  1. Internal staff: `authorizeApi(['employment.view', 'employment.apply', 'employment.approve', '*'])`
  2. Citizen portal fallback: `getCurrentCitizen()` verifying citizen's PAN matches candidate or contributing landowner.
- Supports both `format=docx` and `format=pdf` (via `PdfService.convertToPdf`).

## 3. Verification & Compliance
- `npx tsc --noEmit` passed with 0 errors across codebase.
- `ResolverRegistry.hasResolver('FORM_V')` and `ResolverRegistry.hasResolver('FORM_VI')` return `true`.
- Docx generation verified for both templates with binary buffer outputs (>178 KB for Form-V, >60 KB for Form-VI).
- Zero hardcoded magic strings; canonical authentication and security guards preserved.

## 4. Atomic Commits
- `28bb439`: `feat(phase-10): implement FormVResolver for 20-field statutory bio-data and plot table`
- `2a4c15b`: `feat(phase-10): implement FormVIResolver for relationship declaration and ECL witnesses`
- `f211ff0`: `feat(phase-10): register Form-V and Form-VI in ResolverRegistry and DI module`
- `fa8be48`: `feat(phase-10): author dual-authorized download routes for Form-V and Form-VI`

