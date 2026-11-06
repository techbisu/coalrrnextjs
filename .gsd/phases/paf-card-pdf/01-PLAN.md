---
phase: paf-card-pdf
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/modules/paf/services/PafCardFormatter.ts
  - src/modules/paf/services/PafCardPdfGenerator.ts
  - tests/unit/paf/PafCardPdfGenerator.test.ts
  - src/modules/paf/components/card/PafCardPrintSheet.tsx
  - src/app/api/paf/family/[id]/card/route.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "PAF Card can be generated as an ISO CR-80 A4 cutting & verification sheet and downloaded directly as a PDF without calling window.print()."
    - "Clicking 'Download PDF' in PafCardPrintSheet triggers an instant client-side binary download with filename 'ECL_PAF_Card_<pafId>_<cardNo>.pdf'."
    - "Server route GET /api/paf/family/[id]/card?format=pdf streams the compiled binary PDF document for both staff and citizen sessions."
    - "The generated PDF contains the Ministry of Coal & ECL header band, dual ISO CR-80 Front and Back cards with cutting dashed lines and fold guide, scannable QR code, DPDP Act 2023 consent statement, and 5 A4 statutory guidelines."
  artifacts:
    - "src/modules/paf/services/PafCardPdfGenerator.ts generates ISO CR-80 A4 cutting docket with front/back cards, bilingual header, and QR code using pdf-lib and qrcode."
    - "tests/unit/paf/PafCardPdfGenerator.test.ts validates PDF magic bytes, page geometry, card layout, and QR code embedding."
    - "src/modules/paf/components/card/PafCardPrintSheet.tsx invokes downloadPafCardPdf without calling window.print()."
    - "src/app/api/paf/family/[id]/card/route.ts streams PDF binary with Content-Disposition attachment header when format=pdf is requested."
---

# Plan 01: Direct ISO CR-80 PAF Card & A4 Docket PDF Generation & 1-Click Download

## Objective
Deliver direct client-side and server-streamed PDF generation for Project Affected Family (PAF) Identity Cards and A4 Statutory Dockets using the application's existing `pdf-lib` and `qrcode` libraries. This eliminates reliance on the browser's `window.print()` dialog for PDF downloads, ensuring exact millimeter physical specifications (ISO CR-80 standard: 85.6mm × 53.98mm) on an A4 cutting sheet with dotted boundary lines, front/back cards, bilingual header, scannable QR verification code, statutory disclaimers, and instant 1-click download.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/phases/paf-card-pdf/RESEARCH.md
- src/core/config/paf-card.config.ts
- src/modules/paf/services/PafCardFormatter.ts
- src/modules/paf/components/card/PafCardPrintSheet.tsx
- src/app/api/paf/family/[id]/card/route.ts

## Tasks

<task type="auto">
  <name>Implement PafCardPdfGenerator Domain Service & Formatter Extensions</name>
  <files>
    src/modules/paf/services/PafCardFormatter.ts
    src/modules/paf/services/PafCardPdfGenerator.ts
  </files>
  <action>
    1. In `src/modules/paf/services/PafCardFormatter.ts`:
       - Extend `FormattedPafCardData` interface with optional statutory card fields:
         - `category?: string` (e.g. 'HOMESTEAD_LOSER' | 'LAND_LOSER' | 'PAF_CENSUS')
         - `projectCode?: string` (e.g. 'ECL-SP-01')
         - `collieryName?: string` (e.g. 'Central Colliery')
         - `villageName?: string` (e.g. 'Sitarampur')
         - `issueDate?: string` (e.g. '05 Nov, 2026')
       - In `PafCardFormatter.formatCard(family, card)`:
         - Populate `category` from `family.category || family.census_category || cardData.category || 'HOMESTEAD_LOSER'`.
         - Populate `projectCode` from `family.project_code || family.project?.project_code || cardData.project_code || 'ECL-SP-01'`.
         - Populate `collieryName` from `family.colliery_name || family.colliery?.colliery_name || 'Central Colliery'`.
         - Populate `villageName` from `family.mouza?.mouza_name || family.village || 'Sitarampur'`.
         - Populate `issueDate` formatted as DD Mon, YYYY.

    2. Create `src/modules/paf/services/PafCardPdfGenerator.ts`:
       - Import `PDFDocument, rgb, StandardFonts` from `pdf-lib` and `QRCode` from `qrcode`.
       - Import `pafCardConfig` from `@/core/config/paf-card.config`.
       - Import type `FormattedPafCardData` from `./PafCardFormatter`.
       - Implement `generatePafCardDocketPdf(cardData: FormattedPafCardData): Promise<Uint8Array>`:
         a. Create document `const pdfDoc = await PDFDocument.create()`.
         b. Add single A4 page: `const page = pdfDoc.addPage([595.28, 841.89])` (standard A4 in points: 210mm × 297mm).
         c. Embed standard fonts: `const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica)` and `const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)`.
         d. Docket Header Band (top margin y: 800 to 740):
            - Title: "MINISTRY OF COAL - GOVERNMENT OF INDIA" (size 8, bold, slate-600).
            - Company: "EASTERN COALFIELDS LIMITED" (size 14, bold, `#0A2572`).
            - Subsidiary: "(A Govt. of India Undertaking & A Subsidiary of Coal India Ltd.)" (size 8, regular).
            - Right badge: "STATUTORY IDENTITY DOCKET" in filled rectangle with white text, plus Date: DD Mon YYYY.
            - Docket Title: "PROJECT AFFECTED FAMILY (PAF) IDENTITY CARD DOCKET" (size 11, bold).
            - Docket Subtitle: "Official Statutory Identification & Rehabilitation Record — Eastern Coalfields Limited" (size 8).
            - Dividing separator line across width.
         e. Paper Cutting & Lamination Boundary:
            - Scissor banner indicator: "✂ PAPER CUTTING & LAMINATION BOUNDARY — CUT CAREFULLY ALONG DASHED LINES".
            - Outer container box with dashed lines (`dashArray: [4, 3]`).
            - Two side-by-side ISO CR-80 cards (each 242.64 pt × 153.02 pt = 85.6mm × 53.98mm) separated by a 28 pt (10mm) vertical center fold zone.
            - Scissor marker corner badges and center fold indicator `╌ FOLD ╌`.
         f. Front Card (85.6mm × 53.98mm = 242.64 pt × 153.02 pt):
            - Top blue header band (`#0A2572`, height 24 pt) with white text: "EASTERN COALFIELDS LIMITED" (size 7 bold) and "PAF CARD" badge (size 6 bold).
            - Card body background: white with subtle border.
            - Holder passport photo frame (width 45 pt, height 55 pt): if valid image embedding fails or photo is null, draw clean photo box with avatar placeholder and "PHOTO" caption.
            - Holder details:
              - Name: `cardData.holderName` (size 7.5 bold, `#0A2572`).
              - Care of: `cardData.careOf` (size 6 regular).
              - Category: `cardData.category` (size 6 bold, badge style).
              - DOB & Gender: `${cardData.dobFormatted} | ${cardData.gender}` (size 5.5 regular).
              - Address / Village: `cardData.villageName` or truncated `cardData.fullAddress` (size 5.5 regular).
              - Project Code & Issue Date: `${cardData.projectCode} | ${cardData.issueDate}` (size 5.5 regular).
            - Scannable QR Code: Generate PNG data URL using `QRCode.toDataURL(cardData.qrCodeValue, { margin: 1, errorCorrectionLevel: 'M' })`, decode base64 to Uint8Array, embed via `pdfDoc.embedPng()`, and draw at (width 46 pt, height 46 pt).
            - Front Footer band: PAF ID in 4-4-4-4 formatted spaced typography (e.g. `cardData.securityIdentifier` or `4101 8472 9305 1640`) in size 7 bold font centered across card footer.
         g. Back Card (85.6mm × 53.98mm = 242.64 pt × 153.02 pt):
            - Top blue header band (`#0A2572`, height 24 pt) with white text: "EASTERN COALFIELDS LIMITED" (size 7 bold).
            - Issuing Authority text: "Issuing Authority: Eastern Coalfields Limited" (size 6 bold).
            - Holder Name & Location: `Head: ${cardData.holderName} | Mouza: ${cardData.villageName} | Colliery: ${cardData.collieryName}` (size 5.5 regular).
            - Statutory Rules & Consent:
              - "Statutory Scheme: CIL R&R Policy 2012 / Sec 4(1) DPDP Act 2023" (size 5.5 bold).
              - Consent statement: `cardData.consentStatement` (size 5 regular).
            - Verification Officer signature box: bordered rectangle with "Verification Officer / Competent Authority Signature & Stamp" (size 5).
            - Loss Instructions & Office Contact: English statutory loss clause and "Contact: Central Colliery Office, ECL" (size 5 regular).
         h. Verification & Metadata Summary Box:
            - Table box with PAF Family Reference, Card Number, and Security Token.
         i. Printing & Lamination Guidelines Box:
            - Header: "Printing, Cutting & Lamination Guidelines" with checkmark icon/marker.
            - All 5 statutory guidelines from `pafCardConfig.a4Sheet.guidelines` rendered in size 7 regular.
         j. Docket Footer:
            - Confidentiality text: "CONFIDENTIAL & PROPRIETARY — EASTERN COALFIELDS LIMITED (GOVT. OF INDIA)".
            - Doc ref: "COALRR NEXT-GEN R&R PORTAL · DOC REF: PAF-ID-DOCKET-A4".
         k. Return `await pdfDoc.save()`.

       - Implement helper `getPafCardPdfFilename(cardData: FormattedPafCardData): string`:
         - Returns `ECL_PAF_Card_${sanitizedPafId}_${sanitizedCardNo}.pdf`.
       - Implement client helper `downloadPafCardPdf(cardData: FormattedPafCardData, customFilename?: string): Promise<void>`:
         - Calls `generatePafCardDocketPdf(cardData)`.
         - Creates `Blob([pdfBytes], { type: 'application/pdf' })`.
         - Creates object URL via `URL.createObjectURL(blob)`.
         - Creates temporary `<a>` element with `download` attribute and clicks it, then cleans up URL.
       - AVOID: Using Devanagari or Bengali characters directly in `pdf-lib` without TTF fonts, as `StandardFonts.Helvetica` only supports WinAnsi (Latin-1) and throws encoding errors.
       - USE: Pure ASCII/Latin-1 strings and official English statutory clauses from `pafCardConfig`.
  </action>
  <verify>
    npx tsx -e "import { generatePafCardDocketPdf, getPafCardPdfFilename } from './src/modules/paf/services/PafCardPdfGenerator'; console.log('PafCardPdfGenerator exports verified:', typeof generatePafCardDocketPdf, typeof getPafCardPdfFilename);"
  </verify>
  <done>
    `PafCardPdfGenerator.ts` compiles cleanly, exports `generatePafCardDocketPdf`, `getPafCardPdfFilename`, and `downloadPafCardPdf`, with zero TypeScript compilation errors.
  </done>
</task>

<task type="auto">
  <name>Author Unit Test Suite for PAF Card PDF Generation</name>
  <files>
    tests/unit/paf/PafCardPdfGenerator.test.ts
  </files>
  <action>
    1. Create unit test `tests/unit/paf/PafCardPdfGenerator.test.ts` using Vitest:
       - Construct representative mock `FormattedPafCardData`:
         ```ts
         const mockCardData: FormattedPafCardData = {
           holderName: 'RAMESH CHANDRA MAHATO',
           careOf: 'C/o : LATE HARADHAN MAHATO',
           dobFormatted: 'DOB: 12 Aug, 1974',
           gender: 'Gender: Male',
           fullAddress: 'Address: Sitarampur, Paschim Bardhaman, West Bengal PIN: 713359',
           photoUrl: null,
           qrCodeValue: JSON.stringify({ paf_id: '4101847293051640', card_no: 'PAF-CARD-4101', head: 'RAMESH CHANDRA MAHATO' }),
           securityIdentifier: '4101 8472 9305 1640',
           issuingAuthority: 'Issuing Authority: Eastern Coalfields Limited',
           lossInstructionHi: '...',
           lossInstructionEn: 'The loss of this card should be reported immediately to the police and issuing Authority.',
           usageNotice: 'This card shall be used only for claiming applicable R&R benefits against land from ECL',
           consentStatement: 'User consent on capturing personal data has been obtained on 05/11/2026 11:30 AM',
           footerDisclaimer: 'This Card Shall be used only for claiming applicable R&R benefits against land from ECL.',
           pafId: '4101847293051640',
           cardNo: 'PAF-CARD-4101',
           cardType: 'HOMESTEAD_LOSER',
           cardStatus: 'ACTIVE',
           category: 'HOMESTEAD_LOSER',
           projectCode: 'ECL-SP-01',
           collieryName: 'Central Colliery',
           villageName: 'Sitarampur',
           issueDate: '05 Nov, 2026',
         }
         ```
       - Test 1: `generatePafCardDocketPdf` returns a non-empty `Uint8Array`.
       - Test 2: Output bytes start with `%PDF-1.` magic bytes (binary PDF structure verification).
       - Test 3: Load generated bytes using `PDFDocument.load(pdfBytes)`:
         - Document contains exactly 1 page (`pdfDoc.getPageCount() === 1`).
         - Page size is standard A4: width is `595.28` (approx 595 pt), height is `841.89` (approx 842 pt).
       - Test 4: Embedding QR code completes without throwing an error and adds valid image stream to the PDF dictionary.
       - Test 5: Verify filename formatting helper `getPafCardPdfFilename` sanitizes special characters and returns `ECL_PAF_Card_4101847293051640_PAF-CARD-4101.pdf`.
       - Test 6: Verify generation handles special characters in holder name and addresses gracefully without throwing WinAnsi encoding errors.
  </action>
  <verify>
    npx vitest run tests/unit/paf/PafCardPdfGenerator.test.ts
  </verify>
  <done>
    All unit test cases pass with 100% assertions satisfied.
  </done>
</task>

<task type="auto">
  <name>Wire 1-Click Client Download in UI & Enable Server-Side PDF Stream API</name>
  <files>
    src/modules/paf/components/card/PafCardPrintSheet.tsx
    src/app/api/paf/family/[id]/card/route.ts
  </files>
  <action>
    1. In `src/modules/paf/components/card/PafCardPrintSheet.tsx`:
       - Import `downloadPafCardPdf, getPafCardPdfFilename` from `@/modules/paf/services/PafCardPdfGenerator`.
       - Import `toast` from 'sonner' (or existing toast utility in project).
       - Update `handleDownloadPdf`:
         - Make it `async () => { ... }`.
         - Set `setIsExporting(true)`.
         - Wrap in `try ... catch ... finally`:
           - Call `await downloadPafCardPdf(cardData)`.
           - Show success toast: `toast.success('PAF Card PDF downloaded successfully')`.
           - Catch errors and display toast: `toast.error('Failed to generate PAF Card PDF')`.
           - In `finally`: set `setIsExporting(false)`.
         - REMOVE the `window.print()` and `document.title` manipulation inside `handleDownloadPdf`.
       - Preserve `handlePrint`:
         - Keep `window.print()` exclusively for the "Print Docket" button (`<Button onClick={handlePrint}>Print Docket</Button>`) so physical printers are still supported.
       - Update the "Download PDF" button:
         - Show spinning loader icon when `isExporting` is true (`isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />`).

    2. In `src/app/api/paf/family/[id]/card/route.ts`:
       - Import `generatePafCardDocketPdf, getPafCardPdfFilename` from `@/modules/paf/services/PafCardPdfGenerator`.
       - Import `getCurrentCitizen` from `@/core/authorization/utils/citizen-session` (or citizen auth helper).
       - In `GET(req: Request, ...)`:
         - Check query param: `const url = new URL(req.url); const format = url.searchParams.get('format')`.
         - Authorization gate:
           - First try `auth = await authorizeApi(PAF_PERMISSIONS.VIEW)`.
           - If staff auth fails, check citizen session `citizen = await getCurrentCitizen()`. If valid and authorized for this family/PAN, allow read access.
         - If `format === 'pdf'`:
           - Generate PDF bytes: `const pdfBytes = await generatePafCardDocketPdf(formattedCard)`.
           - Derive filename: `const filename = getPafCardPdfFilename(formattedCard)`.
           - Return binary stream:
             ```ts
             return new NextResponse(Buffer.from(pdfBytes), {
               status: 200,
               headers: {
                 'Content-Type': 'application/pdf',
                 'Content-Disposition': `attachment; filename="${filename}"`,
                 'Cache-Control': 'no-store, max-age=0',
               },
             })
             ```
         - If `format` is not 'pdf', retain standard JSON response returning `{ success: true, card, formattedCard }`.
  </action>
  <verify>
    npx vitest run tests/unit/paf/PafCardPdfGenerator.test.ts && npx tsc --noEmit
  </verify>
  <done>
    `PafCardPrintSheet.tsx` downloads PDF without invoking `window.print()`; `/api/paf/family/[id]/card?format=pdf` returns binary PDF stream with proper attachment headers; full TypeScript check passes with zero errors.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] User clicking "Download PDF" in `PafCardPrintSheet` receives an immediate `.pdf` file download without browser print modal.
- [ ] Generated PDF conforms to ISO CR-80 card standard (85.6mm × 53.98mm) on an A4 Cutting & Lamination sheet with front/back cards.
- [ ] Scannable QR code is embedded on the front card.
- [ ] Ministry of Coal & Eastern Coalfields Limited bilingual header, statutory disclaimers (CIL R&R Policy 2012, Sec 4(1) DPDP Act 2023), and 5 A4 guidelines are rendered.
- [ ] API endpoint `/api/paf/family/[id]/card?format=pdf` returns binary `application/pdf` stream.
- [ ] Zero TypeScript compilation errors (`npx tsc --noEmit`).
- [ ] All unit tests pass (`npx vitest run tests/unit/paf/PafCardPdfGenerator.test.ts`).

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero test regressions
