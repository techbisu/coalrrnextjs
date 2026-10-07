# Platform Overview Dashboard Documentation

## 1. Overview & Architectural Purpose

The **Platform Overview Dashboard** (`src/shared/components/coalrr/views/DashboardView.tsx`, backed by `GET /api/dashboard`) serves as the mission-critical executive and operational cockpit of COALRR. It aggregates cross-domain key performance indicators (KPIs), land acquisition metrics, statutory disbursement expenditures, and real-time operational workflows across all 13 PostgreSQL database schemas.

To maintain sub-second response times and rock-solid platform stability at enterprise scale, the dashboard adheres to a strict 4-tier Clean Architecture / Domain-Driven Design (DDD) model, database-level SQL aggregations, arbitrary-precision financial calculations, and zero-refresh Server-Sent Events (SSE) streaming.

---

## 2. Layering & Clean Architecture Implementation

```mermaid
flowchart TD
    Client["Client UI (DashboardView.tsx)"] -->|GET /api/dashboard| Route["API Route Handler (src/app/api/dashboard/route.ts)"]
    Client <-->|SSE Stream| SSEStream["Real-time Stream (/api/workflow/realtime/stream)"]
    Route -->|authorizeApi('dashboard.view')| Guard["Canonical Auth Guard"]
    Guard -->|Execute| UseCase["GetSystemDashboardUseCase"]
    UseCase -->|IDashboardRepository| Repo["PrismaDashboardRepository"]
    Repo -->|SQL _count, _sum, groupBy| Postgres[("PostgreSQL Database")]
```

### Component Breakdown
1. **Presentation Layer (`src/shared/components/coalrr/views/DashboardView.tsx`)**:
   - React 19 Client Component utilizing `@tanstack/react-query` for cached data fetching.
   - Declarative authorization wrappers (`<Can permission="...">`) for role-based section gating.
   - Live Action Center rendering prioritized desk tasks with visual urgency badges.
   - Subscribes to real-time events via `useDashboardRealtime` hook.
2. **Transport Layer (`src/app/api/dashboard/route.ts`)**:
   - Enforces canonical authorization via `authorizeApi('dashboard.view')`.
   - Delegates business orchestration exclusively to `Container.getSystemDashboardUseCase.execute()`.
   - Zero direct database queries (`db.*`) in the route handler.
   - Returns standardized responses via `ok(result.value)` or `serverError(...)`.
3. **Application Layer (`src/application/use-cases/dashboard/GetSystemDashboardUseCase.ts`)**:
   - Implements `IUseCase<GetSystemDashboardRequest, GetSystemDashboardResponse>`.
   - Orchestrates raw metrics into business KPIs.
   - Executes arbitrary-precision financial and acreage math using Decimal.js.
   - Synthesizes operational SLA notifications and grievance alerts.
4. **Domain Layer (`src/domain/repositories/IDashboardRepository.ts`)**:
   - Declares the abstract repository contract `IDashboardRepository` and `DashboardStats` types.
   - Pure TypeScript interface free of ORM or framework dependencies.
5. **Infrastructure Layer (`src/infrastructure/persistence/repositories/PrismaDashboardRepository.ts`)**:
   - Implements `IDashboardRepository`.
   - Executes consolidated, parallelized database-level aggregations via `Promise.all`.
   - Hydrates active runtime workflow tasks with polymorphic process instance context.
   - Registered in DI container (`src/infrastructure/di/modules/dashboard.di.ts`).

---

## 3. SQL Database-Level Aggregations (OOM Prevention)

### The Anti-Pattern Eliminated
In legacy architectures, dashboard metrics were computed by fetching full table collections (`findMany()`) into Node.js application process memory and executing JavaScript `.reduce()` and `.filter()`. Under thousands of plots, claims, and ledger rows, this pattern caused severe memory pressure, Node.js heap exhaustion, Garbage Collection (GC) pauses, and fatal Out-Of-Memory (OOM) crashes.

### The Database-Level Solution
The dashboard repository leverages PostgreSQL push-down aggregations (`_count`, `_sum`, `groupBy`) executed in a single atomic `Promise.all` round-trip:

```typescript
const [
  projectCount, projectsData, projectBudgetSum, scheduleCountsData, payrollCountsData,
  plotCount, plotAcreageSum, plots,
  claimCount, claimStatesData, transparencyClaims,
  payrollCount, payrollAwardPendingSum, payrollStatesData, payrolls,
  ledgerEntryCount, ledgerSpentSum, ledger_entries,
  nomineePoolCount, nomineePools,
  employmentAppCount, appStatesData, employmentApps,
  openGrievanceCount, grievances,
  pendingReviewCount, reviewTasksData,
] = await Promise.all([
  // 1. Projects: count, budget sum, and proposal/payroll distributions
  db.project.count(),
  db.project.findMany({ take: 5, orderBy: { projCd: 'asc' } }),
  db.project.aggregate({ _sum: { landBudget: true, rrBudget: true } }),
  db.acq_proposal.groupBy({ by: ['proj_cd'], _count: { proposal_id: true } }),
  db.compensation_payroll.groupBy({ by: ['project_id'], _count: { id: true } }),

  // 2. Plots: count and acreage sum
  db.plot_schedule.count(),
  db.plot_schedule.aggregate({ _sum: { to_be_acquired_area: true } }),
  db.plot_schedule.findMany({ take: 5, orderBy: { schedule_id: 'desc' }, include: { ... } }),

  // 3. Claims: count and state distribution
  db.form_i_claim.count(),
  db.form_i_claim.groupBy({ by: ['state'], _count: { id: true } }),
  ...
])
```

#### Performance Guarantees
- **Constant Memory Footprint $O(1)$**: Regardless of whether the database contains 100 or 1,000,000 rows, only aggregated scalar numbers and top-5 preview records are transferred over the wire.
- **Push-Down Execution**: PostgreSQL query planner leverages database indexes (`idx_plot_schedule_area`, `idx_form_d_ledger_paid`, `idx_workflow_task_status`) to compute aggregates inside the database engine.

---

## 4. Live Action Center Backed by `public.workflow_task`

### Elimination of Legacy Disconnect
Prior iterations queried deprecated, empty tables (`public.workflow_review_task`), resulting in a permanently blank dashboard inbox. The modern Action Center directly queries the live operational table `public.workflow_task` (`status: 'PENDING'`).

### Process Instance Hydration
Because `public.workflow_task` models runtime desk tasks across arbitrary domains, the repository performs polymorphic entity hydration via `public.process_instance`:
1. Extracts unique `process_instance_id` values from the pending tasks.
2. Batches a single `db.process_instance.findMany()` lookup to resolve `entity_type` (e.g. `acq_land_schedule`, `compensation_payroll`, `form_i_claim`) and `entity_id`.
3. Normalizes the tasks with canonical metadata (`task_type`, `phase_code`, `assigned_role`, `due_at`, `justification`).

### Action Center UX & Urgency Badging
The dashboard renders desk tasks categorized by statutory task types:
- **`SIGNATURE`**: Digital ceremony modal with statutory declaration (`PenTool` icon).
- **`CHECKLIST`**: Verification drawer evaluating pre-conditions and documents (`ListChecks` icon).
- **`APPROVAL` / `REVIEW`**: Decision modal requiring mandatory justification comments (`ShieldCheck` / `FileText` icon).
- **`DATA_ENTRY`**: Interactive schedule/payroll data entry view (`Layers` icon).

Tasks display color-coded SLA badges:
- **Overdue (`diffMs < 0`)**: Destructive pulsating badge indicating elapsed days.
- **Critical (< 24h)**: Warning badge with remaining hours.
- **Approaching (< 3 days)**: Warning badge with remaining days.
- **Standard SLA**: Neutral muted clock indicator.

---

## 5. Real-Time Zero-Refresh SSE Stream Integration

### Architecture (`/api/workflow/realtime/stream` + `useDashboardRealtime`)
The dashboard maintains a persistent Server-Sent Events (SSE) connection that delivers instant updates without manual browser refresh or periodic polling loops:

1. **SSE Endpoint (`src/app/api/workflow/realtime/stream/route.ts`)**:
   - Authenticates session via `getCurrentUser()`.
   - Streams text event chunks over HTTP using `ReadableStream`.
   - Sends an immediate `connected` heartbeat.
   - Monitors `public.outbox_events` table for new workflow events, draining in batches up to 500 events per interval tick.
   - Emits named SSE events: `WORKFLOW_UPDATED`, `TASK_ASSIGNED`, `TASK_COMPLETED`.
2. **Client Hook (`src/shared/hooks/useDashboardRealtime.ts`)**:
   - Manages connection lifecycle via native `EventSource`.
   - Exposes `{ isConnected, lastEventTime }`.
   - On receiving `WORKFLOW_UPDATED` or initial connection, triggers React Query invalidations:
     ```typescript
     queryClient.invalidateQueries({ queryKey: ['dashboard'] })
     queryClient.invalidateQueries({ queryKey: ['dashboard-action-center-tasks'] })
     ```
   - Implements exponential backoff auto-reconnect and cleanup on component unmount.
3. **Zero-Refresh User Experience**: When a land officer in one colliery office completes a task or transitions a phase, dashboards across all connected administrative desks instantly reflect updated counts and action queues within milliseconds.

---

## 6. Financial & Acreage Precision (BR-6 & BR-9 Compliance)

In compliance with **BR-6** (Append-Only Immutable Financial Ledger), **BR-9** (Annexure Golden Invariant $B + C \equiv T$), and `.agents/rules/apply-math-precision`, all financial sums, acreage totals, and budget ratios are computed using **Decimal.js**:

```typescript
const totalBudget: Decimal = aggregates?.totalBudget ?? projects.reduce((sum: Decimal, p: any) => {
  const land = new Decimal(p.landBudget?.toString() || '0')
  const rnr = new Decimal(p.rrBudget?.toString() || '0')
  return sum.plus(land).plus(rnr)
}, new Decimal(0))

const totalSpent: Decimal = aggregates?.totalSpent ?? ledger_entries.reduce((sum: Decimal, e: any) => {
  const land = new Decimal(e.amount_land?.toString() || '0')
  const rnr = new Decimal(e.amount_rnr?.toString() || '0')
  return sum.plus(land).plus(rnr)
}, new Decimal(0))

const budgetUtilization = totalBudget.greaterThan(0)
  ? totalSpent.dividedBy(totalBudget).times(100).toFixed(1)
  : '0.0'
```

- Zero standard JavaScript `Number` floating-point arithmetic is permitted on currency or land acreage.
- Monetary outputs are formatted cleanly in Indian Rupee format (`formatINR`).

---

## 7. Canonical Authorization Guarding

In strict compliance with the **Single Source of Truth Authorization Protocol**:
- **API Guard**: The endpoint rejects unauthorized requests using canonical `authorizeApi('dashboard.view')`.
- **UI Guard**: Sensitive financial and audit views are protected using declarative `<Can>` components:
  ```tsx
  <Can permission="payment.view">
    <SectionCard title={t('view.recent_ledger')} icon={Lock}>
      ...
    </SectionCard>
  </Can>
  ```
- Inline string checks (e.g. `user.role === 'admin'`) and regex matches are completely absent.
