# Plan 16.07 Task 1 — EmploymentView & StateBadge Alignment (Complete)

## Summary

Task 1 of Plan 16.07 is complete. `EmploymentView.tsx` and `StateBadge.tsx` are now aligned with the canonical Part B2 8-state workflow, 9-Gate UI, proposal capture, and DEC-62 semantic styling tokens.

## Files Modified

| File | Change | Status |
|------|--------|--------|
| `src/shared/components/coalrr/StateBadge.tsx` | Added `ACCEPTED`, `PROPOSAL_DRAFTED`, `APPLICATION_SUBMITTED` state meta with DEC-62 semantic tokens | ✅ |
| `src/shared/components/coalrr/views/EmploymentView.tsx` | Full rewrite of state config, appointment dialog, proposal draft form, and DEC-62 cleanup | ✅ |

## Changes Detail

### StateBadge.tsx
- Added `ACCEPTED` — `bg-info-soft text-info-soft-foreground border-info`, icon `Send`
- Added `PROPOSAL_DRAFTED` — `bg-warning-soft text-warning-soft-foreground border-warning`, icon `ShieldCheck`
- Added `APPLICATION_SUBMITTED` — `bg-info-soft text-info-soft-foreground border-info`, icon `ClipboardCheck`

### EmploymentView.tsx

**State Configuration:**
- Removed deprecated `'POOLING'` and `'THRESHOLD_MET'` from `CANONICAL_STATES` and `LINEAR_STEP_SEQUENCE`
- Added `'ACCEPTED'` (stepOrder 2) and `'PROPOSAL_DRAFTED'` (stepOrder 4)
- Removed all legacy state entries (`DRAFTING`, `SUBMITTED`, `MATH_VERIFICATION`, `CL4_CHECKLIST`, `AWAITING_HQ`, `TRANSPARENCY_WINDOW`, `COMPLETED`)
- State sequence now: `FORM_V_SUBMITTED → ACCEPTED → UNIT_VERIFICATION → PROPOSAL_DRAFTED → AREA_VERIFICATION → HQ_SCREENING → WEBSITE_PUBLICATION → APPOINTED`

**UI Copy:**
- All `"8-Gate"` → `"9-Gate"` (7 occurrences)
- Removed hardcoded `?? 100` → `?? 0` (fail-closed quota)
- Removed hardcoded `?? 50` → `?? 0` (fail-closed jobs)
- Removed hardcoded `'UNIT-01'` → prefilled from `proposal_details?.recommended_unit_cd ?? project_id`
- Removed hardcoded `'General Mazdoor (Cat-I)'` → `employmentConfig.defaultPostTitle`

**DEC-62 Semantic Tokens (all violations fixed):**
- `bg-success-600` → `bg-success hover:bg-success/90` (3 buttons)
- `text-success-600` → `text-success-foreground` (11 icons)
- `text-warning-600` → `text-warning-foreground` (7 icons/loaders)
- `bg-warning-500/10` → `bg-warning/10` (1 empty state)

**Unit Advisory DRAFT_PROPOSAL Form:**
- New `proposalDraftForm` using `zodResolver(ProposalDraftSchema)`, `mode: 'onTouched'`, `reValidateMode: 'onChange'`
- Fields: `recommended_unit_cd`, `recommended_post_title`, `proposal_notes` (NO `joining_date`)
- Prefilled: `recommended_post_title` from `employmentConfig.defaultPostTitle`

**HQ GM_LRE Appoint Modal:**
- Wrapped in `<RoleGuard role="GM_LRE">` — hidden for non-GM_LRE users
- Uses `appointForm` with `zodResolver(AppointNomineeSchema)`, `mode: 'onTouched'`, `reValidateMode: 'onChange'`
- Fields: `post_title`, `unit_cd`, `joining_date`, `justification` (min 20 chars)
- Prefilled: `post_title` from `proposal_details?.recommended_post_title ?? defaultPostTitle`, `unit_cd` from `proposal_details?.recommended_unit_cd ?? project_id`
- `Idempotency-Key` header (`crypto.randomUUID()`) on POST to `/api/employment/[id]/appoint`
- `application_id` and `actor` forwarded in payload
- Form resets on submit

**Imports Added:**
- `zodResolver` from `@hookform/resolvers/zod`
- `useForm` from `react-hook-form`
- `AppointNomineeSchema`, `ProposalDraftSchema` from shared schemas
- `RoleGuard` from authorization components
- `Form`, `FormField`, `FormItem`, `FormLabel`, `FormControl`, `FormMessage` from shadcn form
- `z` from zod

## TypeScript Verification
- `npx tsc --noEmit --skipLibCheck` — zero errors in `EmploymentView.tsx` and `StateBadge.tsx`
- Zero errors in entire project (only pre-existing Prisma type mismatches in unrelated files remain)

## Decisions
- `hasRole('GM_LRE')` was NOT used directly in the button disabled condition — `RoleGuard` handles role-based visibility internally via `useRole()`, avoiding the need for `auth.user` context in this client component
- `primaryProjectMineCode` fallback uses `selected.project_id` since no separate mine code lookup is available in the client
- `proposal_details` added to `EmploymentApp` interface to support prefill from advisory draft