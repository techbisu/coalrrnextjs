---
phase: 7
plan: "05"
wave: 5
status: complete
completed_at: 2026-10-30T16:32:00+05:30
commits:
  - a91b7fd
  - 9694391
  - 06ff57a
---

# Plan 7.5 Summary: Unified UI/UX Modernization: Dialogs, Timelines, Cards & Dynamic Inbox

## Objective Accomplished
Modernized the user interface and user experience across all modules with full single-writer workflow spine integration:
1. Upgraded `UnifiedRoutingActionDialog` with real-time desk recipient resolution, dynamic route queries from `GET /api/workflow/spine/route`, and mandatory 20-character justification enforcement (BR-29).
2. Built `UnifiedWorkflowTimeline` providing an accessible vertical audit timeline with actor badges, transition summaries, timestamps, 20+ character justification cards, and cryptographic apex dossier seal cards (`DOSSIER_SEALED`) featuring SHA-256 fingerprint prefixes and ZIP docket download buttons.
3. Constructed `ReadinessStatusCard` displaying real-time prerequisite checklist requirements, required document instances, and domain-specific invariant gates (`GET /api/workflow/spine/readiness`).
4. Modernized `WorkflowInboxView` supporting tabbed views (`My Tasks`, `Desk Role Tasks`, `Completed Tasks`, `All Tasks`), 10-module chip filtering (`MODULE_CODES`), real-time search, dynamic claiming/unclaiming (`POST /api/workflow/spine/claim`), and action triggers.
5. Established single source of truth Zod validation in `src/shared/schemas/workflow-action.schema.ts` and achieved 100% test passing across the unit test suite (`tests/unit/workflow/workflow-ui.test.ts`).

## Key Implementations & Architectural Guarantees

### 1. Modernized UnifiedRoutingActionDialog with BR-29 Enforcement
- Implemented `WorkflowActionSchema` enforcing:
  - `processId`: UUID validation.
  - `action`: Restricted to canonical `['FORWARD', 'RETURN', 'CLAIM', 'UNCLAIM', 'REQUEST_REVIEW', 'ADVISORY_RESPONSE']`.
  - `toState`: Non-empty destination state.
  - `comments`: Enforces `.trim().length >= 20` with validation translation key `validation.workflow_justification_min_20_chars`.
- Live character counter displaying `${charCount} / 20 characters minimum` with destructive alert styling when under 20 characters.
- Submit button disabled until at least 20 non-whitespace characters are entered.
- Candidate desk recipient resolution resolving eligible users matching the destination desk role.

### 2. Accessible Vertical UnifiedWorkflowTimeline
- Queries ordered timeline actions via `GET /api/workflow/spine/history`.
- Renders color-coded and accessible step nodes:
  - Emerald check for forward and advance transitions.
  - Amber undo arrow for returns and stage rejections.
  - Purple shield for advisory consultations and review requests.
  - Cyan lock for cryptographic dossier sealing.
- Actor identification with role pill and email tag.
- Special Dossier Seal Card when action is `DOSSIER_SEALED`: displays SHA-256 fingerprint prefix and provides one-click docket zip download.

### 3. Real-Time ReadinessStatusCard
- Queries state prerequisites via `GET /api/workflow/spine/readiness`.
- Categorizes gates into:
  - Statutory Checklist Invariants (with direct drawer launch link).
  - Required Statutory Documents & Signatures (with Document Engine launcher).
  - Domain-Specific Invariant Gates (boundary closure, convergence pillars, anti-duplication certificates).
- High-contrast readiness banner: "Ready for Forward" vs "Requirements Pending" with count indicator.

### 4. Dynamic Multi-Module WorkflowInboxView
- Tabbed partitioning:
  - `My Tasks`: Claimed by or assigned to current user.
  - `Desk Role Tasks`: Available to user's assigned roles, unassigned to specific officer.
  - `Completed Tasks`: Filtered to terminal workflow states.
  - `All Tasks`: Multi-colliery / area scope visibility.
- 10-module filtering chips referencing canonical constants in `MODULE_CODES`.
- Real-time search debouncing matching entity IDs and states.
- Instant working desk claiming and unclaiming calling single-writer `/api/workflow/spine/claim`.

## Files Created & Modified
- `src/shared/schemas/workflow-action.schema.ts` (created): SSoT Zod schema for workflow routing actions.
- `src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx` (updated): Modernized routing dialog with desk recipient resolution and BR-29 justification enforcement.
- `src/shared/components/coalrr/workflow/UnifiedWorkflowTimeline.tsx` (created): Accessible vertical audit timeline with dossier seal cards.
- `src/shared/components/coalrr/workflow/ReadinessStatusCard.tsx` (created): Real-time prerequisite checklist and document status card.
- `src/shared/components/coalrr/views/WorkflowInboxView.tsx` (updated): Dynamic multi-module workflow inbox view.
- `src/shared/components/coalrr/index.ts` (updated): Exported new workflow components while maintaining backwards compatibility.
- `src/lib/utils/formatters.ts` (updated): Enhanced `timeAgo` to accept `Date` objects alongside string/number.
- `src/app/(dashboard)/workflows/page.tsx` (updated): Page route rendering modernized `WorkflowInboxView`.
- `tests/unit/workflow/workflow-ui.test.ts` (created): 15 comprehensive unit tests verifying schema validation, UI logic, and filtering invariants.

## Verification Evidence
- `npx vitest run tests/unit/workflow/workflow-ui.test.ts`: **15/15 tests passing (100%)**.
- `npx vitest run tests/unit/workflow/`: **266/266 tests passing across 34 test files (100%)**.
- `npx tsc --noEmit`: **0 errors**.
- Atomic commits landed:
  - `a91b7fd feat(phase-7): modernize UnifiedRoutingActionDialog with desk recipient resolution and 20-char justification`
  - `9694391 feat(phase-7): build UnifiedWorkflowTimeline and ReadinessStatusCard components`
  - `06ff57a feat(phase-7): modernize WorkflowInboxView with live dynamic polling and scope filters`
