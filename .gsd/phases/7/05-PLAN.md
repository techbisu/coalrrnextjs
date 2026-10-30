---
phase: 7
plan: "05"
wave: 5
depends_on:
  - "03"
  - "04"
files_modified:
  - src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx
  - src/shared/components/coalrr/workflow/UnifiedWorkflowTimeline.tsx
  - src/shared/components/coalrr/workflow/ReadinessStatusCard.tsx
  - src/shared/components/coalrr/views/WorkflowInboxView.tsx
  - src/shared/schemas/workflow-action.schema.ts
  - src/app/(dashboard)/workflows/page.tsx
  - tests/unit/workflow/workflow-ui.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "UnifiedRoutingActionDialog enforces a minimum 20-character justification comment in real-time (BR-29) and provides desk recipient resolution."
    - "UnifiedWorkflowTimeline renders immutable history of workflow actions, actor identities, justification comments, and cryptographic dossier seals."
    - "ReadinessStatusCard presents a real-time statutory checklist and document signature progress card for current states."
    - "WorkflowInboxView displays dynamic inbox items filtered by user scope, supporting live claiming, unclaiming, and routing triggers."
  artifacts:
    - "src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx provides modernized routing actions."
    - "src/shared/components/coalrr/workflow/UnifiedWorkflowTimeline.tsx renders audit history."
    - "src/shared/components/coalrr/workflow/ReadinessStatusCard.tsx displays prerequisite gates."
    - "src/shared/components/coalrr/views/WorkflowInboxView.tsx provides live inbox experience."
    - "src/shared/schemas/workflow-action.schema.ts enforces client/server Zod validation."
    - "tests/unit/workflow/workflow-ui.test.ts verifies dialog and schema validation behavior."
---

# Plan 7.5: Unified UI/UX Modernization: Dialogs, Timelines, Cards & Dynamic Inbox

<objective>
Modernize the workflow user interface and user experience across all modules. Upgrade `UnifiedRoutingActionDialog` with real-time desk recipient resolution and 20-character justification enforcement (BR-29), build `UnifiedWorkflowTimeline` with cryptographic dossier badges, construct `ReadinessStatusCard` displaying real-time statutory gate requirements, and modernize `WorkflowInboxView` with multi-module filtering and dynamic claiming.

Purpose: Deliver an enterprise-grade, responsive, and accessible workflow UX that directly connects to the new single-writer spine and gives officers clear visibility into prerequisites and actions.
Output: Modernized dialog, timeline, status card, inbox view, shared Zod schemas, and unit test suite.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/phases/7/02-PLAN.md
- .agent-memory/business-rules.md (BR-29)
- src/core/workflow/spine/types.ts
- src/core/authorization/hooks/useRole.ts
- src/core/authorization/hooks/usePermission.ts
- src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx
- src/shared/components/coalrr/views/WorkflowInboxView.tsx
</context>

<tasks>

<task type="auto">
  <name>Modernize UnifiedRoutingActionDialog with Desk Recipient Resolution and 20-Char Justification</name>
  <files>
    src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx
    src/shared/schemas/workflow-action.schema.ts
    tests/unit/workflow/workflow-ui.test.ts
  </files>
  <action>
    Modernize the action dialog and create shared validation schema:
    1. In `src/shared/schemas/workflow-action.schema.ts`:
       - Define `WorkflowActionSchema`:
         - `processId`: `z.string().uuid()`
         - `action`: `z.enum(['FORWARD', 'RETURN', 'CLAIM', 'UNCLAIM', 'REQUEST_REVIEW', 'ADVISORY_RESPONSE'])`
         - `toState`: `z.string().min(1)`
         - `targetUserId`: `z.number().positive().optional()`
         - `targetRole`: `z.string().optional()`
         - `comments`: `z.string().trim().min(20, 'validation.workflow_justification_min_20_chars')`
         - `supportingFileId`: `z.string().uuid().optional()`
    2. In `UnifiedRoutingActionDialog.tsx`:
       - Wire to derived spine endpoint: fetch routes from `GET /api/workflow/spine/route?entityType=...&entityId=...`.
       - Mode Selection: Forward (promotes to next state), Return (returns to prior desk with historical actor pre-selection), Advisory Review (requests consult without advancing state).
       - Desk Recipient Resolution: dynamic dropdown of eligible users matching target desk role and org hierarchy.
       - Mandatory 20-character justification textarea:
         - Live character counter display: e.g. "14 / 20 characters minimum".
         - Shows warning alert in red if $< 20$ characters.
         - Submit button disabled until $\ge 20$ non-whitespace characters are entered (BR-29).
       - File Attachment: optional upload or selection of supporting document linking `file_record.file_id`.
       - On submit: call `POST /api/workflow/spine/route` and invalidate React Query cache.
    3. Write unit tests in `tests/unit/workflow/workflow-ui.test.ts` verifying:
       - Zod schema rejects comments under 20 characters.
       - Form submit disabled until character count meets or exceeds 20.

    AVOID: Permitting submission of whitespace-padded short comments (enforce `.trim().length >= 20`).
    USE: React Hook Form with `zodResolver(WorkflowActionSchema)` and `mode: 'onTouched'`.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/workflow-ui.test.ts
  </verify>
  <done>
    `UnifiedRoutingActionDialog` enforces 20-character justification with live feedback; Zod schema rejects invalid inputs.
  </done>
</task>

<task type="auto">
  <name>Build UnifiedWorkflowTimeline and ReadinessStatusCard Components</name>
  <files>
    src/shared/components/coalrr/workflow/UnifiedWorkflowTimeline.tsx
    src/shared/components/coalrr/workflow/ReadinessStatusCard.tsx
    tests/unit/workflow/workflow-ui.test.ts
  </files>
  <action>
    Construct reusable timeline and readiness checklist components:
    1. In `src/shared/components/coalrr/workflow/UnifiedWorkflowTimeline.tsx`:
       - Query ordered timeline via `GET /api/workflow/spine/history?processId=...`.
       - Render accessible vertical timeline:
         - Step indicators: green check for forward, orange arrow for return, purple shield for advisory review, cyan lock for dossier seal.
         - Actor name and badge for `actor_role`.
         - Transition summary: `from_state` -> `to_state`.
         - Relative and absolute timestamp (`timeAgo` and `formatDate`).
         - Justification block displaying the mandatory 20+ character comments.
         - File attachment badge with one-click download.
         - Special Dossier Seal card when action is `DOSSIER_SEALED`: displaying SHA-256 fingerprint prefix and "Download Sealed Dossier ZIP" action button.
    2. In `src/shared/components/coalrr/workflow/ReadinessStatusCard.tsx`:
       - Query readiness state via `GET /api/workflow/spine/readiness?processId=...`.
       - Visual checklist card displaying:
         - Overall state readiness badge: "Ready for Forward" (green) vs "Requirements Pending" (amber).
         - Mandatory Statutory Checklist items (satisfied vs missing items with link to checklist drawer).
         - Required Statutory Documents (signed vs unsigned with link to Document Engine preview).
         - Module-specific gates (e.g. boundary closure, convergence pillars, anti-duplication signatures).
    3. Add component render and prop tests to `tests/unit/workflow/workflow-ui.test.ts`.

    AVOID: Hiding statutory blockers in deeply nested menus.
    USE: High-contrast badges, Lucide icons, and semantic HTML list structures.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/workflow-ui.test.ts
  </verify>
  <done>
    Timeline renders complete audit history with dossier seal badges; Readiness card displays real-time checklist satisfaction.
  </done>
</task>

<task type="auto">
  <name>Modernize WorkflowInboxView with Live Dynamic Polling and Scope Filters</name>
  <files>
    src/shared/components/coalrr/views/WorkflowInboxView.tsx
    src/app/(dashboard)/workflows/page.tsx
    tests/unit/workflow/workflow-ui.test.ts
  </files>
  <action>
    Upgrade the centralized workflow inbox view:
    1. In `src/shared/components/coalrr/views/WorkflowInboxView.tsx`:
       - Fetch tasks from `GET /api/workflow/spine/inbox` using `@tanstack/react-query` with background refetch.
       - Tabs:
         - `My Tasks` (claimed by or assigned directly to current user).
         - `Desk Role Tasks` (available to user's assigned roles, unassigned to specific person).
         - `Completed Tasks` (historical actions).
         - `All Tasks` (visible under user's area/colliery scope).
       - Filters & Search:
         - Module chips for all 10 modules (`PROJECT_MASTER`, `LAND_SCHEDULE`, `CLAIMS`, `COMPENSATION_PAYROLL`, `POSSESSION`, `EMPLOYMENT_APP`, `PAF_CENSUS`, `RNR_PAYROLL`, `RNR_ALLOTMENT`, `DISBURSEMENT`).
         - Search input matching proposal number, claim ID, or project code.
         - Urgency/status badges (`ACTIVE`, `PENDING_REVIEW`, `BLOCKED`).
       - Action controls on row/card:
         - "Claim Desk" button (calls `POST /api/workflow/spine/claim` with `action: 'CLAIM'`).
         - "Unclaim" button.
         - "Take Action" button opening `UnifiedRoutingActionDialog`.
         - Direct link to underlying entity detail view (`/proposals/[id]`, `/claims/[id]`, etc.).
       - Mobile responsiveness: table view on large screens, stacked card view on mobile devices.
    2. Ensure `src/app/(dashboard)/workflows/page.tsx` renders modernized `WorkflowInboxView` with correct metadata.

    AVOID: Unbounded polling loops without visibility checks.
    USE: React Query with window focus refetching and clean cache invalidation on route changes.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/workflow-ui.test.ts
  </verify>
  <done>
    Workflow inbox supports multi-module filtering, real-time claiming/unclaiming, and seamless transition actions.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `UnifiedRoutingActionDialog` enforces 20-character justification (BR-29) and provides desk recipient resolution.
- [ ] `UnifiedWorkflowTimeline` displays audit history, actor info, comments, and cryptographic dossier seals.
- [ ] `ReadinessStatusCard` renders real-time prerequisite checklist and document status.
- [ ] `WorkflowInboxView` displays dynamic tasks with module filters and claim/unclaim actions.
- [ ] Test suite `tests/unit/workflow/workflow-ui.test.ts` passes 100%.
</verification>

<success_criteria>
- [ ] All 3 tasks verified passing.
- [ ] Responsive, accessible UI across desktop and mobile breakpoints.
- [ ] Zero inline role/permission comparisons (enforced via useRole and usePermission).
</success_criteria>
