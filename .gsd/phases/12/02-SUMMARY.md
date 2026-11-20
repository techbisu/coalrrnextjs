# Phase 12 Plan 02: Review Step Refactor & Contributing Plots Itemization Summary

**Status:** Completed
**Plan:** `.gsd/phases/12/02-PLAN.md`
**Wave:** 2

---

## Executive Summary

Plan 12.02 focused on eliminating transparency deficits in the citizen nominee employment intake process:
1. **Apply Prefill API Itemization:** Enriched `GET /api/citizen/employment/apply` to map and resolve itemized contributing plots from `employment_nominee_pool_contribution` and `share_register` into a structured `contributing_plots` array with fallback resolution through `plot_schedule`, `master.mouza`, and `form_i_claim`.
2. **Review Step Refactor in `NomineeApplicationWizardModal.tsx`:**
   - **Candidate Bio-Data Summary Card:** Displays candidate particulars with dynamically calculated age (in completed years) next to DOB using the new reusable `calculateAge` formatter, both Identification Marks 1 & 2, Technical Skills, and Work Experience.
   - **Close Relative in ECL Summary Section:** Renders a dedicated structured sub-card with Relative Name, Designation, Colliery of Posting, and Relationship when toggled on, or a clean "No close relative currently employed in ECL/CIL" badge when toggled off.
   - **Itemized Contributing Land Plots Table:** Replaced the previous single-row generic pooled acreage text with a responsive table detailing `#`, `Mouza (JL No)`, `Khatian No`, `Plot No`, `Share Acreage (Acres)` (via `formatFixedNumber`), `Landowner`, and `Status`, complete with total pooled acreage footer and statutory threshold badge (`>= 2.0000 Acres`).
   - **Clarified Statutory Pre-filled Notice Banner:** Placed prominent statutory notice banners explaining that the live PDF preview is generated from official nomination pool records and will irrevocably compile all entered candidate bio-data, relative details, and witness declarations upon submission.
3. **Reusable Utilities:** Implemented and thoroughly unit-tested `calculateAge` in `src/lib/utils/formatters.ts` in full compliance with the UTILS REUSE-FIRST directive.

---

## Tasks Completed

| Task | Name | Target Files | Verification |
|------|------|--------------|--------------|
| Task 1 | Itemize Contributing Land Plots in Apply Prefill API | `src/app/api/citizen/employment/apply/route.ts` | Vitest `tests/unit/citizen/employment-apply-route.test.ts` (10/10 passed) |
| Task 2 | Refactor Review Step in NomineeApplicationWizardModal | `src/app/citizen/components/NomineeApplicationWizardModal.tsx`, `src/lib/utils/formatters.ts` | `npx tsc --noEmit` (0 errors), Vitest `tests/unit/lib/formatters.test.ts` (26/26 passed) |

---

## Key Files Modified

- `src/app/api/citizen/employment/apply/route.ts`:
  - Enriched `pool.nominee_pool_contribution` resolution with relational lookups against `form_i_claim`, `form_i_claim_plot`, `plot_schedule`, and `master.mouza`.
  - Added itemized `contributing_plots` array containing `contribution_id`, `plot_no`, `khatian_no`, `mouza`, `jl_no`, `share_acres`, `status`, and `landowner_name`.
  - Included `contributing_plots` in `prefill_data` and root response.
- `src/app/citizen/components/NomineeApplicationWizardModal.tsx`:
  - Added `ContributingPlotItem` and `PrefillMeta` interfaces.
  - Refactored Step 4 (`review` step) with candidate age computation, Identification Marks 1 & 2, Technical Skills, Work Experience, structured Close Relative card/badge, itemized responsive plot table, and clarified statutory pre-filled notice banner.
- `src/lib/utils/formatters.ts`:
  - Added and exported `calculateAge(dob: string | Date | null | undefined): number | null`.
- `tests/unit/lib/formatters.test.ts`:
  - Added unit test suite for `calculateAge`.
- `tests/unit/citizen/employment-apply-route.test.ts`:
  - Updated mock and added assertions for `contributing_plots` array in prefill data response.
- `src/modules/paf/workflow/index.ts`:
  - Corrected type cast on `actionDTO.entityId` so full project `npx tsc --noEmit` passes with 0 errors.

---

## Verification Evidence

1. **Formatters Unit Tests:**
   ```
   ✓ tests/unit/lib/formatters.test.ts (26 tests) 226ms
   Test Files  1 passed (1)
   Tests       26 passed (26)
   ```
2. **Citizen Employment Apply Route Unit Tests:**
   ```
   ✓ tests/unit/citizen/employment-apply-route.test.ts (10 tests) 98ms
   Test Files  1 passed (1)
   Tests       10 passed (10)
   ```
3. **TypeScript Compilation:**
   ```
   npx tsc --noEmit
   Command exited with code 0.
   ```
4. **Git Lock:**
   Windows sandbox file watcher locks `.git/index` (`Permission denied`), skipped git commit per system instruction.
