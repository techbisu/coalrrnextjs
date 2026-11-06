# Research Findings: PAF Card PDF Generation & Browser Print Remediation

**Date:** 2026-11-05  
**Topic:** Replace `window.print()` in PAF Card "Download PDF" button with direct PDF document download.  
**Target Components:**
- `src/modules/paf/components/card/PafCardPrintSheet.tsx`
- `src/modules/paf/components/card/PafDigitalCard.tsx`
- `src/app/citizen/family/CitizenFamilyView.tsx`
- `src/modules/paf/components/card/PafCardModal.tsx`
- `src/app/citizen/components/CitizenPafModal.tsx`
- `src/app/api/paf/family/[id]/card/route.ts`

---

## 1. Existing PDF Libraries & Utilities in the Codebase

### Installed Packages (`package.json`)
| Package | Version | Status in Codebase | Applicability for PAF Card PDF |
|---|---|---|---|
| `pdf-lib` | `^1.17.1` | **Installed & Actively Used** | **Recommended.** Pure TypeScript/JS, runs in both Node.js & browser, zero native dependencies, exact millimeter layout, embeds PNG/JPG/QR codes. |
| `qrcode` | `^1.5.4` | **Installed & Actively Used** | Used across the app (`PafDigitalCard`, `WatermarkQrBakingService`, `PrepareFileDownloadUseCase`). Generates PNG buffer or data URL for `pdf-lib`. |
| `sharp` | `^0.34.3` | **Installed & Actively Used** | Server-side image converter (can convert `/logo.svg` to PNG if needed for embedding). |
| `docxtemplater` | `^3.69.0` | **Installed & Actively Used** | Used for DOCX mail-merge in document-engine (`FormAResolver`, `FormIResolver`). Not suitable for CR-80 cards. |
| `libreoffice-convert` | `^1.8.1` | **Installed & Actively Used** | Used in `PdfService` and `LibreOfficeConversionAdapter` to convert DOCX -> PDF by spawning `soffice.exe`. Fails if LibreOffice is not installed on OS. Not suitable for in-browser client download. |
| `jspdf` | None | Not Installed | N/A |
| `html2canvas` | None | Not Installed | N/A |
| `puppeteer` | None | Not Installed | N/A |
| `@react-pdf/renderer` | None | Not Installed | N/A |

### Existing PDF Implementation Patterns in Codebase
1. **Statutory Award Schedule & Form-XI PDF Generation (`src/app/api/payrolls/[id]/export/route.ts:41-86`)**:
   - Directly imports `PDFDocument, StandardFonts, rgb` from `pdf-lib`.
   - Creates document: `const pdfDoc = await PDFDocument.create()`.
   - Adds A4 page: `const page = pdfDoc.addPage([595.28, 841.89])`.
   - Embeds fonts: `await pdfDoc.embedFont(StandardFonts.Helvetica)`.
   - Draws statutory headings, metadata, table rows, and authority signatures.
   - Saves: `const pdfBytes = await pdfDoc.save()`.
   - Returns stream: `new NextResponse(Buffer.from(pdfBytes), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="...' } })`.
2. **Statutory Watermark & Verification QR Code Baking (`src/lib/engines/pdf/WatermarkQrBakingService.ts:1-137`)**:
   - Uses `pdf-lib` and `qrcode`:
     ```ts
     const qrCodeBuffer = await QRCode.toBuffer(verificationUrl, { margin: 1, scale: 4 });
     const qrImage = await pdfDoc.embedPng(new Uint8Array(qrCodeBuffer));
     ```
   - Uses `page.drawRectangle`, `page.drawLine`, `page.drawText`, `page.drawImage` to stamp pages.
3. **Download File Watermarking (`src/modules/file-management/application/use-cases/PrepareFileDownloadUseCase.ts:124-180`)**:
   - Dynamically stamps PDFs during file downloads using `pdf-lib`.

---

## 2. Current PAF Card Download Implementation Inspection

### The Problem in `PafCardPrintSheet.tsx` (lines 23-38)
```tsx
  const handleDownloadPdf = () => {
    setIsExporting(true)
    const originalTitle = document.title
    const sanitizedPafId = (cardData.pafId || 'PAF').replace(/[^a-zA-Z0-9_-]/g, '_')
    const sanitizedCardNo = (cardData.cardNo || 'CARD').replace(/[^a-zA-Z0-9_-]/g, '_')
    
    // Set document title so the browser default PDF filename matches the statutory identifier
    document.title = `ECL_PAF_Docket_${sanitizedPafId}_${sanitizedCardNo}`
    
    // Allow React state update to register then trigger browser print stream
    setTimeout(() => {
      window.print()
      setIsExporting(false)
      document.title = originalTitle
    }, 150)
  }
```
- Both **"Download PDF"** and **"Print Docket"** trigger `window.print()`.
- This causes the browser's native print modal to appear, asking the user to choose a destination (printer or "Save as PDF").
- In many browsers and mobile views, CSS `@media print` rules fail to preserve exact background colors or margins, and users have to manually uncheck headers/footers in the print dialog.

### Callers of `PafCardPrintSheet`
1. `src/modules/paf/components/card/PafCardModal.tsx`:
   - Line 150: `<PafCardPrintSheet cardData={formattedData} />` (in Tab 2 "a4").
2. `src/app/citizen/family/CitizenFamilyView.tsx`:
   - Line 514: `<PafCardPrintSheet cardData={formattedCardData} />` (in Tab 4 "docket").
3. `src/app/citizen/components/CitizenPafModal.tsx`:
   - Line 257: `<PafCardPrintSheet cardData={formattedCardData} />` (in Tab 3 "print").

Because all three locations render `<PafCardPrintSheet cardData={...} />`, updating `PafCardPrintSheet.tsx` to directly download a generated PDF solves the problem uniformly across all citizen and staff views!

---

## 3. Recommended Architecture & Implementation Approach

### Core Design: `pdf-lib` + `qrcode`
We can implement a dedicated domain service:
`src/modules/paf/services/PafCardPdfGenerator.ts`

This service:
1. Is pure TypeScript, isomorphic (can be called client-side in React or server-side in Next.js API route).
2. Takes `cardData: FormattedPafCardData` (already generated by `PafCardFormatter.formatCard`).
3. Uses `pdf-lib` to create an A4 sheet (`595.28` pt × `841.89` pt) matching `pafCardConfig.a4Sheet` and CR-80 physical dimensions (`85.6mm` × `53.98mm` = `242.6` pt × `153.0` pt):
   - **Docket Header**: ECL Title, Statutory Identity Docket badge, date, docket title & subtitle.
   - **Cutting & Folding Boundary**: Dotted guide lines (`dashArray: [4, 3]`), scissor markers, and center fold line.
   - **Front Card (85.6mm × 53.98mm)**:
     - Blue header band (`#0A2572`) with "EASTERN COALFIELDS LIMITED" and "PAF CARD".
     - Holder passport photo frame (embedded JPG/PNG if `cardData.photoUrl` or clean placeholder).
     - Personal details: Holder Name, C/o, DOB, Gender, Full Address.
     - Scannable QR Code: Generated via `QRCode.toDataURL(cardData.qrCodeValue)` and embedded with `pdfDoc.embedPng`.
     - Security Identifier footer: 16-digit 4-4-4-4 formatted string (e.g. `4101 8472 9305 1647`).
   - **Back Card (85.6mm × 53.98mm)**:
     - Blue header band (`#0A2572`) with "EASTERN COALFIELDS LIMITED".
     - Issuing Authority & Card Policy text.
     - Loss Instructions (English statutory clause).
     - Usage Notice: "This card shall be used only for claiming applicable R&R benefits against land from ECL".
     - Consent & Legal Disclaimer: "User consent obtained on {datetime}".
   - **Verification & Metadata Summary Box**: 2-column table with PAF Family Reference, Card Number, and Security Token.
   - **Printing & Lamination Guidelines**: All 5 statutory guidelines from `pafCardConfig.a4Sheet.guidelines`.
   - **Confidentiality Footer**: Statutory disclaimers and document reference.

### Important Finding Regarding Fonts & Unicode
`StandardFonts.Helvetica` and `StandardFonts.HelveticaBold` in `pdf-lib` only support the **WinAnsi** (Latin-1) character set.
Attempting to draw Devanagari or Bengali characters (e.g. `"ईस्टर्न कोलफील्ड्स लिमिटेड"` or `"इस कार्ड के खो जाने..."`) with `drawText` without embedding a TTF font throws:
`Error: WinAnsi cannot encode "ई" (0x0908)`.
**Solution:**
In `PafCardPdfGenerator.ts`, use the official English statutory text already present in `pafCardConfig` (`company.nameEn`, `policy.lossInstructionEn`, `policy.usageNotice`, `policy.footerDisclaimer`).
This ensures 100% reliability, zero external binary font downloads, fast sub-100ms compilation, and complete compliance.

---

## 4. Implementation Steps for the GSD Plan

### Step 1: Create `src/modules/paf/services/PafCardPdfGenerator.ts`
- Implement `generatePafCardDocketPdf(cardData: FormattedPafCardData): Promise<Uint8Array>`.
- Use `pdf-lib` and `qrcode` to render:
  - Exact A4 page dimensions (`[595.28, 841.89]`).
  - CR-80 cards layout (`85.6mm × 53.98mm` = `242.6pt × 153.0pt`).
  - Dotted cutting lines, center fold indicator, and scissor marks.
  - Front Card with Header, Details, Photo frame, QR Code, and 16-digit Security Identifier.
  - Back Card with Header, Authority, Loss instructions, Usage notice, and Consent footer.
  - Summary box & 5 A4 guidelines.
- Export `downloadPafCardPdf(cardData: FormattedPafCardData): Promise<void>` helper for client-side download:
  ```ts
  export async function downloadPafCardPdf(cardData: FormattedPafCardData): Promise<void> {
    const pdfBytes = await generatePafCardDocketPdf(cardData)
    const blob = new Blob([pdfBytes], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const sanitizedPafId = (cardData.pafId || 'PAF').replace(/[^a-zA-Z0-9_-]/g, '_')
    const sanitizedCardNo = (cardData.cardNo || 'CARD').replace(/[^a-zA-Z0-9_-]/g, '_')
    const filename = `ECL_PAF_Docket_${sanitizedPafId}_${sanitizedCardNo}.pdf`

    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }
  ```

### Step 2: Update `src/modules/paf/components/card/PafCardPrintSheet.tsx`
- Replace `handleDownloadPdf`:
  - Call `await downloadPafCardPdf(cardData)`.
  - Display loading state on button (`isExporting` with spinner).
  - Show success toast (`toast.success(...)`).
  - Catch errors and display error toast.
- Keep `handlePrint` (`window.print()`) on "Print Docket" button intact for physical printer hardware output.

### Step 3: Enhance Server API Route `src/app/api/paf/family/[id]/card/route.ts`
- Check for `?format=pdf` query param:
  ```ts
  const format = new URL(req.url).searchParams.get('format')
  if (format === 'pdf') {
    const pdfBytes = await generatePafCardDocketPdf(formattedCard)
    const sanitizedPafId = (formattedCard.pafId || 'PAF').replace(/[^a-zA-Z0-9_-]/g, '_')
    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="ECL_PAF_Docket_${sanitizedPafId}.pdf"`,
      },
    })
  }
  ```
- Also support citizen authentication via `getCurrentCitizen()` if staff authorization fails, allowing citizens to download directly via `/api/paf/family/[id]/card?format=pdf`.

### Step 4: Unit & Integration Tests
- Unit test: `tests/unit/paf/PafCardPdfGenerator.test.ts`
  - Tests `generatePafCardDocketPdf` with sample `FormattedPafCardData`.
  - Verifies generated buffer starts with PDF magic bytes `%PDF-1.`.
  - Verifies page count is 1.
  - Verifies QR code generation and embedding.
- Type check: `npx tsc --noEmit`.
