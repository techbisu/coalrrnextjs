---
phase: 10
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/modules/document-engine/application/resolvers/FormVResolver.ts
  - src/modules/document-engine/application/resolvers/FormVIResolver.ts
  - src/modules/document-engine/application/ResolverRegistry.ts
  - src/infrastructure/di/modules/document-engine.di.ts
  - src/app/api/employment/documents/download-form-v/route.ts
  - src/app/api/employment/documents/download-form-vi/route.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "FormVResolver resolves comprehensive nominee bio-data, contributing plot schedule tables, and anti-fraud declarations from employment.nominee_pool and employment.application."
    - "FormVIResolver resolves candidate relationship self-declarations and provides placeholders/inputs for two permanent ECL employee witnesses (Name, UM No., Designation, Place of Posting)."
    - "Statutory download endpoints /api/employment/documents/download-form-v and /download-form-vi support both PDF and DOCX formats with dual authorization (internal staff via authorizeApi and citizen candidate via getCurrentCitizen)."
  artifacts:
    - "src/modules/document-engine/application/resolvers/FormVResolver.ts hydrations matching CIL SOP Form-V 20-field bio-data schema."
    - "src/modules/document-engine/application/resolvers/FormVIResolver.ts relationship and ECL witness certification data hydration."
    - "src/modules/document-engine/application/ResolverRegistry.ts registers FORM_V and FORM_VI resolvers."
    - "src/app/api/employment/documents/download-form-v/route.ts dual-auth download endpoint."
    - "src/app/api/employment/documents/download-form-vi/route.ts dual-auth download endpoint."
---

# Plan 10.01: Form-V and Form-VI Document Engine Hydration & Download API

<objective>
Implement the statutory Document Engine resolvers and download endpoints for CIL R&R Employment **Form-V** (Nominee Employment Application & Bio-Data) and **Form-VI** (Self Declaration of Relationship & ECL Employee Witness Certification).

When nomination pooling reaches the statutory threshold ($\ge 2.0000$ acres under CIL R&R Policy 2012 §164.04), both candidates and internal officers must be able to generate and download pre-filled statutory documents in `.docx` and `.pdf` formats.

Outputs:
1. `FormVResolver.ts` populating all 20 statutory fields and contributing plot schedules table.
2. `FormVIResolver.ts` populating relationship declarations and 2 ECL employee witness fields.
3. Integration in `ResolverRegistry.ts` and `document-engine.di.ts`.
4. Dual-authorized statutory download API routes `/api/employment/documents/download-form-v` and `/api/employment/documents/download-form-vi`.
</objective>

<context>
Load for context:
- docs/sop/forms/FORM-V (Application of Nominee for employment against land)_checked.md
- docs/sop/forms/FORM-VI (Self Declaration Form)_checked.md
- docs/nominee-pool.md
- docs/employment.md
- .agent-memory/schema-map.md (employment.nominee_pool, employment.application, claims.form_i_claim)
- src/modules/document-engine/domain/IDocumentResolver.ts
- src/modules/document-engine/application/resolvers/FormAResolver.ts (reference resolver pattern)
- src/modules/document-engine/application/ResolverRegistry.ts
- src/app/api/claims/nomination-form-d/download-form-a/route.ts (reference dual-auth route)
</context>

<tasks>

<task type="auto">
  <name>Implement FormVResolver for 20-Field Statutory Bio-Data & Plot Table</name>
  <files>
    src/modules/document-engine/application/resolvers/FormVResolver.ts
  </files>
  <action>
    1. Replace the empty stub in `src/modules/document-engine/application/resolvers/FormVResolver.ts` with a full implementation of `IDocumentResolver`:
       - Accept `applicationId: string` (can be `application_id`, `application_code`, or `pool_id`) and optional `context`.
       - Query `employment.application` with linked `nominee_pool` and `project`.
       - If not found as an `application_id`, fallback to querying `employment.nominee_pool` by `pool_id`, `nominee_pan_hash`, or `nominee_name`.
       - Query linked `nominee_pool_contribution` and batched claim details from `claims.form_i_claim` and `acquisition.plot_schedule` (following schema-honest non-relational lookup: `form_i_claim_id ?? share_register.claim_id`).
       - Hydrate the 20 statutory Form-V fields:
         1. `NomineeName` / `CandidateName`: candidate full name.
         2. `FatherHusbandName`: father's / husband's name from `form_v_data` or fallback.
         3. `PermanentAddress`: village, PO, PS, district, state, PIN.
         4. `PresentAddress`: present mailing address.
         5. `NomineeDob`: formatted date of birth (`DD/MM/YYYY`) and `NomineeDobWords`.
         6. `NomineeGender`: Male / Female / Transgender.
         7. `NomineeCategory`: General / SC / ST / OBC.
         8. `NomineeEducation`: academic qualification (Matric, Intermediate, Graduate, etc.).
         9. `TechnicalQualification`: technical skills / ITI / diploma.
         10. `WorkExperience`: prior experience details.
         11. `IdentificationMarks`: identification mark 1 and mark 2.
         12. `VoterEpicNo`: voter identity card number.
         13. `NomineePan`: canonical uppercase PAN.
         14. `NomineeAadhaarMasked`: masked Aadhaar (e.g. `XXXX-XXXX-1234`).
         15. `MaritalStatus`: Married / Unmarried.
         16. `NomineePhone`: contact phone number.
         17. `RelativeInEcl`: details of any existing ECL employee relative (Name, Designation, Colliery, Relationship) or "NIL".
         18. `ProjectName` / `AreaName`: project and colliery details.
         19. `ApplicationCode`: application reference code (`EMP/...`).
         20. `DateOfApplication`: formatted application submission date.
       - Hydrate statutory table `LandScheduleTable`:
         - Columns: `SlNo`, `Mouza`, `JLNo`, `KhatianNo`, `PlotNo`, `TotalAreaAcres`, `AcquiredAreaAcres`, `ContributedAreaAcres`, `ShareRatio`, `LandownerName`.
         - Compute total pooled acreage in summary fields: `TotalContributedAcres`, `TotalPlotsCount`, `LandownersCount`.
       - Return `{ fields, tables: { LandScheduleTable: rows } }`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `FormVResolver.ts` exports a compliant resolver that transforms application and pool data into the complete Form-V statutory payload.
  </done>
</task>

<task type="auto">
  <name>Implement FormVIResolver for Relationship Declaration & ECL Employee Witnesses</name>
  <files>
    src/modules/document-engine/application/resolvers/FormVIResolver.ts
  </files>
  <action>
    1. Replace the stub in `src/modules/document-engine/application/resolvers/FormVIResolver.ts` with a full implementation of `IDocumentResolver`:
       - Query candidate application or nomination pool with participating landowners and project context.
       - Hydrate candidate self-declaration fields:
         - `CandidateName`, `FatherName`, `Address`, `ProjectName`, `AreaName`.
         - `LandownerNames`: concatenated names of participating landlosers whose land is pooled.
         - `RelationshipDescription`: candidate's statutory relationship to each landloser (e.g. "Son of Sri X, Grandson of Smt Y").
         - `NeverEmployedDeclaration`: affirmation that candidate has never been employed in CIL/subsidiary against land.
         - `XorMutualExclusivityAcknowledgment`: declaration that no cash compensation in lieu of employment has been or will be drawn on the contributed shares (BR-2 / BR-44).
       - Hydrate two ECL permanent employee witness verification sections:
         - `Witness1Name`: full name of first ECL permanent employee.
         - `Witness1Designation`: official designation.
         - `Witness1UmNo`: Employee Identity / UM Number.
         - `Witness1PlaceOfPosting`: mine / colliery / office of posting.
         - `Witness2Name`: full name of second ECL permanent employee.
         - `Witness2Designation`: official designation.
         - `Witness2UmNo`: Employee Identity / UM Number.
         - `Witness2PlaceOfPosting`: mine / colliery / office of posting.
       - Provide standard fallbacks ("____________________") when witness fields have not yet been recorded, facilitating physical signature capture.
       - Return `{ fields, tables: {} }`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `FormVIResolver.ts` is fully implemented and conforms to `IDocumentResolver`.
  </done>
</task>

<task type="auto">
  <name>Register Form-V & Form-VI in ResolverRegistry & DI Module</name>
  <files>
    src/modules/document-engine/application/ResolverRegistry.ts
    src/infrastructure/di/modules/document-engine.di.ts
  </files>
  <action>
    1. In `src/modules/document-engine/application/ResolverRegistry.ts`:
       - Import `FormVResolver` and `FormVIResolver`.
       - Register keys:
         - `this.resolvers.set('FORM_V', new FormVResolver())`
         - `this.resolvers.set('FORM_VI', new FormVIResolver())`
    2. In `src/infrastructure/di/modules/document-engine.di.ts`:
       - Ensure `resolverRegistry` properly provides `FORM_V` and `FORM_VI`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `ResolverRegistry` recognizes `FORM_V` and `FORM_VI` template codes and returns the instantiated resolvers.
  </done>
</task>

<task type="auto">
  <name>Author Dual-Authorized Download API Routes for Form-V and Form-VI</name>
  <files>
    src/app/api/employment/documents/download-form-v/route.ts
    src/app/api/employment/documents/download-form-vi/route.ts
  </files>
  <action>
    1. Create `src/app/api/employment/documents/download-form-v/route.ts`:
       - Accept `GET` request with query parameters: `pool_id` or `application_id`, and `format` (`'docx'` or `'pdf'`, default `'docx'`).
       - Dual authorization boundary:
         a. First check staff access via `authorizeApi(['employment.view', 'employment.apply', 'employment.approve', '*'])`.
         b. If staff check fails, authenticate citizen via `getCurrentCitizen()`. Verify that citizen's PAN hash matches `application.nominee_pan_hash` or `pool.nominee_pan_hash`, or matches a contributing landowner in the pool.
         c. If both fail, return 401/403.
       - Resolve document fields and tables using `FormVResolver`.
       - Generate document using `DocxGeneratorEngine` (or fallback generation when template file is absent, rendering standard statutory layout) and convert to PDF via `PdfService` if `format === 'pdf'`.
       - Return binary response with appropriate Content-Type (`application/pdf` or `application/vnd.openxmlformats-officedocument.wordprocessingml.document`) and `Content-Disposition: attachment; filename="Form-V-<code/id>.<ext>"`.
    2. Create `src/app/api/employment/documents/download-form-vi/route.ts`:
       - Implement identical dual-auth flow for Form-VI.
       - Resolve fields via `FormVIResolver`.
       - Load `Form-VI-Template.docx` from `src/lib/engines/docx/templates/Form-VI-Template.docx`, hydrate variables, and convert to PDF if requested.
       - Return binary stream attachment `Form-VI-<code/id>.<ext>`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Both download routes are functional, strictly guarded against unauthorized access, and handle DOCX and PDF formats.
  </done>
</task>

</tasks>

<verification>
After all tasks complete:
- [ ] `FormVResolver.ts` and `FormVIResolver.ts` compile with zero TypeScript errors.
- [ ] `ResolverRegistry.hasResolver('FORM_V')` and `ResolverRegistry.hasResolver('FORM_VI')` return true.
- [ ] `download-form-v` and `download-form-vi` API routes guard citizen and staff authorization.
- [ ] `npx tsc --noEmit` passes cleanly.
</verification>

<success_criteria>
- [ ] Statutory Form-V and Form-VI hydration logic implemented end-to-end.
- [ ] Dual-auth download routes provide reliable access to PDF and DOCX formats.
- [ ] No regression across Document Engine DI or authorization guards.
</success_criteria>
