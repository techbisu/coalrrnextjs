# Service/Repository Layer Rule

## Mandatory
- NEVER call Prisma directly from API routes, UseCases, or components
- ALL data access goes through: Repository interface (domain) → PrismaRepository (infrastructure)
- ALL business logic goes through a UseCase (application) — never inline in API routes
- Before writing a new service: search_graph to check if a similar service/repository
  already exists — extend it, don't duplicate
- Cross-cutting concerns (logging, audit, notifications) → shared service, called from
  UseCases, never duplicated per-module

## Where services actually live (per get_architecture scan)
- System-wide/cross-cutting → src/core/<domain>/services/ (e.g. AuditService, AuthorizationService)
- Feature-specific domain logic → src/modules/<module>/services/ (e.g. ProjectService, FileService)
- Pure technical/infra → src/lib/<area>/ (e.g. UrlService, CaptchaService, PdfService)
- Orchestration (Use Cases) → src/application/use-cases/ OR src/modules/<module>/application/use-cases/

## MANDATORY: Dependency Injection
NEVER instantiate a service directly (no `new AuditService()` in a UseCase/route).
ALWAYS access services via src/infrastructure/di/Container.ts (e.g. Container.authService).
If a new service is created, it MUST be registered in Container.ts — not left unwired.

## Workflow State Machine Transitions
- ALL workflow state machine transitions MUST go directly through `WorkflowEngineServer` (`workflowEngineServer.attemptTransitionAsync()`).
- ALL workflow audit records MUST be written via `WorkflowActionHistoryService` (`workflowActionHistoryService.recordAction()`).
- NEVER create custom module-wrapper services for state machine logic (`ProposalWorkflowService` is deprecated and banned).

## Zero Module-Specific Hardcoding in Core Service Layer — Plugin/Adapter SPI Only (binding)
1. **Protected Core & Workflow Paths:** `src/core/workflow/**`, `src/core/checklist/**`, `src/application/use-cases/workflow/spine/**`, `src/app/api/workflow/**`, and `src/shared/components/coalrr/workflow/**` MUST NEVER be modified to add module-specific business logic, hardcoded `moduleCode` / `entityType` `if`/`switch` branches, direct `db.<moduleEntity>` Prisma queries, or module permission/entity allowlists.
2. **Module Isolation & SPI Wiring:** All module-specific logic (guards, scope resolution, uninitialized state lookup, header/section summaries, checklist stage maps, and milestone/transition side effects) MUST live inside `src/modules/<module>/`, connected via repository-backed `WorkflowModulePlugin` / adapter interfaces in `src/core/workflow/spine/types.ts` and registered in `WorkflowSpineEngine` / `MODULE_PLUGINS`.
3. **Generic Orchestrator Contract (OCP):** Core services act strictly as generic plugin/adapter orchestrators driven by `FlowDefinition` metadata and `WorkflowModulePlugin` hooks (Open/Closed Principle).

## Before creating a new service
1. search_graph the feature/domain name — a service may already exist in core/ or modules/
2. Decide placement: system-wide → core/, feature-specific → modules/<name>/services/,
   purely technical → lib/
3. Register it in Container.ts before using it anywhere
