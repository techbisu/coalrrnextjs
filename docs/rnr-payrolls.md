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
   src/application/use-cases/rnr-payrolls/PopulateRnrPayrollLinesUseCase.ts
   src/application/use-cases/rnr-payrolls/AllotColonyPlotUseCase.ts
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

### Contract C7 Census Lock Gate (M6 $\to$ M7 Gate)
In `AddRnrPayrollLineUseCase` and `PopulateRnrPayrollLinesUseCase`, payroll compensation can only be assembled for families whose census record in `paf.paf_family` satisfies:
1. `census_state === 'LOCKED'` (Census locked by surveying officer).
2. `pan_verified === true` (Family head identity verified).
Attempting to assemble payroll lines for a family that is non-existent, unlocked, or lacking PAN verification fails closed with a domain error (`PAF family '<id>' not found or census not locked`).

### 2.1 CIL R&R Policy 2012 / RFCTLARR Schedule II Entitlement Calculation Engine

The statutory entitlement engine (`RnrEntitlementCalculationService` in `src/domain/services/rnr/RnrEntitlementCalculationService.ts`) automates the compilation of non-discretionary R&R benefits per family:

#### 1. Family Classification: Displaced vs. Affected
- **Displaced Family (Homestead Loss)**:
  - Defined under RFCTLARR Act Sec 3(k) and CIL Policy 2012 Para 4.1 as any family whose residential house / homestead dwelling structure on acquired land has been acquired or lost.
  - Classified if:
    - `is_displaced === true` or category is `DISPLACED` / `HOMESTEAD_LOSER`, OR
    - Census records show an active structure asset matching dwelling patterns (`HOMESTEAD`, `RESIDENTIAL`, `PUCCA_HOUSE`, `KUTCHA_HOUSE`, etc.).
  - **Mandatory Entitlements**: Housing package (Plot or Cash-in-Lieu), Shifting Allowance, and Subsistence Allowance.
- **Affected Family (Land Loss Only)**:
  - Family losing agricultural or tenancy land but retaining homestead dwelling.
  - Entitled to land compensation (M4) and employment/annuity (M9) under CIL norms, but **statutorily excluded** from resettlement housing and shifting grants.

#### 2. Housing Entitlements (Displaced Families Only)
Displaced families receive their statutory housing entitlement under one of two options:
- **Resettlement Colony House Plot** (`housing_option = 'PLOT'`):
  - **Rural Area**: Free developed house plot of **100 m²** (RFCTLARR Schedule II Para 1(a); CIL R&R Policy 2012).
  - **Urban Area**: Free developed house plot of **50 m²** (RFCTLARR Schedule II Para 1(b)).
  - Plot allocated from `rnr.colony_plot` with road, drainage, and electricity infrastructure.
- **Cash-in-Lieu of House** (`housing_option = 'CASH_IN_LIEU'`):
  - **Rural Area**: Flat grant of **₹3,00,000** (RFCTLARR Schedule II Para 1; CIL Policy).
  - **Urban Area**: Flat grant of **₹5,00,000** (RFCTLARR Schedule II Para 1; CIL Policy).

#### 3. Statutory Allowances & Grants
- **Transportation / Shifting Allowance** (Displaced Families):
  - Mandatory statutory grant of **₹50,000** per displaced family for shifting household goods, belongings, and cattle (RFCTLARR Schedule II Para 6; CIL Policy).
- **Subsistence Allowance** (Displaced Families):
  - Mandatory grant of **₹36,000** (equivalent to ₹3,000 per month for 12 months from displacement date) per RFCTLARR Schedule II Para 5.
- **Cattle Shed / Artisan Grant** (Displaced Families owning livestock/artisan assets):
  - One-time financial grant of **₹25,000** for construction of cattle shed or working shed for rural artisans (RFCTLARR Schedule II Para 7).
  - Triggered automatically if family census assets contain livestock, dairy, cattle shed, or artisan equipment.
- **Vulnerability Grant** (All Vulnerable PAFs):
  - Additional one-time grant of **₹50,000** for vulnerable families (SC, ST, BPL, female-headed, or family with disabled member) under RFCTLARR Schedule II Para 5(2) and CIL R&R Policy.

#### 4. Resettlement Colony Approval, Amenities Certification & Plot Allotment Docket (`RNR_COLONY` & `RNR_ALLOTMENT`)
- **Colony Approval Workflow (`RNR_COLONY`)**: Colonies are created via `CreateColonyUseCase` in `PENDING_APPROVAL` and progress through `UNIT_SUBMITTED` → `AREA_VETTING` → `HQ_VETTING` → `ACTIVE` (or `REJECTED`) via `AdvanceRnrColonyWorkflowUseCase` (`POST /api/rnr-payrolls/colonies/[colonyCode]/advance`). Reaching `ACTIVE` requires an offline `RNR_CMD_SANCTION` milestone (recorded via `ManualMilestonePanel` under `CHECKABLE_ENTITY_TYPES.RNR_COLONY`) per BR-55.
- **Civic Amenities Certification**: Once `ACTIVE`, `CertifyColonyAmenitiesUseCase` (`POST /api/rnr-payrolls/colonies/[colonyCode]/certify-amenities`) records `rnr.colony.civic_amenities_certified = true` before any allotment docket can advance to `POSSESSION_GIVEN`.
- **Strict 1-Plot-per-Displaced-PAF Invariant (BR-46)**: Each displaced PAF family head (`paf_id`) is entitled to at most one resettlement colony plot across all colonies in the colliery project. Families opting for `CASH_IN_LIEU` / `LUMP_SUM` are excluded from `rnr.resettlement_candidate` and blocked from plot allotment.
- **10-State Docket Workflow (`RNR_ALLOTMENT`)**: `POST /api/rnr-payrolls/colony-allotment` validates colony `ACTIVE` status, `resettlement_candidate` eligibility (`resettlement_option = 'PLOT'`), and creates a `DRAFT` `rnr.plot_allotment` docket + `public.process` (`flowCode: 'RNR_ALLOTMENT'`, `initialState: 'DRAFT'`) without prematurely reserving `rnr.colony_plot`.
- **Guards, Locking & Docket Progression (`rnr.guards.ts` / `AdvanceRnrAllotmentUseCase`)**:
  - `GET /api/rnr-payrolls/colonies/[colonyCode]` returns colony workflow state, `civic_amenities_certified`, 4-status plots (`VACANT | RESERVED | ALLOTTED | HANDED_OVER`), and colony allotment dockets.
  - `GET /api/rnr-payrolls/colony-allotment/[allotmentId]` & `POST /api/rnr-payrolls/colony-allotment/[allotmentId]/advance` read and advance dockets (`AdvanceRnrAllotmentSchema`) across the 10-state flow (`DRAFT` → `PAF_ELIGIBILITY_VERIFIED` → `DISPLACED_STATUS_CONFIRMED` → `COLONY_PLOT_DRAFTED` → `PLOT_SELECTED` → `ALLOTMENT_ORDER_DRAFTED` → `SANCTIONED` → `POSSESSION_GIVEN` → `CLOSED`, plus `RETURN` / `CANCELLED`).
  - `PLOT_SELECTED` acquires `SELECT ... FOR UPDATE` on `rnr.colony_plot`, reserves the plot (`RESERVED`), and marks `resettlement_candidate.status = 'DOCKET_DRAFTED'`; `SANCTIONED` marks `ALLOTTED`; `POSSESSION_GIVEN` requires `civicAmenitiesCertified` and marks `HANDED_OVER`; `CLOSED` requires `deed_reg_no`; `CANCELLED` or returns leaving post-selection states release the plot back to `VACANT` and revert `resettlement_candidate.status = 'ELIGIBLE'`.
- **Two Dedicated UI Screens (Wave 4 / Step 5)**:
  - **Screen 1 (`ResettlementColonyView.tsx` at `/resettlement-colony`)**: Displays the colony approval banner (`PENDING_APPROVAL`..`ACTIVE`), >=20-char workflow advance dialog, offline `ManualMilestonePanel` in `HQ_VETTING`, `"Certify Civic Amenities"` control, allotment lock notice until `ACTIVE`, 4-status plot matrix, PAF pairing modal initiating `DRAFT` dockets, and the Allotment Dockets table with `"Open Docket"` navigation.
  - **Screen 2 (`AllotmentDocketView.tsx` at `/resettlement-colony/dockets/[allotmentId]`)**: Displays PAF/Colony/Plot metadata, 10-state stepper (`StageProgressLine`), React Hook Form + Zod (`mode: 'onTouched'`, `reValidateMode: 'onChange'`) Workflow Action Panel with conditional `plot_no` and `deed_reg_no`/`deed_reg_date` inputs, and full `workflow_action` audit timeline.
- **Acquisition-mode resolution**: entitlements are computed only from the proposal's `acquisition.acq_proposal.acq_mode_id`, resolved through `resolveAcqModeAlias()` (`src/lib/utils/acq-mode.ts`) — never defaulted in application code. Callers that only classify displacement (`isDisplaced`) take `PafFamilyInput` and must not fabricate a mode; a missing or unsupported mode fails closed (`ACQ_MODE_UNRESOLVED` / `WORKFLOW_CODE_UNRESOLVED`).
- **One predicate, two callers**: `assertPayrollAcqModeConsistent()` (`src/lib/utils/acq-mode.ts`) is the single rule that keeps a payroll's own mode evidence in step with its proposal — the proposal's mode wins, and a payroll whose `acq_mode_id`, or whose `is_rfctlarr_mode` flag, contradicts the proposal is rejected. Both `PrismaRnrPayrollRepository.create()` and `PopulateRnrPayrollLinesUseCase` call it; the former returns a `Fail` (`ACQ_MODE_CONFLICT`) without writing a row (propagated unchanged by `CreateRnrPayrollUseCase`), the latter turns it into a `Fail` before materializing lines. A payroll can never compute entitlements under a framework the proposal does not sanction.
- **Proposal mode rides the payroll read**: `RnrPayrollData.proposal_acq_mode_id` is a read-only join of `acquisition.acq_proposal.acq_mode_id` on the payroll's own `proposal_id`, resolved through `findById`. Populate therefore needs no second query and no caller-supplied proposal id; `PopulateRnrPayrollLinesSchema` no longer accepts a `proposal_id`, so a caller cannot point materialization at another proposal's census.
- **Divergence audit (read-only)**: `db/queries/rnr_payroll_proposal_mode_divergence.sql` lists existing payrolls whose `acq_mode_id` or `is_rfctlarr_mode` flag disagrees with their proposal, for manual execution before an award is published. It writes nothing.

#### 5. Payroll Line Materialization & Banker's Rounding
- Materialized into `rnr.payroll_line` via `PopulateRnrPayrollLinesUseCase` (`src/application/use-cases/rnr-payrolls/PopulateRnrPayrollLinesUseCase.ts`).
- Computed using arbitrary-precision `decimal.js` with Banker's Rounding (`HALF_EVEN` / `ROUND_HALF_EVEN`) to exactly 2 decimal places, eliminating cumulative roundoff bias.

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

## 4. API Authorization & RBAC Permissions Matrix

- **Canonical Permissions**:
  - `rnr.view`: Sidebar navigation visibility (`M07: R&R Asset Proposal`) and read access across all R&R endpoints (`GET /api/rnr-payrolls`, `GET /api/rnr-payrolls/[id]`, etc.)
  - `rnr.create`: Drafting new R&R asset proposal batches (`POST /api/rnr-payrolls`)
  - `rnr.assemble`: Assembling entitlement lines, populating statutory lines from locked PAF census (`POST /api/rnr-payrolls/[id]/populate-lines`), allocating colony plots
  - `rnr.area_vet`: Area Office vetting and recommendation (`PATCH /api/rnr-payrolls/[id]` from `UnitSubmitted` to `AreaVetting`)
  - `rnr.hq_vet`: HQ review and concurrence (`PATCH /api/rnr-payrolls/[id]` from `AreaVetting` to `HqVetting`)
  - `rnr.award.publish`: CMD award sanction and statutory award publication (`POST /api/rnr-payrolls/[id]/publish`)
- **Role Alignment**:
  - **Unit Roles** (`Unit Officer`, `Surveyor`, `Land Clerk`, `Colliery Manager`, `Project Agent`): `rnr.view`, `rnr.create`, `rnr.assemble`
  - **Area Roles** (`Area Land Officer`, `Area General Manager`, `Area Land Cell Member`, `Area Officer`, `Area Finance Manager`): `rnr.view`, `rnr.area_vet`
  - **HQ & Apex Roles** (`Land Officer LRE`, `GM LRE`, `GM Planning`, `GM Finance`, `GM Safety`, `Director`, `Super Administrator`): `rnr.view`, `rnr.create`, `rnr.hq_vet`, `rnr.award.publish`
- Line updates are strictly validated via `UpdateRnrPayrollLineSchema.safeParse()`.
- **Publication Channels**: Unlike M4 (which requires Gazette, 2 newspapers, and beat of drum per Section 19/23), M7 award publication is simplified and strictly limited to **Website notice (signed URL)** + **Village notice pasting (geotagged photos)**. Gazette and newspaper citations do not apply to M7.
- Statutory identities (`published_by`) are asserted **server-side from the authenticated session** — the request body cannot override the actor identity.

---

## 5. Key Files

- Interfaces: `src/modules/rnr-payrolls/interfaces/IRnrPayrollRepository.ts`, `src/modules/rnr-payrolls/interfaces/IColonyPlotRepository.ts`
- Persistence: `src/infrastructure/persistence/repositories/PrismaRnrPayrollRepository.ts`, `src/infrastructure/persistence/repositories/PrismaColonyPlotRepository.ts`
- Workflow Plugin & Guards: `src/core/workflow/flows/rnr.flow.ts`, `src/modules/rnr-payrolls/workflow/index.ts`, `src/modules/rnr-payrolls/workflow/rnr.guards.ts`
- Schemas: `src/shared/schemas/rnr-payroll.schema.ts`, `src/shared/schemas/colony.schema.ts`
- Fact Adapter: `src/core/flags/adapters/RnrPayrollFactAdapter.ts`
- Checklist Resolver: `src/modules/rnr-payrolls/services/RnrPayrollChecklistResolver.ts`
- Use Cases: `src/application/use-cases/rnr-payrolls/*` (`PopulateRnrPayrollLinesUseCase.ts`, `CreateColonyUseCase.ts`, `AdvanceRnrColonyWorkflowUseCase.ts`, `CertifyColonyAmenitiesUseCase.ts`, `GetColonyDetailUseCase.ts`, `AllotColonyPlotUseCase.ts`, `GetAllotmentDocketUseCase.ts`, `AdvanceRnrAllotmentUseCase.ts`)
- UI Views: `src/shared/components/coalrr/views/RnrAssetView.tsx`, `src/shared/components/coalrr/views/ResettlementColonyView.tsx`, `src/shared/components/coalrr/colonies/AllotmentDocketView.tsx`, `src/app/(dashboard)/resettlement-colony/dockets/[allotmentId]/page.tsx`
- Database Migrations: `db/migrations/M37_rnr_asset_payroll.sql`, `db/migrations/M108_resettlement_colony_foundation.sql`
- Tests: `tests/unit/rnr-payrolls/*`, `tests/unit/components/colonies/*`, and `tests/unit/core/flags/RnrPayrollFactAdapter.test.ts`
