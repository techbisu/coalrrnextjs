---
phase: 12
plan: "02"
wave: 2
depends_on: ["01"]
files_modified:
  - src/app/api/citizen/employment/apply/route.ts
  - src/app/citizen/components/NomineeApplicationWizardModal.tsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - "GET /api/citizen/employment/apply returns an itemized contributing_plots array containing Mouza, JL No, Khatian No, Plot No, Share Acreage, Landowner, and Status."
    - "Review step in NomineeApplicationWizardModal displays complete candidate bio-data including calculated Age from DOB."
    - "Review step accurately displays Close Relative Working in ECL (Name, Designation, Colliery, Relationship) when toggled on, or a clean 'No relative employed' badge when toggled off."
    - "Review step replaces the single-row generic pooled acreage text with an itemized, responsive Contributing Land Plots Table."
    - "Review step displays a prominent statutory pre-filled document notice banner clarifying that previewed forms will hydrate all submitted candidate data."
  artifacts:
    - "src/app/api/citizen/employment/apply/route.ts updated with itemized contributing plots resolution."
    - "src/app/citizen/components/NomineeApplicationWizardModal.tsx Step 4 (review) refactored with itemized plots table and relative details."
---

# Plan 12.02: Review Step Refactor & Contributing Plots Itemization in Wizard

<objective>
Refactor Step 4 (`review` step) of the candidate employment wizard `NomineeApplicationWizardModal.tsx` and enrich the prefill API `GET /api/citizen/employment/apply`. Currently, the review step omits close relative details (when `hasRelative` is true), collapses all contributing plots into a single generic acreage line, and causes confusion with a stale live PDF preview. This plan enriches the prefill API to itemize each contributing plot from `nominee_pool_contribution`, displays candidate details including computed age, renders full relative data when applicable, displays an itemized plot table (Mouza, JL No, Khatian, Plot No, Share Acreage, Title Status), and introduces a clear statutory pre-filled notice banner.
</objective>

<context>
Load for context:
- src/app/api/citizen/employment/apply/route.ts
- src/app/citizen/components/NomineeApplicationWizardModal.tsx
- src/modules/document-engine/application/resolvers/FormVResolver.ts
- docs/sop/forms/FORM-V (Application of Nominee for employment against land)_checked.md
- docs/sop/forms/FORM-VI (Self Declaration Form)_checked.md
</context>

<tasks>

<task type="auto">
  <name>Itemize Contributing Land Plots in Apply Prefill API</name>
  <files>
    src/app/api/citizen/employment/apply/route.ts
  </files>
  <action>
    In `src/app/api/citizen/employment/apply/route.ts`:
    1. Ensure `pool.nominee_pool_contribution` include block queries `share_register` and needed relational fields:
       ```ts
       nominee_pool_contribution: {
         include: {
           share_register: true,
         },
       },
       ```
    2. Map `pool.nominee_pool_contribution` into an itemized `contributing_plots` array inside `prefillData`:
       ```ts
       const contributingPlots = (pool.nominee_pool_contribution || []).map((contrib: any) => ({
         contribution_id: contrib.id,
         plot_no: contrib.plot_id || contrib.share_register?.plot_no || 'NA',
         khatian_no: contrib.share_register?.khatian_no || 'NA',
         mouza: contrib.share_register?.mouza || 'NA',
         jl_no: contrib.share_register?.jl_no ? String(contrib.share_register.jl_no) : 'NA',
         share_acres: Number(contrib.share_acres || 0),
         status: contrib.status || 'ACTIVE',
         landowner_name: contrib.share_register?.landowner_name || pool.land_owner?.full_name || 'Landowner',
       }))
       ```
    3. Include `contributing_plots: contributingPlots` in the JSON response returned by `GET /api/citizen/employment/apply`.

    USE: Standard defensive fallbacks (`'NA'`, `0`) for nullable relations.
    AVOID: Altering the validation or logic of the `POST` method in the same file.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `GET /api/citizen/employment/apply` returns `contributing_plots` with all itemized pooled plots.
  </done>
</task>

<task type="auto">
  <name>Refactor Review Step in NomineeApplicationWizardModal</name>
  <files>
    src/app/citizen/components/NomineeApplicationWizardModal.tsx
  </files>
  <action>
    In `src/app/citizen/components/NomineeApplicationWizardModal.tsx`:
    1. Update `PrefillMeta` interface to declare `contributing_plots`:
       ```ts
       interface PrefillMeta {
         // ...existing properties
         contributing_plots?: Array<{
           contribution_id: string
           plot_no: string
           khatian_no: string
           mouza: string
           jl_no: string
           share_acres: number
           status: string
           landowner_name: string
         }>
       }
       ```
    2. In Step 4 (`currentStep === 3`, the review step):
       a) **Candidate Bio-Data Summary Card**:
          - Compute candidate age dynamically from `formData.form_v?.nominee_dob` (e.g. `const age = calculateAge(formData.form_v?.nominee_dob)`) and display `Age: ${age} Yrs` next to Date of Birth.
          - Display `Identification Mark 1` and `Identification Mark 2` (or "—" if not provided).
          - Display `Technical Skills` and `Work Experience` (or "None declared").
       b) **Close Relative Working in ECL Summary Section**:
          - If `hasRelative` is true and `formData.form_v?.relative_ecl_employee` has entries, render a dedicated structured sub-card:
            - Relative Full Name
            - Designation & UM Number
            - Colliery / Unit of Posting
            - Relationship with Candidate (e.g. Father, Brother, Uncle)
          - If `hasRelative` is false, show a clean badge: "No close relative currently employed in ECL/CIL".
       c) **Itemized Contributing Land Plots Table**:
          - Replace the 1-row generic pooled acreage text with an itemized table rendering all rows from `prefillMeta?.contributing_plots`:
            - Table columns: `#`, `Mouza (JL No)`, `Khatian No`, `Plot No`, `Share Acreage (Acres)`, `Landowner`, `Status`.
            - Format each row's share acreage with `formatFixedNumber(plot.share_acres, 4)`.
            - Include table footer showing total pooled acreage: `${formatFixedNumber(totalAcres, 4)} Acres` and statutory badge `Threshold Met (>= 2.0000 Acres)`.
            - If `prefillMeta?.contributing_plots` is empty, fallback gracefully to displaying `prefillMeta?.pooled_acreage`.
       d) **Clarified Statutory Pre-filled Notice Banner**:
          - Above the live PDF preview frame, render a clear instruction banner:
            "Statutory Pre-filled Document Notice: This preview is generated from official nomination pool data recorded in the system. Upon clicking 'Submit Application', all your newly entered bio-data, relative details, and witness declarations will be irrevocably compiled into your official Form-V & Form-VI dossiers."

    USE: `formatFixedNumber` from `@/lib/utils/formatters` for all acreage values.
    USE: Responsive card/table layout (`overflow-x-auto` for the plot table on smaller screens).
    AVOID: Hardcoded English text without i18n consideration or clean fallbacks.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Review step displays candidate bio-data with age, relative details, itemized contributing plots table, and pre-filled notice banner without TypeScript errors.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `GET /api/citizen/employment/apply` returns `contributing_plots` array.
- [ ] `NomineeApplicationWizardModal.tsx` Review step renders candidate age, relative details, itemized plot table, and notice banner.
- [ ] `npx tsc --noEmit` exits with 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Must-haves confirmed.
- [ ] Review step provides comprehensive transparency into all candidate particulars and pooled plot holdings prior to final submission.
</success_criteria>
