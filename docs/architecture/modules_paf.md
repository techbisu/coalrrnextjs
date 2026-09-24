# modules/paf Module Architecture

## Purpose
The `modules/paf` module is the domain and presentation module for Project Affected Families (PAF Census Register). It encapsulates the Clean Architecture interfaces, domain services, custom hooks, and UI components governing the census registration lifecycle, area verification, satellite freeze-diff anti-fraud checking, PAF identity cards, and EDX agency bulk import (planned Phase-2 external roadmap item).

## Component and File Breakdown

### Domain Interfaces & Repositories (`src/modules/paf/interfaces/`)
| File | Description |
|------|-------------|
| `IPafFamilyRepository.ts` | Primary port for PAF aggregate operations: ID allocation, family persistence, member/asset reconciliation, PAN lookups, card operations (`createCard`, `getActiveCard`, `supersedeCard`), and land owner linking. |
| `IPafRepository.ts` | Base contract for PAF persistence. |

### Domain Services (`src/modules/paf/services/`)
| File | Description |
|------|-------------|
| `SatelliteFreezeDiffService.ts` | Compares structure GPS geometry against `master.satellite_freeze` imagery baseline to evaluate `MATCH`, `FLAGGED`, `EXEMPT`, or `PENDING` statuses. |
| `PafWorkflowService.ts` | Central workflow orchestrator handling phase transitions, task completions, and manual milestone records via `TaskWorkflowEngine`. Supports string UUID actors safely. |

### Custom Hooks (`src/modules/paf/hooks/`)
| File | Description |
|------|-------------|
| `usePanCheck.ts` | Real-time debounced hook (800ms) verifying PAN duplication within the proposal and across proposals. Unwraps both flat and enveloped payloads. |
| `usePafDraft.ts` | Auto-saving draft management hook persisting wizard state without wiping child relations. |
| `usePafWorkflow.ts` | Exposes PAF state transitions and permission-gated action handlers for UI views. |

### Presentation Components (`src/modules/paf/components/`)
| Component | Description |
|-----------|-------------|
| `stepper/PafStepperForm.tsx` | Main 5-step wizard container managing step state, validation resolvers, and draft autosave. |
| `stepper/Step1Identification.tsx` | Family Head identification, category selection, 800ms PAN validation, auto-derived female-headed vulnerability, and bank account subform. |
| `stepper/Step2Members.tsx` | Household member roster with member PAN collection, relation mapping, and minor exemption notices. |
| `stepper/Step3Assets.tsx` | Physical asset inventory (structures, trees, crops, water sources) with GPS coordinates, dimensions, plinth calculation, and structure photo triggers via `EntityFileManagerTrigger`. |
| `stepper/Step4SocioEconomic.tsx` | CL-3 questionnaire answers (livelihood, income, housing, vulnerability facts). |
| `stepper/Step5Review.tsx` | Comprehensive review summary with step jump links and submission triggers. |
| `detail/PafFamilyDetailView.tsx` | Statutory detail view featuring `ProcessActionCenter`, `<StateBadge />`, interactive PAF Card widget with QR code preview, member roster, asset freeze status badges with officer justification dialog, and masked banking details. |
| `PafCensusView.tsx` | Proposal census list view with `<StateBadge />` status styling and URL-encoded navigation links. |

## Key Dependencies
**Internal Core Modules:**
- `src/core/config/paf.config.ts`: State definitions (`AWAITING_CENSUS`, `FIELDSURVEY`, `VERIFICATION`, `LOCKED`), asset classes, categories, and debounce constants.
- `src/core/workflow/TaskWorkflowEngine.ts`: Central statutory workflow engine.
- `src/core/jobs/JobDispatcherService.ts`: Background job dispatcher (BullMQ in prod, immediate in dev).
- `src/application/use-cases/paf/`: Clean architecture use cases (`PromoteVerifiedClaimantUseCase`, `MergeCensusIntoPafUseCase` [Phase-2 external roadmap item], `GeneratePafCardUseCase`, `LockPafCensusUseCase`, etc.).

**External Packages:**
- `papaparse`: High-performance streaming parser for CSV agency datasets (Phase-2 agency bulk import pipeline).
- `zod`: Shared entity validation schemas.
- `react-hook-form` / `@hookform/resolvers`: Client form state orchestration.

## Entry Points & Routes
- Pages:
  - `src/app/(dashboard)/paf-census/[proposalId]/page.tsx`: Census proposal overview & families table.
  - `src/app/(dashboard)/paf-census/[proposalId]/new/page.tsx`: 5-step census intake wizard.
  - `src/app/(dashboard)/paf-census/[proposalId]/families/[...pafId]/page.tsx`: Multi-segment family detail view.
- API Endpoints:
  - `/api/paf/family`: List & register families.
  - `/api/paf/family/[id]`: Retrieve, update, or supersede a family.
  - `/api/paf/family/[id]/verify`: Area Officer PAN verification endpoint.
  - `/api/paf/family/[id]/lock`: Area GM census lock endpoint.
  - `/api/paf/family/[id]/assets`: Asset collection and justification endpoint.
  - `/api/paf/pan/check`: Fast duplicate PAN check endpoint.
