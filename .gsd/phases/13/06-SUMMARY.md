# Phase 13.06: Citizen Portal Application-Wise User Manual Documentation Summary

## Objective
Implement statutory Citizen Portal Application-Wise User Manual documentation for all 5 public applications, ensure strict enterprise portal isolation (DEC-3), provide public unauthenticated access to documentation, and integrate external deep-links across the citizen portal.

## Key Changes
1. **Content & Statutory Documentation (`src/modules/citizen/manuals/citizenManualData.ts` & `types.ts`)**:
   - Comprehensive documentation module covering all 5 citizen applications:
     - `form-i-claims`: Sections 4, 7, 9, 11 of CBA Act 1957, 4-step intake wizard, 21-day notice, joint measurement, Form-I Acknowledgment Slip.
     - `employment-nomination`: CIL R&R Policy 2012 Clauses 4.1 & 4.2, BR-1 (One job per PAN), BR-2 (XOR burn: Money or Job), BR-10 (2.0000 Acre Quota Threshold), BR-56 (Multi-Landowner Separate Form-A Deeds), pooling rules, nominee eligibility, Form-V candidate bio-data, Form-VI family undertaking, 8-gate review, Category-I medical examination & police verification, and official Appointment Order.
     - `paf-census`: National & CIL R&R Policy 2012, Head of Family (HoF), family roster, surveyed homestead structures (plinth area in sq. meters, wells, fruit/timber trees), R&R displacement allowances, and CR-80 Digital PAF Identity Card with QR code.
     - `compensation-tracking`: Section 11 CBA Act 1957, Share register golden invariant ($B + C \equiv T$), compensation breakdown (market value, 100% Solatium, 12% additional compensation, assets/trees), 4-stage payment lifecycle, and Maker-Checker bank account updates.
     - `grievances-objections`: 21-day public notice objection period, Section 8 objection grounds, Dispute Tribunal & SLAO adjudication, Section 14/17 deposit, CPGRAMS, and ECL toll-free helpline (1800-345-6500).

2. **Interactive Workspace (`src/modules/citizen/manuals/CitizenManualView.tsx`)**:
   - Desktop sticky sidebar with application switcher, search/filter input, and Table of Contents with smooth anchor jumps.
   - Collapsible mobile navigation.
   - Print-optimized CSS (`@media print` rules) allowing citizens to print any guide as a clean A4 reference booklet without header/footer clutter.
   - Prominent statutory warning callouts (DPDP Act 2023, 21-day deadlines, criminal anti-fraud warnings).

3. **Routes & Public Layout (`src/app/citizen/manual/` & `src/app/citizen/layout.tsx`)**:
   - Created `/citizen/manual/page.tsx` and `/citizen/manual/[application]/page.tsx` with dynamic metadata.
   - Updated `src/app/citizen/layout.tsx` to read `x-pathname` from `headers()` so that unauthenticated public visitors can access `/citizen/manual` without being redirected to `/`, while passing citizen session info if logged in.
   - Updated `src/proxy.ts` to exempt `/citizen/manual` from enterprise staff redirects.

4. **Portal Integration**:
   - `CitizenDashboard.tsx`: Updated "Help & Guides" card to be a clickable link opening `/citizen/manual` in a new tab (`target="_blank"`, `rel="noopener noreferrer"`) with "Public Citizen Manual" badge and `ExternalLink` icon.
   - `CitizenHeader.tsx`: Added "User Manual" button (`BookOpen` icon) in the header next to Logout opening `/citizen/manual` in a new tab. In public mode, displays "Citizen Login" instead of "Logout".
   - `CitizenFooter.tsx`: Added "Citizen Services & Manuals" section with direct links to the User Manual and all 5 individual application guides.
   - `citizen.config.ts`: Added `userManual: '/citizen/manual'` to `citizenConfig.links`.

5. **Empirical Verification**:
   - 17 unit tests in `tests/unit/citizen/CitizenManual.test.ts` (100% passing).
   - 4 test files in `tests/unit/citizen/` (51/51 passing).
   - TypeScript compilation (`npx tsc --noEmit`): 0 errors.

## Git Commits
- `4b8a82a7`: feat(phase-13): implement citizen portal application-wise user manual and public routing
