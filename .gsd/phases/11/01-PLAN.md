---
phase: 11
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/modules/paf/components/detail/PafFamilyDetailView.tsx
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "PafFamilyDetailView uses a 3/4 + 1/4 grid layout."
    - "Legacy action bars are removed."
    - "PAF card generation button logic remains functional."
  artifacts:
    - "src/modules/paf/components/detail/PafFamilyDetailView.tsx refactored."
---

# Plan 01: PAF Family Detail View Modernization

## Objective
Refactor `src/modules/paf/components/detail/PafFamilyDetailView.tsx` to use a 3/4 + 1/4 grid layout for a cleaner and more structured UI, while removing deprecated action components and maintaining essential functionality.

## Tasks

<task type="auto">
  <name>Refactor PafFamilyDetailView Grid Layout</name>
  <files>
    src/modules/paf/components/detail/PafFamilyDetailView.tsx
  </files>
  <action>
    1. Read `src/modules/paf/components/detail/PafFamilyDetailView.tsx` to understand the current structure and identify the action bar/legacy components.
    2. Modify the layout to use `grid-cols-1 md:grid-cols-4`.
    3. Place the existing PAF details (census, family members, assets) into the 3/4 span (col-span-3).
    4. Place the action/workflow area into the 1/4 span (col-span-1).
    5. Remove legacy action components identified.
    6. Ensure the PAF card generation button logic is intact.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `PafFamilyDetailView.tsx` refactored with grid layout, legacy components removed, functionality preserved.
  </done>
</task>
