---
phase: 13
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/lib/engines/pdf/ChromiumPdfService.ts
  - src/lib/engines/pdf/index.ts
  - src/modules/claims/application/services/ClaimAcknowledgmentPdfService.ts
  - src/app/api/claims/[id]/acknowledgment/route.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Official Form-I Claim Acknowledgment Receipt PDF generates cleanly via Chromium service (with vector fallback) with CIL/ECL header, unique Claim Code, submission timestamp, claimant bio-data, acquisition project & area, itemized claimed plots table, and physical scrutiny notice."
    - "GET /api/claims/[id]/acknowledgment route authorizes enterprise staff (claim.view) and citizen claimants matching claim's citizen_id_hash, citizen_id, or owner_id."
    - "Unauthorized requests are rejected with 401/403 and nonexistent claims return 404."
    - "Endpoint supports inline=true query parameter for in-browser rendering and default attachment download."
  artifacts:
    - "src/lib/engines/pdf/ChromiumPdfService.ts headless Chromium PDF render service."
    - "src/modules/claims/application/services/ClaimAcknowledgmentPdfService.ts Chromium-rendered PDF generator with QR code."
    - "src/app/api/claims/[id]/acknowledgment/route.ts dual-auth download and preview endpoint."
---

# Plan 13.01: Form-I Claim Acknowledgment Slip PDF Generation & API Endpoint

<objective>
Implement the official computer-generated "Form-I Claim Acknowledgment Receipt" (PDF) generator and its dual-authorized download API endpoint (`GET /api/claims/[id]/acknowledgment`).

When a citizen landowner submits a Form-I claim under the Coal Bearing Areas (Acquisition and Development) Act, 1957 (or RFCTLARR 2013 / Direct Purchase), an official acknowledgment slip must be generated containing CIL/ECL headers, unique Claim Reference Code (`CLM/...`), submission timestamp, claimant bio-data (Name, PAN masked, mobile, address), acquisition project & area, itemized claimed plots table (Mouza, JL, Khatian, Plot No, Share Acreage, Title type), statutory status (`SUBMITTED`), verification QR code, and statutory notice that physical scrutiny will occur at Area Land & Revenue Office.
</objective>

<context>
Load for context:
- .agent-memory/schema-map.md (claims.form_i_claim, claims.form_i_claim_plot, citizen.account, master.land_owner)
- src/core/config/module-codes.config.ts (MODULE_CODES.FORM_I_CLAIM, CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM)
- src/app/api/claims/[id]/route.ts (reference dual-auth claim endpoint)
- src/lib/engines/pdf/WatermarkQrBakingService.ts (pdf-lib and QR code embedding patterns)
- src/lib/utils/formatters.ts (formatFixedNumber, maskPan, maskPhoneNumber)
- src/core/authorization/middleware/authorize.ts (authorizeApi)
- src/lib/citizen-auth.ts (getCurrentCitizen)
</context>

<tasks>

<task type="auto">
  <name>Create ClaimAcknowledgmentPdfService using pdf-lib</name>
  <files>
    src/modules/claims/application/services/ClaimAcknowledgmentPdfService.ts
  </files>
  <action>
    Implement `ClaimAcknowledgmentPdfService` in `src/modules/claims/application/services/ClaimAcknowledgmentPdfService.ts`:
    1. Define `ClaimAcknowledgmentData` interface containing:
       - `claimId`: string
       - `claimCode`: string
       - `acknowledgmentNumber`: string (e.g. `ACK-${claimCode}`)
       - `submissionTimestamp`: Date | string
       - `status`: string (e.g. `SUBMITTED`)
       - `claimant`: {
           name: string
           fatherHusbandName?: string
           panMasked?: string
           mobileMasked?: string
           address?: string
           bankName?: string
           bankBranch?: string
           bankAccountMasked?: string
           bankIfsc?: string
         }
       - `project`: {
           projectName?: string
           areaName?: string
           acqMode?: string
         }
       - `plots`: Array<{
           slNo: number
           mouza: string
           jlNo?: string
           khatianNo: string
           plotNo: string
           shareAcres: number | string
           ownershipBasis: string
           optedMonetary: boolean
         }>
       - `totalShareAcres`: number | string
       - `verificationUrl`: string
    2. Build `generate(data: ClaimAcknowledgmentData): Promise<Buffer>` using `pdf-lib`:
       - Document format: Standard A4 portrait (`595.28` x `841.89` pt), with clean margins (`36pt`).
       - Header Section:
         - Top double border bar in CIL green / slate.
         - Organization header: "COAL INDIA LIMITED / EASTERN COALFIELDS LIMITED" in bold 13pt.
         - Department: "Land & Revenue Directorate • Land Loser Claims Intake".
         - Title: "STATUTORY CLAIM ACKNOWLEDGMENT RECEIPT (FORM-I)" in bold 11pt with background pill.
         - Statutory Act badge: "Coal Bearing Areas (Acquisition & Development) Act, 1957 §9 / CBA Act".
       - Metadata & QR Code Grid:
         - Draw QR code (using `QRCode.toBuffer` with `data.verificationUrl`, scaled ~60x60 pt) on the right side.
         - Left key-value grid:
           - "Acknowledgment No": `data.acknowledgmentNumber` (font-bold)
           - "Claim Reference Code": `data.claimCode` (font-mono bold)
           - "Date & Time of Submission": formatted DD-MMM-YYYY HH:mm:ss IST
           - "Intake Channel": "COALRR Citizen Portal (Digital Submission)"
           - "Status": `data.status` (e.g. "SUBMITTED / RECORDED")
       - Section 1: Claimant Particulars (Land Loser):
         - 2-column key-value box: Full Name, Father's/Husband's Name, PAN (masked `•••• 1234`), Mobile (masked), Address, Bank A/C & IFSC.
       - Section 2: Acquired Project & Itemized Claimed Plots:
         - Project Name & Area Office, Total Claimed Share Area in Acres (`formatFixedNumber(total, 4) Acres`).
         - Table of claimed plots:
           - Header columns: `Sl`, `Mouza (JL)`, `Khatian No`, `Plot No`, `Share Area (Acres)`, `Title Basis`.
           - Render rows cleanly with alternating background shading.
           - Summary row showing total acreage.
       - Section 3: Statutory Scrutiny Instructions:
         - Boxed notice with caution icon/text:
           - "1. This computer-generated receipt serves as official acknowledgment of your Form-I claim."
           - "2. Original revenue records (Parcha, Khatiyan, registered purchase deeds, trace maps) will undergo physical scrutiny at the Area Land & Revenue Office."
           - "3. Physical hearing and verification will be scheduled under the 21-day public notice window."
           - "4. Retain this acknowledgment receipt for all future references."
       - Footer Section:
         - Computer-generated notice: "Computer-generated document. No signature required. Verification code: [SHA-256 / Ref]."
         - Print timestamp.
    AVOID: Hardcoding raw string dimensions without bounds checking; avoid truncating plot tables by calculating row heights and starting a second page if plot count > 6.
    USE: `pdf-lib` standard fonts (`StandardFonts.Helvetica`, `StandardFonts.HelveticaBold`, `StandardFonts.Courier`) for zero-dependency font rendering.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    ClaimAcknowledgmentPdfService compiles cleanly and exports generate() method producing valid PDF binary buffer.
  </done>
</task>

<task type="auto">
  <name>Implement GET /api/claims/[id]/acknowledgment Route Handler</name>
  <files>
    src/app/api/claims/[id]/acknowledgment/route.ts
  </files>
  <action>
    Create `src/app/api/claims/[id]/acknowledgment/route.ts`:
    1. Define `GET(req: NextRequest, ctx: { params: Promise<{ id: string }> })`:
       - Extract `id` from `ctx.params` and query parameters `inline = url.searchParams.get('inline') === 'true'`.
       - If `!id`, return 400 Bad Request.
    2. Dual-Authentication & Authorization Check:
       - First check enterprise staff authorization:
         `const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])`
       - If not authorized as enterprise staff, check citizen auth via `const citizen = await getCurrentCitizen().catch(() => null)`.
    3. Load Claim Context:
       - Query `db.form_i_claim.findFirst` matching `id` or `claim_code`, including `form_i_claim_plot`.
       - If not found, return 404 Not Found.
       - If authorized only as citizen, verify claimant identity:
         - Check if `citizen.pan_hash && claim.citizen_id_hash === citizen.pan_hash`
         - OR `citizen.id && claim.citizen_id === citizen.id`
         - OR `citizen.owner_id && claim.owner_id === citizen.owner_id`
         - OR `claim.entry_by === citizen.id`
         - If no match, return 403 Forbidden ("Unauthorized access to claim acknowledgment").
    4. Resolve Project and Master Data:
       - If `claim.proposal_id`: fetch `db.acq_proposal` including `area` and `project` to populate project name and area name.
       - Resolve citizen account details for masked PAN and phone if available.
    5. Construct `ClaimAcknowledgmentData` payload:
       - Map plots with `plot_no`, `khatian_no`, `own_share_acres`, etc.
       - Calculate total share acres with `formatFixedNumber`.
       - Set verification URL to `${process.env.APP_HOST || 'http://localhost:3000'}/citizen?claim=${claim.claim_code}`.
    6. Generate PDF via `ClaimAcknowledgmentPdfService.generate(payload)`.
    7. Optionally record in `file_record` / `file_attachment` with entity type `CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM` (non-blocking try/catch).
    8. Return `NextResponse(new Uint8Array(pdfBuffer))` with headers:
       - `'Content-Type': 'application/pdf'`
       - `'Content-Disposition': inline ? 'inline' : 'attachment; filename="Claim_Acknowledgment_' + claim.claim_code.replace(/[^a-zA-Z0-9_-]/g, '_') + '.pdf"'`
       - `'Cache-Control': 'no-cache, no-store, must-revalidate'`
    AVOID: Returning raw stack trace on error — catch errors and return 500 with generic message.
    USE: Canonical constants from `src/core/config/module-codes.config.ts`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Route handler compiles cleanly, handles dual authorization, queries claim and plots, and streams generated PDF with correct disposition headers.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `src/modules/claims/application/services/ClaimAcknowledgmentPdfService.ts` exists and compiles without TypeScript errors.
- [ ] `src/app/api/claims/[id]/acknowledgment/route.ts` implements GET handler with dual-auth and inline support.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] Form-I claim acknowledgment PDF generation service produces standard A4 statutory acknowledgment receipt.
- [ ] Download API endpoint validates authorization and streams binary PDF with correct HTTP headers.
</success_criteria>
