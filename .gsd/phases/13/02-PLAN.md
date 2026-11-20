---
phase: 13
plan: "02"
wave: 1
depends_on: []
files_modified:
  - src/modules/employment/application/services/NomineeAcknowledgmentPdfService.ts
  - src/app/api/employment/documents/download-acknowledgment/route.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Official Nominee Application Acknowledgment Receipt PDF generates cleanly via Chromium service (with vector fallback) with ECL header, Application Code, nomination pool reference, candidate bio-data, total pooled acreage, itemized contributing plots table, and 2 ECL witness execution instructions."
    - "GET /api/employment/documents/download-acknowledgment route resolves application context by application_id or pool_id, and authorizes enterprise staff (employment.view) or candidate citizen/contributing landowner."
    - "Unauthorized requests are rejected with 401/403 and nonexistent records return 404."
    - "Endpoint supports inline=true query parameter for in-browser rendering and default attachment download."
  artifacts:
    - "src/modules/employment/application/services/NomineeAcknowledgmentPdfService.ts Chromium-rendered PDF generator with QR code."
    - "src/app/api/employment/documents/download-acknowledgment/route.ts dual-auth download and preview endpoint."
---

# Plan 13.02: Form-V & Form-VI Nominee Application Acknowledgment Slip PDF Generation & API Endpoint

<objective>
Implement the official computer-generated "Nomination Application Acknowledgment Receipt" (PDF) generator and its dual-authorized download API endpoint (`GET /api/employment/documents/download-acknowledgment`).

When a citizen candidate completes submission of their Form-V Nominee Employment Application (backed by a nomination pool satisfying the $\ge 2.0000$ acres statutory quota under CIL R&R Policy 2012 §164.04), an official computer-generated acknowledgment slip must be generated. It contains ECL Personnel/L&RE headers, unique Application Code (`EMP/...`), submission timestamp, candidate bio-data (Name, DOB, calculated age, category, father's name, PAN), nomination pool reference, total pooled acreage, itemized contributing plots table, close relative in ECL declaration summary, statutory status (`SUBMITTED`), verification QR code, and mandatory statutory instructions for physical wet-ink signing of Form-V/VI with 2 permanent colliery employee witnesses.
</objective>

<context>
Load for context:
- .agent-memory/schema-map.md (employment.application, employment.nominee_pool, employment.nominee_pool_contribution, master.project)
- src/core/config/module-codes.config.ts (MODULE_CODES.EMPLOYMENT_APP, CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION, CHECKABLE_ENTITY_TYPES.NOMINEE_POOL)
- src/app/api/employment/documents/download-form-v/route.ts (reference dual-auth and document generation endpoint)
- src/lib/engines/pdf/WatermarkQrBakingService.ts (pdf-lib and QR code embedding patterns)
- src/lib/utils/formatters.ts (formatFixedNumber, maskPan, maskPhoneNumber)
- src/core/authorization/middleware/authorize.ts (authorizeApi)
- src/lib/citizen-auth.ts (getCurrentCitizen)
</context>

<tasks>

<task type="auto">
  <name>Create NomineeAcknowledgmentPdfService using pdf-lib</name>
  <files>
    src/modules/employment/application/services/NomineeAcknowledgmentPdfService.ts
  </files>
  <action>
    Implement `NomineeAcknowledgmentPdfService` in `src/modules/employment/application/services/NomineeAcknowledgmentPdfService.ts`:
    1. Define `NomineeAcknowledgmentData` interface containing:
       - `applicationId`: string
       - `applicationCode`: string
       - `poolId`: string
       - `acknowledgmentNumber`: string (e.g. `ACK-${applicationCode}`)
       - `submissionTimestamp`: Date | string
       - `status`: string (e.g. `SUBMITTED`)
       - `candidate`: {
           name: string
           fatherGuardianName?: string
           dob?: string
           calculatedAgeYears?: number
           calculatedAgeMonths?: number
           gender: string
           category: string
           panMasked?: string
           phoneMasked?: string
           address?: string
           education?: string
         }
       - `pooling`: {
           projectName?: string
           projCd?: string
           areaName?: string
           primaryLandownerName?: string
           relationshipWithLandloser?: string
           totalPooledAcreage: number | string
           quotaThresholdMet: boolean
         }
       - `contributingPlots`: Array<{
           slNo: number
           landownerName: string
           mouza?: string
           khatianPlot?: string
           contributedAcres: number | string
           shareRegisterRef?: string
         }>
       - `relativeDeclaration`: {
           hasRelativeInECL: boolean
           relativeDetails?: string
         }
       - `verificationUrl`: string
    2. Build `generate(data: NomineeAcknowledgmentData): Promise<Buffer>` using `pdf-lib`:
       - Document format: Standard A4 portrait (`595.28` x `841.89` pt), with clean margins (`36pt`).
       - Header Section:
         - Top double border bar in ECL purple / slate.
         - Organization header: "COAL INDIA LIMITED / EASTERN COALFIELDS LIMITED" in bold 13pt.
         - Department: "Personnel & Industrial Relations Directorate • Land & Revenue Department".
         - Title: "NOMINATION APPLICATION ACKNOWLEDGMENT RECEIPT (FORM-V & FORM-VI)" in bold 11pt with background badge.
         - Statutory Policy: "Under Coal India R&R Policy 2012 §164.04 (Nomination Against Acquired Land)".
       - Metadata & QR Code Grid:
         - Draw QR code (using `QRCode.toBuffer` with `data.verificationUrl`, scaled ~60x60 pt) on the top right.
         - Left key-value grid:
           - "Acknowledgment Slip No": `data.acknowledgmentNumber` (font-bold)
           - "Application Reference Code": `data.applicationCode` (font-mono bold)
           - "Nomination Pool ID": `data.poolId`
           - "Submission Timestamp": formatted DD-MMM-YYYY HH:mm:ss IST
           - "Application Stage": "SUBMITTED / PENDING SCRUTINY & PHYSICAL ATTESTATION"
       - Section 1: Nominee Candidate Particulars:
         - 2-column key-value box: Full Name, Father's/Guardian's Name, DOB & Age (`${years} yrs, ${months} mos`), Gender, Category (Gen/SC/ST/OBC), PAN (masked), Mobile (masked), Address, Highest Education.
       - Section 2: Nomination Land Holding & Contributing Plots:
         - Colliery Project Name & Area Office, Primary Landowner Name & Relationship.
         - Total Pooled Acreage: `formatFixedNumber(data.pooling.totalPooledAcreage, 4) Acres` with statutory status badge ("STATUTORY QUOTA $\ge 2.0000$ ACRES MET").
         - Contributing plots schedule table:
           - Header columns: `Sl`, `Contributing Landowner / PAF Head`, `Mouza`, `Plot / Khatian`, `Pooled Area (Acres)`.
           - Render rows with clean borders and alternating row shading.
       - Section 3: Statutory Declarations Summary:
         - Close relative in ECL declaration: Yes / No indicator with relative name/designation/colliery if declared.
         - Anti-fraud declaration: "The candidate and landowners have certified that no prior employment has been availed against the contributing plots."
       - Section 4: Mandatory Statutory Execution Instructions:
         - Boxed notice with clear step-by-step guidance:
           - "1. Download the pre-filled Form-V and Form-VI documents from the Citizen Portal."
           - "2. Execute wet-ink signatures of candidate and contributing landowners."
           - "3. Obtain witness signatures, designations, and UM numbers of two (2) permanent colliery employee witnesses of ECL."
           - "4. Upload scanned PDF copies in the Statutory Document Center within 15 calendar days."
       - Footer Section:
         - Computer-generated tamper notice & print timestamp.
    AVOID: Relying on OS fonts or unverified font metrics.
    USE: `pdf-lib` standard fonts with clean layout pagination if content extends.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    NomineeAcknowledgmentPdfService compiles cleanly and exports generate() method producing valid PDF binary buffer.
  </done>
</task>

<task type="auto">
  <name>Implement GET /api/employment/documents/download-acknowledgment Route Handler</name>
  <files>
    src/app/api/employment/documents/download-acknowledgment/route.ts
  </files>
  <action>
    Create `src/app/api/employment/documents/download-acknowledgment/route.ts`:
    1. Define `GET(req: NextRequest)`:
       - Extract query parameters: `targetId = url.searchParams.get('application_id') || url.searchParams.get('pool_id') || url.searchParams.get('id') || ''`.
       - Extract `inline = url.searchParams.get('inline') === 'true'`.
       - If `!targetId`, return 400 Bad Request ("Missing required parameter: application_id or pool_id").
    2. Dual-Authentication & Authorization Check:
       - Check enterprise staff authorization:
         `const auth = await authorizeApi(['employment.view', 'employment.apply', 'employment.approve', '*'])`
       - Let `isAllowed = auth.success`.
    3. Load Application and Pool Context:
       - Query `db.application.findFirst` matching `targetId` (by `application_id`, `application_code`, or `pool_id`), including `nominee_pool` (with `nominee_pool_contribution.share_register`, `land_owner`), and `project`.
       - If not found, attempt query on `db.employment_nominee_pool.findFirst` matching `targetId`, including `application` (take 1, orderBy entry_ts desc), `nominee_pool_contribution.share_register`, and `land_owner`.
       - If neither found, return 404 Not Found.
    4. Citizen Authorization Verification (if not enterprise staff):
       - If `!isAllowed`:
         - Call `const citizen = await getCurrentCitizen().catch(() => null)`.
         - If citizen exists:
           - Check candidate PAN match (`citizen.pan_hash` or `hashPAN(citizen.pan_number)` against `app?.nominee_pan_hash` or `pool?.nominee_pan_hash`).
           - Check candidate owner ID (`citizen.owner_id === app?.nominee_owner_id || citizen.owner_id === pool?.owner_id`).
           - Check contributing landowner match (`nominee_pool_contribution` linking to citizen's claim or owner_id).
           - If matched, set `isAllowed = true`.
       - If still not allowed, return 401/403 Unauthorized ("Unauthorized to download Nominee Application acknowledgment").
    5. Construct `NomineeAcknowledgmentData` payload:
       - Extract candidate bio-data from `app.form_v_data` or `app` model fields.
       - Calculate age in years and months from `dob`.
       - Format contributing plots and landowner names.
       - Set verification URL to `${process.env.APP_HOST || 'http://localhost:3000'}/citizen?app=${app?.application_code || pool?.pool_id}`.
    6. Generate PDF via `NomineeAcknowledgmentPdfService.generate(payload)`.
    7. Optionally record in `file_record` / `file_attachment` with entity type `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION` (non-blocking try/catch).
    8. Return `NextResponse(new Uint8Array(pdfBuffer))` with headers:
       - `'Content-Type': 'application/pdf'`
       - `'Content-Disposition': inline ? 'inline' : 'attachment; filename="Nomination_Acknowledgment_' + (app?.application_code || targetId).replace(/[^a-zA-Z0-9_-]/g, '_') + '.pdf"'`
       - `'Cache-Control': 'no-cache, no-store, must-revalidate'`
    AVOID: Unhandled null pointers on candidate bio-data or missing pool contributions.
    USE: Canonical constants from `src/core/config/module-codes.config.ts`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Route handler compiles cleanly, handles dual authorization, queries application and pool data, and streams generated PDF with correct headers.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `src/modules/employment/application/services/NomineeAcknowledgmentPdfService.ts` exists and compiles without TypeScript errors.
- [ ] `src/app/api/employment/documents/download-acknowledgment/route.ts` implements GET handler with dual-auth and inline support.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] Nominee application acknowledgment PDF generation service produces standard A4 statutory acknowledgment receipt.
- [ ] Download API endpoint validates authorization and streams binary PDF with correct HTTP headers.
</success_criteria>
