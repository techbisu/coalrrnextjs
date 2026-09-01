# PAF (Project Affected Family) Census Register

## Overview

The PAF Census Register module replaces the legacy flat `paf_census_record` with a normalized, secure, and workflow-enabled relational schema under the `paf` database schema.

## Data Model

- **Aggregate Root:** `paf.paf_family` (Tracks family details, census state, workflow status)
- **Entities:**
  - `paf.paf_family_member` (Dependent and non-dependent members)
  - `paf.paf_asset` (Structures, trees, and crops associated with the PAF)
- **Concurrency:** `paf.paf_id_sequence` handles atomic increments per project code to generate unique PAF IDs (e.g., `PAF/<PROJ_CD>/<SEQ>`).

## Security & PAN Handling

To comply with data minimization and security best practices:
- **Never Plaintext:** The system NEVER stores the full plaintext PAN.
- **Hashing:** The PAN is hashed server-side using HMAC-SHA256 with a pepper defined in `PAN_HASH_PEPPER` environment variable.
- **Display:** The UI only ever receives and displays a masked version: `pan_last4` (e.g., `PAN ••••1234F`).
- **Aadhaar:** Aadhaar numbers follow the same hashing principle if provided.

## Workflow & States

The PAF Census integrates with the central `TaskWorkflowEngine`.

1. **INTAKE (`PAF_REGISTRATION` phase)**
   - Registration creates a draft family.
   - 5-step stepper form (Identification, Members, Assets, Socio-Economic, Review).
   - Surveyor submits to transition.
2. **FIELDSURVEY**
   - Transferred to Area Land Officer.
3. **VERIFICATION (`PAF_AREA_VERIFICATION` phase)**
   - Requires visual PAN verification.
   - Spot checks of assets.
4. **LOCKED (`PAF_LOCK` phase)**
   - Area GM locks the census. Terminal state.
   - Any further edits require a supersession path (soft-deleting and cloning the record).

## UI Stepper

The UI is built using a `WizardShell` across 5 steps.
- Form state is automatically drafted to the server via debounced `PATCH` requests (`usePafDraft`).
- Real-time deduplication checking (`usePanCheck`) warns on cross-proposal matches and blocks on same-proposal matches.

## Permissions

The module defines the following permissions:
- `paf.view`: List and view PAF families.
- `paf.create`: Register a new PAF family.
- `paf.edit`: Edit drafts, add/remove members and assets.
- `paf.verify`: Transition from FIELDSURVEY to VERIFICATION.
- `paf.lock`: Lock the census (Terminal).

## Testing

```bash
npx vitest run tests/unit/domain/value-objects/PanNumber.test.ts
npx vitest run tests/unit/application/use-cases/paf/
```
