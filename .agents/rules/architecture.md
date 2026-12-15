# Architecture Rules

## Utils Reuse-First (binding — see AGENTS.md "UTILS REUSE-FIRST")
- NEVER write a module-local helper that duplicates `src/lib/utils/*` or `src/shared/utils/*`. Search both dirs first; import the existing util.
- New reusable helpers (2+ call sites or foreseeable reuse) MUST be added to the correct utils file with unit tests — `src/lib/utils/<domain>.ts` (technical: formatters, bytes, masks) or `src/shared/utils/<domain>.ts` (domain display: plot numbers, epochs).
- FORBIDDEN: local copies, aliased re-imports under a colliding name (`import { X as Y }` where `Y` is an existing global's name), utils defined inside types/fetch/component files.

## Layer flow (mandatory, never skip a layer)
Entity (domain) → Repository interface (domain) → PrismaRepository (infrastructure)
→ UseCase (application) → API route (app) → UI component (ui)

## SOLID enforcement
- Single Responsibility: one class/function does one thing — split if a file does 2+ jobs
- Open/Closed: extend via new UseCase/Repository implementations or `WorkflowModulePlugin` adapters — NEVER modify shared core/workflow logic for module-specific rules (see Plugin/Adapter SPI rule below)
- Liskov: repository implementations must fully satisfy their interface contract
- Interface Segregation: small, focused repository interfaces — no god-interfaces
- Dependency Inversion: UseCases depend on repository INTERFACES (domain), never on
  PrismaRepository (infrastructure) directly

## Use Case location (both valid, pick per scope)
- Cross-cutting/shared Use Case → src/application/use-cases/
- Module-specific Use Case → src/modules/<module>/application/use-cases/
Match whichever pattern the module already uses — check with search_graph first.

## Rules
- No business logic in API routes or UI components — routes only call UseCases
- No new UI components — reuse src/ui/components/* only (see ui-consistency.md)
- All mutations return Result<T,E>, never throw in domain/application layers
- Before building a new module, mirror the exact pattern of the Project module
  (already the reference implementation in this repo)

## Dependency Injection (DI) Pattern
- Use **Module-Level Containers** (e.g. `src/infrastructure/di/modules/<module>.di.ts`) for wiring dependencies.
- NEVER add new use cases directly to `src/infrastructure/di/Container.ts`. Instead, add them to their respective module container, and ensure that module container is exported in `Container.ts`.
- Inside your module `.di.ts` file, handle Fast Refresh cache using the `globalThis` pattern (e.g. `globalFor<Module>DI = globalThis as unknown as ...`).

## Zero Module-Specific Hardcoding in Core Service Layer — Plugin/Adapter SPI Only (binding)
1. **Core & Workflow Infrastructure Boundary:** `src/core/workflow/**`, `src/core/checklist/**`, `src/application/use-cases/workflow/spine/**`, `src/app/api/workflow/**`, and `src/shared/components/coalrr/workflow/**` MUST NEVER be modified to add module-specific business logic, hardcoded `moduleCode` / `entityType` `if`/`switch` branches, direct `db.<moduleEntity>` Prisma queries, or module permission/entity allowlists.
2. **Module Ownership via SPI:** All module-specific logic (guards, scope resolution, uninitialized state lookup, header/section summaries, checklist stage maps, and milestone/transition side effects) MUST live inside `src/modules/<module>/` (connected via repository-backed `WorkflowModulePlugin` / adapter interfaces in `src/core/workflow/spine/types.ts` and registered in `WorkflowSpineEngine` / `MODULE_PLUGINS`).
3. **Generic Orchestration (Open/Closed Principle):** Core services act strictly as generic plugin/adapter orchestrators driven by `FlowDefinition` metadata and `WorkflowModulePlugin` hooks.
