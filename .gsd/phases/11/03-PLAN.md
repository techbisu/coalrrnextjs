---
phase: 11
plan: "03"
wave: 2
depends_on: ["01", "02"]
files_modified:
  - src/modules/paf/services/PafIdParamResolver.ts
  - src/shared/schemas/paf-code.schema.ts
  - src/app/api/paf/family/[id]/route.ts
  - src/app/api/paf/family/[id]/members/[memberId]/route.ts
  - src/app/api/paf/family/[id]/assets/[assetId]/route.ts
  - src/application/use-cases/paf/UpdatePafMemberUseCase.ts
  - src/infrastructure/di/modules/paf.di.ts
  - src/modules/paf/components/dialogs/MemberFormDialog.tsx
  - src/modules/paf/components/dialogs/AssetFormDialog.tsx
  - src/modules/paf/components/detail/PafMembersSection.tsx
  - src/modules/paf/components/detail/PafAssetsSection.tsx
  - src/modules/paf/components/detail/PafOverviewTab.tsx
  - src/modules/paf/components/detail/PafFamilyDetailView.tsx
  - src/app/(dashboard)/paf-census/[proposalId]/families/[pafId]/page.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "PAF Family Detail View renders in a 12-column responsive layout matching the Land Acquisition Proposal details page (8-col tabs + 4-col sidebar)."
    - "Left column hosts Tabs with: Overview & Head Details, Family Members, Assets & Property, and Statutory Checklist."
    - "Right column sidebar hosts the PAF Card preview with QR code & Print button, GenericWorkflowActionCenter, and ProcessActionCenter."
    - "Standalone MemberFormDialog allows adding and editing family members without opening the full stepper form."
    - "Standalone AssetFormDialog allows adding and editing assets without opening the full stepper form."
    - "Members and assets can be deleted directly with confirmation from their respective tabs."
    - "GET /api/paf/family/4101847293051645 resolves 16-digit numeric IDs and UUIDs without failing with validation.paf_code_checksum."
  artifacts:
    - "src/modules/paf/components/dialogs/MemberFormDialog.tsx created."
    - "src/modules/paf/components/dialogs/AssetFormDialog.tsx created."
    - "src/modules/paf/components/detail/PafOverviewTab.tsx created."
    - "src/modules/paf/components/detail/PafFamilyDetailView.tsx refactored to 12-column tabs layout."
    - "src/app/api/paf/family/[id]/members/[memberId]/route.ts supports PATCH."
    - "src/app/api/paf/family/[id]/assets/[assetId]/route.ts supports full PATCH."
---

# Plan 11.03: Modernized 12-Column Tabbed PAF Family Detail View & Standalone Member/Asset Modals

## Objective
Deliver a modernized, responsive PAF Family Detail Workspace adhering to the Land Acquisition proposal layout grid (12-column layout: 8-column tabbed content + 4-column action sidebar). Introduce lightweight standalone Add/Edit/Delete dialogs for household members and assets, allowing operating officers to update submitted PAF census data without navigating the full 5-step wizard. Ensure robust route lookup resilience so 16-digit numeric PAF IDs (including seeded records like `4101847293051645`) and UUIDs resolve seamlessly without Verhoeff checksum errors.

## Context
Load these files for context:
- .gsd/SPEC.md
- .agent-memory/decisions.md (DEC-2 Clean Architecture, DEC-11 PAF ID, DEC-40 Workflow Spine)
- src/modules/land-acquisition/components/AcquisitionDetail.tsx (reference 12-column grid structure)
- src/shared/components/coalrr/workflow/GenericWorkflowWorkspace.tsx (reference tabs & sidebar layout)
- src/modules/paf/components/detail/PafFamilyDetailView.tsx
- src/modules/paf/components/detail/PafMembersSection.tsx
- src/modules/paf/components/detail/PafAssetsSection.tsx
- src/modules/paf/services/PafIdParamResolver.ts
- src/shared/schemas/paf-code.schema.ts
- src/shared/schemas/paf.schema.ts

## Tasks

<task type="auto">
  <name>API Route Resilience & Member/Asset Update Endpoints</name>
  <files>
    src/modules/paf/services/PafIdParamResolver.ts
    src/shared/schemas/paf-code.schema.ts
    src/app/api/paf/family/[id]/route.ts
    src/app/api/paf/family/[id]/members/[memberId]/route.ts
    src/app/api/paf/family/[id]/assets/[assetId]/route.ts
    src/application/use-cases/paf/UpdatePafMemberUseCase.ts
    src/infrastructure/di/modules/paf.di.ts
    src/app/(dashboard)/paf-census/[proposalId]/families/[pafId]/page.tsx
  </files>
  <action>
    1. Ensure Route Lookup Resilience:
       - Verify and guarantee that `resolvePafParam` in `src/modules/paf/services/PafIdParamResolver.ts` and `PafIdParamSchema` in `src/shared/schemas/paf-code.schema.ts` accept any valid 16-digit numeric string (such as seeded `4101847293051645`) and UUIDs without applying Verhoeff check-digit enforcement on route lookup.
       - In `src/app/(dashboard)/paf-census/[proposalId]/families/[pafId]/page.tsx`, replace any direct `PafCodeSchema.safeParse` with `PafIdParamSchema.safeParse` (or `resolvePafParam`), guaranteeing that visiting `/paf-census/.../families/4101847293051645` never rejects with `validation.paf_code_checksum`.

    2. Member Edit API:
       - Create `UpdatePafMemberUseCase.ts` in `src/application/use-cases/paf/`:
         - Accepts `{ paf_id, member_id, actor_user_id, member_name, relation, age, gender, is_dependent, pan, aadhaar }`.
         - Verifies family exists and is not locked (`family.census_state !== 'LOCKED'`).
         - Validates input using `FamilyMemberSchema.safeParse()`.
         - Updates member via repository/db with hashed PAN/Aadhaar when provided.
       - Register `updatePafMemberUseCase` in `src/infrastructure/di/modules/paf.di.ts`.
       - Add `PATCH` handler to `src/app/api/paf/family/[id]/members/[memberId]/route.ts`:
         - Authorize with `authorizeApi(PAF_PERMISSIONS.EDIT)`.
         - Resolve `pafId` with `resolvePafParam`.
         - Execute `updatePafMemberUseCase` and return `{ success: true, member }`.

    3. Asset Edit API:
       - Update `PATCH` handler in `src/app/api/paf/family/[id]/assets/[assetId]/route.ts`:
         - If `justification` is passed alone, invoke `pafRepository.updateAssetJustification(...)`.
         - If asset fields (`asset_class`, `asset_type`, `quantity`, `unit`, `plot_no`, `schedule_id`, `description`, `dimensions`, `geometry`) are provided:
           - Validate using `AddAssetSchema.safeParse()`.
           - Verify family is not locked (`LOCKED`).
           - Update the asset fields in `paf.paf_asset` including `updt_by` and `updt_ts`.
         - Return `{ success: true }`.

    AVOID: Throwing `validation.paf_code_checksum` on route lookups.
    USE: `PafIdParamSchema` / `resolvePafParam` for all route parameters.
  </action>
  <verify>
    npx vitest run tests/unit/paf/PafIdParamResolver.test.ts
    npx tsc --noEmit
  </verify>
  <done>
    `GET /api/paf/family/4101847293051645` resolves without checksum failure; `PATCH /api/paf/family/[id]/members/[memberId]` updates members; `PATCH /api/paf/family/[id]/assets/[assetId]` updates asset details; TypeScript checks pass.
  </done>
</task>

<task type="auto">
  <name>Standalone Member & Asset Form Dialog Components</name>
  <files>
    src/modules/paf/components/dialogs/MemberFormDialog.tsx
    src/modules/paf/components/dialogs/AssetFormDialog.tsx
    src/modules/paf/components/detail/PafMembersSection.tsx
    src/modules/paf/components/detail/PafAssetsSection.tsx
  </files>
  <action>
    1. Build `MemberFormDialog.tsx` (`src/modules/paf/components/dialogs/MemberFormDialog.tsx`):
       - Props: `open: boolean`, `onOpenChange: (open: boolean) => void`, `pafId: string`, `member?: any | null`, `onSuccess: () => void`.
       - Operates in either "Add Member" mode (`member == null`) or "Edit Member" mode (`member != null`).
       - Form setup with `react-hook-form`, `zodResolver(FamilyMemberSchema)`, `mode: 'onTouched'`, `reValidateMode: 'onChange'`.
       - Form Fields:
         - Member Name (`Input`)
         - Relationship to Head (`Select` with options from `PAF_MEMBER_RELATIONS`: WIFE, SON, DAUGHTER, FATHER, MOTHER, BROTHER, SISTER, GRANDFATHER, GRANDMOTHER, OTHER)
         - Age (`Input` number)
         - Gender (`Select`: M, F, O)
         - Dependency (`Switch` for `is_dependent`)
         - PAN (`Input` optional for adults, noted as exempt for minors < 18)
         - Aadhaar (`Input` optional)
       - Submits via `fetch`:
         - Add: `POST /api/paf/family/${pafId}/members`
         - Edit: `PATCH /api/paf/family/${pafId}/members/${member.member_id}`
       - Shows toast on success/error, calls `onSuccess()`, and closes dialog.

    2. Build `AssetFormDialog.tsx` (`src/modules/paf/components/dialogs/AssetFormDialog.tsx`):
       - Props: `open: boolean`, `onOpenChange: (open: boolean) => void`, `pafId: string`, `proposalId?: string`, `asset?: any | null`, `onSuccess: () => void`.
       - Operates in "Add Asset" or "Edit Asset" mode.
       - Fetches registered proposal plots from `/api/proposals/${proposalId}/plots` if proposalId is available to populate Plot dropdown.
       - Form Fields:
         - Asset Class (`Select` from `PAF_ASSET_CLASSES`: STRUCTURE, TREE, WATER_SOURCE, CROP, OTHER)
         - Asset Type (`Input` or select based on class, e.g., Pucca House, Kuccha House, Mango Tree, Well, Handpump)
         - Quantity & Unit (`Input` number + `Select` unit dynamically loaded from `PAF_ASSET_UNITS_BY_CLASS`)
         - Plot No & Mouza (`Select` from proposal plots or text input)
         - Structure Dimensions (Length ft, Width ft, Plinth sqft — displayed when class is STRUCTURE)
         - Description / Remarks (`Textarea`)
       - Submits via `fetch`:
         - Add: `POST /api/paf/family/${pafId}/assets`
         - Edit: `PATCH /api/paf/family/${pafId}/assets/${asset.asset_id}`
       - Shows toast on success/error, calls `onSuccess()`, and closes dialog.

    3. Update `PafMembersSection.tsx`:
       - Add "Add Member" button in header (disabled/hidden if `census_state === 'LOCKED'`).
       - Add action column to member table with Edit and Delete buttons for each member.
       - Deleting triggers standard confirmation alert and calls `DELETE /api/paf/family/${pafId}/members/${memberId}`.
       - Editing opens `MemberFormDialog` prefilled with selected member.

    4. Update `PafAssetsSection.tsx`:
       - Add "Add Asset" button in header (disabled/hidden if `census_state === 'LOCKED'`).
       - Add action column to assets table with Edit and Delete buttons for each asset.
       - Deleting calls `DELETE /api/paf/family/${pafId}/assets/${assetId}`.
       - Editing opens `AssetFormDialog` prefilled with selected asset.
       - Retain "Add Justification" button for FLAGGED assets.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Both `MemberFormDialog` and `AssetFormDialog` exist and render cleanly. `PafMembersSection` and `PafAssetsSection` have working Add, Edit, and Delete actions with zero TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>12-Column Responsive Layout & Tabbed PAF Workspace Refactoring</name>
  <files>
    src/modules/paf/components/detail/PafOverviewTab.tsx
    src/modules/paf/components/detail/PafFamilyDetailView.tsx
  </files>
  <action>
    1. Create `PafOverviewTab.tsx` (`src/modules/paf/components/detail/PafOverviewTab.tsx`):
       - Encapsulate Tab 1 content:
         - Head of Family Bio-Data & Demographics (Age, Gender, Social Category, SC/ST/OBC).
         - Vulnerability & Special Status Badges (BPL, Female-Headed, Disabled Member).
         - Socio-Economic Details (Primary income source, occupation, dependency years).
         - Bank Account Details Card (Bank Name, Masked Account Number, IFSC, Account Type, Branch).
         - Passbook scan attachment trigger via `EntityFileManagerTrigger`.

    2. Refactor `PafFamilyDetailView.tsx` Layout:
       - Match Land Acquisition Proposal Details grid structure:
         - Top Command Center Header:
           - Back to Registry button.
           - Breadcrumb and Family Head name (`text-2xl font-bold`).
           - StateBadge (`family.census_state`).
           - Category badge & PAN verified badge.
           - Key meta strip: PAF ID, PAN last 4, Aadhaar last 4, Project Code, Registration timestamp.
           - "Edit Census" button linking to full stepper form (hidden if `LOCKED`).
         - 12-Column Responsive Grid (`grid grid-cols-1 lg:grid-cols-12 gap-6`):
           - Main Content Area (`col-span-12 lg:col-span-8 space-y-6`):
             - Render `<Tabs defaultValue="overview" className="w-full">`.
             - Tabs List with badges:
               - Tab 1: Overview & Head (`<TabsTrigger value="overview">`)
               - Tab 2: Family Members (`<TabsTrigger value="members">` with count badge)
               - Tab 3: Assets & Property (`<TabsTrigger value="assets">` with count badge)
               - Tab 4: Statutory Checklist (`<TabsTrigger value="checklist">`)
             - Tabs Content:
               - `<TabsContent value="overview">`: Render `<PafOverviewTab family={family} t={t} />`.
               - `<TabsContent value="members">`: Render `<PafMembersSection members={family.members} pafId={pafId} isLocked={family.census_state === 'LOCKED'} t={t} onRefresh={refetch} />`.
               - `<TabsContent value="assets">`: Render `<PafAssetsSection assets={family.assets} pafId={pafId} proposalId={family.proposal_id} isLocked={family.census_state === 'LOCKED'} t={t} onRefresh={refetch} openJustificationModal={openJustificationModal} />`.
               - `<TabsContent value="checklist">`: Render `<GenericChecklistWorkspace moduleCode={MODULE_CODES.PAF_CENSUS} checkableType={CHECKABLE_ENTITY_TYPES.PAF_FAMILY} checkableId={family.paf_id} readonly={family.census_state === 'LOCKED'} onChanged={refetch} />`.
           - Sidebar Area (`col-span-12 lg:col-span-4 space-y-6`):
             - PAF Card Preview Tile:
               - CR-80 styled card container with QR code preview, card type/version badge, head name, member & asset counts.
               - "Print / Download Card" button launching `PafCardModal`.
             - `GenericWorkflowActionCenter` (`CHECKABLE_ENTITY_TYPES.PAF_FAMILY`, `family.paf_id`).
             - `ProcessActionCenter` with available transitions (SUBMIT, VERIFY_PAN, LOCK_CENSUS).
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PafFamilyDetailView.tsx` conforms to the 12-column responsive layout (8 cols tabs, 4 cols sidebar). All 4 tabs function with data isolation, dialog triggers work cleanly, and `npx tsc --noEmit` compiles with zero errors.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] PAF Family Detail View renders in a 12-column responsive layout (`col-span-12 lg:col-span-8` left tabs, `col-span-12 lg:col-span-4` right sidebar) matching Land Acq Proposal Details structure.
- [ ] Left column hosts Tabs with: Overview & Head Details, Family Members, Assets & Property, and Statutory Checklist.
- [ ] Right column sidebar hosts PAF Identity / Full Card preview with QR code & Print button, `GenericWorkflowActionCenter`, and `ProcessActionCenter`.
- [ ] Standalone `MemberFormDialog` allows adding and editing family members without opening the full stepper form.
- [ ] Standalone `AssetFormDialog` allows adding and editing assets without opening the full stepper form.
- [ ] Members and assets can be deleted directly with confirmation from their respective tabs.
- [ ] `GET /api/paf/family/4101847293051645` resolves 16-digit numeric IDs and UUIDs without failing with `validation.paf_code_checksum`.
- [ ] Zero TypeScript compilation errors (`npx tsc --noEmit`).

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in test suite
