# Land Compensation Payroll Module (M4)

The Land Compensation Payroll Module manages the end-to-end statutory lifecycle of compensation award batches under the RFCTLARR Act 2013, Coal Bearing Areas (CBA) Act 1957, and Direct Purchase agreements. It automates mode-specific compensation math with arbitrary precision, enforces statutory 4-signature anti-duplication certification (Checklist CL-1.1(3)), performs zero-tolerance valuation reconciliation, and allocates permanent award numbers upon CMD sanction.

---

## 1. Architecture & Data Flow

```
[PostgreSQL Database]
   payroll.compensation / payroll.compensation_line
   payroll.award_sequence (generates permanent AWD/<PROJ>/<YYYY>/<SEQ:5> sequences)
   payroll.* SQL functions: payroll.calculate_award, payroll.get_eligible_shares, payroll.allocate_award_no, payroll.check_double_award (public.* duplicates dropped)
          ▲
          │ Prisma ORM / Parameterized Raw SQL
          ▼
[Repository Layer]
   src/modules/payrolls/interfaces/IPayrollsRepository.ts
   src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts
          ▲
          │ Typed DTOs / Domain Entities
          ▼
[Domain Services & Use Cases]
   src/modules/payrolls/services/CompensationCalculationService.ts (Decimal.js / MoneyValue)
   src/application/use-cases/payrolls/CreatePayrollUseCase.ts
   src/application/use-cases/payrolls/AddPayrollLineUseCase.ts
   src/application/use-cases/payrolls/SignAntiDuplicationCertUseCase.ts
   src/application/use-cases/payrolls/PublishAwardUseCase.ts
   src/application/use-cases/payrolls/GetEligibleSharesUseCase.ts
          ▲
          │ safeParse() Result<T, E> (Zod validation schemas)
          ▼
[API Routes & Action Handlers]
   src/app/api/payrolls/route.ts
   src/app/api/payrolls/[id]/route.ts
   src/app/api/payrolls/eligible-shares/route.ts
          ▲
          │ TanStack React Query (HTTP JSON)
          ▼
[UI Layer — 12-Column Reusable Component Composition]
   src/shared/components/coalrr/views/PayrollBuilderView.tsx
      ├── Top: <ProcessActionCenter />
      ├── Left 8-Col: <Tabs>
      │     ├── <PayrollOverviewTab />
      │     ├── <PayrollPayeeLinesTab /> (<DataTable /> + formula drawer)
      │     ├── <PayrollComplianceTab /> (<GenericChecklistWorkspace />)
      │     ├── <PayrollValuationsTab /> (₹0.00 reconciliation + <EntityFileManagerTrigger />)
      │     └── <PayrollAntiDupTab /> (4-signature sequence + <DocumentWorkspaceModal />)
      └── Right 4-Col: Sidebar
            ├── Active Perspective Selector
            ├── Award Publish Action Card (CMD Sanction)
            ├── <ApprovalPanel />
            ├── <UnifiedWorkflowTimeline />
            └── <LimitCheckPanel />
```

---

## 2. Statutory Calculation Rules & Award Generation

### 2.1 Mode-Specific Mathematical Formulations
Calculations are executed with arbitrary precision using `decimal.js` and `MoneyValue` (mandated by the `apply-math-precision` rule):

| Acquisition Mode | Statutory Basis | Land Value Formula | Solatium Rate | Escalation Rate |
|---|---|---|---|---|
| **RFCTLARR 2013** | First Schedule, Sec 26–30 | $\text{Circle Rate} \times \text{MF} \times \text{Acres}$ | **100%** on $(\text{Land} + \text{Assets})$ | **12% p.a.** on Land Base only, from S.19 |
| **CBA Act 1957 (Standard)** | Sec 9, 13(2) | $\text{Market Value at S.9 Date} \times \text{Acres}$ | **30%** on $(\text{Land} + \text{Assets})$ | **12% p.a.** on Land Base only, from S.9 Gazette date |
| **CBA Section 14(1) Agreed** | Sec 14(1) Agreement | $\text{Agreed Rate} \times \text{Acres}$ (MF bypassed) | **30%** on $(\text{Land} + \text{Assets})$ *(Additive interpretation)* | **12% p.a.** on Land Base *(Pending legal/statutory sign-off: Additive vs Inclusive)* |
| **Direct Purchase** | Consensual Deed | $\text{Negotiated Rate} \times \text{Acres}$ | **0%** | **0%** |

> [!NOTE]
> **CBA S.14(1) Agreed Compensation Policy Note**:
> - **Additive Interpretation (Current Engine)**: Agreed rate replaces market value as the statutory base; statutory solatium (30%) and escalation (12% p.a.) are computed on top.
> - **Inclusive Interpretation**: The negotiated rate under S.14(1) is deemed full and final consideration (0% solatium, 0% escalation).
> The application currently implements the **Additive Interpretation** pending final administrative/statutory sign-off.

### 2.2 Numerical Precision, Escalation Math & Banker's Rounding (`HALF_EVEN`)
1. **Multiplication Factor (MF)**:
   - Scoped strictly to **RFCTLARR 2013** based on statutory distance from urban limits (ranging from $1.00$ to $2.00$).
   - For CBA Act and Direct Purchase, MF is statutorily bypassed ($1.00$).
2. **Escalation / Additional Interest Calculation (12% p.a.)**:
   - Calculated strictly on the **Land Base Value** only (excluding asset valuations and solatium).
   - Accrues from the date of statutory notification (Section 19 for RFCTLARR 2013; Section 9 Gazette notification for CBA Act 1957) up to the date of award determination:
     $$\text{Escalation Amount} = \text{Land Base} \times 0.12 \times \text{Years}$$
   - Fractional years and elapsed calendar days are computed with exact precision using integer day math without floating-point degradation.
3. **Banker's Rounding (`HALF_EVEN`)**:
   - To eliminate cumulative truncation bias across massive colliery compensation rolls, all currency amounts, solatium calculations, and line item awards are rounded to 2 decimal places using Banker's Rounding (`roundToBankers(amount, 2)` / IEEE 754-2008 `HALF_EVEN`).
   - Rounding half to nearest even integer ensures zero-bias valuation reconciliation ($₹0.00$ discrepancy between batch sum and line schedule sums).

### 2.3 Immutable Rate Snapshot Specification
Every payee line item captures an immutable `rate_snapshot` (JSONB) at the moment of addition (`AddPayrollLineUseCase`), safeguarding legal and audit defensibility against future rate table revisions:
```json
{
  "rate_id": "cba-rates-2026-v1",
  "base_rate": "1500000.00",
  "circle_rate": "1500000.00",
  "multiplication_factor": "1.00",
  "solatium_percentage": 30,
  "escalation_percentage": 12,
  "escalation_years": 1.5,
  "notification_date": "2025-01-15",
  "award_date": "2026-07-15",
  "land_base_value": "375000.00",
  "assets_value": "45000.00",
  "solatium_amount": "126000.00",
  "escalation_amount": "67500.00",
  "total_award": "613500.00",
  "captured_at": 1784534400
}
```

### 2.4 Form-XXII Award Document Generation via `DocxGeneratorEngine`
Form-XXII is the statutory land acquisition award determination document mandated by statute. The engine automates the generation of compliant DOCX/PDF award documents:
1. **Core Engine Integration**:
   - Leverages `DocxGeneratorEngine` (`src/lib/engines/docx/generator.ts`) backed by `docxtemplater` and `pizzip`.
   - Uses the official template `src/lib/engines/docx/templates/Form-XXII-Template.docx`.
   - Dynamic data projection is driven by `FormXXIIResolver` (`src/modules/document-engine/application/resolvers/FormXXIIResolver.ts`).
2. **Data Resolution & Domain Harmonization**:
   - Resolves project-level approved ceilings (`master.project`: tenancy, govt, forest areas, land & R&R budget ceilings, sanctioned employment quota).
   - Injects proposal plot schedule extents (`acquisition.plot_schedule`), mouza identifiers, khatian details, land classification, and verified landowner share allocations from `claims.share_register`.
   - Incorporates statutory valuation breakdown (land base, structural assets, tree/well valuations from EDX valuation certificates), 30%/100% solatium, and 12% p.a. escalation.
   - Formats currency figures in INR format (`formatINR`) and embeds statutory certification text for Competent Authority sign-off.

### 2.5 Permanent Award Number Allocation (`AWD/<PROJ>/<YYYY>/<SEQ:5>`) & CMD Sanction Gate
1. **Statutory Award Sequence Format**:
   - The permanent award identifier is formatted as:
     $$\text{AWD}/\langle\text{PROJ}\rangle/\langle\text{YYYY}\rangle/\langle\text{SEQ:5}\rangle$$
     *(e.g., `AWD/NK/2026/00042`)*.
   - Incorporating the 4-digit calendar year (`<YYYY>`) and a 5-digit zero-padded sequence (`<SEQ:5>`) eliminates cross-year collisions and provides capacity for up to 99,999 statutory awards per project per calendar year.
2. **Atomic Allocation (`payroll.award_sequence`)**:
   - Mapped to database sequence table `payroll.award_sequence`.
   - Allocated atomically via stored procedure `payroll.allocate_award_no(p_project_id)` under row lock to prevent race conditions during concurrent batch publications.
3. **CMD Sanction Gate (`PublishAwardUseCase.ts`)**:
   - Award publication is the definitive statutory CMD sanction act.
   - A permanent award number can **only** be allocated when the payroll batch is in the `CmdSanction` workflow state. Publication attempts from unsanctioned drafts or intermediate review states fail closed.
   - Upon publication, the payroll transitions to `AwardPublished`, records publication metadata (website URL, newspaper references, village pasting sign-offs), and emits `COMPENSATION_AWARD_PUBLISHED` on `EventBus`.

### 2.6 Statutory 60-Day Claim & Objection Notice Period
- Publication of the award triggers the statutory 60-day public claim & objection window tracked in `public.deadline_tracker` (`createClaimWindowDeadline`).
- Payees have 60 calendar days to submit verified bank account mandates and title claims before automatic tribunal deposit routing is activated.
- The `compensationWindowSweep` background job (`src/core/jobs/handlers/compensationWindowSweep.job.ts`) sweeps expired windows, closes the deadline tracker, and routes unclaimed lines to `disbursement.tribunal_deposit`.

> [!IMPORTANT]
> **SQL/TypeScript Parity (Migration M38 & Schema Normalization)**:
> `payroll.calculate_award` (single-homed in `payroll.*`; legacy `public.*` duplicate dropped) re-aligns the CBA **standard** branch to 30% on (Land + Assets) — M35 had it land-only, contradicting the statutory table, the M32 comp-rate config, and `CompensationCalculationService`. The Multiplication Factor is likewise scoped to **RFCTLARR only** in the TypeScript engine (CBA/Direct Purchase ignore it by statute).

---

## 3. UI Composition (Zero Custom Layouts)

All screens and workspaces are assembled from the platform's reusable component inventory:

- **`<ProcessActionCenter />`** (`src/shared/components/coalrr/ProcessActionCenter.tsx`):
  Top command center rendering active workflow stage, actor role filter, pending signature indicators, and primary actions.
- **`<DataTable />`** (`src/shared/components/coalrr/DataTable.tsx`):
  Sortable, searchable payee claim schedules with PAN mask badge, plot reference, full monetary breakdown, and formula inspector modal.
- **`<GenericChecklistWorkspace />`** (`src/core/checklist/components/GenericChecklistWorkspace.tsx`):
  Hosts dynamic rules engine and operational compliance checklists under `MODULE_CODES.COMPENSATION_PAYROLL` and `CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL`.
- **`<ApprovalPanel />`** (`src/shared/components/coalrr/ApprovalPanel.tsx`):
  State transition trigger and multi-department review task tracker.
- **`<UnifiedWorkflowTimeline />`** (`src/shared/components/coalrr/UnifiedWorkflowTimeline.tsx`):
  Visual stage stepper displaying sequential payroll lifecycle progression synthesized from `payroll.state` and canonical `STAGE_ORDER` (`Drafting` → `UnitSubmitted` → `AreaVetted` → `HqVetted` → `DirectorConsent` → `CmdSanction` → `AwardPublished`).
- **Active Perspective Selector**:
  Administrative UI preview control allowing operators to inspect available stage actions from different tier/role vantage points. State transitions strictly derive actor credentials and authorization server-side from the authenticated session (`authorizeApi`, canonical `hasRole`/`hasAnyRole`), never trusting client-supplied role values.
- **`<LimitCheckPanel />`** (`src/shared/components/coalrr/LimitCheckPanel.tsx`):
  Monitors project-level land and budget ceilings to prevent over-allocation.
- **`<ProjectSelect lockedOnly />`** (`src/shared/components/coalrr/selects/ProjectSelect.tsx`):
  Asynchronous combobox for Project Master lookup in the creation wizard. Strictly enforces `lockedOnly=true`, querying `/api/master-data/lookup/projects?lockedOnly=true` so that only baseline-locked projects (`lockedAt != null`) can be selected.
- **`<EntityFileManagerTrigger />`** (`src/shared/components/coalrr/file-manager/EntityFileManagerTrigger.tsx`):
  Direct modal trigger for uploading and reviewing valuation certificates and payee bank proofs.
- **`<DocumentWorkspaceModal />`** (`src/shared/components/coalrr/DocumentWorkspaceModal.tsx`):
  Interactive document generation and viewing for Anti-Duplication Certificates (CL-1.1(3)).

---

## 4. API Endpoints

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/payrolls` | Lists all compensation payroll batches with summary totals |
| `POST` | `/api/payrolls` | Initializes a new draft batch via `CreatePayrollUseCase` |
| `GET` | `/api/payrolls/[id]` | Retrieves full payroll detail, lines, rate snapshots, and review tasks |
| `PATCH` | `/api/payrolls/[id]` (`action: 'add_line'`) | Adds a verified payee claim with statutory calculation via `AddPayrollLineUseCase` |
| `PATCH` | `/api/payrolls/[id]` (`action: 'sign_antidup'`) | Records digital sign-off in the 4-signature sequence via `SignAntiDuplicationCertUseCase` |
| `PATCH` | `/api/payrolls/[id]` (`action: 'publish_award'`) | CMD sanction allocating permanent award number and activating 60-day window |
| `DELETE`| `/api/payrolls/[id]/lines/[lineId]` | Deletes an unapproved line item from a drafting batch |
| `GET` | `/api/payrolls/[id]/export` | Exports Statutory Award Schedule (`?doc=award-schedule`) or Form-XI Public Notice (`?doc=form-xi`) with print layout or binary PDF (`&format=pdf`) |
| `GET` | `/api/payrolls/eligible-shares?proposal_id=...` | Fetches available unawarded plots and claims from the register |
| `GET` | `/api/bank-accounts?pan_hash=...` | Retrieves active, masked bank account records for verified payees |
| `POST` | `/api/bank-accounts` | Registers payee bank account with AES-256-GCM encryption, PAN hash, and proof document reference |
| `POST` | `/api/workflow/transition` | Unified multi-stage forward/return transitions with role checks and anti-duplication gating |

All endpoints enforce `authorizeApi()` **before any business logic**: reads require `payroll.view`, batch creation requires `payroll.create`, and `PATCH /api/payrolls/[id]` is **action-scoped** (`add_line`/`update_factor` → `payroll.edit`; `sign_antidup` → `payroll.sign_antidup`; `publish_award` → `payroll.award.publish`). Statutory identities (`signed_by`, `published_by`) are captured server-side from the authenticated session — the request body can never supply them.

---

## 5. Key Files Touched

| Component | Path |
|---|---|
| **SQL Migration** | [`db/migrations/M35_land_compensation_payroll.sql`](file:///d:/coalrrnextjs/db/migrations/M35_land_compensation_payroll.sql) (renumbered M34→M35; M34 is the workflow-code consolidation) |
| **Prisma Schema** | [`prisma/schema.prisma`](file:///d:/coalrrnextjs/prisma/schema.prisma) (`compensation_payroll`, `compensation_payroll_line`) |
| **Validation Schemas** | [`src/shared/schemas/compensation-payroll.schema.ts`](file:///d:/coalrrnextjs/src/shared/schemas/compensation-payroll.schema.ts) |
| **Domain Calculator** | [`src/modules/payrolls/services/CompensationCalculationService.ts`](file:///d:/coalrrnextjs/src/modules/payrolls/services/CompensationCalculationService.ts) |
| **Fact Source Adapter**| [`src/core/flags/adapters/CompensationPayrollFactAdapter.ts`](file:///d:/coalrrnextjs/src/core/flags/adapters/CompensationPayrollFactAdapter.ts) |
| **Repository Contract**| [`src/modules/payrolls/interfaces/IPayrollsRepository.ts`](file:///d:/coalrrnextjs/src/modules/payrolls/interfaces/IPayrollsRepository.ts) |
| **Prisma Repository** | [`src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts`](file:///d:/coalrrnextjs/src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts) |
| **Checklist Resolver** | [`src/modules/payrolls/services/PayrollChecklistResolver.ts`](file:///d:/coalrrnextjs/src/modules/payrolls/services/PayrollChecklistResolver.ts) |
| **DI Registration** | [`src/infrastructure/di/modules/finance.di.ts`](file:///d:/coalrrnextjs/src/infrastructure/di/modules/finance.di.ts), [`core.di.ts`](file:///d:/coalrrnextjs/src/infrastructure/di/modules/core.di.ts) |
| **Application Use Cases** | `src/application/use-cases/payrolls/` (`CreatePayrollUseCase`, `AddPayrollLineUseCase`, `SignAntiDuplicationCertUseCase`, `PublishAwardUseCase`, `GetEligibleSharesUseCase`) |
| **UI Main View** | [`src/shared/components/coalrr/views/PayrollBuilderView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/PayrollBuilderView.tsx) |
| **UI Workspace Tabs** | `src/modules/payrolls/components/tabs/` (`PayrollOverviewTab`, `PayrollPayeeLinesTab`, `PayrollComplianceTab`, `PayrollValuationsTab`, `PayrollAntiDupTab`) |
| **UI Creation Wizard** | [`src/modules/payrolls/components/CreatePayrollWizard.tsx`](file:///d:/coalrrnextjs/src/modules/payrolls/components/CreatePayrollWizard.tsx) |
| **Golden Math Tests** | [`tests/unit/payrolls/compensation-math.test.ts`](file:///d:/coalrrnextjs/tests/unit/payrolls/compensation-math.test.ts) |

---

## 6. Dependencies & Packages Used

- **`decimal.js`**: Native arbitrary-precision floating point arithmetic library for all currency, interest, and solatium calculations to avoid IEEE 754 precision issues.
- **`zod`**: Single source of truth for runtime validation on both client and server.
- **`@tanstack/react-query`**: Cache management, optimistic UI invalidation, and server state synchronization.
- **`lucide-react`**: Enterprise UI iconography.
- **`sonner`**: Accessible toast notifications for operation status.

---

## 7. Security & Data-Integrity Hardening (2026-09)

Result of the full module review — every item is enforced in code or delivered as reviewable SQL:

| # | Defense | Where |
|---|---|---|
| 1 | Action-scoped `authorizeApi()` on all payroll routes (was: zero auth) | `src/app/api/payrolls/**` |
| 2 | `is_published` fact keyed to canonical state `AwardPublished` (was: `'AWARD_NOTIFIED'` — permanently false, stalling M5/M8 gates) | `src/core/flags/adapters/CompensationPayrollFactAdapter.ts` |
| 3 | Server-side statutory identity: `signed_by` / `published_by` from the session; `PublishAwardSchema` Zod-validated | `compensation-payroll.schema.ts`, `PublishAwardUseCase`, `SignAntiDuplicationCertUseCase` |
| 4 | Statutory audit trail (`Audit.logCustomAction`) on all 5 mutations (create / add-line / delete-line / sign / publish) | `src/application/use-cases/payrolls/*` |
| 5 | Arbitrary-precision batch totals via Decimal.js (was: IEEE-754 `reduce` drift breaking ₹0.00 reconciliation) | `AddPayrollLineUseCase`, `DeletePayrollLineUseCase` |
| 6 | MF applied to RFCTLARR only (was: applied to CBA standard too) + CBA-standard solatium (Land + Assets) | `CompensationCalculationService`, **M38 SQL** |
| 7 | `get_eligible_shares` joins `form_i_claim.plot_id = plot_schedule.schedule_id` via `LEFT JOIN LATERAL` (was: `plot_no` — wrong key, non-unique, row fan-out) | **M38 SQL** |
| 8 | Fail-closed SQL functions: single-homed to `payroll.*` (`payroll.calculate_award`, `payroll.get_eligible_shares`, `payroll.allocate_award_no`, `payroll.check_double_award`); legacy `public.*` duplicates dropped | `PrismaPayrollsRepository` |
| 9 | Nil-UUID sentinel removed — `proposal_id` is a nullable FK; standalone batches omit it (was: injecting `00000000-…` violating the FK) | `src/app/api/payrolls/route.ts` |
| 10 | Line-add UI contract fixed: API returns the line directly (`data.total_award`, not `data.line.total_award`) | `PayrollPayeeLinesTab` |
| 11 | Live project-limit check in the creation wizard (was: hardcoded simulated limits); explicit fail-visible state when limits are unavailable | `CreatePayrollWizard` |
| 12 | **C1**: `GetPayrollsUseCase` reads the real repository shape (`mst_project.projNm`, `compensation_payroll_line`) — was reading `p.project.name` / `p.lines`, throwing TypeError so `GET /api/payrolls` always returned 500 and the batch list never rendered | `GetPayrollsUseCase` |
| 13 | **C2**: Hard `CmdSanction` state gate in `PublishAwardUseCase` — a permanent award number can only be allocated after CMD sanction (was: publishable from any state incl. unsanctioned drafts); `/api/workflow/transition` `publish_award` alias now requires the target state to be `CmdSanction` | `PublishAwardUseCase`, `src/app/api/workflow/transition/route.ts` |
| 14 | **C3**: Cross-batch line deletion blocked — `DeletePayrollLineUseCase` verifies the line belongs to the target payroll BEFORE deleting (was: any Drafting payroll id + foreign lineId deleted the line and recomputed the wrong batch's totals); route maps it to 404 | `DeletePayrollLineUseCase`, `src/app/api/payrolls/[id]/lines/[lineId]/route.ts` |
| 15 | **C4**: Anti-duplication chain hardened — distinct-signatory enforcement (one authenticated principal cannot sign multiple statutory roles; `signed_by` is server-captured) + state gate (signing only in `Drafting`/`UnitSubmitted`) | `SignAntiDuplicationCertUseCase` |
| 16 | **C5**: `add_line` no longer fabricates statutory linkage — route dropped the invented `SR-<timestamp>` share IDs, random `owner_id` UUIDs, `'N/A'` plots and `?? 1.0` acres / `?? 0` money fallbacks that neutered `AddPayrollLineSchema`; required fields are presence-checked with an actionable message, type/range validation via Zod in the use case | `src/app/api/payrolls/[id]/route.ts`, `compensation-payroll.schema.ts` |
| 17 | **C5**: Fail-closed acquisition mode in `AddPayrollLineUseCase` (was: silently defaulting to RFCTLARR 100% solatium when header mode missing — guaranteed overpayment); years-since-notification clamped to non-negative integers | `AddPayrollLineUseCase` |
| 18 | Add-payee form repaired to the strict contract: required **Share Acres** input (missing entirely before), **PAN last-4** field (numeric-only, 4-char mask, auto-filled from the selected share), integer years input (UI sent 0.1 floats against an integer schema → 400), escalation-from + payee identity wired from the selected share, owner name preserved in line meta; **already-awarded share rows visually disabled and unselectable** (`opacity-50 cursor-not-allowed`); **delete confirmation AlertDialog** before removing a line (was: one-click irreversible delete) | `PayrollPayeeLinesTab` |
| 19 | **H7**: Valuation reconciliation uses Decimal.js end-to-end (was: IEEE-754 float `reduce` in the tab — could flip the ₹0.00 verdict on crore-scale batches) | `PayrollValuationsTab` |
| 20 | **H8**: Detail-view sidebar renders LIVE limits from the proposal-limit engine (proposal-linked) or `/api/projects/[id]/limits` (standalone) with fail-visible unavailable state — was hardcoded simulated numbers (500 acres / ₹25 Cr / 150 jobs) | `PayrollBuilderView` |
| 21 | **H10**: Valuation certificate badges derive from actual entity-file-workspace attachments via canonical `VALUATION_CERTIFICATE_TAGS` (tag uploads as `valuation-cert:circle-rate-gazette`, `:structure-valuation`, `:crop-valuation`, `:joint-inspection`) — was hardcoded “Verified”/“Uploaded” labels with zero evidence; shows count + latest upload date | `PayrollValuationsTab` |
| 22 | **i18n sweep**: all hardcoded English strings across the 7 M4 components routed through `useAppTranslation('payroll_builder')` with 276 seeded bilingual en/hi keys in `prisma/seed/translations.seed.ts`; workflow stage + transition labels carried via `labelKey`; `nav["payroll-builder"]` and `pages.metadata.payrolls` seeded in both English and Hindi | `PayrollBuilderView`, `CreatePayrollWizard`, `PayrollOverviewTab`, `PayrollPayeeLinesTab`, `PayrollAntiDupTab`, `PayrollValuationsTab`, `PayrollComplianceTab`, `prisma/seed/translations.seed.ts` |
| 23 | **Fix**: `MULTIPLICATION_FACTOR_MESSAGE` reverted from a bare `validation.multiplication_factor_range` key to readable statutory message | `compensation-payroll.schema.ts` |
| 24 | **M42 Database Remediation**: Query `master.comp_rate_config` with temporal validity, rewrite `get_eligible_shares` to query `claims.share_register`, seed `VALUATION_FOREST` & `VALUATION_PWD` external exchange types, create `payroll.award_sequence` with atomic `allocate_award_no()`, and register 11 canonical transitions for `COMPENSATION_PAYROLL` in `public.workflow_transitions` | `db/migrations/M42_compensation_payroll_m4_remediation.sql`, `PrismaPayrollsRepository` |
| 25 | **Statutory Rate Integration**: `CompensationCalculationService` resolves rates dynamically from DB, requires `escalation_from` notification date for statutory modes (fail-closed), and snapshots immutable `rate_id` for audit defense | `CompensationCalculationService.ts`, `IPayrollsRepository.ts` |
| 26 | **4-Signature Anti-Dup Restriction**: `SignAntiDuplicationCertUseCase` strictly restricts signing to `Drafting` state only (4th signature authorizes unit submission) | `SignAntiDuplicationCertUseCase.ts` |
| 27 | **₹0.00 Valuation Reconciliation Guard**: `ValuationReconciledGuard` checks total line asset values against recorded EDX valuation certificates (`VALUATION_FOREST` + `VALUATION_PWD`) with zero tolerance | `src/core/workflow/guards/ValuationReconciledGuard.ts` |
| 28 | **Statutory 60-Day Window & Award Publication**: `PublishAwardUseCase` requires `CmdSanction`, atomically allocates permanent award number, records statutory 60-day claim window in `public.deadline_tracker`, and emits `COMPENSATION_AWARD_PUBLISHED` on `EventBus` | `PublishAwardUseCase.ts` |
| 29 | **Workflow Transition Engine**: Direct state updating removed from `/api/workflow/transition`; transitions strictly checked against `public.workflow_transitions`, role authorizations, anti-dup gates, valuation reconciliation guards, and EDX paper-world consent/sanction guards | `src/app/api/workflow/transition/route.ts` |
| 30 | **Statutory Window Sweep Background Job**: `compensationWindowSweepJob` sweeps published payrolls past 60-day deadline, marks `CLAIM_WINDOW_60_DAYS` closed, routes unclaimed lines to `disbursement.tribunal_deposit`, and emits `COMPENSATION_WINDOW_EXPIRED` | `src/core/jobs/handlers/compensationWindowSweep.job.ts`, `JobDispatcherService.ts` |
| 31 | **UI/UX Optimization**: Lazy-loaded tabs with `next/dynamic` and `SectionSkeleton`, `AwardPublishedTerminalCard` with live countdown clock and unbanked payee warnings, formatted mathematical audit dialog in Payee Lines tab, and lock icons in sequential stepper | `PayrollBuilderView.tsx`, `PayrollPayeeLinesTab.tsx`, `PayrollAntiDupTab.tsx`, `PayrollOverviewTab.tsx` |
| 32 | **Baseline-Locked Project Initialization**: `CreatePayrollUseCase` requires `project.lockedAt != null`; `CreatePayrollWizard` enforces `lockedOnly=true` via `ProjectSelect` | `CreatePayrollUseCase.ts`, `CreatePayrollWizard.tsx`, `master.config.ts` |
| 33 | **Annexure B & DROPPED Plot Gating**: `AddPayrollLineUseCase` enforces `PAY-ALREADY-PURCHASED`, blocking compensation lines for plots with `acq_status === 'DROPPED'` or `annexure_state === 'B'` | `AddPayrollLineUseCase.ts` |

---

## 8. Background Jobs

| Job Name | Handler | Dev Behavior | Prod Behavior | Description |
|---|---|---|---|---|
| `compensationWindowSweep` | `src/core/jobs/handlers/compensationWindowSweep.job.ts` | Immediate in-process execution | Enqueued to BullMQ / Redis | Sweeps published awards whose statutory 60-day claim window has expired, records tribunal deposit routing metadata, closes the deadline tracker, and logs audit events |

---

## 9. Compensation Payroll Batch Initialization (Baseline-Locked Requirement)

To ensure that public funds and statutory compensation awards are never allocated against in-flux project baselines, the platform strictly mandates that compensation payroll batches can only be initiated against **Baseline-Locked Projects**.

### 9.1 The Baseline-Locked Invariant
A project in CoalRR progresses through:
```
Draft → Form XXII Submitted → Form XXII Approved → Baseline Locked (lockedAt != null)
```
Only after baseline locking are the project's land ceilings (Tenancy, Govt, Forest), financial budgets, and GIS boundaries frozen. Initiating compensation batches prior to this baseline would risk financial over-allocation and invalid statutory references.

### 9.2 Technical Implementation Across Layers

1. **UI Dropdown Filtering (`<ProjectSelect lockedOnly />`)**:
   - `CreatePayrollWizard.tsx` mounts `<ProjectSelect lockedOnly />`.
   - The component passes `lockedOnly=true` to the Master Lookup API:
     ```
     GET /api/master-data/lookup/projects?lockedOnly=true
     ```
   - Only projects with an existing `lockedAt` timestamp appear in the combobox. Unlocked projects are omitted from the options list.

2. **Master Lookup Configuration (`master.config.ts`)**:
   - `master.config.ts` exports the `'project'` master configuration including:
     ```ts
     { key: 'lockedAt', label: 'Locked At', type: 'date' }
     ```
   - A dedicated getter alias `'projects'` mirrors the `'project'` configuration:
     ```ts
     get 'projects'() {
       return this['project']
     }
     ```
   - The lookup route handler (`src/app/api/master-data/lookup/[table]/route.ts`) checks:
     ```ts
     if (searchParams.get('lockedOnly') === 'true' && config.columns.some(c => c.key === 'lockedAt' || c.key === 'locked_at')) {
       filters.lockedAt = { not: null }
     }
     ```

3. **Domain Layer & Use Case Gate (`CreatePayrollUseCase.ts`)**:
   - `CreatePayrollUseCase` retrieves the target project from `IPayrollsRepository.findProjectById(input.project_id)`.
   - It performs an explicit fail-closed validation:
     ```ts
     if (!project.lockedAt) {
       return Fail('Project baseline is not locked. Compensation payroll batches can only be initiated against baseline-locked projects.');
     }
     ```
   - If the project baseline is unlocked or does not exist, the use case aborts immediately without persisting any payroll records or audit events.

### 9.3 In-Batch Plot Protection: `PAY-ALREADY-PURCHASED` Gate
Once a batch is created, `AddPayrollLineUseCase` prevents compensation awards on plots that are already owned or acquired by CIL/ECL:
- Plots categorized under **Annexure B** or marked with statutory acquisition status **`DROPPED`** ($P \ge T$) are rejected:
  ```ts
  const isFullyPurchased = plotSchedule.annexure_state === 'B' ||
    plotSchedule.acq_status === 'DROPPED' ||
    (T > 0 && P >= T);

  if (isFullyPurchased) {
    return Fail(
      `PAY-ALREADY-PURCHASED: Cannot compensate plot ${input.plot_no} — plot is fully purchased/vested by ECL (Annexure B)`
    );
  }
  ```

### 9.4 Test Suite Verification
- **`tests/unit/payrolls/CreatePayrollUseCase.test.ts`**:
  - `should successfully create a compensation payroll batch for a locked project`: Verifies batch creation when `lockedAt` is populated.
  - `should fail when project is not locked`: Verifies `Result.isFailure` and checks error string contains `'Project baseline is not locked'`.
  - `should fail when project does not exist`: Verifies failure on non-existent project code.
- **`tests/unit/payrolls/AddPayrollLineUseCase.test.ts`**:
  - Verifies rejection of compensation lines targeting `DROPPED` plots and Annexure B holdings.

---

## 10. Payee Bank Details & Statutory Proof Capture

To satisfy statutory disbursement rules and prevent automatic tribunal deposits upon 60-day expiry:
1. **API Endpoints (`/api/bank-accounts`)**:
   - `GET /api/bank-accounts?pan_hash=...`: Retrieves active, masked bank account credentials (`••••••••1234`).
   - `POST /api/bank-accounts`: Validates payload (`BankAccountCreateSchema`), hashes PAN (`IdentityCryptoService.hashPAN`), extracts last 4 digits (`IdentityCryptoService.panLast4`), encrypts account number via AES-256-GCM (`IdentityCryptoService.encrypt`), stores masked account number, attaches scanned passbook/cheque verification document reference, and records audit trail via `Container.auditService.logCustomAction`.
2. **UI Integration (`PayrollPayeeLinesTab.tsx`)**:
   - Displays real-time bank status badge per payee line (`💳 ••••1234 ✓ Verified` vs `⚠️ Unbanked / No Proof`).
   - Modal allows instant account entry and document proof upload via `<EntityFileManagerTrigger entityType="bank_account" />`.

---

## 11. Statutory Document Exports

The module provides genuine statutory documents for formal publication and legal notices:
1. **Statutory Award Schedule (`GET /api/payrolls/:id/export?doc=award-schedule`)**:
   - Official schedule of plots, landowners, fractional share allocations, base land values, asset valuations, solatium, escalation, and net award payable.
   - Features standard printable styling with Competent Authority and Revenue Inspector sign-off blocks. Direct PDF generation available via `&format=pdf` using `pdf-lib`.
2. **Form-XI Public Notice (`GET /api/payrolls/:id/export?doc=form-xi`)**:
   - Notice of determination of compensation award under Section 11 / CBA Act Section 9.
   - Activates the statutory 60-Day public claim & objection period with instructions for bank mandate submission. Direct PDF generation also supported via `&format=pdf`.

---

## 12. Internationalization (i18n)

- **Namespace**: `payroll_builder` (276 keys seeded in `prisma/seed/translations.seed.ts`).
- **Bilingual Coverage**: High-quality English and statutory Hindi (`hi`) translations for all components, tables, mathematical breakdown drawers, modals, terminal cards, and status badges.
- **Navigation & Metadata**: `nav["payroll-builder"]` and `pages.metadata.payrolls` seeded in both English and Hindi.

---

## 13. Production Readiness Verification Summary

- **Security & Authorization**: All routes guarded by `authorizeApi()`. Server-captured principal identities (`signed_by`, `published_by`). Zero client-supplied roles trusted in payload.
- **Data Protection**: Bank accounts encrypted using AES-256-GCM authenticated encryption with PAN hashing (SHA-256).
- **Test Suite**: `tests/unit/payrolls/` (24/24 passing across 6 suites).
- **Type Checking**: Clean `tsc --noEmit` compilation (0 errors).
- **Schema Freshness**: Structural and cryptographic verification passing against `.agent-memory/schema-map.md`.
