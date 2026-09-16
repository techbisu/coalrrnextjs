# modules/rnr-payrolls Module (M7 — Rehabilitation & Resettlement Asset Payroll)

## 1. Overview & Statutory Mandate

The **R&R Asset Payroll Module (Module M7 / Migration M37)** manages the end-to-end statutory entitlement and compensation lifecycle for Project Affected Families (PAFs) displaced by coal mining projects. Governed under the **RFCTLARR Act 2013 (Second and Third Schedules)**, the **Coal India R&R Policy 2012**, and state-specific rehabilitation norms, M7 automates:
- Entitlement batching from locked PAF censuses (`paf.family` and `paf.asset`).
- Line-by-line asset valuation (houses, structures, trees, crops) based on PWD Schedule of Rates (SOR).
- Automated statutory vulnerability allowances (Female-Headed Households, PwD, SC/ST, BPL).
- Non-discretionary statutory shifting allowances and annuity option conversions.
- Enforcing the strict **anti-double-award invariant** (`uq_rnr_line_asset`: *one asset, one payment, ever*).
- Concurrency-safe permanent award sequence generation (`RNR/<projCd>/<seq>`) upon CMD sanction.
- Multi-channel public notification evidence logging (Official Gazette, district portals, newspaper insertions, and colliery village notice pasting).

---

## 2. Architecture & Data Flow

M7 strictly adheres to Clean Architecture and Domain-Driven Design (DDD) principles with clear layering:

```
[PostgreSQL Database — rnr Schema]
   rnr.payroll / rnr.payroll_line / rnr.award_sequence / master.sor_rate
          ▲
          │ Prisma ORM & Parameterized SQL ($queryRaw / stored functions)
          ▼
[Repository Layer]
   src/modules/rnr-payrolls/interfaces/IRnrPayrollRepository.ts
   src/infrastructure/persistence/repositories/PrismaRnrPayrollRepository.ts
          ▲
          │ Strongly Typed DTOs / Result<T, E>
          ▼
[Domain Services & Use Cases]
   src/modules/rnr-payrolls/services/RnrPayrollChecklistResolver.ts
   src/core/flags/adapters/RnrPayrollFactAdapter.ts
   src/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase.ts
   src/application/use-cases/rnr-payrolls/GetEligibleRnrFamiliesUseCase.ts
   src/application/use-cases/rnr-payrolls/AddRnrPayrollLineUseCase.ts
   src/application/use-cases/rnr-payrolls/GenerateVulnerabilityLinesUseCase.ts
   src/application/use-cases/rnr-payrolls/UpdateRnrPayrollStateUseCase.ts
   src/application/use-cases/rnr-payrolls/PublishRnrAwardUseCase.ts
   src/application/use-cases/rnr-payrolls/GetRnrPayrollUseCase.ts
   src/application/use-cases/rnr-payrolls/GetRnrPayrollsUseCase.ts
   src/application/use-cases/rnr-payrolls/DeleteRnrPayrollUseCase.ts
   src/application/use-cases/rnr-payrolls/DeleteRnrPayrollLineUseCase.ts
          ▲
          │ Zod Schema Validation (safeParse()) & Error Translation Keys
          ▼
[API Route Handlers]
   src/app/api/rnr-payrolls/route.ts
   src/app/api/rnr-payrolls/[id]/route.ts
   src/app/api/rnr-payrolls/[id]/publish/route.ts
   src/app/api/rnr-payrolls/[id]/vulnerability/route.ts
   src/app/api/rnr-payrolls/eligible-families/route.ts
   src/app/api/rnr-payrolls/rates/route.ts
          ▲
          │ TanStack React Query (HTTP JSON API)
          ▼
[UI Layer — 12-Column Enterprise Spine]
   src/shared/components/coalrr/views/RnrAssetView.tsx
      ├── Top: <ProcessActionCenter /> (Stage header, role toggle, quick action triggers)
      ├── Left 8-Col: <Tabs> Workspace
      │     ├── Overview & Statutory Metrics (<SectionCard />, Stat Badges)
      │     ├── Payee Claims Schedule (<DataTable />, PAN masking, valuation breakdown)
      │     ├── Statutory Vulnerability Grants (Automated generator trigger & audit breakdown)
      │     └── Compliance & Verification (<GenericChecklistWorkspace />)
      └── Right 4-Col: Enterprise Governance Sidebar
            ├── Award Publication Card (<Award />, newspaper refs, village pasting verification)
            ├── <ApprovalPanel /> (State transition workflow engine)
            └── <UnifiedWorkflowTimeline /> (Complete multi-stage history feed)
```

---

## 3. The 7-Stage Enterprise Workflow Spine

M7 implements the canonical M37 7-stage approval spine governing R&R compensation awards:

```
┌───────────┐      ┌────────────────┐      ┌─────────────┐      ┌───────────┐
│  Drafting │ ───► │ UnitSubmitted  │ ───► │ AreaVetting │ ───► │ HqVetting │
└───────────┘      └────────────────┘      └─────────────┘      └───────────┘
                                                                       │
                                                                       ▼
┌───────────┐      ┌──────────────────┐      ┌─────────────┐      ┌─────────────────┐
│ Published │ ◄─── │ RnRAwardApproved │ ◄─── │ CmdSanction │ ◄─── │ DirectorConsent │
└───────────┘      └──────────────────┘      └─────────────┘      └─────────────────┘
      ▲
      │ (Any stage can transition to "Returned" for corrective action or "Rejected")
```

| State | Label | Responsible Role | Key Actions & Invariants |
|---|---|---|---|
| `Drafting` | Drafting | `unit_office` | Unit office selects project, imports verified PAF families, adds asset/shifting lines. |
| `UnitSubmitted` | Unit Submitted | `unit_office` | Locked for editing, submitted for Area Office review. |
| `AreaVetting` | Area Vetting | `area_office` | Line-by-line verification against field survey & PWD SOR rates. |
| `HqVetting` | HQ Vetting | `gm_finance` | General Management & Finance committee vetting. |
| `DirectorConsent` | Director Consent | `director` | Technical & Financial concurrence granted by Director. |
| `CmdSanction` | CMD Sanction | `cmd` | Statutory sanction by Chairman cum Managing Director. Permanent award sequence allocated (`RNR/<projCd>/<seq>`). |
| `RnRAwardApproved`| Award Approved | `director` | Award sanctioned and convergence-ready for disbursement. |
| `Published` | Published | `director` | Public publication recorded with gazette/newspaper citations & village pasting sign-off. |
| `Returned` | Returned | Any Authority | Returns batch to prior stage for statutory rectifications. |
| `Rejected` | Rejected | Competent Authority | Terminal rejection state. |

---

## 4. Statutory Allowances & Line Kinds
 
Each R&R line item in `rnr.payroll_line` belongs to one of four mutually exclusive kinds:
 
1. **`ASSET`**:
   - Represents immovable property acquired (residential building, pucca/kuchha structure, well, fruit-bearing tree, timber).
   - Linked directly to `paf_asset_id` (`paf.asset`).
   - Must unconditionally provide `paf_asset_id` (enforced by Zod and `chk_rnl_asset_link`).
   - Protected by `uq_rnr_line_asset` (*one asset, one payment, ever*) to prevent double counting or duplicate claims.
2. **`SHIFTING`**:
   - Mandatory flat per-family relocation allowance under RFCTLARR Act Second Schedule.
   - Tied to `paf_id` (family head PAN), no asset reference permitted.
3. **`VULNERABLE`**:
   - Automated system-generated grants triggered via `GenerateVulnerabilityLinesUseCase`.
   - Strictly **system-generated** from M6 census flags. Manual officer addition or editing is rejected at use-case and UI boundaries.
   - Evaluates active rates from `rnr.vulnerability_rate` (fail-closed in repository):
     - Female-headed household: Flat statutory grant (₹25,000.00).
     - Persons with Disabilities (PwD) member: Specialized assistance (₹30,000.00).
     - SC / ST category: Special entitlement grant (₹20,000.00).
     - Below Poverty Line (BPL): Subsistence support grant (₹15,000.00).
4. **`ANNUITY_CONVERSION`**:
   - Records statutory lump-sum annuity compensation conversions elected in lieu of employment.
   - Marks the opt-in flag on the payroll line. Does **not** generate payment schedules in M7 (handled by M8).
 
---
 
## 5. Parallel Tracks & Convergent Architecture
 
In strict adherence to project architecture rules:
- **Parallel Execution**: The R&R Asset Payroll (`rnr.payroll`) operates in **parallel** with Land Compensation Payroll (`payroll.compensation` / M4). Neither module blocks or polls the other. M7 approval proceeds unimpeded even if M4 remains in Drafting.
- **Calculation Isolation**: M7 uses pure **Quantity × Rate** math and does **not** share or call M4's `CompensationCalculationService`. Solatium, escalation, and multiplication factors are completely absent from M7.
- **Publication Boundary**: M7 publication requires **only** Website notice (signed URL) and Village pasting (geotagged photos). Gazette and newspaper publications are exclusive to M4.
- **Fact Adapters (`RnrPayrollFactAdapter.ts`)**:
  - Exposes authoritative domain facts (`rnr_payroll_state`, `is_published`, `total_award`, `family_count`, `has_vulnerability_lines`, `acq_mode_id`) into the central Condition Context and dynamic checklist engine (`RnrPayrollChecklistResolver.ts`).
- **Disbursement Convergence (M8)**:
  - Both Land Compensation and R&R Asset Payroll converge downstream at the Payment Ledger (`disbursement.order`) keyed by the unique citizen PAN.

---

## 6. Financial Compliance & Data Integrity

- **Arbitrary Precision Arithmetic**: All financial amounts, unit rates, and totals are computed using `Decimal.js` with 28 digits precision and `ROUND_HALF_UP` rounding. Floating-point arithmetic is strictly banned.
- **Privacy & PII Protection**: PAN numbers are hashed (`payee_pan_hash`) for uniqueness and masked in UI views (`***-****-1234` via `maskPan()`).
- **Audit Logging**: Every state transition, line creation, deletion, and award publication is audited via `Audit.logCustomAction` capturing user identity, timestamp, before/after values, and client context.

---

## 7. File-by-File Breakdown

| File Path | Layer / Role | Description |
|---|---|---|
| `src/modules/rnr-payrolls/interfaces/IRnrPayrollRepository.ts` | Domain / Repository Interface | Defines repository contract for headers, lines, eligible families, sequence allocation, and recalculations. |
| `src/infrastructure/persistence/repositories/PrismaRnrPayrollRepository.ts` | Infrastructure / Persistence | Implementation executing against `rnr.payroll`, `rnr.payroll_line`, and stored database functions with Prisma fallbacks. |
| `src/shared/schemas/rnr-payroll.schema.ts` | Shared / Validation | Central Zod schemas (`CreateRnrPayrollSchema`, `AddRnrPayrollLineSchema`, `UpdateRnrPayrollStateSchema`, `PublishRnrAwardSchema`) with i18n translation keys. |
| `src/core/flags/adapters/RnrPayrollFactAdapter.ts` | Core / Fact Adapter | Exposes M7 lifecycle facts to the dynamic checklist and workflow condition engine. |
| `src/modules/rnr-payrolls/services/RnrPayrollChecklistResolver.ts` | Domain / Checklist Resolver | Evaluates statutory rules and checklists for R&R payroll milestones. |
| `src/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase.ts` | Application / Use Case | Initializes a new R&R payroll batch linked to a project and proposal. |
| `src/application/use-cases/rnr-payrolls/GetEligibleRnrFamiliesUseCase.ts` | Application / Use Case | Queries locked PAF census for verified, eligible families not yet in payroll. |
| `src/application/use-cases/rnr-payrolls/AddRnrPayrollLineUseCase.ts` | Application / Use Case | Adds entitlement line with anti-double-award verification and Decimal.js precision. |
| `src/application/use-cases/rnr-payrolls/GenerateVulnerabilityLinesUseCase.ts` | Application / Use Case | System-computes and inserts statutory vulnerability allowances based on family census flags. |
| `src/application/use-cases/rnr-payrolls/PublishRnrAwardUseCase.ts` | Application / Use Case | Allocates permanent award sequence (`RNR/<projCd>/<seq>`) and records public notification evidence. |
| `src/application/use-cases/rnr-payrolls/UpdateRnrPayrollStateUseCase.ts` | Application / Use Case | Manages transitions across the 7-stage enterprise spine with role checks. |
| `src/application/use-cases/rnr-payrolls/GetRnrPayrollUseCase.ts` | Application / Use Case | Retrieves complete payroll header and line schedule by ID. |
| `src/application/use-cases/rnr-payrolls/GetRnrPayrollsUseCase.ts` | Application / Use Case | Lists all R&R payroll headers with summary counts. |
| `src/application/use-cases/rnr-payrolls/DeleteRnrPayrollUseCase.ts` | Application / Use Case | Safe deletion of draft payroll headers. |
| `src/application/use-cases/rnr-payrolls/DeleteRnrPayrollLineUseCase.ts` | Application / Use Case | Deletes a line item and triggers automatic award recomputation. |
| `src/app/api/rnr-payrolls/route.ts` | API / HTTP Handler | GET (list) and POST (create) endpoints with Zod validation. |
| `src/app/api/rnr-payrolls/[id]/route.ts` | API / HTTP Handler | GET (detail), PATCH (state update), and DELETE endpoints. |
| `src/app/api/rnr-payrolls/[id]/vulnerability/route.ts` | API / HTTP Handler | Generates vulnerability grants for a family in the payroll. |
| `src/app/api/rnr-payrolls/[id]/publish/route.ts` | API / HTTP Handler | Records award publication and CMD sanction. |
| `src/app/api/rnr-payrolls/eligible-families/route.ts` | API / HTTP Handler | Retrieves eligible PAF census families. |
| `src/app/api/rnr-payrolls/rates/route.ts` | API / HTTP Handler | Provides dynamic PWD SOR rate catalog items. |
| `src/shared/components/coalrr/views/RnrAssetView.tsx` | UI / Presentation | 12-column responsive enterprise view utilizing shared `<DataTable />`, `<ProcessActionCenter />`, `<UnifiedWorkflowTimeline />`, and `<ApprovalPanel />`. |
| `db/migrations/M37_rnr_asset_payroll.sql` | Database / Migration | Idempotent PostgreSQL migration creating `rnr` schema, tables, constraints, award sequences, and functions. |
| `tests/unit/rnr-payrolls/RnrPayrollUseCases.test.ts` | Tests / Unit | 10 unit tests covering all R&R use cases, state transitions, and award allocations. |
| `tests/unit/rnr-payrolls/parallel-tracks.test.ts` | Tests / Unit | 2 unit tests verifying independent parallel track execution with compensation payrolls. |
| `tests/unit/rnr-payrolls/rnr-calculation.test.ts` | Tests / Unit | 6 unit tests validating math precision, vulnerability rules, and anti-double-award invariants. |
| `tests/unit/core/flags/RnrPayrollFactAdapter.test.ts` | Tests / Unit | 7 unit tests verifying fact extraction and condition context evaluation. |

---

## 8. Package Dependencies & Hygiene

Per `package-first.md` and `package-hygiene.md`, M7 uses only established, maintained libraries:
- `decimal.js`: High-precision arbitrary decimal math for financial compliance.
- `zod`: Single source of truth for runtime validation across client and server.
- `@tanstack/react-query`: Reactive server state caching and optimistic cache invalidation.
- `lucide-react`: Consistent, accessible iconography.
- `sonner`: User feedback toasts.

---

## 9. Verification & Test Suite Summary

The entire suite of 25 tests for Module M7 passes with zero errors:
- `tests/unit/rnr-payrolls/RnrPayrollUseCases.test.ts` (10 tests) — Passed.
- `tests/unit/rnr-payrolls/parallel-tracks.test.ts` (2 tests) — Passed.
- `tests/unit/rnr-payrolls/rnr-calculation.test.ts` (6 tests) — Passed.
- `tests/unit/core/flags/RnrPayrollFactAdapter.test.ts` (7 tests) — Passed.
- `npx tsc --noEmit` — 0 compilation errors across the entire codebase.
