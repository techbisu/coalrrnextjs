# Plan 13.01: Form-I Claim Acknowledgment Slip PDF Generation & API Endpoint Summary

## Overview

Successfully implemented the official computer-generated "Form-I Claim Acknowledgment Receipt" PDF generation service and its dual-authorized download and preview API endpoint (`GET /api/claims/[id]/acknowledgment`).

When a citizen landowner submits a Form-I claim under the Coal Bearing Areas (Acquisition and Development) Act, 1957 (or RFCTLARR 2013 / Direct Purchase), an official acknowledgment slip is generated. It includes official CIL/ECL headers, a unique Claim Reference Code (`CLM/...`), an acknowledgment number (`ACK-${claimCode}`), submission timestamp, claimant bio-data (name, masked PAN, masked mobile, address, bank details), acquisition project & area details, an itemized claimed plots schedule (Mouza, JL, Khatian, Plot, Share Acreage, Title Basis, Monetary/Employment election), statutory status badge (`SUBMITTED`), a dynamic verification QR code, and statutory notice that physical scrutiny will occur at the Area Land & Revenue Office.

---

## Tasks Completed

### Task 1: Headless Chromium PDF Render Service
- Implemented `ChromiumPdfService` (`src/lib/engines/pdf/ChromiumPdfService.ts`):
  - Created a cross-platform executable resolver for Google Chrome, Chromium, and Microsoft Edge across Windows, macOS, and Linux.
  - Implemented a concurrency-limiting semaphore (max 3 concurrent instances) to protect CPU and memory resources.
  - Generates print-quality PDFs via headless command-line invocations (`--headless=new`, `--print-to-pdf`) with isolated temp directories and deterministic cleanup.
  - Integrated `renderHtmlToPdf` into `PdfService` (`src/lib/engines/pdf/index.ts`).

### Task 2: Create ClaimAcknowledgmentPdfService
- Implemented `ClaimAcknowledgmentPdfService` (`src/modules/claims/application/services/ClaimAcknowledgmentPdfService.ts`):
  - Defined `ClaimAcknowledgmentData` and `ClaimPlotItem` interfaces.
  - Generates vector-quality A4 PDF documents via `ChromiumPdfService` with a robust pure `pdf-lib` vector fallback.
  - Features:
    - CIL / Eastern Coalfields Limited header with Green accent border.
    - Statutory badge: "Coal Bearing Areas (Acquisition & Development) Act, 1957 §9 / CBA Act".
    - Verification QR code linking to claim tracking in citizen portal.
    - Two-column key-value grid for claim reference and claimant bio-data.
    - Itemized claimed plots schedule table with Mouza, Khatian, Plot, Acreage, and Election.
    - Physical scrutiny and document submission advisory notice.

### Task 3: Dual-Authorized API Endpoint (`GET /api/claims/[id]/acknowledgment`)
- Implemented `GET /api/claims/[id]/acknowledgment/route.ts`:
  - Resolves claim by either UUID `id` or string `claim_code`.
  - Enforces dual-authentication:
    - Enterprise staff: Authorized via `authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])`.
    - Citizen applicant: Authorized via `getCurrentCitizen()`, matching `citizen_id_hash`, `pan_hash`, `pan_number`, `citizen_id`, `owner_id`, or `entry_by`.
  - Rejects unauthenticated/unauthorized access with 401/403 and nonexistent records with 404.
  - Supports `inline=true` query parameter for in-browser PDF preview, defaulting to `attachment` download with header `Content-Disposition: attachment; filename="Form-I-Claim-Acknowledgment-...pdf"`.
  - Integrates with `uploadFileUseCase` for audit record storage.

---

## Verification Evidence

- `tests/unit/claims/ClaimAcknowledgment.test.ts` passed 7/7 tests (100%).
- Verified PDF binary buffer begins with `%PDF-` and contains valid metadata.
- Verified dual-auth: Staff (200), matching citizen (200), non-matching citizen (403), unauthenticated (403), nonexistent claim (404).
- Verified `inline=true` query param properly switches `Content-Disposition` header.

---

## Files Touched

1. `src/lib/engines/pdf/ChromiumPdfService.ts` (Created)
2. `src/lib/engines/pdf/index.ts` (Modified — exported `ChromiumPdfService`)
3. `src/modules/claims/application/services/ClaimAcknowledgmentPdfService.ts` (Created)
4. `src/app/api/claims/[id]/acknowledgment/route.ts` (Created)
