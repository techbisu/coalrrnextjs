# COALRR Enterprise Developer Handbook

Welcome to the **COALRR Developer Handbook**. This document is the single source of truth for the system's architecture, frameworks, conventions, and operational workflows. 

---

## 1. Project Overview
**Project Purpose:** COALRR digitizes land acquisition, census recording, and compensation (R&R) workflows for enterprise coal entities.
**Business Goals:** Eliminate paper trails, standardize compliance (CL-1), and ensure transparent payouts.
**Target Users:** HQ Approvers, Field Officers, GIS Engineers, and Compensation Clerks.
**Technology Stack:** Next.js (App Router), React, Prisma, PostgreSQL, Zustand, TailwindCSS, Shadcn UI.
**Architecture Style:** Modular, Domain-Driven, Service-Oriented (Strangler Fig pattern applied to legacy SPA).
**Major Features:** Dynamic Forms, Policy-Based Authorization, File Management, Workflow Engine.
**Modules:** Project Master, Land Acquisition, Census, Compensation, Payroll.

---

## 2. High Level Architecture

```mermaid
graph TD
    subgraph Presentation Layer [Next.js App Router]
        SC[Server Components]
        CC[Client Components]
        API[API Routes]
    end
    subgraph Core Frameworks [Cross-Cutting Concerns]
        AuthZ[Authorization]
        Audit[Audit & Logging]
        EventBus[Event Bus]
        Doc[Docx Engine]
    end
    subgraph Application Layer [Bounded Contexts]
        PS[Project Service]
        AS[Acquisition Service]
    end
    subgraph Infrastructure [Data Access]
        PR[Prisma Repo]
        DB[(PostgreSQL)]
    end
    SC --> Application Layer
    CC --> API
    API --> Application Layer
    Application Layer --> Core Frameworks
    Application Layer --> Infrastructure
    Infrastructure --> DB
```

- **Presentation Layer:** Next.js UI and HTTP boundaries. No business logic.
- **Application Layer:** Services that orchestrate business rules.
- **Infrastructure Layer:** Repositories handling database interaction.

---

## 3. Folder Structure

```text
src/
├── app/                  # Next.js Presentation Layer (Routes & APIs)
├── application/          # Cross-cutting Use Cases, Middleware, Validators
├── components/           # Global Reusable UI Components
├── core/                 # Cross-Cutting Frameworks (Auth, Audit, Workflow)
├── domain/               # Core Entities, Repository Interfaces
├── infrastructure/       # Data Access (Prisma Repos), DI Containers, Security
├── lib/                  # Stateless pure core logic (e.g., engines, utilities)
├── modules/              # Domain-Driven Bounded Contexts
│   └── [module-name]/
│       ├── application/  # Module-specific Use Cases
│       ├── components/   # Domain-specific UI
│       └── presentation/ # View models or specific UI adapters
├── providers/            # React Global Context Providers
└── shared/               # Global Hooks, Types, Utils
```
**Rule:** Strict layer flow must be followed: Entity (domain) → Repository interface (domain) → PrismaRepository (infrastructure) → UseCase (application) → API route (app) → UI component (ui). Modules communicate via the `EventBus` or standard APIs, never by importing each other's internals.

---

## 4. Project Startup

```bash
# Clone and Install
git clone <url> && npm install

# Environment Configuration
cp .env.example .env

# Database Migration & Schema Sync Protocol
# ⚠️ NEVER run `prisma migrate dev` or `prisma db push` directly.
# 1. Review and execute raw SQL migrations manually from `db/migrations/`
# 2. Sync Prisma schema and generate typed client:
npx prisma db pull
npx prisma generate

# Seed Core Data (RBAC, Modules, Rates, Translations)
npm run db:seed

# Development Server
npm run dev

# Production Build
npm run build
npm start
```

---

## 5. Environment Variables

| Variable | Purpose | Required | Example | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection | Yes | `postgresql://user:pass@localhost:5432/coalrr` | Used by Prisma |
| `NEXT_PUBLIC_APP_URL` | Base application URL | Yes | `http://localhost:3000` | Used for CORS/Links |
| `JWT_SECRET` | Secret for session | Yes | `s3cr3t` | Min 32 chars |
| `AES_SECRET_KEY` | Secret for URLs | Yes | `aes_key` | Used for Secure Downloads |

---

## 6. Configuration System

Configuration in COALRR is decentralized and domain-specific to avoid a massive global config file bottleneck.

- **Application Config:** Environment variables (`.env`) validated via `env.ts` and consumed by module-specific config files (`src/core/config/*.config.ts`).
- **Database Config:** Multi-schema Prisma schema handles connection pooling and connection strings via `DATABASE_URL`.
- **Authentication Config:** Configured inside `src/core/config/auth.config.ts` (token expiry, session idle timeout, rate limits).
- **Notification & Email Config (DEC-22):** Environment variables (`SMTP_*`, `NOTIFICATION_*`) are validated at startup via `src/core/config/env.ts` (Zod schema with CRLF/quote sanitization). Module configs (`src/core/config/email.config.ts` and `src/core/config/notification.config.ts`) read strictly from validated `env` with zero raw `process.env.*` access. Canonical channels, priorities, and statuses are centralized in `src/core/config/notification-channels.config.ts`.
- **Storage Config:** Environment variables dictate whether the `StorageProvider` uses local disk or remote buckets (`STORAGE_PROVIDER=minio`).
- **Localization Config:** Language fallback and routing managed by `next-intl` in `middleware.ts`. Seeded module-wise via `prisma/seed/translations.seed.ts`.
- **Workflow Config:** Workflows are completely **database-driven** via `public.workflow_states` (state catalogue and linear order) and `public.workflow_transitions` (transition graph, role authorization, guard keys).
- **Document Engine Config:** Document engine resolvers live in `src/modules/document-engine/application/resolvers/` and are registered in `ResolverRegistry.ts`.
- **Audit Config:** The `AuditQueue` / `AuditService` captures immutable audit logs across mutations.
- **Security Config:** Rate limiting thresholds and JWT algorithms are defined in `src/infrastructure/security/index.ts` and `EdgeRateLimiter.ts`.
- **Queue Config:** Job concurrency and retry limits are configured in `JobDispatcherService.ts` (immediate in-process in dev, BullMQ in prod).
- **Feature Flags:** Tenant-level settings in `master.tenant` to dynamically configure modules per tenant.

---

## 7. Authentication Framework
Handled via Next.js API Routes and Context.
**Flow:** POST `/api/auth/login` ➔ Server validates ➔ Sets HTTP-only secure cookie ➔ Client `useAuth()` hydrates React Context.

---

## 8. Authorization Framework
Uses a Spatie-like RBAC model.
**Server:** `await authorizeApi('proposal.create')`
**Client:** `<Can permission="proposal.create"> ... </Can>`
Permissions are cached in the HTTP-only cookie JWT payload.

---

## 9. Audit Framework
All critical mutations log to the immutable `AuditLog` table.
```typescript
AuditQueue.push({ action: 'LOCK_PROJECT', entityId: id, details: 'Locked baseline.' })
```
Allows visual reconstruction of any entity's timeline.

---

## 10. Notification Framework (DEC-22)
Uses Event-Driven Design backed by the Transactional Outbox Pattern and Clean Architecture layering:

```typescript
// Atomic write within use case business transaction
await EventBus.publish({
  event_name: 'PROJECT_LOCKED',
  module: 'project-master',
  entity_id: project.id,
  user_id: user.id,
  data: { projectName: project.name, lockedBy: user.name }
}, tx)
```

1. **Transactional Outbox Layering**: `EventBus.publish()` persists events to `public.outbox_events` via `IOutboxRepository` (`PrismaOutboxRepository`), participating in the ambient transaction `tx`.
2. **Immediate Polling**: Enqueues `pollOutbox` to `JobDispatcherService` (runs immediately in dev; Redis BullMQ in prod), backed by a 60-second repeatable BullMQ safety-net job.
3. **Canonical Constants**: All code uses `NOTIFICATION_CHANNELS` (`EMAIL`, `SMS`, `IN_APP`, `PUSH`), `NOTIFICATION_PRIORITIES` (`URGENT`, `HIGH`, `NORMAL`, `LOW`), and `NOTIFICATION_STATUSES` (`PENDING`, `PROCESSING`, `DELIVERED`, `FAILED`, `CANCELLED`) from `@/core/config/notification-channels.config`.
4. **Hardened TemplateEngine**: Double braces `{{var}}` sanitize against XSS via HTML entity escaping; triple braces `{{{var}}}` permit raw HTML; dot notation (`{{user.profile.name}}`) resolves nested objects; missing keys fall back to `""` with warning logs.

---

## 11. Document Engine
Generates Form-D and Form-I via `.docx` templates.
1. Upload template with `{{placeholders}}`.
2. Map fields in `registry.ts`.
3. Call `DocxEngine.generate('FORM_I', payload)`.

---

## 12. File Management Framework
Wraps MinIO/S3 (Future) via a `StorageProvider` interface. Current implementation uses local block storage. All uploads run through virus scanning APIs (if configured) and generate audit records.

---

## 13. Secure Download Service
Files generate a time-limited, AES-encrypted JWT URL (`/api/files/download?token=XYZ`). This allows public QR-code scanning verification without requiring a login session.

---

## 14. Localization Framework
Managed via `next-intl`.
```tsx
const t = useAppTranslation('common'); return <h1>{t('welcome')}</h1>
```
Fallback is always English.

---

## 15. Workflow Engine (Single-Writer State Machine Spine)
Database-driven finite state machines configured in `public.workflow_states` and `public.workflow_transitions` (DEC-4, DEC-10, DEC-21).
- **Single-Writer Authority**: Only `TaskWorkflowEngine` writes to `process_instance.current_phase` and synchronizes macro domain status (`acq_proposal.overall_status`).
- **Current State Resolution**: Always call `resolveCurrentState(entityId)` to determine the canonical active state (BR-31).
- **Routing Actions**: All forward, return, escalate, and review actions execute via `RoutingActionService.executeAction()` appending to `public.workflow_routing_action` (BR-29, BR-32).
- **Review-Only Consultation**: `REVIEW_REQUEST` and `REVIEW_RESPONSE` provide consultative review without mutating `current_phase` (BR-33).
- **Dynamic Section Gating**: Subsection readiness is evaluated dynamically on-demand via `SectionRegistry` (BR-34). Forward gates fail-closed if mandatory sections are incomplete.

---

## 16. URL Framework
All links use the unified `routes` builder.
```typescript
const link = routes.proposal.details('SCH-123') // Prevents hardcoded strings
```

---

## 17. CAPTCHA Framework
Used for external forms and authentication. Currently implemented as a server-side verified Math CAPTCHA.

---

## 18. Event System
Decouples modules. Project Master fires `PROJECT_UPDATED`, and Land Acquisition module listens to it to recalculate land budgets without strict imports.

---

## 19. Background Job Framework (DEC-5 & DEC-22)
All asynchronous jobs are dispatched through the centralized `JobDispatcherService`:
- **Development**: In-process immediate execution.
- **Production**: Distributed Redis-backed **BullMQ** queues with automatic backoff retries and failure logging.
- **DEC-5 Invariant**: Use cases and job handlers (such as `dispatchNotification.job.ts`) are **strictly prohibited** from inspecting `process.env.NODE_ENV` inline. All environment branching is encapsulated entirely within `JobDispatcherService`.

---

## 20. Storage Framework
`src/core/storage/StorageProvider`. Swap between Local/MinIO/S3 by changing `.env` variables without changing business logic.

---

## 21. Repository Pattern
**Rule:** Repositories must implement a strict `domain/` interface. No business logic in Repositories. Only Prisma calls. Repositories are registered in DI containers, never accessed statically.
```typescript
// domain/repositories/IProjectRepository.ts
export interface IProjectRepository {
  findById(id: string): Promise<Project | null>;
}

// infrastructure/repositories/PrismaProjectRepository.ts
export class PrismaProjectRepository implements IProjectRepository {
  async findById(id: string) { return db.project.findUnique({ where: { id } }) }
}
```

---

## 22. Application Layer (Use Cases & DI)
Replaces the old legacy Service Layer. Orchestrates Repositories, Events, and Audits. Uses `Result<T,E>` for all mutations.
```typescript
// application/use-cases/LockProjectUseCase.ts
export class LockProjectUseCase implements IUseCase<string, Result<void, string>> {
  constructor(private repo: IProjectRepository) {}

  async execute(id: string) {
    const p = await this.repo.findById(id); 
    if (p.locked) return failure('Already locked');
    
    await this.repo.lock(id); 
    EventBus.publish(...); 
    return success();
  }
}
```
**Dependency Injection (DI):** Use Cases and Repositories are wired together in module-specific DI containers (e.g. `src/infrastructure/di/modules/project.di.ts`) and exported via the central `Container`.

---

## 23. Policies
`src/core/authorization/policies/`. Encapsulates complex boolean logic (e.g., `canEditProposal(user, proposal) => isOwner || isAdmin`).

---

## 24. API Layer
Thin routes: Validate Session ➔ Validate Payload (Zod) ➔ Call Service ➔ Return Standard `ok()` or `badRequest()`.

---

## 25. Database
Uses Prisma with strict foreign keys, cascading soft deletes, and composite indices on `tenantId` (future).

---

## 26. Component Library
`src/shared/components/ui`. Uses Shadcn.
**Do:** Pass standard HTML props. **Don't:** Put business logic inside `Button.tsx`.

---

## 27. Hooks
`src/shared/hooks/`. Examples include `useDebounce`, `useMediaQuery`. Keeps UI clean.

---

## 28. Providers
`src/providers/`. Global contexts like `ThemeProvider`, `AuthProvider`, `QueryClientProvider`.

---

## 29. Network Proxy (formerly Middleware)
Next.js `src/proxy.ts` (Next.js 16+ convention). Protects routes, enforces security headers, host validation, inactivity timeouts, and sliding-window rate limiting.

---

## 30. Validators
Uses Zod schemas (`src/shared/schemas/` per `validation.md`). Shared between client-side form validation and API payload validation.
- **Notification Templates (DEC-22):** `NotificationTemplateSchema` (`src/shared/schemas/notification-template.schema.ts`) validates channel requirements, regex code (`/^[A-Z0-9_]+$/`), mandatory email subjects, and localized error keys (`validation.*`).

---

## 31. Utilities
- **RULE (binding, AGENTS.md "UTILS REUSE-FIRST"):** NEVER write a local helper duplicating a shared util. Search both dirs first; reuse via import. Genuinely NEW reusable helpers (2+ call sites) MUST be added to the correct utils file with unit tests — never left module-local.
- **`src/lib/utils/formatters.ts` — canonical formatting SSoT.** Reuse these everywhere; never re-implement currency / number / date / byte / PII-mask helpers locally (reuse-check):
  `formatINR()` (₹ currency, NaN-safe), `formatNumber()` (Indian grouping), `formatFixedNumber()` (trailing-zero decimals, e.g. acres), `formatDate()` / `formatDateTime()` (en-IN), `formatINRCompact()` (₹ Cr / Lakhs), `formatBytes()`, `maskPan()` (masked PAN display), `timeAgo()`, `daysUntil()`.
- **`src/lib/utils.ts`** — `cn()` for Tailwind class merging.
- **`src/shared/utils/plot.utils.ts` — canonical plot-number SSoT.** `getDisplayPlotNo()` (strip LGD prefix, attach LR/RS/CS tag), `formatPlotHumanReadable()` (`LR 42/12` from components), `generatePlotNo()` (composite key builder), `autoSetOptionalPlotFields()`. Never re-implement plot formatting locally (e.g. trim-only copies in resolvers).
- **`src/shared/utils/file-tags.ts` — canonical file tags parser SSoT.** `safeParseTags()` safely normalizes polymorphic PostgreSQL `file_record.tags` (JSON string arrays, comma-delimited strings, maps, or arrays) into `string[] | null`. Eliminates unhandled `SyntaxError` exceptions in repositories, server actions, and dossier downloads.
- **`src/shared/utils/epoch.ts` — canonical epoch & timestamp SSoT.**
  - `nowEpoch()`: Canonical epoch-SECONDS writer for all `*_ts` BigInt audit columns (`date_part('epoch', now())`). NEVER write `BigInt(Date.now())` (which stores epoch milliseconds and corrupts data by a factor of 1000x; banned by ESLint `no-restricted-syntax`).
  - `parseTimestamp()` (alias `toEpochMs()`): Canonical polymorphic timestamp parser. Safely normalizes any database timestamp representation (`BigInt`, `Date`, epoch milliseconds, epoch seconds, or string) into numeric milliseconds since Unix epoch (or `null` if nullish/invalid). MANDATORY utility for normalizing timestamps across API routes, serializers, and client UI components to prevent V8 `TypeError: Cannot convert a BigInt value to a number` exceptions when handling raw database records.
- **`src/shared/utils/`** — other shared helpers (e.g. `debounce`).

---

## 31a. Workflow State Machine & Mutability Guidelines (DEC-4 & DEC-21)

All statutory state progressions, lifecycle checks, and edit gating across the 9 workflow machines (`LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR`, `COMPENSATION_PAYROLL`, `EMPLOYMENT_APP`, `PAF_CENSUS`, `POSSESSION`, `RNR_PAYROLL`, `DISBURSEMENT`) follow strict database-driven invariants:

1. **ZERO Raw String Literals for States**:
   - **FORBIDDEN**: Never write inline string literals for workflow states (e.g., `'DRAFT'`, `'Drafting'`, `'UnitSubmitted'`, `'AwardPublished'`, `'EXECUTED'`).
   - **MANDATORY**: Always import and use `WORKFLOW_STATES` from `@/core/workflow/config/workflow-states.config`:
     ```typescript
     import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'

     // ✅ Correct compile-time constant usage
     if (payroll.overall_status === WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED) { ... }
     if (possession.status === WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH) { ... }
     ```
   - Use `isKnownWorkflowState(machine, candidate)` as a type guard when validating incoming status strings.

2. **Entity Mutability & Editing Permissions (`allows_edit`)**:
   - **FORBIDDEN**: Never write inline phase checks, static Sets (`DRAFTING_PHASES`), or legacy boolean flags (`plots_locked`).
   - **MANDATORY**: Query dynamic database capabilities via the canonical **2-line formula**:
     ```typescript
     import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState'
     import { workflowStateService } from '@/core/workflow/services/WorkflowStateService'
     import { resolveWorkflowCode, MODULE_CODES } from '@/core/config/module-codes.config'

     const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, proposal.acq_mode_id)
     const state = await resolveCurrentState(proposalId)
     const isEditable = await workflowStateService.allowsEdit(wfCode, state)
     if (!isEditable) {
       return Fail({ code: 'MUTABILITY_LOCKED', message: 'Entity is locked in current workflow state.' })
     }
     ```
   - Synchronous client rendering uses `workflowStateService.allowsEditSync(state)` backed by database capabilities.

3. **CI Drift Guard**:
   - All additions or changes to workflow states in `public.workflow_states` must be accompanied by an update in `WORKFLOW_STATES` in `src/core/workflow/config/workflow-states.config.ts`.
   - Invariants are verified by `tests/unit/workflow/workflow-state-drift.test.ts` and `tests/unit/workflow/simplification/zero-literals.test.ts`.

4. **`LimitBreached` Self-Remediation Mutability**:
   - When proposals breach project master limits, they enter canonical state `overall_status = 'LimitBreached'`.
   - Proposals in this state deliberately maintain `allows_edit = true` in `public.workflow_states` for plot additions, plot updates/deletions, and per-acre rate adjustments ([`UpdateProposalRatesUseCase`](file:///d:/coalrrnextjs/src/application/use-cases/proposal/UpdateProposalRatesUseCase.ts) / `PATCH /api/proposals/[id]/rates`) to permit self-remediation without administrative database intervention.
   - Dual-spine column `current_stage_cd` and entity flag `plots_locked` are permanently dropped (Migrations M72 & M73).

---

## 32. Coding Standards
- **Files:** PascalCase (`ProjectView.tsx`), kebab-case (`project-master`).
- **Interfaces:** Prefix with `I` (e.g., `IProject`).
- **State:** Prefer Server State (React Query) over Client State (Zustand) where possible.

---

## 33. Enterprise Development Guidelines (Adding a Feature)
1. DB: Author SQL migration in `db/migrations/`, review & execute, then sync via `npx prisma db pull && npx prisma generate`.
2. Module: Create `src/modules/xyz/`.
3. Domain: Create interface `IXyzRepository.ts` in `src/domain/repositories/`.
4. Infrastructure: Create `PrismaXyzRepository.ts` in `src/infrastructure/repositories/`.
5. Application: Create `CreateXyzUseCase.ts` in `src/application/use-cases/` or `src/modules/xyz/application/`.
6. DI: Wire them together in `src/infrastructure/di/modules/xyz.di.ts` and export to `Container.ts`.
7. API: Create Next.js API route `/app/api/xyz/route.ts` which calls the Use Case.
8. UI: Create view in `src/app/(dashboard)/xyz/page.tsx` pulling reusable components from `src/components/`.

---

## 34. Error Handling
Global try/catch in APIs returns `serverError(message)`. Domain errors (e.g., `ValidationException`) return HTTP 400.

---

## 35. Performance Guidelines
- **N+1 Queries:** Use Prisma `include` properly.
- **Client Bundles:** Use Server Components by default. Add `'use client'` strictly at the leaf component level.

---

## 36. Security Guidelines
- CSRF protection via Next.js defaults.
- XSS protection via React DOM escaping.
- **Notification Template XSS Protection (DEC-22)**: `TemplateEngine.compile()` automatically entity-escapes (`&`, `<`, `>`, `"`, `'`, `` ` ``) variables interpolated via `{{var}}`. Raw unescaped HTML interpolation is strictly limited to intentional `{{{var}}}` syntax. Missing keys resolve to empty strings to prevent raw template token leaks.
- No direct database IDs in URLs (use CUIDs or slugs).

---

## 36a. Security Controls (Phase 2 — 2026-09-23)

> Full remediation record: `docs/security_audit_remediation.md §5`.

### Session Inactivity Timeout

All sessions enforce a **sliding-window inactivity timeout** checked on every `getCurrentUser()` call (i.e. every authenticated API request):

- **Enterprise (ECL):** 30 minutes idle → session destroyed, cookie cleared, audit logged.
- **Citizen (public portal):** 60 minutes idle → same.
- Controlled via `src/core/config/security.config.ts` → env vars `AUTH_TIMEOUT_ENTERPRISE_MIN` / `AUTH_TIMEOUT_CITIZEN_MIN`.
- DB column: `public.auth_session.last_activity_at` (M54, applied 2026-09-23).
- Activity touch is **debounced** (60 s) and fire-and-forget — never blocks a response.

### Tiered Rate Limiting

`src/infrastructure/security/RateLimiter.ts` — Redis-backed (ioredis) with in-memory fallback:

```ts
import { authRateLimiter, enterpriseRateLimiter, getClientIdentifier } from '@/infrastructure/security'

const rl = authRateLimiter.check(getClientIdentifier(req))   // sync, backwards-compatible
if (!rl.allowed) return new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } })
```

| Tier export | Limit | Fail policy | Use for |
|---|---|---|---|
| `unauthRateLimiter` | 30/min | Closed | Public unauthenticated reads |
| `citizenRateLimiter` | 60/min | Open | Citizen portal |
| `enterpriseRateLimiter` | 120/min | Open | ECL enterprise routes |
| `authRateLimiter` | **5/min** | **Closed** | All `/api/auth/*` endpoints |
| `uploadRateLimiter` | 10/min | Open | File upload |

All 5 auth endpoints (`login`, `verify-otp`, `forget-password`, `register`, `resend-otp`) use `authRateLimiter`.

### Security Pipeline Stages (proxy.ts ready)

`src/infrastructure/security/stages/` — composable; mount in sequence in `proxy.ts`:

| Stage | What it does |
|---|---|
| `SecurityHeadersStage` | CSP (nonce-based), HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy |
| `HostValidationStage` | Validates `Host` header against `ALLOWED_HOSTS`. No-op in dev |
| `CsrfValidationStage` | Origin → Referer check for POST/PUT/PATCH/DELETE |

### XSS Sanitization

DOCX preview (`FilePreview.tsx`) runs mammoth output through `DOMPurify.sanitize()` (package: `isomorphic-dompurify`) before any `dangerouslySetInnerHTML` usage.

### Debug Endpoint

`GET /api/debug-auth` returns `404` in production (`NODE_ENV !== 'development'`). Only accessible in local dev.

---

## 37. Deployment Guide
Deploy via Vercel or Docker. Dockerfile included in root uses multi-stage builds. Ensure `DATABASE_URL` is set to the production PgBouncer instance.

---

## 38. Troubleshooting Guide
- **403 Forbidden:** Check `RolePermission` tables in Postgres.
- **Module Not Found:** Ensure `tsconfig.json` alias paths (`@/core/*`) are correct.
- **Prisma Error:** Run `npx prisma generate` after schema changes.

---

## 39. FAQ
- **How to add a translation?** Add key to `messages/en/common.json`.
- **How to upload a file?** Use `FileService.upload()`.

---

## 40. Future Roadmap
1. Complete SPA ➔ App Router Strangler Fig migration.
2. Replace local queues with **Redis/BullMQ**.
3. Implement Multi-Tenant PostgreSQL RLS (Row Level Security).
