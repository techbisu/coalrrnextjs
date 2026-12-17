# Task 1 Refactoring Plan

1. Refactor `SubmitClaimUseCase.ts`: Remove local `STATUTORY_NOTIFIED_STATES_BY_MODE` and import from `claims.config.ts`.
2. Refactor `src/app/api/claims/share-register/route.ts`: Remove inline `STATUTORY_POPULATE_STATES_BY_MODE` and use `getClaimsNotifiedStatesForMode`.
3. Refactor `OpenClaimsWindowUseCase.ts`: Remove local `validStatesForMode` and use `getVestingWindowStatesForMode`.
4. Refactor `TriggerM3ClaimsUseCase.ts`: Use `getVestingWindowStatesForMode`, fix CBA freeze trigger to 'S9_NOTIFIED', and clean up `tx.acq_proposal.update`.
5. Refactor `ProposalHeaderBar.tsx`, `AcquisitionDetail.tsx`, `AcquisitionDetailTabs.tsx`: Align to `M3_CLAIMS_TRIGGER_ROLES`, `ROLE_NAMES`, and canonical tier resolution.
