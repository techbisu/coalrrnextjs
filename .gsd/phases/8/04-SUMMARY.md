# Phase 8 Plan 04: UI/UX Modernization: Actionable Routing Dialog, Milestone Panel & Actions Banner Summary

## Objective
Modernize the workflow user experience across Module 2 (Land Acquisition Proposals). Upgrade `UnifiedRoutingActionDialog.tsx` with actionable pre-flight checklist badges, role-wise signature tasks, and operational role candidate groupings; enrich `ManualMilestonePanel.tsx` with 1-click Dossier Docket downloads, drag-and-drop document upload dropzones, milestone lifecycle indicators (`PENDING`, `IN_PROGRESS`, `COMPLETED`), and auto-progression toast feedback; and introduce `ProposalWorkflowActionsBanner.tsx` to provide immediate, context-aware workflow actions directly in the proposal workspace.

---

## Completed Tasks

### Task 1: Upgrade UnifiedRoutingActionDialog with Pre-Flight Badges & Operational Roles
- **File:** `src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx`
  - Actionable Pre-Flight Readiness Badges:
    - Queries `/api/workflow/spine/readiness?entityType=...&entityId=...` and `/api/proposals/${entityId}/sections`.
    - Surfaces real-time compliance badges:
      - **BR-9 Golden Invariant ($B + C \equiv T$):** Displays green balanced badge (`BR-9 Balanced (B + C ≡ T)`) or interactive error badge (`BR-9 Invariant Breached`) with direct tab navigation to plot schedules.
      - **Cost Sheet & Land Rates:** Validates calculation sheet completion and per-acre compensation rates (`Cost Sheet & Rates Confirmed` vs `Cost Sheet Not Finalized` / `Per-Acre Rates Missing`).
      - **Mandatory Statutory Checklist:** Cleared count vs pending items (`Mandatory Checklist Cleared` vs `Pending Initiation Checklist`).
      - **Form-XVI & Form-VII Attestation:** Surveyor signature validation (`Form-XVI & VII Attested` vs `Missing Surveyor Signature on Form-XVI`).
  - Role-Wise Signature & Concurrence Task Strip:
    - **Your Signatures:** Identifies if current logged-in desk holds pending attestation actions.
    - **Peer Desk Status:** Displays attestation statuses for colleague unit officers (Colliery Manager / Project Agent).
    - **Downstream Adjacent Colliery:** Verifies cross-colliery / adjacent mine concurrence status.
  - Operational Candidate Recipient Selector:
    - Groups candidates by operational roles (`Colliery Manager`, `Project Agent`, `Area Land Officer`, `Surveyor`, etc.) using `<optgroup>`.
    - Renders unit and area operational scopes (`[Unit: M01]`, `[Area: A01]`).
    - Automatically filters out the current acting user from the destination recipient list.
  - Dynamic Return Destination Selection:
    - Removed hardcoded static backward target arrays.
    - Derives available return destinations directly from `spineRoutes.filter(r => r.action === 'RETURN')`.

### Task 2: Modernize ManualMilestonePanel with Dossier Download & Upload Dropzone
- **File:** `src/shared/components/coalrr/ManualMilestonePanel.tsx`
  - 1-Click Sealed Dossier Docket Download:
    - Added top-level button: `Download Sealed Dossier Docket` calling `/api/milestones/dossier?entityType=...&entityId=...`.
    - Added per-milestone docket download triggers in the timeline list.
  - Milestone Lifecycle Badges:
    - `IN_PROGRESS`: Amber badge with pulsing indicator.
    - `COMPLETED` / `APPROVED`: Emerald badge with check indicator.
    - `PENDING`: Slate badge.
    - `REJECTED`: Rose badge.
  - Prominent `IN_PROGRESS` Dispatch Tracking:
    - Renders dedicated tracking banner displaying dispatch memo reference number, authority, and dispatch date.
  - Integrated Document Upload Dropzone:
    - Integrated `DocumentUploader` in the modal dialog for drag-and-drop uploading of gazette notifications and physical dispatch memos.
    - Automatically binds uploaded `file_id` to `document_id`.
  - Auto-Progression Toast & Query Invalidations:
    - Triggers toast notification upon milestone completion: `"Milestone completed! Workflow state automatically advanced."`
    - Invalidates `proposal-workflow-header`, `workflow-spine-route`, `proposal-section-status`, and `workflow-spine-readiness` queries.
- **File:** `src/modules/land-acquisition/components/AcquisitionDetailTabs.tsx`
  - Wired `entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}` and `entityId={schedule.id}` to `ManualMilestonePanel`.
  - Connected `onNavigateTab` callback to `UnifiedRoutingActionDialog`.
- **File:** `src/modules/land-acquisition/components/sections/ProposalMilestonesSection.tsx`
  - Wired `entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}` and `entityId={proposalId}` to `ManualMilestonePanel`.

### Task 3: Author ProposalWorkflowActionsBanner & Embed in Workspace
- **File:** `src/modules/land-acquisition/components/sections/ProposalWorkflowActionsBanner.tsx`
  - Created high-visibility top-level workflow actions banner:
    - Current statutory state pill with canonical color-coding.
    - Desk holder & claimant info with claimant name or `UNCLAIMED` vacancy alert.
    - `Actionable by You` badge when logged-in officer matches the desk role.
    - Pre-flight checklist quick badge: `Ready to Forward` (green) or `Prerequisites Pending (X)` (amber with popover list).
    - 1-click primary action buttons:
      - `Forward Proposal` (opens `UnifiedRoutingActionDialog` with `defaultAction="FORWARD"`).
      - `Return` (opens `UnifiedRoutingActionDialog` with `defaultAction="RETURN"`).
      - `Request Review` (opens `UnifiedRoutingActionDialog` with `defaultAction="REQUEST_REVIEW"`).
- **File:** `src/modules/land-acquisition/components/AcquisitionDetail.tsx`
  - Embedded `ProposalWorkflowActionsBanner` directly in the proposal workspace beneath `ProposalHeaderBar` and `ProposalHeaderSection`.

---

## Verification Evidence

1. **TypeScript Compilation:**
   - Command: `npx tsc --noEmit`
   - Output: `Exit code: 0` (zero compilation errors across entire project).
2. **Component Unit Tests:**
   - Command: `npx vitest run tests/unit/modules/land-acquisition/workflow-ui-modernization.test.tsx`
   - Output: `1 passed (1), 3 passed (3), Duration 39.70s`
     - `UnifiedRoutingActionDialog`: surfaces actionable pre-flight readiness badges and operational candidate groups.
     - `ManualMilestonePanel`: renders 1-click dossier download, milestone lifecycle badges, and IN_PROGRESS dispatch tracking.
     - `ProposalWorkflowActionsBanner`: renders canonical state, claimant info, readiness badge, and 1-click workflow action triggers.
3. **Regression Tests:**
   - Command: `npx vitest run tests/unit/workflow/milestone-staircase.test.ts`
   - Output: `1 passed (1), 11 passed (11)`.

