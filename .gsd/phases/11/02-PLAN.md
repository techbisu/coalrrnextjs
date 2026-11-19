---
phase: 11
plan: "02"
wave: 1
depends_on: []
files_modified:
  - src/modules/paf/components/detail/PafFamilyDetailView.tsx
  - src/modules/paf/components/detail/PafCensusSection.tsx
  - src/modules/paf/components/detail/PafMembersSection.tsx
  - src/modules/paf/components/detail/PafAssetsSection.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "PAF Family Details logic extracted to sub-components."
    - "PafFamilyDetailView is cleaner and more modular."
  artifacts:
    - "src/modules/paf/components/detail/PafCensusSection.tsx created."
    - "src/modules/paf/components/detail/PafMembersSection.tsx created."
    - "src/modules/paf/components/detail/PafAssetsSection.tsx created."
---

# Plan 02: PAF Family Detail View Logic Extraction

## Objective
Extract census, family members, and asset data sections from `PafFamilyDetailView.tsx` into separate, reusable components to improve maintainability and readability.

## Tasks

<task type="auto">
  <name>Extract Logic to Components</name>
  <files>
    src/modules/paf/components/detail/PafFamilyDetailView.tsx
    src/modules/paf/components/detail/PafCensusSection.tsx
    src/modules/paf/components/detail/PafMembersSection.tsx
    src/modules/paf/components/detail/PafAssetsSection.tsx
  </files>
  <action>
    1. Create `src/modules/paf/components/detail/PafCensusSection.tsx`, `PafMembersSection.tsx`, `PafAssetsSection.tsx`.
    2. Move corresponding logic and JSX from `PafFamilyDetailView.tsx` to these components.
    3. Update `PafFamilyDetailView.tsx` to import and use the new components.
    4. Ensure all necessary props are passed and functionality is preserved.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Logic extracted successfully, `PafFamilyDetailView.tsx` is modular, compilation passes.
  </done>
</task>
