# R&R Asset Payroll & Statutory Entitlements Module (M7)

The Rehabilitation & Resettlement (R&R) Asset Payroll Module manages the end-to-end statutory entitlement and compensation lifecycle for Project Affected Families (PAFs) displaced by coal mining projects. Governed under the RFCTLARR Act 2013 (Second and Third Schedules), the Coal India R&R Policy 2012, and state-specific rehabilitation norms, M7 automates family compensation batches from locked PAF censuses, asset lines with PWD Schedule of Rates (SOR), automated statutory vulnerability allowances, non-discretionary shifting grants, strict anti-double-award checks, permanent award sequence generation, and public notification evidence logging.

---

## 1. Architecture & Data Flow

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

## 2. Statutory Calculation & Allowances

Calculations are executed with arbitrary precision using `decimal.js` with 28 digits precision and `ROUND_HALF_UP` rounding. M7 uses strict **Quantity × Rate** logic and contains **zero statutory solatium, escalation, or multiplication factor (MF)** formulas, which belong exclusively to M4 (Land Compensation).

| Line Kind | Description | Statutory Basis | Target Entity | Invariant Rules |
|---|---|---|---|---|
| `ASSET` | Acquired immovable property (residential structures, wells, trees, crops) | PWD Schedule of Rates (SOR) / Expert Cert | `paf_asset_id` (`paf.asset`) | Unconditionally requires `paf_asset_id`. Protected by `uq_rnr_line_asset` (*one asset, one payment, ever*). |
| `SHIFTING` | Mandatory flat per-family relocation allowance | RFCTLARR Act Second Schedule | `paf_id` (family head PAN) | Family-level allowance. Must NOT contain `paf_asset_id`. |
| `VULNERABLE` | Automated statutory grants (Female-headed ₹25k, PwD ₹30k, SC/ST ₹20k, BPL ₹15k) | M6 Census Verification Flags | `paf_id` (family head PAN) | Strictly **system-generated**. Officers cannot manually create, edit, or toggle vulnerable lines. Single DB source of truth (`rnr.vulnerability_rate`) with fail-closed repository handling. |
| `ANNUITY_CONVERSION` | Lump-sum annuity compensation conversions elected in lieu of employment | CIL R&R Policy | `paf_id` (family head PAN) | Marks the opt-in flag only. M7 does **not** create payment schedules or recurring disbursements (handled by M8). |

---

## 3. Canonical 8-State Payroll Machine

M7 payrolls run the DB-seeded canonical **8-state `RNR_PAYROLL` machine** (`public.workflow_states`, `workflow_code = 'RNR_PAYROLL'`), enforced by the `rnr.payroll.state` CHECK constraint, mirrored in `src/core/config/rnr.config.ts` (`rnrConfig.payrollStates` / `transitions` / `terminalStates`), and CI-guarded by `tests/unit/config/config-consistency.test.ts` (BR-20 / BR-26). State literals are NEVER hand-listed — derive them via `rnrConfig.payrollStateValues`.

The legacy M37 vocabulary (`Submitted`, `UnderReview`, `Approved`, `Returned`, `Cancelled`, `Published`) was remapped away by migration M37 and must not resurface: a "return" transitions BACK to the previous stage (no standalone `Returned` state) and publication is a **transition**, not a state.

| # | State | Stage meaning | Allowed transitions |
|---|-------|---------------|---------------------|
| 1 | `Drafting` | Unit office assembling lines from census-LOCKED + PAN-verified families | `UnitSubmitted` |
| 2 | `UnitSubmitted` | Locked and forwarded for Area vetting | `AreaVetting`, `Drafting` (return) |
| 3 | `AreaVetting` | Field & SOR verification (area office) | `HqVetting`, `UnitSubmitted` (return) |
| 4 | `HqVetting` | General Management & Finance committee vetting (HQ office) | `DirectorConsent`, `AreaVetting` (return) |
| 5 | `DirectorConsent` | Technical & financial concurrence (board) | `CmdSanction`, `HqVetting` (return) |
| 6 | `CmdSanction` | CMD award sanction; `rr_award_no` supplied + permanent award sequence `RNR/<projCd>/<seq>` allocated | `RnRAwardApproved`, `DirectorConsent` (return), `Rejected` |
| 7 | `RnRAwardApproved` | **Terminal** — award sanctioned; convergence-ready for M8 disbursement | — |
| 8 | `Rejected` | **Terminal** — award rejected at CMD sanction | — |

**Publish gate (M7-5):** `PublishRnrAwardUseCase` runs ONLY from `CmdSanction` (`rnrConfig.publishPreconditionState`) and advances the award to `RnRAwardApproved` once the website-notice + village-pasting evidence is registered. Publishing from any other state is rejected fail-loud.

---

## 4. API Authorization & Publication Boundary

- All R&R payroll endpoints enforce `authorizeApi()` **before any business logic**: reads require `payroll.view`, creation requires `payroll.create`, and state transitions require appropriate stage-specific permissions (`rnr.assemble`, `rnr.area_vet`, `rnr.hq_vet`, `rnr.award.publish`).
- Line updates are strictly validated via `UpdateRnrPayrollLineSchema.safeParse()`.
- **Publication Channels**: Unlike M4 (which requires Gazette, 2 newspapers, and beat of drum per Section 19/23), M7 award publication is simplified and strictly limited to **Website notice (signed URL)** + **Village notice pasting (geotagged photos)**. Gazette and newspaper citations do not apply to M7.
- Statutory identities (`published_by`) are asserted **server-side from the authenticated session** — the request body cannot override the actor identity.

---

## 5. Key Files

- Interface: `src/modules/rnr-payrolls/interfaces/IRnrPayrollRepository.ts`
- Persistence: `src/infrastructure/persistence/repositories/PrismaRnrPayrollRepository.ts`
- Schemas: `src/shared/schemas/rnr-payroll.schema.ts`
- Fact Adapter: `src/core/flags/adapters/RnrPayrollFactAdapter.ts`
- Checklist Resolver: `src/modules/rnr-payrolls/services/RnrPayrollChecklistResolver.ts`
- Use Cases: `src/application/use-cases/rnr-payrolls/*`
- UI View: `src/shared/components/coalrr/views/RnrAssetView.tsx`
- Database Migration: `db/migrations/M37_rnr_asset_payroll.sql`
- Tests: `tests/unit/rnr-payrolls/*` and `tests/unit/core/flags/RnrPayrollFactAdapter.test.ts`
