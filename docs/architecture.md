# COALRR Platform Architecture

## 1. Architectural Philosophy & Principles

COALRR is built on **Domain-Driven Design (DDD)** and **Clean Architecture** principles, prioritizing strict separation of concerns, high testability, and zero domain coupling to external libraries or databases.

### Core Architectural Decisions
- **DEC-1**: Production Develop-On Paradigm — active runtime environments always verified against clean configurations.
- **DEC-2**: Clean Architecture Layering — strict inward dependency direction (`Presentation → Application → Domain ← Infrastructure`).
- **DEC-3**: Citizen vs Internal Realm Separation — clear boundaries between public citizen services and internal colliery workflows.
- **DEC-4**: Database-Seeded Workflow State Machines — workflows configured via DB tables (`master.workflow_state`, `master.workflow_transition`), not hardcoded code logic.
- **DEC-5**: `JobDispatcherService` as Single Async Abstraction — transparent inline execution in development and BullMQ/Redis execution in production.
- **DEC-16**: Strict 4-Tier API Route Layering & Real-Time Event Streaming — Next.js API routes act purely as HTTP transport adapters, delegating to Use Cases and streaming updates via Server-Sent Events (SSE).
- **DEC-17**: Ambient Database Transaction & Rollback Management via `ITransactionManager` — atomic coordination across multi-repository mutations with strict fail-loud rollback guarantees.
- **DEC-21**: Universal Database-Driven Workflow State Machine & `state_code` Harmonization — authoritative compile-time TypeScript registry (`WORKFLOW_STATES`), database catalog synchronization (M70 & M71), and cached `WorkflowStateService` for dynamic edit gating (`allows_edit`).
- **DEC-22**: Configurable Notification Subsystem & Outbox Repository Clean Architecture Layering — validated environment layer (`env.ts`), dedicated module configs (`email.config.ts`, `notification.config.ts`), canonical notification channels/statuses SSoT (`notification-channels.config.ts`), Clean Architecture outbox decoupling (`IOutboxRepository` & `PrismaOutboxRepository` with `SKIP LOCKED`), XSS-hardened `TemplateEngine`, and decoupled `JobDispatcherService` execution without inline environment branching.

---

## 2. Layered Architecture

```mermaid
graph TD
    subgraph Presentation ["Presentation Layer (src/app, src/shared/components)"]
        Pages[App Router Pages]
        API[API Route Handlers]
        Components[UI Components]
    end

    subgraph Application ["Application Layer (src/application)"]
        UseCases[Use Cases (IUseCase)]
        AppDTOs[Application DTOs]
    end

    subgraph Domain ["Domain Layer (src/domain, src/modules/*/interfaces)"]
        Entities[Entities & Aggregates]
        RepoInterfaces[Repository Interfaces (IRepository)]
        DomainServices[Domain Services & Rules]
    end

    subgraph Infrastructure ["Infrastructure Layer (src/infrastructure)"]
        Repos[Prisma Repositories]
        TxMgr[PrismaTransactionManager]
        DI[DI Container (Container.ts)]
        External[External Integrations]
    end

    subgraph Core ["Core Cross-Cutting Layer (src/core)"]
        TxCore[ITransactionManager]
        AuthZ[Authorization & RBAC]
        Audit[Audit Service]
        Events[Event Bus & Outbox]
        Config[Module Configurations]
    end

    Presentation --> Application
    Application --> Domain
    Application --> Core
    Infrastructure -.->|implements| Domain
    Infrastructure -.->|implements| Core
    DI --> Application
    DI --> Infrastructure
```

### 2.1 Presentation Layer (`src/app/`, `src/shared/components/`)
- Pure HTTP and UI adapters.
- API route handlers validate requests with Zod (`.safeParse()`), check RBAC permissions via `authorizeApi()`, resolve Use Cases via `Container.ts`, and return standardized HTTP responses.
- Route handlers NEVER import Prisma (`db.*`) directly.

### 2.2 Application Layer (`src/application/use-cases/`)
- Orchestrates business workflows by implementing `IUseCase<TRequest, TResponse>`.
- Coordinates multiple repositories and domain services.
- Manages transactional boundaries using `ITransactionManager` (`runInTransaction`).
- Always returns `Result<T, E>` (`Ok(data)` or `Fail(error)`). Never throws unhandled domain exceptions.

### 2.3 Domain Layer (`src/domain/`, `src/modules/*/interfaces/`)
- Encapsulates domain logic, entities, value objects, and business rules.
- Declares repository interfaces (e.g. `IDisbursementRepository`, `IPafRepository`).
- Repository interfaces accept optional `tx?: TxClient` on mutating methods to enable ambient transaction participation.

### 2.4 Infrastructure Layer (`src/infrastructure/`)
- Implements repository interfaces using Prisma ORM and raw PostgreSQL procedures.
- Implements `PrismaTransactionManager` wrapping Prisma Client's interactive transactions.
- Assembles dependencies in `src/infrastructure/di/` modules and exports them through `Container.ts`.

### 2.5 Core Cross-Cutting Framework (`src/core/`)
- Contains enterprise cross-cutting infrastructure:
  - Database Transaction abstraction: `src/core/database/ITransactionManager.ts`
  - Authorization & RBAC guards: `src/core/authorization/`
  - Immutable Audit logging: `src/core/audit/`
  - Transactional Outbox & Notification Subsystem (DEC-22): `src/core/notifications/repositories/IOutboxRepository.ts` (implemented by `src/infrastructure/persistence/repositories/PrismaOutboxRepository.ts`), `src/core/notifications/EventBus.ts`, `src/core/notifications/OutboxPoller.ts`, and `src/core/notifications/services/TemplateEngine.ts`.
  - Background Job Dispatcher: `src/core/jobs/services/JobDispatcherService.ts`

---

## 3. Database & Transaction Architecture

For comprehensive details on database topology and ambient transactions, see [Database Architecture & Transaction Management](database.md).

### Ambient Transaction Highlights (DEC-17)
- **Zero Driver Leaks**: Use Cases depend only on `ITransactionManager` from `@/core/database/ITransactionManager`.
- **Standardized Client Propagation**: Repositories use `private getDb(tx?: TxClient) { return (tx as any) ?? db }`.
- **Fail-Loud Rollbacks**: Silent `try {} catch {}` error swallowing is strictly prohibited. Database constraints and errors bubble up to trigger immediate PostgreSQL `ROLLBACK`.
- **Disbursement Flow Integrity**:
  - Atomic payment execution (`ExecuteDisbursementPaymentUseCase`): order status + Form-D ledger append (BR-6) + tribunal freeze clear + XOR quota burn (BR-2) + outbox event.
  - Atomic order creation (`CreateDisbursementOrderUseCase`): header + lines.
  - Per-installment annuity processing (`ProcessMonthlyAnnuitiesUseCase`): isolated transaction per installment.

---

## 4. Key Architectural Patterns

### 4.1 The Result Pattern (`Result<T, E>`)
- Every Use Case returns `Promise<Result<T, string>>` instead of throwing exceptions.
- Presentation adapters inspect `result.isOk` or `result.isFail` to generate appropriate HTTP responses:
  - `result.isOk` $\rightarrow$ `Response.json(result.value, { status: 200 })`
  - `result.isFail` $\rightarrow$ `Response.json({ error: result.error }, { status: 400 })`

### 4.2 Role & Permission Guards (RBAC)
- All authorization uses canonical guards:
  - Server: `hasRole()`, `hasPermission()`, `authorizeApi('permission')` from `@/core/authorization/utils/auth-user-guards`.
  - Client: `useRole()`, `usePermission()`, `<Can>`, `<RoleGuard>`.
- Inline role comparison (`user.role === 'admin'`) is strictly banned.

### 4.3 Transactional Outbox Pattern (DEC-22)
- Domain events and notification triggers are persisted via `IOutboxRepository.createEvent(payload, tx)` within the active database transaction (`EventBus.publish(event, tx)`), guaranteeing zero dual-write discrepancies.
- Polling workers (`OutboxPoller`) claim batches using atomic PostgreSQL row-level locks via `PrismaOutboxRepository.claimPendingBatch()`:
  `UPDATE public.outbox_events SET status = 'PROCESSING', locked_by = worker_id WHERE id IN (SELECT id FROM public.outbox_events WHERE status = 'PENDING' AND attempts < max_attempts ORDER BY created_at ASC LIMIT n FOR UPDATE SKIP LOCKED)`
- Safe multi-replica concurrency prevents race conditions and duplicate deliveries across worker pods.


---

## 5. Architectural Directory Reference
- [`docs/database.md`](database.md) — Database topology, migrations, and ambient transaction management.
- [`docs/disbursement.md`](disbursement.md) — Disbursement, Form-D ledger, and transaction integrity.
- [`docs/architecture/core.md`](architecture/core.md) — File breakdown of the Core cross-cutting module.
- [`docs/architecture/infrastructure.md`](architecture/infrastructure.md) — Infrastructure repositories and persistence.
- [`docs/architecture/application.md`](architecture/application.md) — Application use cases and command handlers.
- [`docs/architecture/domain.md`](architecture/domain.md) — Domain entities and repositories.
