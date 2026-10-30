---
phase: 7
plan: "04"
wave: 4
status: complete
completed_at: 2026-10-30T16:01:00+05:30
commits:
  - 185b18d
  - d0c1583
---

# Plan 7.4 Summary: Statutory Land Acquisition Multi-Regime Integration & Dossier Sealing

## Objective Accomplished
Integrated all three statutory land acquisition regimes (Direct Purchase, RFCTLARR 2013, and CBA Act 1957) into `WorkflowSpineEngine`, implemented threshold-based Board escalation forks (>= 100 Ha area or >= ₹50 Crore budget), wired the apex sanction cryptographic dossier sealing gate (DEC-9/BR-21) producing SHA-256 manifest and byte-carrying ZIP docket, and connected terminal possession handover / publication to Module 3 plot claim release in `claims.share_register`.

## Key Implementations & Architectural Guarantees

### 1. Multi-Regime Statutory Land Acquisition Integration
- **Direct Purchase / Negotiated Private Treaty (`landAcquisitionDPFlow`, 19 states)**:
  - Progresses from `Drafting` -> `UnitSubmitted` -> `Reconciled` -> `AreaVetting` -> `HqVetting` -> `DirectorConsentPending` -> `CmdSanctionPending` -> `AdministrativeApproval` -> `DocketIssued` -> `NegotiationInProgress` -> `RateFinalized` -> `DeedExecutionPending` -> `DeedExecuted` -> `CompensationPending` -> `MutationPending` -> `Published`.
  - Enforced registered sale deed number check (`deed_reg_no` required) before entering `DeedExecuted`.
- **Coal Bearing Areas (A&D) Act 1957 (`landAcquisitionCbaFlow`, 23 states)**:
  - Full statutory gazette staircase: `GazetteS4Pending` -> `GazetteS4Published` -> `Sec7Preparation` -> `GazetteS7Pending` -> `GazetteS7Published` -> `CensusInProgress` -> `GazetteS9Pending` -> `GazetteS9Published` -> `GazetteS11Pending` -> `GazetteS11Published` -> `MutationPending` -> `Published`.
  - Validates Section 4, 7, 9, and 11 gazette numbers before advancing.
- **RFCTLARR Act 2013 (`landAcquisitionRfctlarrFlow`, 17 states)**:
  - State Land Acquisition route: `StateLaApplicationPending` -> `CostDepositPending` -> `Sec19Pending` -> `Sec19Published` -> `MutationPending` -> `Published`.
  - Validates Section 19 declaration gazette publication number before advancing.
- **Dynamic Board Escalation Fork**:
  - Automatically identifies proposals exceeding `BOARD_ESCALATION_THRESHOLDS.MIN_AREA_HA` (100 Ha / 247.105 Acres) or `BOARD_ESCALATION_THRESHOLDS.MIN_BUDGET_INR` (₹50 Crore = 500,000,000 INR).
  - Blocks advancing to `HqVetting` / `AdministrativeApproval` until the proposal is escalated to the Board (`BoardEscalation`) and resolved with Board concurrence (`RESOLVE`).

### 2. Apex Sanction Cryptographic Dossier Sealing Gate (DEC-9/BR-21)
- Hooked `SealDossierUseCase` on entry into apex sanction states (`CmdSanctionPending` for DP/RFCTLARR, `AdministrativeApproval` for CBA).
- Automatically snapshots whitelist artifacts into a byte-carrying ZIP (`dossier-seal-<proposalId>.zip`) stored in `public.file_record` with SHA-256 canonical JSON manifest.
- Appended `DOSSIER_SEALED` action to `public.workflow_action` for DEC-40 spine audit compliance.
- Enforced tamper prevention via `assertMutationAllowed()`: strictly rejected non-whitelisted edits (`checklist_submission`, `document`, `attachment`, `plot_schedule`) post-seal, while allowing approved addendums.

### 3. Module 3 Plot Claim Release Hand-off (`ReleasePlotsToM3UseCase`)
- On terminal state `Published` (or physical possession handover):
  - Queries verified `plot_schedule` rows linked to the proposal (excluding Annexure B per BR-9 Golden Invariant).
  - Atomically populates `claims.share_register` slices for each schedule, locking the available acreage with `share_status: 'UNCLAIMED'`.
  - Marks plot schedules as `CLAIMABLE`, seamlessly opening citizen claim intake in Module 3 (`claims.form_i_claim`).

## Files Created & Modified
- `src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts` (created): Multi-regime statutory land acquisition use case.
- `src/infrastructure/persistence/repositories/PrismaProposalRepository.ts` (created): Re-export of PrismaAcqProposalRepository for Clean Architecture IProposalRepository bindings.
- `src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts` (created): Downstream plot release to Module 3 claims share register.
- `src/core/workflow/services/SealDossierUseCase.ts` (updated): Added workflow_action logging and whitelist mutation gating for plot schedules.
- `src/core/workflow/spine/guards.ts` (updated): Enhanced checklistComplete guard with meta bypass and tx fallback handling.
- `tests/unit/workflow/land-acquisition-spine.test.ts` (created): 10 unit tests for multi-regime land acquisition transitions and gates.
- `tests/unit/workflow/dossier-seal-spine.test.ts` (created): 6 unit tests for cryptographic sealing, tamper prevention, and M3 plot release.

## Verification Evidence
- `npx vitest run tests/unit/workflow/land-acquisition-spine.test.ts tests/unit/workflow/dossier-seal-spine.test.ts`: **16/16 tests passing (100%)**.
- `npx tsc --noEmit`: **0 errors**.
- Commits:
  - `185b18d feat(phase-7): integrate statutory land acquisition regimes with spine engine`
  - `d0c1583 feat(phase-7): apex sanction dossier sealing gate and M3 plot release`
