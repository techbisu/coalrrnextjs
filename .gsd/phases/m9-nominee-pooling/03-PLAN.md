---
phase: m9-nominee-pooling
plan: "03"
wave: 3
depends_on:
  - "01"
  - "02"
files_modified:
  - src/app/(dashboard)/nomination/[id]/page.tsx
  - src/modules/employment/components/details/NomineePoolDetailView.tsx
  - src/shared/components/coalrr/views/EmploymentView.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "Dedicated Next.js App Router route /nomination/[id] renders a comprehensive details inspection console for ECL officers."
    - "Nominee header displays nominee name, masked PAN, project, pooled acreage, live pooling status, and BR-1/BR-2 statutory eligibility badges."
    - "Contributing plots table lists Plot No, Khata No, Village/Mouza, Share Acres, Possession Status (poss_status), and XOR Entitlement Ledger status."
    - "Nominating PAF card details PAF Family ID, Family Head Name, Village, Form-I Claim Reference, and Relationship with nominee."
    - "Associated Employment Application card shows live M10 state with a 1-click button jumping to M10 Employment Verification (/employment?id=...)."
    - "M10 EmploymentView consumes searchParams (?id=...) to auto-select the targeted application and provides a return link to the nominee pool."
  artifacts:
    - "src/app/(dashboard)/nomination/[id]/page.tsx serves as the dedicated App Router entrypoint with metadata and parameter unwrap."
    - "src/modules/employment/components/details/NomineePoolDetailView.tsx implements the rich multi-card ECL colliery drilldown console."
    - "src/shared/components/coalrr/views/EmploymentView.tsx reads searchParams to auto-focus application dossiers and renders the reciprocal Nominee Pool link."
---

# Plan 03: Dedicated Nominee Pooling Details View Page for ECL

## Objective
Author a dedicated, comprehensive Nominee Pooling Details View page (`/nomination/[id]`) and its core component `NomineePoolDetailView.tsx` for ECL colliery and land officers. Provide in-depth inspection of nominee identity, statutory eligibility badges (BR-1 One Job per PAN, BR-2 XOR Money/Job), contributing plots breakdown (plot no, khata no, village, acreage, possession status, XOR ledger clearance), nominating PAF family profiles, and an associated Employment Application card with live M10 state and 1-click jump to the M10 Employment Verification console (`/employment?id=${application_id}`). Wire bi-directional navigation in `EmploymentView.tsx` via `useSearchParams`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .agent-memory/business-rules.md (BR-1, BR-2, BR-4, BR-7)
- src/core/config/employment.config.ts
- src/core/config/module-codes.config.ts
- src/modules/employment/interfaces/INomineePoolRepository.ts
- src/shared/components/coalrr/views/EmploymentView.tsx
- src/modules/employment/components/details/NomineePoolDetailView.tsx
- src/app/(dashboard)/nomination/[id]/page.tsx

## Tasks

<task type="auto">
  <name>Author Dedicated Next.js Route & NomineePoolDetailView Component for ECL</name>
  <files>
    src/app/(dashboard)/nomination/[id]/page.tsx
    src/modules/employment/components/details/NomineePoolDetailView.tsx
  </files>
  <action>
    1. Create App Router page `src/app/(dashboard)/nomination/[id]/page.tsx`:
       - Handle async route params: `{ params }: { params: Promise<{ id: string }> }`.
       - Render `<NomineePoolDetailView poolId={id} />`.
       - Generate metadata with `metadata.nominee_pool_detail`.

    2. Author `src/modules/employment/components/details/NomineePoolDetailView.tsx`:
       - Query `/api/nominee-pools/${poolId}` using TanStack Query `['nominee-pools', 'detail', poolId]`.
       - Render back button: `<BackButton onClick={() => router.push('/nomination')}>Back to Nominee Directory</BackButton>`.
       - Section 1: **Nominee Header & Eligibility Card**:
         - Nominee Name (H1 bold), PAN Hash (monospaced with copy button), masked PAN (`****${last4}`), Project Code and Project Name.
         - Total Pooled Acreage with visual gauge: `${formatNumber(pooled_acreage, 4)} / 2.0000 ac` and progress bar.
         - Status badge: `FORMING` (Amber), `THRESHOLD_MET` (Blue), `APPLICATION_SUBMITTED` (Purple), `CONSUMED` (Green).
         - Statutory Invariant Badges:
           - **BR-1 One Job Per PAN**: If `eligibility.br1_clear` -> Badge "BR-1 Verified (0 Jobs Consumed)" with check icon; else Destructive Badge "BR-1 Violation (Job Already Consumed)".
           - **BR-2 XOR Entitlement**: If `eligibility.br2_clear` -> Badge "BR-2 Verified (No Monetary Burn)" with check icon; else Destructive Badge "BR-2 Conflict (Monetary In Lieu Opted)".
           - **Threshold Gate**: If `threshold_met` -> Badge "Statutory Threshold Met (>= 2.0000 ac)"; else Badge "Under Threshold (< 2.0000 ac)".
       - Section 2: **Contributing Plots Breakdown Table**:
         - Table columns:
           - `Plot No`: `c.plot_no` (bold mono)
           - `Khata No`: `c.khata_no`
           - `Mouza / Village`: `${c.mouza_name} / ${c.village_name}`
           - `Share Acres`: `formatNumber(c.share_acres, 4)`
           - `Possession Status`: Badge with color coding (`SIGNED_LOCKED` = Emerald, `PENDING` = Amber)
           - `XOR Entitlement Ledger`: Badge (`CLEAR` = Emerald, `MONETARY_EXHAUSTED` = Destructive)
           - `Contribution Status`: `StateBadge state={c.status}`
       - Section 3: **Nominating PAF & Landowner Profiles**:
         - Grid of cards (1 per nominating family/claimant):
           - PAF Family ID (`paf_id` with link/badge), Family Head Name, Village / Mouza.
           - Form-I Claim Reference (`claim_code`), Claimant Name, Relationship with Nominee (`relationship_with_landloser`).
           - Landowner details (`full_name`, masked PAN).
       - Section 4: **Associated M10 Employment Application Card**:
         - If `data.application` is present:
           - Display Application Code (`EMP/...`), Current Workflow State (`data.application.state`), and Job Serial Code if appointed.
           - Primary Action: `<Button size="default" className="gap-2 bg-brand text-white hover:bg-brand/90" onClick={() => router.push(`/employment?id=${data.application.application_id}`)}><Briefcase className="h-4 w-4" /> Open M10 Employment Verification Console <ExternalLink className="h-3.5 w-3.5 opacity-70" /></Button>`.
           - Subtitle: "Live statutory gate checklist and appointment dossier in Module 10".
         - If `data.application` is null:
           - Show card: "No employment application has been submitted yet for this nominee pool."
           - If `threshold_met`, render button to trigger application creation or link to wizard.
       - Zero inline role checks: use canonical `usePermission` / `useRole`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Dedicated App Router route /nomination/[id] and NomineePoolDetailView component display full nominee header, contributing plots breakdown, PAF cards, and M10 application jump.
  </done>
</task>

<task type="auto">
  <name>Integrate Deep Link Autofocus & Reverse Pool Link in M10 EmploymentView</name>
  <files>
    src/shared/components/coalrr/views/EmploymentView.tsx
  </files>
  <action>
    1. In `src/shared/components/coalrr/views/EmploymentView.tsx`:
       - Import `useSearchParams` from `next/navigation`.
       - Read URL search param `const searchParams = useSearchParams()` and `const idFromUrl = searchParams.get('id')`.
       - When `idFromUrl` is present:
         - Sync `selectedId`: if `selectedId !== idFromUrl`, set `setSelectedId(idFromUrl)`.
         - Ensure TanStack Query or UI selection scrolls to / selects that specific application dossier.
       - In the Application Dossier Card Header (around the application code and state badge):
         - If `selected.pool_id` (or `selected.nominee_pool?.pool_id`):
           - Render a reciprocal navigation action:
             `<Button variant="outline" size="sm" className="gap-1.5" onClick={() => router.push(`/nomination/${selected.pool_id}`)}><Users className="h-3.5 w-3.5 text-brand" /> View Nominee Pool ({formatNumber(selected.livePooledAcreage, 4)} ac) <ExternalLink className="h-3 w-3 opacity-60" /></Button>`.
       - Ensure `EmploymentView` smoothly handles direct URL entry `/employment?id=...` without layout shifts or missing gate checklist evaluations.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    M10 EmploymentView auto-selects applications from URL ?id=... and provides seamless 1-click reverse navigation back to M9 Nominee Pool Details.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Direct URL `/nomination/[id]` loads the complete ECL inspection view.
- [ ] Contributing plots table shows plot_no, khata_no, village, possession status, and XOR status.
- [ ] 1-click button jumps from M9 Nominee Pool Details to `/employment?id=...`.
- [ ] M10 EmploymentView autofocuses the application specified in `?id=...` and renders a link back to `/nomination/[id]`.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero TypeScript compilation errors (`npx tsc --noEmit`)
