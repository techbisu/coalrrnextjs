# COALRR M2 Workflow Simplification-by-Deletion Inventory

> **Status**: RATIFIED BASELINE REGISTER (Phase 0 Artifact)  
> **Date**: 2026-10-14  
> **Author**: Lead Workflow Architect  
> **Standard**: Zero-tolerated dead weight, single-writer invariant, replacement-by-deletion.

---

## 1. Executive Summary & Complexity Metrics

This inventory registers all deprecated, redundant, dual-spine, and legacy workflow artifacts identified during Phase 0 of the COALRR M2 Workflow Simplification. Every item is mapped to its owning simplification phase (Phase 1 through Phase 7) with exact call-site counts and affected files.

| Inventory Target | Total Occurrences | Distinct Files | Owning Simplification Phase | Elimination Strategy |
|---|---|---|---|---|
| **1. `current_stage_cd`** | 272 | 34 code files + 12 docs/db | **Phase 1** (Dual-Spine Deletion) | Drop database column via M72; eliminate repository overlay; single writer (`TaskWorkflowEngine`) |
| **2. `plots_locked`** | 57 | 12 code files + 4 tests/docs | **Phase 2** (Lock & Mutability Consolidation) | Delete `plots_locked` entity flag and legacy checks; substitute with dynamic `workflowStateService.allowsEdit(wf, state)` |
| **3. `is_limit_breached`** | 14 | 9 code files + 2 docs | **Phase 3** (Breach & Mutability Consolidation) | Eliminate redundant ad-hoc flag checks; integrate directly into `ProjectLimitService` and FSM state `LimitBreached` |
| **4. `isDraftingState` & `DRAFTING_PHASES`** | 39 | 10 code files + 2 tests/docs | **Phase 4** (Static Heuristic Elimination) | Delete static 12-string `Set` and hardcoded heuristic; replace with database capability `public.workflow_states.allows_edit` |
| **5. Overlay & Save Non-Regression Code** | 8 blocks (~120 LOC) | 1 file (`PrismaAcqProposalRepository.ts`) | **Phase 1 / Phase 4** (Single Spine) | Delete live `process_instance` overlay in `findById`, `getAllProposals`, and `getProposalDetailsWithPlots`; delete `save()` stage protection |
| **6. Un-namespaced `WORKFLOW_STATES` Literals** | ~65 literals | 15 code files | **Phase 5 / Phase 6** (State Harmonization) | Replace all raw string literals (`'Drafting'`, `'InApproval'`, `'LimitBreached'`) with typed `WORKFLOW_STATES.<MACHINE>.<STATE>` |
| **7. Legacy Seeds & Disconnected Models** | 2 models, 2 seeds | 5 files (`workflow_review_task`, `workflow_action_history`) | **Phase 5** (Legacy Model & Seed Purge) | Drop `workflow_review_task` table and seed; normalize `workflow_action_history.entity_type` to `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE` |

---

## 2. Exhaustive Call-Site Inventory by Target

### Target 1: `current_stage_cd` (272 occurrences)
- **Owning Phase**: Phase 1 (Dual-Spine Deletion)
- **Nature of Defect**: Creates a competing, asynchronous secondary spine on `acquisition.acq_proposal.current_stage_cd` that drifts out of sync with `public.process_instance.current_phase`. Requires runtime overlays and defensive `save()` guards to avoid overwriting granular FSM phases.
- **Affected File Registry**:
  1. `prisma/schema.prisma` (L450): Column definition `current_stage_cd String? @db.VarChar(30)`
  2. `src/domain/entities/proposal/IProposalRepository.ts` (L25, L152): DTO interface and `getProposalLockInfo` signature
  3. `src/infrastructure/di/modules/proposal.di.ts` (L81, L86, L91): Proposal DI container resolution
  4. `src/infrastructure/persistence/repositories/PrismaAcqProposalRepository.ts` (24 call-sites):
     - L17: Mapping comments
     - L108: `effectiveStageCd = prop.current_stage_cd`
     - L206, L214-L221: `save()` non-regression lookup and fallback
     - L229, L251, L446: Prisma update and create payloads
     - L569, L617: `findById()` effective stage assignment
     - L777: `getAllProposals()` overlay assignment
     - L822-L826: `getProposalDetailsWithPlots()` overlay assignment
     - L1351, L1357, L1373, L1378: `getProposalLockInfo()` reading and returning stage
     - L1418, L1434, L1436: `isProposalDrafting()` state evaluation
  5. `src/modules/land-acquisition/services/LandAcqWorkflowService.ts` (L142, L146, L611): Direct updates to proposal table on workflow init and forward
  6. `src/application/use-cases/proposal/AddPlotsToProposalUseCase.ts` (L34): Mutability guard
  7. `src/application/use-cases/proposal/DeletePlotUseCase.ts` (L32): Mutability guard
  8. `src/application/use-cases/proposal/GetProposalDetailsUseCase.ts` (L43, L217): DTO mapping
  9. `src/application/use-cases/proposal/GetProposalsUseCase.ts` (L38, L112): DTO mapping
  10. `src/application/use-cases/proposal/LockPlotScheduleUseCase.ts` (L25): Stage guard
  11. `src/application/use-cases/proposal/UpdatePlotUseCase.ts` (L34): Mutability guard
  12. `src/application/use-cases/proposal/UpdateProposalCostSheetUseCase.ts` (L20): Stage guard
  13. `src/application/use-cases/proposal/UpdateProposalRatesUseCase.ts` (L28, L29): Stage guard
  14. `src/app/api/proposals/[id]/cost-sheet/route.ts` (L65): Route mutability guard
  15. `src/app/api/proposals/[id]/plots/[plot_no]/route.ts` (L108, L110, L235, L237): Route mutability guards
  16. `src/app/api/proposals/[id]/plots/route.ts` (L95, L97): Route mutability guards
  17. `src/app/api/proposals/[id]/plots/[plot_no]/prior-purchase/route.ts` (L54, L112): Prior purchase guards
  18. `src/core/checklist/usecases/GetChecklistStatusUseCase.ts` (L48, L92): Checklist context
  19. `src/core/flags/adapters/AcqLandScheduleFactAdapter.ts` (L32, L58): Fact evaluation
  20. `src/core/flags/adapters/CompensationPayrollFactAdapter.ts` (L45): Fact evaluation
  21. `src/core/flags/adapters/RnrPayrollFactAdapter.ts` (L41, L80): Fact evaluation
  22. `src/core/jobs/handlers/syncChecklistContext.job.ts` (L34): Context sync
  23. `src/core/proposal/checklist/ProposalChecklistResolver.ts` (L42, L88): Checklist resolver
  24. `src/core/rules/ConditionEvaluator.ts` (L55, L72): Condition evaluator
  25. `src/core/workflow/services/WorkflowSnapshotQueryService.ts` (L742, L746): State snapshot fallback
  26. `src/modules/payrolls/services/PayrollChecklistResolver.ts` (L47): Payroll checklist
  27. `src/modules/rnr-payrolls/services/RnrPayrollChecklistResolver.ts` (L62, L104): R&R payroll checklist
  28. Unit test files (9 test suites): `ChecklistFlow.test.ts`, `ChecklistConditionContextIntegration.test.ts`, `FactResolver.test.ts`, `RnrPayrollFactAdapter.test.ts`, `MultiRoleWorkflowSimulation.test.ts`, `LandAcqWorkflowDehardcoded.test.ts`, `cost-sheet-route.test.ts`, `plot-locks.test.ts`, `WorkflowSnapshotRouteAndService.test.ts`

---

### Target 2: `plots_locked` (57 occurrences)
- **Owning Phase**: Phase 2 (Lock & Mutability Consolidation)
- **Nature of Defect**: Dual-state locking mechanism stored in `public.entity_flag` (`flag_code: 'plots_locked'`) and optionally on proposal object. Collides with FSM workflow state mutability (`allows_edit`), requiring redundant checks and complex bypass expressions (`!plots_locked || isLimitBreached`).
- **Affected File Registry**:
  1. `src/app/api/proposals/[id]/plots/[plot_no]/route.ts` (L103, L109, L230, L236)
  2. `src/app/api/proposals/[id]/plots/lock/route.ts` (L35)
  3. `src/app/api/proposals/[id]/plots/route.ts` (L90, L96)
  4. `src/application/use-cases/proposal/AddPlotsToProposalUseCase.ts` (L34)
  5. `src/application/use-cases/proposal/DeletePlotUseCase.ts` (L32)
  6. `src/application/use-cases/proposal/GetProposalDetailsUseCase.ts` (L44, L218)
  7. `src/application/use-cases/proposal/LockPlotScheduleUseCase.ts` (L15, L18, L34, L49)
  8. `src/application/use-cases/proposal/UpdatePlotUseCase.ts` (L34)
  9. `src/core/config/module-codes.config.ts` (L331)
  10. `src/domain/entities/proposal/IProposalRepository.ts` (L40, L152)
  11. `src/infrastructure/persistence/repositories/PrismaAcqProposalRepository.ts` (L616, L1351, L1368, L1379, L1398, L1404, L1429)
  12. `src/modules/land-acquisition/components/sections/ProposalPlotsTab.tsx` (L147, L148)
  13. `src/modules/land-acquisition/types/index.ts` (L102)
  14. Test Suites: `tests/unit/application/use-cases/proposal/LockPlotScheduleUseCase.test.ts`, `tests/unit/proposal/plot-locks.test.ts`

---

### Target 3: `is_limit_breached` (14 occurrences)
- **Owning Phase**: Phase 3 (Limit Breach Consolidation)
- **Nature of Defect**: Tri-state property evaluated ad-hoc across endpoints (`proposal.overall_status === 'LimitBreached' || proposal.current_stage_cd === 'LimitBreached' || proposal.is_limit_breached === true`).
- **Affected File Registry**:
  1. `src/core/compliance/services/ProjectLimitService.ts` (L335, L468)
  2. `src/app/api/proposals/[id]/cost-sheet/route.ts` (L65)
  3. `src/app/api/proposals/[id]/plots/[plot_no]/route.ts` (L108, L235)
  4. `src/app/api/proposals/[id]/plots/route.ts` (L95)
  5. `src/application/use-cases/proposal/AddPlotsToProposalUseCase.ts` (L33)
  6. `src/application/use-cases/proposal/DeletePlotUseCase.ts` (L31)
  7. `src/application/use-cases/proposal/UpdatePlotUseCase.ts` (L33)
  8. `src/application/use-cases/proposal/UpdateProposalCostSheetUseCase.ts` (L20)
  9. `src/application/use-cases/proposal/UpdateProposalRatesUseCase.ts` (L28)
  10. `src/modules/land-acquisition/components/sections/ProposalPlotsTab.tsx` (L146)

---

### Target 4: `isDraftingState` & `DRAFTING_PHASES` (39 occurrences)
- **Owning Phase**: Phase 4 (Static Heuristic Elimination)
- **Nature of Defect**: Hardcoded static JavaScript `Set<string>` containing 12 phase strings. Circumvents database-driven state machine architecture (DEC-4 / DEC-21) and leads to divergence when states are added or renamed in PostgreSQL.
- **Affected File Registry**:
  1. `src/core/config/module-codes.config.ts` (L336-L362): Definition of `DRAFTING_PHASES` and `isDraftingState()`
  2. `src/infrastructure/persistence/repositories/PrismaAcqProposalRepository.ts` (L5, L57, L62, L215, L579, L1436): Duplicate local `Set` and usage
  3. `src/core/workflow/services/WorkflowStateService.ts` (L2, L38, L52): Bypass of DB `allows_edit`
  4. `src/application/use-cases/proposal/AddPlotsToProposalUseCase.ts` (L5, L34)
  5. `src/application/use-cases/proposal/DeletePlotUseCase.ts` (L5, L32)
  6. `src/application/use-cases/proposal/LockPlotScheduleUseCase.ts` (L4, L25)
  7. `src/application/use-cases/proposal/UpdatePlotUseCase.ts` (L5, L34)
  8. `src/application/use-cases/proposal/UpdateProposalRatesUseCase.ts` (L5, L29)
  9. `src/app/api/proposals/[id]/plots/[plot_no]/route.ts` (L9, L110, L237)
  10. `src/app/api/proposals/[id]/plots/route.ts` (L8, L97)
  11. `src/modules/land-acquisition/components/sections/ProposalPlotsTab.tsx` (L46, L53, L147)
  12. `src/modules/land-acquisition/services/LandAcqWorkflowService.ts` (L17, L140)

---

### Target 5: Repository Overlay & Save Non-Regression Code
- **Owning Phase**: Phase 1 & Phase 4 (Single Spine Architecture)
- **Nature of Defect**: Patches over the dual-spine problem by fetching live `process_instance.current_phase` inside proposal queries and monkey-patching onto returned models. Also intercepts `save()` to avoid clobbering granular phases with `'Drafting'` or `'InApproval'`.
- **Affected File**: `src/infrastructure/persistence/repositories/PrismaAcqProposalRepository.ts`
  - L204–L221: `save()` non-regression guard:
    ```typescript
    const existingRecord = await client.acq_proposal.findUnique({
      where: { proposal_id: data.id },
      select: { current_stage_cd: true, overall_status: true }
    });
    if (existingRecord?.current_stage_cd) {
      if (data.state === 'Drafting' && isDraftingState(existingRecord.current_stage_cd)) {
        updateStageCd = existingRecord.current_stage_cd;
        updateOverallStatus = 'Drafting';
      } else if (data.state === 'InApproval' && !['Drafting', 'Approved', 'Rejected'].includes(existingRecord.current_stage_cd)) {
        updateStageCd = existingRecord.current_stage_cd;
      }
    }
    ```
  - L569–L585: `findById()` live overlay:
    ```typescript
    const liveInstance = await db.process_instance.findFirst({
      where: { entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, entity_id: proposalId },
      select: { current_phase: true, status: true },
    });
    if (liveInstance?.current_phase) {
      effectiveStageCd = liveInstance.current_phase;
      if (isDraftingState(liveInstance.current_phase)) {
        effectiveOverallStatus = 'Drafting';
      }
    }
    ```
  - L765–L779: `getAllProposals()` batched overlay.
  - L814–L828: `getProposalDetailsWithPlots()` parallel overlay.
  - L1357–L1379: `getProposalLockInfo()` stage & lock synthesis.
  - L1418–L1437: `isProposalDrafting()` heuristic evaluation.

---

### Target 6: Un-namespaced `WORKFLOW_STATES` String Literals (~65 occurrences)
- **Owning Phase**: Phase 5 / Phase 6 (State Harmonization)
- **Nature of Defect**: Direct string literals (`'Drafting'`, `'InApproval'`, `'LimitBreached'`, `'Approved'`, `'Rejected'`) scattered throughout domain use cases, API routes, and components, violating DEC-21 compile-time type safety.
- **Key Call-Sites**:
  - `src/application/use-cases/proposal/CreateProposalUseCase.ts`: `'Drafting'`
  - `src/infrastructure/persistence/repositories/PrismaAcqProposalRepository.ts`: `'Drafting'`, `'InApproval'`, `'Approved'`, `'Rejected'`, `'LimitBreached'`
  - `src/modules/land-acquisition/services/LandAcqWorkflowService.ts`: `'Published'`, `'Rejected'`, `'Drafting'`, `'InApproval'`
  - `src/modules/land-acquisition/components/sections/ProposalPlotsTab.tsx`: `'Drafting'`, `'LimitBreached'`
  - `src/app/api/proposals/[id]/cost-sheet/route.ts`: `'LimitBreached'`
  - `src/app/api/proposals/[id]/plots/[plot_no]/route.ts`: `'LimitBreached'`
  - `src/app/api/proposals/[id]/plots/route.ts`: `'LimitBreached'`
  - `src/application/use-cases/proposal/AddPlotsToProposalUseCase.ts`: `'LimitBreached'`
  - `src/application/use-cases/proposal/DeletePlotUseCase.ts`: `'LimitBreached'`
  - `src/application/use-cases/proposal/UpdatePlotUseCase.ts`: `'LimitBreached'`
  - `src/application/use-cases/proposal/UpdateProposalCostSheetUseCase.ts`: `'LimitBreached'`
  - `src/application/use-cases/proposal/UpdateProposalRatesUseCase.ts`: `'LimitBreached'`

---

### Target 7: Legacy Seeds & Disconnected Models
- **Owning Phase**: Phase 5 (Legacy Model & Seed Purge)
- **Nature of Defect**:
  1. `public.workflow_review_task`: Deprecated dead model from legacy schema; modern tasks live in `public.workflow_task`. Still seeded by `prisma/seed/workflow_review_task.seed.ts` and populated by `src/core/jobs/handlers/createReviewTasks.job.ts`.
  2. `public.workflow_action_history`: Seeded with uppercase `entity_type: 'LAND_SCHEDULE'` in `prisma/seed/workflow_action_history.seed.ts` instead of canonical `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE` (`'acq_land_schedule'`). Requires dual `OR: [{ entity_type }, { workflow_code }]` queries in `WorkflowSnapshotQueryService`.
- **Affected Files**:
  - `prisma/schema.prisma` (L1005: `workflow_review_task`)
  - `prisma/seed/workflow_review_task.seed.ts`
  - `prisma/seed/workflow_action_history.seed.ts`
  - `src/core/jobs/handlers/createReviewTasks.job.ts`
  - `src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts` (L51)
  - `src/infrastructure/persistence/repositories/PrismaAcqProposalRepository.ts` (L455)
  - `src/core/workflow/services/WorkflowSnapshotQueryService.ts` (L878)

---

## 3. Simplification Phase Mapping & Implementation Order

```mermaid
flowchart TD
    P0["Phase 0: Baseline & Safety Net (Inventory, Golden Walks, Red Tests)"] --> P1["Phase 1: Dual-Spine Deletion (Drop current_stage_cd, Remove Overlays)"]
    P1 --> P2["Phase 2: Lock & Mutability Consolidation (Drop plots_locked Flag)"]
    P2 --> P3["Phase 3: Breach Consolidation (Dynamic LimitBreached Evaluation)"]
    P3 --> P4["Phase 4: Static Heuristic Elimination (Purge DRAFTING_PHASES Set)"]
    P4 --> P5["Phase 5: Legacy Seed & Model Purge (Drop workflow_review_task)"]
    P5 --> P6["Phase 6: Task Engine & SectionRegistry Architecture"]
    P6 --> P7["Phase 7: Hardening, Migration M72 & Golden Walk Verification"]
```

| Phase | Milestone Name | Scope of Deletion / Refactor | Target Invariant Enforced |
|---|---|---|---|
| **Phase 0** | Baseline & Safety Net | Exhaustive census, baseline walk documentation, author 6 Red Invariant suites | Establish fail-loud regression test harness |
| **Phase 1** | Dual-Spine Deletion | Remove `current_stage_cd` from repository reads/writes, delete repository overlay and save non-regression code | Single writer invariant (`TaskWorkflowEngine` only) |
| **Phase 2** | Lock Consolidation | Delete `plots_locked` entity flag writes, reads, and bypass expressions | Mutability derived solely from workflow state |
| **Phase 3** | Breach Consolidation | Consolidate `is_limit_breached` checks to `ProjectLimitService` and FSM state | Explicit state progression for limit overruns |
| **Phase 4** | Heuristic Elimination | Remove `DRAFTING_PHASES` Set and `isDraftingState()` function | State engine `allowsEdit()` backed by DB `workflow_states` |
| **Phase 5** | Legacy Model Purge | Delete `workflow_review_task` table & seed; normalize `workflow_action_history.entity_type` | Zero phantom tables; canonical entity type naming |
| **Phase 6** | Task Engine Architecture | Deploy `SectionRegistry`; enforce assignee-only completion; review-only non-advancement | Statutory auditability (BR-29) & granular section access |
| **Phase 7** | Hardening & Migration | Execute migration M72; run schema-memory regeneration; verify 100% green tests | Production readiness & zero architectural drift |
