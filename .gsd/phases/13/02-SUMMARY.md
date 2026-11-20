# Plan 13.02: Form-V & Form-VI Nominee Application Acknowledgment Slip PDF Generation & API Endpoint Summary

## Overview

Successfully implemented the official computer-generated "Nomination Application Acknowledgment Receipt" PDF generation service and its dual-authorized download and preview API endpoint (`GET /api/employment/documents/download-acknowledgment`).

When a citizen candidate completes submission of their Form-V Nominee Employment Application (backed by a nomination pool satisfying the $\ge 2.0000$ acres statutory quota under CIL R&R Policy 2012 §164.04), an official computer-generated acknowledgment slip is generated. It includes ECL Personnel & L&RE headers, unique Application Code (`EMP/...`), submission timestamp, candidate bio-data (name, DOB, calculated age, category, father's name, masked PAN, contact), nomination pool reference, total pooled acreage, itemized contributing plots table, close relative in ECL declaration summary, statutory status (`SUBMITTED`), dynamic verification QR code, and mandatory statutory instructions for physical wet-ink signing of Form-V/VI with 2 permanent colliery employee witnesses.

---

## Tasks Completed

### Task 1: Create NomineeAcknowledgmentPdfService
- Implemented `NomineeAcknowledgmentPdfService` (`src/modules/employment/application/services/NomineeAcknowledgmentPdfService.ts`):
  - Defined `NomineeAcknowledgmentData` and `ContributingPlotItem` interfaces.
  - Generates vector-quality A4 PDF documents via `ChromiumPdfService` with a robust pure `pdf-lib` vector fallback.
  - Features:
    - CIL / Eastern Coalfields Limited header with Purple accent border.
    - Statutory badge: "Under Coal India R&R Policy 2012 §164.04 (Nomination Against Acquired Land)".
    - Verification QR code linking to candidate application tracking in citizen portal.
    - Two-column key-value grid for candidate bio-data and nomination pool details.
    - Statutory quota check ($\ge 2.0000$ acres) with visual compliance indicator.
    - Itemized contributing plots schedule table with Landowner Name, Mouza, Plot/Khatian, and Contributed Acreage.
    - Relative in ECL declaration summary (reflecting Form-VI data).
    - Mandatory 4-step statutory physical execution advisory with 2 colliery employee witness requirement.

### Task 2: Dual-Authorized API Endpoint (`GET /api/employment/documents/download-acknowledgment`)
- Implemented `GET /api/employment/documents/download-acknowledgment/route.ts`:
  - Resolves application context via either `application_id` or `pool_id`.
  - Enforces dual-authentication:
    - Enterprise staff: Authorized via `authorizeApi(['employment.view', 'dashboard.view', '*'])`.
    - Citizen nominee candidate: Authorized via `getCurrentCitizen()`, matching candidate PAN hash (`nominee_pan_hash`).
    - Contributing landowner citizen: Authorized if user's PAN hash matches any contributor in `nominee_pool_contribution`.
  - Rejects unauthenticated/unauthorized access with 401/403, missing parameters with 400, and nonexistent records with 404.
  - Supports `inline=true` query parameter for in-browser PDF preview, defaulting to `attachment` download with header `Content-Disposition: attachment; filename="Nomination-Application-Acknowledgment-...pdf"`.
  - Integrates with `uploadFileUseCase` for audit record storage.

---

## Verification Evidence

- `tests/unit/employment/NomineeAcknowledgment.test.ts` passed 9/9 tests (100%).
- Verified PDF binary buffer begins with `%PDF-` and contains valid metadata.
- Verified candidate with relative in ECL vs without relative in ECL rendering.
- Verified dual-auth: Staff (200), candidate citizen (200), contributing landowner citizen (200), unauthorized citizen (403), missing query params (400), nonexistent application/pool (404).
- Verified `inline=true` query param properly switches `Content-Disposition` header.

---

## Files Touched

1. `src/modules/employment/application/services/NomineeAcknowledgmentPdfService.ts` (Created)
2. `src/app/api/employment/documents/download-acknowledgment/route.ts` (Created)
