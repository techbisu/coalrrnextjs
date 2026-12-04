---
phase: 15
plan: "04"
type: execute
wave: 3
depends_on:
  - "15.02"
  - "15.03"
files_modified:
  - src/shared/components/coalrr/views/FormIWizardView.tsx
  - src/shared/components/coalrr/claims/ClaimTypes.ts
  - src/shared/components/coalrr/claims/FormIUploadWorkspaceModal.tsx
  - src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx
  - src/app/citizen/CitizenDashboard.tsx
  - .agent-memory/decisions.md
  - docs/authorization.md
  - docs/security.md
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "ClaimTypes.ts fetchClaims(isCitizen?) routes citizen callers to /api/citizen/claims (never hitting staff /api/claims), and FormIWizardView disables staff-only Form-II/Form-III batch & project queries when rendering in citizen mode."
    - "FormIWizardView.tsx carries explicit JSDoc documenting allowApply / DEC-38 boundary and replaces substring .includes() PAN/hash filtering (lines 370-386) with exact equality checks (===) against normalized pan_hash/pan_number."
    - "CitizenDashboard.tsx routes the unverified empty-state CTA to '/citizen/profile' (not '/') and passes citizenProfile?.id (not fullName) as citizen.id to NomineeDashboardView."
    - "FormIUploadWorkspaceModal.tsx requires uploaded file id (signedDoc[0]?.id) without falling back to signedDoc[0]?.file_name, and FormISubmissionSuccessDialog.tsx uses explicit citizen-safe props."
    - ".agent-memory/decisions.md records DEC-61 (controlled portal component sharing, dual-realm authorizeApi policy, and fail-closed session/crypto guarantees), and docs/authorization.md + docs/security.md are synchronized."
  artifacts:
    - "src/shared/components/coalrr/views/FormIWizardView.tsx"
    - "src/shared/components/coalrr/claims/ClaimTypes.ts"
    - "src/shared/components/coalrr/claims/FormIUploadWorkspaceModal.tsx"
    - "src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx"
    - "src/app/citizen/CitizenDashboard.tsx"
    - ".agent-memory/decisions.md"
    - "docs/authorization.md"
    - "docs/security.md"
  key_links:
    - "CitizenDashboard.tsx calls fetchClaims(true) -> GET /api/citizen/claims and passes citizenProfile?.id into NomineeDashboardView."
    - "FormIWizardView.tsx passes isCitizen into fetchClaims(isCitizen) and gates staff-only fetchProjects/fetchForm2Batches/fetchForm3Batches queries on !isCitizen."
    - "DEC-61 in .agent-memory/decisions.md formally ratifies the Wave 1-3 architecture implemented across Plans 15.01-15.04."
---

# Plan 15.04: Shared UI Components Cleanup & Architectural Decision Record (`DEC-61`)

<objective>
Clean up shared portal UI components and citizen dashboard edge cases so citizen clients strictly use citizen-scoped endpoints (`/api/citizen/claims`), never rely on substring PAN hash matching or filename-as-ID fallbacks, never trigger staff-only Form-II/III batch or project calls, fix remaining citizen UI routing/identity props, and record `DEC-61` in `.agent-memory/decisions.md` alongside synchronized `docs/authorization.md` and `docs/security.md`.

Purpose: Align frontend portal boundaries with hardened backend realm separation (DEC-3, DEC-38) and persist architectural governance in `.agent-memory/` and `docs/`.
Output: Hardened `ClaimTypes.ts`, `FormIWizardView.tsx`, `FormIUploadWorkspaceModal.tsx`, `FormISubmissionSuccessDialog.tsx`, `CitizenDashboard.tsx`, `DEC-61`, and updated docs.
</objective>

<context>
Load these files for context:
- .agent-memory/decisions.md (DEC-3, DEC-30, DEC-38, DEC-60)
- .agents/rules/ui-consistency.md
- .agents/rules/security.md
- src/shared/components/coalrr/views/FormIWizardView.tsx
- src/shared/components/coalrr/claims/ClaimTypes.ts
- src/shared/components/coalrr/claims/FormIUploadWorkspaceModal.tsx
- src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx
- src/app/citizen/CitizenDashboard.tsx
- src/app/citizen/components/NomineeDashboardView.tsx
- docs/authorization.md
- docs/security.md
</context>

<tasks>

<task type="auto">
  <name>Fix citizen claim fetching, exact PAN filtering & DEC-38 JSDoc in ClaimTypes & FormIWizardView</name>
  <files>
    src/shared/components/coalrr/claims/ClaimTypes.ts
    src/shared/components/coalrr/views/FormIWizardView.tsx
  </files>
  <action>
    1. Update `src/shared/components/coalrr/claims/ClaimTypes.ts`:
       - Update `fetchClaims(isCitizen?: boolean): Promise<Claim[]>`: when `isCitizen` is `true`, fetch `/api/citizen/claims` instead of `/api/claims` (keeping default `/api/claims` for staff callers). Verify how `/api/citizen/claims` shapes `{ id, claim_code, ... }` vs `/api/claims` and normalize safely if needed so both consumers work identically.
       - Also guard `fetchProjects()`, `fetchForm2Batches()`, `fetchForm3Batches()` or accept optional `{ enabled?: boolean }` / document that they are staff-only queries (since Plan 15.02 sets `allowCitizen: false` on `/api/projects` and `/api/document-engine/instances`).
    2. Update `src/shared/components/coalrr/views/FormIWizardView.tsx`:
       - Add a clear JSDoc block on `FormIWizardView` and `FormIWizardViewProps` documenting `allowApply` and the DEC-38 portal boundary (citizen portal passes `allowApply={true}` + `citizenProfile` and uses `/api/citizen/claims`; internal ECL staff dashboard passes `allowApply={false}` for registry review mode).
       - Pass `isCitizen` to `fetchClaims(isCitizen)` (and use a distinct queryKey e.g. `isCitizen ? ['citizen-claims'] : ['claims']` so TanStack Query caches never collide across dual-tab contexts).
       - Set `enabled: !isCitizen` on the staff-only `useQuery` calls (`fetchProjects`, `fetchForm2Batches`, `fetchForm3Batches`) so citizen views never fire 403 requests against `/api/projects` or `/api/document-engine/instances`.
       - At lines 370–386 (client-side Citizen Privacy Isolation Guard): REMOVE substring `.includes()` matching (`uPanHash.includes(cPanHash) || cPanHash.includes(uPanHash)` and `cMetaStr.includes(uPanHash)` / `cMetaStr.includes(uPanNo.toLowerCase())`). Replace with strict exact equality (`cPanHash === uPanHash`) and explicit `c.citizen_id === uId || c.entry_by === uId || c.owner_id === uOwnerId` checks!

    AVOID: Using `.includes()` on PAN strings or hashes in React filter predicates (short or partial values can falsely match unrelated records) or firing staff-only Form-II/III batch queries from the citizen portal.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `fetchClaims(true)` hits `/api/citizen/claims`, `FormIWizardView` documents `allowApply`/`DEC-38`, disables staff-only Form-II/III/project queries in citizen mode, and uses exact equality checks instead of `.includes()` for PAN matching.
  </done>
</task>

<task type="auto">
  <name>Fix CitizenDashboard CTA/ID props and upload/success modal handling</name>
  <files>
    src/app/citizen/CitizenDashboard.tsx
    src/shared/components/coalrr/claims/FormIUploadWorkspaceModal.tsx
    src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx
  </files>
  <action>
    1. Remediate `src/app/citizen/CitizenDashboard.tsx`:
       - Line 213: pass `() => fetchClaims(true)` to `useQuery({ queryKey: ['citizen-claims'], queryFn: () => fetchClaims(true), initialData: initialClaims })`.
       - Line 1189 (empty-state unverified CTA "Complete KYC to Apply"): change `window.location.href = '/'` to `router.push('/citizen/profile')` (or `window.location.href = '/citizen/profile'`) matching line 818 so unverified citizens are taken to KYC completion instead of bounced through `/`!
       - Lines 531–536 and 783–789 (`<NomineeDashboardView citizen={{ ... }} />`): replace `id: fullName` with `id: citizenProfile?.id || ''` (never pass display `fullName` as `citizen.id`!). Check `src/app/citizen/page.tsx` to verify `citizenProfile` includes `id` (add minimal `citizenId?: string` prop fallback only if needed, reading `citizenProfile?.id`).
    2. Remediate `src/shared/components/coalrr/claims/FormIUploadWorkspaceModal.tsx`:
       - At line 178 (`const docIdToSave = signedDoc[0]?.id || signedDoc[0]?.file_name;`): remove the `|| signedDoc[0]?.file_name` fallback! Require a real persisted upload `file_id` (`signedDoc[0]?.id`), showing an error toast if `id` is missing so a raw filename string is never persisted to `signed_form_i_doc_id`.
    3. Audit & refine `src/shared/components/coalrr/claims/FormISubmissionSuccessDialog.tsx`:
       - Ensure optional `isCitizenPortal?: boolean` / `onDownloadAcknowledgment` or citizen-safe rendering props cleanly reflect portal context (e.g., hiding any staff-only navigation cues if present, ensuring acknowledgment download uses safe claim ID encoding and shows visible toast feedback on download error if needed).

    AVOID: Passing `fullName` as `citizen.id` into `NomineeDashboardView` or falling back to `file_name` when saving `signed_form_i_doc_id`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `CitizenDashboard` redirects unverified CTAs to `/citizen/profile`, fetches `/api/citizen/claims`, passes `citizenProfile?.id` to `NomineeDashboardView`, and `FormIUploadWorkspaceModal` persists only valid `signedDoc[0]?.id`.
  </done>
</task>

<task type="auto">
  <name>Record DEC-61 in .agent-memory/decisions.md and sync docs/authorization.md + docs/security.md</name>
  <files>
    .agent-memory/decisions.md
    docs/authorization.md
    docs/security.md
  </files>
  <action>
    1. Append `DEC-61: Dual-Realm Authorization Policy, Controlled Portal Component Sharing & Fail-Closed Session/Crypto Guarantees` to `.agent-memory/decisions.md` (follow append-only protocol; do NOT edit earlier DEC entries!):
       - Document:
         - Dual-realm `authorizeApi(perms, { allowCitizen })` contract (consistent OR evaluation for citizens when explicitly opted in via `allowCitizen: true`, fail-closed `allowCitizen: false` default for staff-only endpoints, zero `Referer`/`X-Pathname` trust).
         - Tightened `CITIZEN_CAPABILITIES` + mandatory resource-owner enforcement across claims (`PATCH/PUT /api/claims/[id]` `DRAFTING` + owner gate), KYC lookup, document workspace/generate, acknowledgment PDFs, and staff enumeration blocks (`/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`, `/api/projects`).
         - Fail-closed production `IdentityCryptoService` (throwing on missing/dev secrets, zero dev-key decryption loop in prod), `React.cache()` + valid `base64url` auto-heal + server-side idle timeout in `citizen-auth.ts`, `'auth'` tier rate limiting for `/api/citizen/auth/verify` and `/api/citizen/auth/kyc-lookup`, and deterministic dual-cookie/logout handling in `proxy.ts`.
         - Controlled UI sharing (`DEC-38` `allowApply` contract on `FormIWizardView`, citizen routing to `/api/citizen/claims`).
    2. Update `docs/authorization.md` and `docs/security.md` concisely to document the `authorizeApi(..., { allowCitizen })` usage rule, fail-closed crypto env requirements, and citizen auth rate-limit tier classification.

    AVOID: Modifying or deleting existing `DEC-1`..`DEC-60` entries in `.agent-memory/decisions.md` (append-only invariant).
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/docs/
  </verify>
  <done>
    `DEC-61` is appended cleanly to `.agent-memory/decisions.md` and `docs/authorization.md` + `docs/security.md` accurately reflect the Phase 15 security and authorization contracts.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `npx tsc --noEmit` exits 0
- [ ] `FormIWizardView` and `ClaimTypes` route citizen requests to `/api/citizen/claims`, disable staff-only batch/project fetches in citizen mode, and remove substring `.includes()` PAN filtering
- [ ] `CitizenDashboard` fixes `/` -> `/citizen/profile` and `id: fullName` -> `citizenProfile?.id`
- [ ] `FormIUploadWorkspaceModal` rejects missing `signedDoc[0]?.id` without `file_name` fallback
- [ ] `DEC-61` appended in `.agent-memory/decisions.md` and docs synced
</verification>

<success_criteria>
- [ ] All 3 tasks verified with clean TypeScript compilation and doc checks
- [ ] Must-haves confirmed
</success_criteria>
