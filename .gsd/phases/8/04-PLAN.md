---
phase: 8
plan: "04"
wave: 3
depends_on: ["01", "02", "03"]
files_modified:
  - src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx
  - src/shared/components/coalrr/ManualMilestonePanel.tsx
  - src/modules/land-acquisition/components/sections/ProposalWorkflowActionsBanner.tsx
  - src/modules/land-acquisition/components/sections/ProposalHeaderSection.tsx
  - src/modules/land-acquisition/components/AcquisitionDetail.tsx
autonomous: true
user_setup: []

must_haves:
  truths:
    - "UnifiedRoutingActionDialog renders actionable pre-flight checklist badges detailing BR-9 balance, cost sheet lock, Form-XVI/Form-VII status, and pending checklist items."
    - "UnifiedRoutingActionDialog recipient dropdown surfaces operational roles (Colliery Manager, Project Agent, etc.) filtered strictly by user_org_scopes."
    - "ManualMilestonePanel provides 1-click Download Dossier Docket button, document upload dropzone, and visual milestone lifecycle badges (PENDING, IN_PROGRESS, COMPLETED)."
    - "ProposalWorkflowActionsBanner renders at the top of Proposal Workspace providing 1-click Forward, Return, and Advisory Review action triggers."
  artifacts:
    - "src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx upgraded with pre-flight badges and operational recipient selectors."
    - "src/shared/components/coalrr/ManualMilestonePanel.tsx upgraded with dossier download, dropzone, and auto-state feedback."
    - "src/modules/land-acquisition/components/sections/ProposalWorkflowActionsBanner.tsx created as reusable actions header."
---

# Plan 8.04: UI/UX Modernization: Actionable Routing Dialog, Milestone Panel & Actions Banner

<objective>
Modernize the workflow user experience across Module 2 (Land Acquisition Proposals). Upgrade `UnifiedRoutingActionDialog.tsx` with actionable pre-flight checklist badges and operational role candidate selection; enrich `ManualMilestonePanel.tsx` with 1-click Dossier Docket downloads, drag-and-drop document upload dropzones, and milestone lifecycle indicators; and introduce `ProposalWorkflowActionsBanner.tsx` to provide immediate, context-aware workflow actions directly in the proposal workspace.

Purpose: Provide land officers and surveyors with clear visibility into transition prerequisites, eliminate guesswork regarding why a transition is blocked, streamline offline milestone evidence uploads, and offer an intuitive action banner for promoting or returning proposals.
Output: Upgraded `UnifiedRoutingActionDialog.tsx`, enhanced `ManualMilestonePanel.tsx`, and new `ProposalWorkflowActionsBanner.tsx` wired into `AcquisitionDetail.tsx`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 8 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-40, DEC-41)
- src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx
- src/shared/components/coalrr/ManualMilestonePanel.tsx
- src/modules/land-acquisition/components/sections/ProposalHeaderSection.tsx
- src/modules/land-acquisition/components/AcquisitionDetail.tsx
</context>

<tasks>

<task type="auto">
  <name>Upgrade UnifiedRoutingActionDialog with Pre-Flight Badges & Operational Roles</name>
  <files>
    src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx
  </files>
  <action>
    Upgrade `src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx`:
    1. Actionable Pre-Flight Readiness Badges:
       - Query `/api/workflow/readiness/${entityType}/${entityId}` or examine `spineRoutes[].guardsStatus`.
       - Render badge strip displaying:
         - BR-9 Golden Invariant ($B + C \equiv T$): green check if valid, red badge with discrepancy if violated.
         - Cost Sheet & Rates: locked / confirmed badge.
         - Mandatory Checklist: satisfied count vs pending count.
         - Form-XVI / Form-VII Attestation: signed by surveyor / unit officers badge.
       - If any guard blocks, render an actionable item link navigating to the relevant tab (Plots tab, Checklist tab, or Document Workspace).
    2. Operational Candidate Recipient Selector:
       - Replace flat user list with grouped operational roles (`Colliery Manager`, `Project Agent`, `Area Land Officer`, `Surveyor`, etc.).
       - Display badge next to each recipient showing their operational unit/area scope.
       - Exclude the current acting user automatically.
    3. Dynamic Return Destination Selection:
       - Remove hardcoded `backwardTargets` array.
       - Dynamically populate available return targets from `spineRoutes.filter(r => r.action === 'RETURN')` or code-defined flow history.

    AVOID: Hardcoding static list of backward return targets.
    USE: Dynamic transitions fetched from `/api/workflow/spine/route` and typed metadata.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `UnifiedRoutingActionDialog.tsx` renders dynamic pre-flight readiness badges, operational candidate groupings, and flow-derived return destinations without TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Modernize ManualMilestonePanel with Dossier Download & Upload Dropzone</name>
  <files>
    src/shared/components/coalrr/ManualMilestonePanel.tsx
  </files>
  <action>
    Upgrade `src/shared/components/coalrr/ManualMilestonePanel.tsx`:
    1. Milestone Lifecycle Badge & Timeline:
       - Display status pills: `PENDING` (slate), `IN_PROGRESS` (amber with pulsing clock), `COMPLETED` (emerald check).
       - When milestone is `IN_PROGRESS`, display dispatch memo no. and dispatch date prominently.
    2. 1-Click Download Dossier Docket:
       - For milestones in `IN_PROGRESS` or `PENDING` state, render a button: `<Button variant="outline" size="sm" onClick={() => downloadDossier(milestone.id)}><Download className="h-3.5 w-3.5" /> Download Dossier Docket</Button>`.
       - Links to `/api/milestones/dossier?entityType=${entityType}&entityId=${entityId}&milestoneCode=${milestone.id}`.
    3. Integrated Document Upload Dropzone:
       - In the "Record Milestone Completion" modal, embed `DocumentUploader` or drag-and-drop file input for uploading the gazette publication copy or physical proceeding memo.
       - Validate uploaded file, associate resulting `file_id` with `document_id`, and capture statutory reference number and effective date.
    4. Auto-Progression Toast:
       - Upon successful completion, trigger toast: `"Milestone completed! Workflow state automatically advanced."` and invalidate queries `['proposal-workflow-header']`, `['workflow-spine-route']`, `['proposal-section-status']`.

    AVOID: Leaving file upload as a disconnected manual text field for document_id.
    USE: Integrated file dropzone with immediate upload and `file_id` binding.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `ManualMilestonePanel.tsx` includes 1-click dossier docket download, file upload dropzone, and auto-state progression feedback.
  </done>
</task>

<task type="auto">
  <name>Author ProposalWorkflowActionsBanner & Embed in Workspace</name>
  <files>
    src/modules/land-acquisition/components/sections/ProposalWorkflowActionsBanner.tsx
    src/modules/land-acquisition/components/sections/ProposalHeaderSection.tsx
    src/modules/land-acquisition/components/AcquisitionDetail.tsx
  </files>
  <action>
    1. Create `src/modules/land-acquisition/components/sections/ProposalWorkflowActionsBanner.tsx`:
       - Display a clean, responsive banner positioned directly below `ProposalHeaderBar`:
         - Current state pill with color-coded statutory stage name.
         - Current desk holder info with vacancy alert if unassigned.
         - Primary action button: `"Forward Proposal"` (opens `UnifiedRoutingActionDialog` with `defaultAction="FORWARD"`).
         - Secondary action button: `"Return Proposal"` (opens `UnifiedRoutingActionDialog` with `defaultAction="RETURN"`).
         - Advisory action button: `"Request Review"` (opens `UnifiedRoutingActionDialog` with `defaultAction="REQUEST_REVIEW"`).
         - Pre-flight checklist quick badge: `"Ready to Forward"` (green) or `"Prerequisites Pending (X)"` (amber).
    2. Wire `ProposalWorkflowActionsBanner` into `AcquisitionDetail.tsx` (or `ProposalHeaderSection.tsx`), ensuring state synchronization via React Query invalidation when dialog completes.

    AVOID: Hiding routing actions inside deeply nested tabs where officers cannot find them.
    USE: High-visibility top-level actions banner adhering to COALRR enterprise UI standards.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `ProposalWorkflowActionsBanner.tsx` is created, integrated into `AcquisitionDetail.tsx`, and passes TypeScript compilation.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `UnifiedRoutingActionDialog.tsx` displays pre-flight badges and operational roles.
- [ ] `ManualMilestonePanel.tsx` provides 1-click dossier download and document upload dropzone.
- [ ] `ProposalWorkflowActionsBanner.tsx` renders in proposal workspace with Forward, Return, and Review triggers.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] UI components pass accessibility standards and use canonical i18n translation hooks.
- [ ] Zero regressions in existing UI component builds.
</success_criteria>

