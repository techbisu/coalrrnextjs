# Summary: Plan 01 — Direct ISO CR-80 PAF Card & A4 Docket PDF Generation & 1-Click Download

## Objective
Replaced browser `window.print()` print-to-PDF flow in the PAF Card "Download PDF" button with direct, 1-click isomorphic PDF generation and download using `pdf-lib` and `qrcode`. Delivered exact ISO CR-80 millimeter specifications (85.6mm × 53.98mm = 242.64 pt × 153.02 pt) on a standard A4 cutting and statutory lamination docket with dashed cutting borders, center fold guide, front/back cards, scannable QR verification code, Ministry of Coal / ECL bilingual header, CIL R&R Policy 2012 / DPDP Act 2023 statutory clauses, and 5 A4 guidelines.

## Completed Tasks

### Task 1: PafCardPdfGenerator Domain Service & Formatter Extensions
- **`src/modules/paf/services/PafCardFormatter.ts`**:
  - Extended `FormattedPafCardData` interface with statutory card fields (`category`, `projectCode`, `collieryName`, `villageName`, `issueDate`).
  - Updated `PafCardFormatter.formatCard` to populate and derive statutory card fields with DD Mon, YYYY date formatting.
- **`src/modules/paf/services/PafCardPdfGenerator.ts`**:
  - Built isomorphic PDF generator using standard `pdf-lib` and `qrcode` libraries.
  - Generates A4 sheet (595.28 pt × 841.89 pt) with exact ISO CR-80 dual card layout (85.6mm × 53.98mm).
  - Employs WinAnsi-safe sanitization (`sanitizeForWinAnsi`) to eliminate encoding exceptions while rendering official statutory clauses.
  - Embedded high-res scannable QR verification code via PNG stream.
  - Implemented `getPafCardPdfFilename` generating canonical filename `ECL_PAF_Card_<pafId>_<cardNo>.pdf`.
  - Implemented `downloadPafCardPdf` triggering 1-click browser binary download via Blob URL.

### Task 2: Unit Test Suite for PAF Card PDF Generation
- **`tests/unit/paf/PafCardPdfGenerator.test.ts`**:
  - Verified non-empty binary `Uint8Array` PDF output.
  - Verified `%PDF-1.` magic bytes header.
  - Verified standard A4 geometry (595 pt × 842 pt) and single-page count.
  - Verified scannable QR code generation and embedding.
  - Verified filename formatting and sanitization of special characters.
  - Verified WinAnsi typographical character resilience (curly quotes, dashes, bullets).
  - Test results: 6/6 tests passing.

### Task 3: 1-Click Client Download in UI & Server-Side PDF Stream API
- **`src/modules/paf/components/card/PafCardPrintSheet.tsx`**:
  - Replaced `window.print()` in `handleDownloadPdf` with `await downloadPafCardPdf(cardData)`.
  - Added `Loader2` spinning indicator and loading state during PDF generation.
  - Integrated `toast.success` / `toast.error` user notifications.
  - Preserved physical printer output via `handlePrint` on the "Print Docket" button.
- **`src/app/api/paf/family/[id]/card/route.ts`**:
  - Added support for `?format=pdf` query parameter.
  - Supported dual citizen session and staff permission authorization.
  - Streams binary PDF with `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="..."`, and `no-store` cache control.

## Verification Evidence
1. **Vitest Unit Suite**:
   - `npx vitest run tests/unit/paf/PafCardPdfGenerator.test.ts`: 6/6 passed.
   - `npx vitest run tests/unit/paf/`: 6 test files, 44/44 passed (100%).
2. **TypeScript Compilation**:
   - `node node_modules/typescript/bin/tsc --noEmit`: 0 errors.

## Deviations
None. All components and endpoints conformed to the specifications in `01-PLAN.md` and `PROJECT_RULES.md`. Note: Git commits to `.git` were skipped due to sandbox OS permissions as instructed in the prompt.
