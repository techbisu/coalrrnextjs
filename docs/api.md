# API Architecture & Clean Architecture Layering Documentation

## 1. Executive Summary

As part of the platform-wide architectural consolidation, all Next.js API routes across COALRR were audited and refactored to eliminate inline procedural database access. A total of **71 direct database access routes** across Auth, Workflows, Nominations, Claims, Plots, Documents, Files, Master Data, and System Health were systematically migrated to a strict **4-Tier Clean Architecture / Domain-Driven Design (DDD)** model.

Direct calls to `db.*` (Prisma ORM) inside route handlers are strictly prohibited. Every endpoint operates strictly as an HTTP transport adapter delegating to Clean Architecture Use Cases and Repositories registered in the Dependency Injection (DI) Container.

---

## 2. Architectural Boundaries & Request Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor Client as HTTP Client (Browser / App)
    participant Route as Next.js Route Handler (app/api/*)
    participant Auth as Auth Middleware (authorizeApi)
    participant Schema as Zod Schema (safeParse)
    participant Container as DI Container (infrastructure/di)
    participant UseCase as Application UseCase (application/*)
    participant Repo as Domain Repository (domain/*)
    participant PrismaRepo as Prisma Repository (infrastructure/*)
    participant DB as PostgreSQL (13 Schemas)

    Client->>Route: HTTP POST / GET / PATCH / DELETE
    Route->>Auth: authorizeApi(permission) / authorizeModuleApi(module, action)
    alt Unauthorized / Forbidden
        Auth-->>Route: 401 Unauthorized / 403 Forbidden
        Route-->>Client: JSON Error Response
    end
    Route->>Schema: schema.safeParse(payload)
    alt Invalid Input
        Schema-->>Route: ZodError details
        Route-->>Client: 400 Bad Request
    end
    Route->>Container: Resolve UseCase / Repository
    Container-->>Route: Injected Instance
    Route->>UseCase: execute(requestDTO)
    UseCase->>Repo: repositoryMethod(...)
    Repo->>PrismaRepo: Implemented call
    PrismaRepo->>DB: Parameterized Prisma Query
    DB-->>PrismaRepo: Records / Mutation Result
    PrismaRepo-->>Repo: Domain Entity / DTO
    Repo-->>UseCase: Domain Model
    UseCase-->>Route: Result<T, E> (Ok / Fail)
    alt Result is Fail
        Route-->>Client: 400 / 404 / 409 / 500 JSON
    else Result is Ok
        Route-->>Client: 200 OK (data)
    end
```

### Layer Rules & Responsibilities

| Layer | Location | Mandatory Responsibilities | Forbidden Patterns |
| :--- | :--- | :--- | :--- |
| **Transport (Presentation)** | `src/app/api/**/route.ts` | 1. Authenticate & Authorize (`authorizeApi` / `authorizeModuleApi`)<br>2. Parse & validate inputs (`schema.safeParse()`)<br>3. Delegate to UseCase / Repository from Container<br>4. Translate `Result<T, E>` into HTTP response status | ❌ Direct `db.*` calls<br>❌ Inline business logic<br>❌ Unchecked type casts<br>❌ Unhandled exception throwing |
| **Application** | `src/application/use-cases/**` | 1. Implement `IUseCase<TRequest, TResponse>`<br>2. Orchestrate business rules and domain invariants<br>3. Coordinate multiple repositories and services<br>4. Return `Result<T, E>` (`Ok` / `Fail`) | ❌ Next.js HTTP primitives (`NextRequest`, `NextResponse`)<br>❌ Direct ORM calls<br>❌ Relying on `process.env` directly |
| **Domain** | `src/domain/**` | 1. Declare pure Domain Entities and Value Objects<br>2. Define Repository Interfaces (`IRepository`)<br>3. Express statutory business rules (BR-1 through BR-20) | ❌ Third-party library dependencies<br>❌ Framework or database imports |
| **Infrastructure** | `src/infrastructure/**` | 1. Implement repository interfaces using Prisma ORM<br>2. Manage transactions, locks, and connection pools<br>3. Expose dependencies via Container modules | ❌ HTTP transport concerns<br>❌ Leaking raw SQL exceptions to callers |

---

## 3. The 71 Remediated Route Domains

The 71 routes were systematically remediated across 9 critical platform modules:

### 1. Authentication & Authorization (`/api/auth/*`, `/api/authorization/*`)
- **Remediated Routes**: Login, session verification, logout, permission introspection, cache invalidation (`POST /api/authorization/cache`), user role administration.
- **Remediation Pattern**:
  - Replaced inline `db.user.findUnique` and `db.role.findMany` with `IAdminUserRepository`, `IRoleRepository`, and `IPermissionRepository`.
  - Config-driven permission cache invalidation via DEC-10.

### 2. Workflows & Inbox (`/api/workflow/*`, `/api/profile/tasks`)
- **Remediated Routes**: `/api/workflow/inbox`, `/api/workflow/transition`, `/api/workflow/tasks/complete`, `/api/workflow/[moduleCode]/[entityId]/history`, `/api/profile/tasks`.
- **Remediation Pattern**:
  - Replaced procedural 544-line `transition/route.ts` with delegation to `WorkflowEngineServer.attemptTransitionAsync()`.
  - Replaced legacy empty table lookups with `IWorkflowTaskRepository` and `GetWorkflowInboxUseCase`.
  - Real-time event streaming mediated via `outbox_events` and SSE endpoint `/api/workflow/realtime/stream`.

### 3. Nominations & Nominee Pools (`/api/nominate/*`, `/api/nominee-pools/*`)
- **Remediated Routes**: `/api/nominate`, `/api/nominate/verify`, `/api/nominee-pools`, `/api/nominee-pools/[id]`, `/api/employment/pools`.
- **Remediation Pattern**:
  - Created `NominateEmploymentUseCase` and `ApplyEmploymentUseCase`.
  - Migrated database interactions into `PrismaNomineePoolRepository` and `PrismaEmploymentRepository`.
  - Enforced statutory employment gates (BR-1 one job per PAN, BR-7 atomic row-lock on `master.project`).

### 4. Claims & PAF Entitlements (`/api/claims/*`, `/api/paf/*`)
- **Remediated Routes**: `/api/claims/submit`, `/api/claims/[id]/verify`, `/api/paf/family`, `/api/paf/family/[id]/card`, `/api/paf/census/import`.
- **Remediation Pattern**:
  - Implemented `RegisterPafFamilyUseCase`, `PromoteVerifiedClaimantUseCase`.
  - Replaced ad-hoc PAF queries with `PrismaPafFamilyRepository` and `PrismaClaimRepository`.
  - Aligned digital PAF card generation with `PafCardFormatter` and `paf-card.config.ts`.

### 5. Plots & Land Schedules (`/api/plots/*`, `/api/proposals/[id]/plots/*`)
- **Remediated Routes**: `/api/proposals/[id]/plots/lock`, `/api/proposals/[id]/plots/[plot_no]/status`, `/api/plots/search`, `/api/plots/validation`.
- **Remediation Pattern**:
  - Implemented `LockPlotScheduleUseCase` and `UpdatePlotScheduleStatusUseCase`.
  - Encapsulated plot updates in `PrismaPlotRepository` and `PrismaAcqProposalRepository`.
  - Enforced lock invariants (locked plot schedules reject further additions or modifications).

### 6. Documents & Dossiers (`/api/document-engine/*`, `/api/dossier/*`)
- **Remediated Routes**: `/api/document-engine/instances`, `/api/document-engine/templates`, `/api/document-engine/generate`, `/api/dossier/[entityType]/[entityId]/download`.
- **Remediation Pattern**:
  - Retired ad-hoc `form-ii-registry` and `form-iii-registry` routes in favor of unified `GetDocumentInstancesUseCase` (DEC-15).
  - Polymorphic docket compilation and sealed ZIP downloads via `getOrCompileDossierZip` and `PrismaDocumentInstanceRepository`.

### 7. Files & Storage (`/api/files/*`)
- **Remediated Routes**: `/api/files/upload`, `/api/files/[id]/download`, `/api/files/[id]/metadata`.
- **Remediation Pattern**:
  - Created `IFileRepository` and `PrismaFileRepository`.
  - Centralized file record verification, mime-type validation, and secure signed download URL generation.

### 8. Master Data Lookups (`/api/master-data/*`)
- **Remediated Routes**: `/api/master-data/lookup/[table]`, `/api/master-data/version`.
- **Remediation Pattern**:
  - Created `IMasterLookupRepository` and `PrismaMasterLookupRepository`.
  - Replaced direct dynamic Prisma model indexing with typed repository methods supporting BigInt fallback, cascade dependency filters, and batch retrieval.

### 9. System Health Monitoring (`/api/health`)
- **Remediated Routes**: `GET /api/health`.
- **Remediation Pattern**:
  - Created `IHealthCheckRepository` and `HealthService`.
  - Encapsulated database connection probes and ping response timing cleanly behind `Container.healthService.checkDatabase()`.

---

## 4. Standard Route Handler Pattern

Every API route handler conforms to the following canonical template:

```typescript
import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { MyEntityQuerySchema } from '@/shared/schemas/my-entity.schema'
import * as Container from '@/infrastructure/di/Container'

export async function POST(req: NextRequest) {
  // 1. Mandatory Authorization Guard
  const auth = await authorizeApi('entity.action')
  if (!auth.success) return auth.response

  try {
    // 2. Schema Validation (safeParse - parse is strictly banned)
    const body = await req.json()
    const parsed = MyEntityQuerySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'validation.invalid_input', details: parsed.error.format() },
        { status: 400 }
      )
    }

    // 3. Delegate to Application Use Case via Container
    const result = await Container.myEntityUseCase.execute({
      ...parsed.data,
      userId: auth.user.id,
    })

    // 4. Translate Result<T, E> to HTTP Response
    if (result.isFailure) {
      const err = result.error
      const status = err.code === 'NOT_FOUND' ? 404 : err.code === 'CONFLICT' ? 409 : 400
      return NextResponse.json({ ok: false, error: err.message }, { status })
    }

    return NextResponse.json({ ok: true, data: result.value })
  } catch (err: any) {
    // 5. Catch-All Server Error (Generic message returned to client)
    console.error('API Error:', err)
    return NextResponse.json(
      { ok: false, error: 'Internal Server Error' },
      { status: 500 }
    )
  }
}
```

---

## 5. Verification & Testing

The remediated architecture is verified continuously in CI:
- **Zero Raw ORM Calls in Transport**: Route handlers import domain use cases and repository contracts exclusively.
- **Unit & Integration Test Coverage**:
  - `tests/unit/workflow/workflow-inbox.test.ts` (17 tests passing)
  - `tests/unit/infrastructure/master-lookup-and-health.test.ts` (passing)
  - `tests/unit/employment/ApplyEmploymentUseCase.test.ts` (passing)
  - `tests/unit/proposal/LockPlotScheduleUseCase.test.ts` (passing)
  - `tests/unit/proposal/UpdatePlotScheduleStatusUseCase.test.ts` (passing)
- **TypeScript Strictness**: Clean compilation under `npx tsc --noEmit` with zero type errors.
