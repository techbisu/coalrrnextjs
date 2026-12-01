# COALRR Inter-Module Data Availability Contract — Canonical Master Matrix

> **Document Status**: RATIFIED & EMPIRICALLY VERIFIED (Code Truth Baseline)  
> **Authority**: AGENTS.md, BR-1 through BR-35, DEC-1 through DEC-22, `docs/m2-plot-usability-matrix.md`  
> **Last Verified**: 2026-10-14 against live PostgreSQL catalog and Next.js App Router codebase.

---

## 1. Executive Summary & The Cradle-to-Grave Narrative

The COALRR platform orchestrates the complete lifecycle of coal mine land acquisition across Eastern Coalfields Limited (ECL). The architecture operates on an unbroken **cradle-to-grave data availability chain**:

```
M1: Project Baseline Master
  └── [status = 1 / locked_at NOT NULL]
      ▼
M2: Land Acquisition Proposal & Schedule
  └── [overall_status = GazetteS9Published / Sec19Published / DeedExecuted] (Fork fired)
      ├── [acq_status != 'DROPPED' ∧ annexure_state != 'B' ∧ available_area > 0]
      │   ▼
      │   M3: Citizen Claims & Share Register
      │     └── [share_status IN ('CLAIMED','CONFIRMED') ∧ state = 'PaymentEligible']
      │         ▼
      │   M4: Land Compensation Payroll
      │     └── [state = 'AwardPublished' ∧ 21d notice cleared ∧ 0 grievances]
      │         ▼
      │   M5: Physical Possession
      │     └── [status = 'SIGNED_LOCKED' ⟹ poss_status = 'TAKEN']
      │         ▼
      │   M6: PAF Family Census
      │     └── [census_state = 'LOCKED' ∧ pan_verified = true]
      │         ▼
      │   M7: R&R Asset Payroll
      │     └── [state = 'RnRAwardApproved']
      │         ▼
      └───► M8: Disbursement & Form-D Permanent Ledger (Convergence Join)
              └── [check_convergence = TRUE ∧ status = 'EXECUTED' ∧ XOR Burn]
                  ▼
            M9: Nominee Pool
              └── [status = 'THRESHOLD_MET' ∧ pooled_acres >= 2.0000 ∧ poss_status = 'TAKEN']
                  ▼
            M10: Employment Verification & Appointment
              └── [state = 'APPOINTED' ∧ JOB_CONSUMED inside Project Row-Lock]
                  ▼
            Mutation Module (Loop Closure)
              └── [mutation_share -> khatian_share.status = 'MUTATED_TO_ECL']
                  ▼
            Feeds PriorPurchaseResolutionService (P) -> Plot Schedule Annexure Math for next proposal
```

### The Fundamental Contract Invariant (BR-35)
> **"No module reads another module's tables except through its documented data availability contract. Every inter-module boundary is governed by an explicit status contract specifying source table, column, required value, setter, and mode exceptions. A PRD claim with no verifying code behind it is classified as ASPIRATIONAL or DOCS-ONLY, never as active system behavior."**

---

## 2. Master Data Availability Contract Matrix

| # | Handoff | What Downstream Needs | Source Table.Column | Required Value(s) | Set by (Writer / Trigger / Use Case) | Mode Exceptions | Grade + Code Evidence |
|---|---|---|---|---|---|---|---|
| **C1** | **M1 → M2** | Create proposal under project | `master.project.status` (and `locked_at`) | `status = 1` (`locked_at IS NOT NULL`) | `BaselineLockUseCase` (`POST /api/projects/[id]/lock`); emits `PROJECT_BASELINE_LOCKED` | None (all modes require locked project) | **VERIFIED** — `CreateProposalUseCase.ts:61-63`, `Project.ts:434-436`, `BaselineLockUseCase.ts:107-108` |
| **C2** | **M1 → M2** | Proposal submission limit validation | `master.project.totalApprovedArea` (and budget, emp) | Cumulative proposal acres $\le$ `totalApprovedArea` | `BaselineLockUseCase` / `ApproveBoardDeviationUseCase` (EDX `BOARD_DEVIATION`) | Limit breach requires Board approval via `BoardEscalation` | **VERIFIED** — `SubmitProposalUseCase.ts:50-56`, `ProjectLimitService.ts:23-80` |
| **C3** | **M2 → M3** | Proposal past statutory notification fork | `acquisition.acq_proposal.overall_status` (or `manual_milestone`) | CBA: `GazetteS9Published`<br>RFCTLARR: `Sec19Published`<br>DP: `DeedExecuted` | Macro FSM Transition / `ManualMilestoneService.ts:121-134`; emits `ACQUISITION_NOTIFIED` | CBA: S.9 Gazette.<br>RFCTLARR: S.19 Notice.<br>DP: Registered Deed.<br>Govt: Transfer Order. | **VERIFIED** — `ManualMilestoneService.ts:122-133`, `processDomainEvent.job.ts:34-75` |
| **C4** | **M2 → M3** | Schedule plots eligible for share register population | `acquisition.plot_schedule.acq_status`, `annexure_state`, `available_area` | `acq_status NOT IN ('DROPPED')` $\wedge$ `annexure_state != 'B'` $\wedge$ `available_area > 0` | Plot Schedule creation / `PrismaAcqProposalRepository.savePlots` / SOP Attestation | Register-first (CBA/RF): RoR pre-population.<br>Claim-first (DP/Govt): born `CLAIMED` on submit. | **VERIFIED** — `src/app/api/claims/share-register/route.ts:258-266`, `plot-usability-gate-matrix.md:37`, BR-31 |
| **C5** | **M3 → M3/M4** | Share register locked before claim window / award | `claims.share_register.register_locked_ts` | `register_locked_ts IS NOT NULL` (register-first modes) | Surveyor / Land Officer via `POST /api/claims/share-register?action=lock` | Register-first modes mandate locked register. DP/Govt materialize directly on claim submission. | **VERIFIED** — `src/app/api/claims/share-register/route.ts:430-456` |
| **C6** | **M2 → M4** | Plot schedule capacity & statutory escalation anchors | `acquisition.plot_schedule.annexure_state`, `acq_status`, `available_area`, joined with `acq_proposal` dates | `annexure_state != 'B'` $\wedge$ `acq_status != 'DROPPED'` $\wedge$ `own_share_acres <= available_area`; Escalation dates NOT NULL | Plot Schedule generated columns + `acq_proposal.gazette_s9_dt` / `s19_notified_dt` | CBA: 30% solatium, 12% p.a. from S.9.<br>RFCTLARR: 100% solatium, 12% p.a. from S.19.<br>DP: 0% solatium/escalation. | **VERIFIED** — `AddPayrollLineUseCase.ts:46-72` (`PAY-ALREADY-PURCHASED`, `PAY-EXCEEDS-AVAILABLE-AREA`), `M42_compensation_payroll_m4_remediation.sql:180-192` |
| **C7** | **M3 → M4** | Share register status eligible for payroll award | `claims.share_register.share_status` and `claims.form_i_claim_plot.opted_monetary_in_lieu` | CBA/RFCTLARR: `share_status IN ('UNCLAIMED', 'CLAIMED', 'CONFIRMED')`<br>DP: `share_status = 'CLAIMED'` | Share Register population / `SubmitClaimUseCase.ts:333-360` | CBA/RFCTLARR allow awarding unclaimed shares into court escrow; DP requires verified seller claim. | **VERIFIED** — `AddPayrollLineUseCase.ts:35-43` (`PAY-ALREADY-AWARDED`), `PrismaPayrollsRepository.ts:302-343`, `M42_compensation_payroll_m4_remediation.sql:194-230` |
| **C8** | **M4 → M5** | Compensation award published + window clear for possession dispatch | `payroll.compensation.state`, `claims.notification_publication.is_window_clear`, `claims.grievance.capa_status` | CBA/RF: `state = 'AwardPublished'` $\wedge$ `is_window_clear = TRUE` $\wedge$ `active_grievances = 0`<br>DP: `deed_reg_dt IS NOT NULL` $\wedge$ `order.status IN ('EXECUTED','RECONCILED','PAID')` | `PublishAwardUseCase` (M4), 21-day sweep (`compensationWindowSweep.job.ts`), Grievance resolution | Statutory modes require published award + window + 0 grievances. DP requires deed + payment. Forest requires Stage-II FCA clearance. | **VERIFIED** — `PrismaPossessionRepository.ts:108-141`, `M45_possession_immutability_and_gate_remediation.sql:218-375`, `DispatchPossessionUseCase.ts:22-45` |
| **C9** | **M5 → M2/M8/M9/M10** | Physical possession handover locked (The Master Unlock) | `possession.record.status` $\implies$ `acquisition.plot_schedule.poss_status` | `possession.record.status = 'SIGNED_LOCKED'` $\implies$ `plot_schedule.poss_status = 'TAKEN'` | PostgreSQL Trigger `possession.on_possession_locked()` (**SOLE LEGITIMATE WRITER**) | Direct Purchase requires Colliery Manager + Seller receipt (no Collector). Annexure B plots carry `'N/A'`. | **VERIFIED** — `M45_possession_immutability_and_gate_remediation.sql:57-93`, `docs/m2-plot-usability-matrix.md:61-73`, BR-31, `plot-usability-gate-matrix.test.ts` |
| **C10** | **M6 → M7** | PAF census locked & verified for R&R payroll | `paf.paf_family.census_state` and `pan_verified` | `census_state = 'LOCKED'` $\wedge$ `pan_verified = TRUE` $\wedge$ `superseded_by IS NULL` | `LockPafCensusUseCase` (`POST /api/paf/family/[id]/lock`); emits `PafCensusLockedEvent` | All families displaced require locked census. Unlocked or flagged assets block lock. | **VERIFIED** — `LockPafCensusUseCase.ts:53-73`, `PrismaRnrPayrollRepository.ts:234-245`, `M37_rnr_asset_payroll.sql:648-650` |
| **C11** | **M4+M5+M7 → M8** | Per-payee convergence join for payment release | `disbursement.check_convergence(order_id)` | `can_proceed = TRUE`<br>Land: AwardPublished $\wedge$ Claim PaymentEligible $\wedge$ Possession SIGNED_LOCKED (or DP deed registered)<br>R&R: RnRAwardApproved $\wedge$ Census LOCKED | Finance Manager Approval (`ApproveDisbursementOrderUseCase`) + `check_convergence` stored procedure | Per-payee isolation (BR-5): Land-only lines bypass R&R disputes. Disputed claims transform to Tribunal deposits (`payee_type = 'TRIBUNAL'`). | **VERIFIED** — `ExecuteDisbursementPaymentUseCase.ts:58-70`, `PrismaDisbursementRepository.ts:337-355`, `M44_disbursement_p0_remediation.sql:43-285` |
| **C12** | **M8 → M9** | Payment execution, Form-D ledger sealing, and XOR burn | `disbursement.order.status`, `disbursement.form_d_ledger.idempotency_key`, `entitlement_ledger.delta_type` | `status IN ('EXECUTED', 'RECONCILED')` $\wedge$ UNIQUE Form-D ledger row.<br>If `monetary_in_lieu = true`: `entitlement_ledger` += `AREA_EXHAUSTED_MONETARY` $\wedge$ `share_status = 'EXHAUSTED_MONETARY'`.<br>If eligible: `share_status IN ('CONFIRMED','PAID')` $\wedge$ `poss_status = 'TAKEN'`. | `ExecuteDisbursementPaymentUseCase.ts:73-106` / `disbursement.exhaust_for_monetary` / `append_ledger_entry` | XOR Invariant (BR-2): accepting cash burns employment eligibility for that share. Tenancy / Patta land only; Govt/Forest yield 0 jobs. | **VERIFIED** — `ExecuteDisbursementPaymentUseCase.ts:91-106`, `CheckNominationEligibilityUseCase.ts:60-105`, `M38_disbursement_permanent_ledger.sql:651-719`, BR-2, BR-31 |
| **C13** | **M9 → M10** | Nominee pool threshold & application gates for appointment | `employment.nominee_pool.status`, `pooled_acreage`, `application.state` | `status = 'THRESHOLD_MET'` $\wedge$ `pooled_acreage >= 2.0000` $\wedge$ all contributions `ACTIVE` $\wedge$ `state = 'WEBSITE_PUBLICATION'` $\wedge$ zero `JOB_CONSUMED` on PAN $\wedge$ Quota available $\wedge$ Patta `poss_status = 'TAKEN'` | `CheckNominationEligibilityUseCase`, trigger `trg_pool_progress`, and `CheckApplicationGatesUseCase` | All 8 gates re-verified inside row lock `SELECT ... FOR UPDATE` on `master.project` (`employment.appoint_nominee`). Female candidates require Form-XXIII counselling (BR-11). | **VERIFIED** — `CheckApplicationGatesUseCase.ts:51-215`, `employment.appoint_nominee` stored procedure (`M73_fix_gate8_patta_possession_join.sql`), `nominee-pool.test.ts`, BR-1, BR-7, BR-10, BR-11, BR-31 |
| **C14** | **M10 + Mutation → M2** | Appointment & Mutation Loop Closure to Prior Purchase | `master.mutation.status`, `master.khatian_share.status` $\implies$ `plot_schedule.previously_purchased_area` ($P$) | `mutation.status IN ('APPLIED', 'PROCESSED')` $\wedge$ `khatian_share.status = 'MUTATED_TO_ECL'` + active ECL owner $\implies$ feeds $P$ via `PriorPurchaseResolutionService` | `employment.appoint_nominee`, Mutation recording, `PriorPurchaseResolutionService.resolvePurchasedAcres` | Feeds next proposal's Annexure math: $P$ increases, `available_area = (T - P)` STORED, `annexure_state = 'B'` if $P \ge T$. | **PARTIAL (DESIGNED LOOP)** — `PriorPurchaseResolutionService.ts:86-114` (Precedence 1 verified in code), schema tables exist; vertical UI workflow is P0 roadmap. |
| **C15** | **M3 → M6** | Form-I Claim to PAF Family Claimant Promotion | `claims.form_i_claim.state` $\implies$ `paf.paf_family.source` | `state = 'PaymentEligible'` | `onClaimPaymentEligibleReaction.ts` / `OnClaimPaymentEligibleHandler` / `PromoteVerifiedClaimantUseCase` | Verified Form-I claimants auto-promoted into PAF Census with `source = 'FORM_I_VERIFIED'`. Idempotent on PAN. | **VERIFIED** — `onClaimPaymentEligible.reaction.ts:23-75`, `OnClaimPaymentEligibleHandler.ts:14-36`, `PromoteVerifiedClaimantUseCase.ts` |

---

## 3. Terminal State Publication Points Registry

Every module establishes a verified publication or finalization state upon reaching statutory maturity. Once reached, downstream systems and public portals may treat the module's datasets as auditable and final:

| Module | Machine Code | Terminal / Publication State | Primary Table.Column | Set by (Writer / Use Case) | Downstream Rights Unlocked |
|---|---|---|---|---|---|
| **M1: Project Master** | `PROJECT` | `Locked` (`status = 1`) | `master.project.status` (and `locked_at`) | `BaselineLockUseCase` | Allows M2 proposals to be initiated under the project; sets land/budget/quota ceilings. |
| **M2: CBA Land Acq** | `LAND_SCHEDULE_CBA` | `Published` (Statutory: `GazetteS9Published`) | `acquisition.acq_proposal.overall_status` | `ManualMilestoneService` (`SECTION_9_NOTIFICATION`) | Emits `ACQUISITION_NOTIFIED`: opens M3 claims intake window and M6 PAF census. |
| **M2: DP Land Acq** | `LAND_SCHEDULE_DP` | `Published` (Statutory: `DeedExecuted`) | `acquisition.acq_proposal.overall_status` | `ManualMilestoneService` (`DP_DEED_EXECUTED`) | Emits `ACQUISITION_NOTIFIED`: allows seller claim materialization and negotiation finalization. |
| **M2: RFCTLARR Acq** | `LAND_SCHEDULE_RFCTLARR` | `Published` (Statutory: `Sec19Published`) | `acquisition.acq_proposal.overall_status` | `ManualMilestoneService` (`SECTION_19_NOTIFICATION`) | Emits `ACQUISITION_NOTIFIED`: opens M3 claims intake window and M6 PAF census. |
| **M3: Citizen Claims** | `CLAIM` | `PaymentEligible` | `claims.form_i_claim.state` | Title cleared + 21d notice expired + 0 objections | Unlocks compensation payroll inclusion for citizen; establishes payment convergence claim eligibility. |
| **M4: Land Payroll** | `COMPENSATION_PAYROLL` | `AwardPublished` | `payroll.compensation.state` | `PublishAwardUseCase` (`POST /api/payrolls/[id]/publish`) | Formally publishes statutory award schedules (Form-XI); unlocks M5 physical possession dispatch. |
| **M5: Possession** | `POSSESSION` | `SIGNED_LOCKED` | `possession.record.status` | `LockPossessionUseCase` (Dual sign: Manager + Collector) | Fires DB trigger writing `plot_schedule.poss_status = 'TAKEN'`; unlocks M8 payment release and M9 nominee pooling. |
| **M6: PAF Census** | `PAF_CENSUS` | `PAF_LOCKED` | `paf.paf_family.census_state` | `LockPafCensusUseCase` (`POST /api/paf/family/[id]/lock`) | Finalizes PAF Full Card; unlocks M7 R&R payroll builder for asset compensation and vulnerability packages. |
| **M7: R&R Payroll** | `RNR_PAYROLL` | `RnRAwardApproved` | `rnr.payroll.state` | `PublishRnrAwardUseCase` (`POST /api/rnr-payrolls/[id]/publish`) | Formally approves R&R asset packages and shifting allowances; satisfies R&R convergence gate in M8. |
| **M8: Disbursement** | `DISBURSEMENT` | `EXECUTED` / `RECONCILED` | `disbursement.order.status` | `ExecuteDisbursementPaymentUseCase` / Bank scroll recon | Appends immutable Form-D ledger row; fires XOR burn; updates `share_status` to `'PAID'` or `'EXHAUSTED_MONETARY'`. |
| **M9: Nominee Pool** | `NOMINEE_POOL` | `THRESHOLD_MET` $\to$ `CONSUMED` | `employment.nominee_pool.status` | `CheckNominationEligibilityUseCase` / Trigger `trg_pool_progress` | Active pooled acreage $\ge 2.0000$ acres; unlocks candidate submission for M10 Colliery Employment verification. |
| **M10: Employment** | `EMPLOYMENT_APP` | `APPOINTED` | `employment.application.state` | `employment.appoint_nominee` (under Project Row-Lock) | Mints permanent `JOB/<proj_cd>/<seq>`; appends `JOB_CONSUMED` to `entitlement_ledger`; closes quota position. |

---

## 4. Mode-Exception Complete Reference

| Acquisition Mode | Statutory Basis | Initial M2 Machine | Fork Event Trigger | Share Register Intake Sequence | Solatium & Escalation | Possession Unlock Gate | Payment Convergence Gate |
|---|---|---|---|---|---|---|---|
| **Mode 1: CBA Act 1957** | Central Act | `LAND_SCHEDULE_CBA` | MoC Section 9 Gazette Publication (`GazetteS9Published`) | **Register-First**: Surveyor populates RoR shares born `UNCLAIMED`; locked before claims open. | 30% Solatium (Land+Assets); 12% p.a. escalation from `gazette_s9_dt`. | `AwardPublished` + 21d notice expired + 0 open grievances. | AwardPublished $\wedge$ Claim PaymentEligible $\wedge$ Possession `SIGNED_LOCKED`. |
| **Mode 2: RFCTLARR 2013** | State/Central Act | `LAND_SCHEDULE_RFCTLARR` | State Section 19 Declaration (`Sec19Published`) | **Register-First**: Surveyor populates RoR shares born `UNCLAIMED`; locked before claims open. | 100% Solatium (Land+Assets); 12% p.a. escalation from `s19_notified_dt`. | `AwardPublished` + 21d notice expired + 0 open grievances. | AwardPublished $\wedge$ Claim PaymentEligible $\wedge$ Possession `SIGNED_LOCKED`. |
| **Mode 3: Govt Transfer** | Administrative | `LAND_SCHEDULE_DP` | Inter-departmental Sanction / Transfer Order | **Claim-First**: Departmental share register rows materialize directly; auto-claimed. | 0% Solatium; 0% Escalation (transfer value / demand). | Conveyance deed executed (`deed_reg_dt IS NOT NULL`). | Conveyance executed $\wedge$ Govt Department payment verified. |
| **Mode 4: Govt Lease** | Administrative | `LAND_SCHEDULE_DP` | State Cabinet Lease Execution | **Claim-First**: Departmental share register rows materialize directly; auto-claimed. | 0% Solatium; 0% Escalation (lease premium). | Conveyance deed executed (`deed_reg_dt IS NOT NULL`). | Lease executed $\wedge$ Treasury deposit verified. |
| **Mode 5: Forest Diversion** | FCA 1980 | `LAND_SCHEDULE_DP` | MoEFCC Stage-II Clearance (`FCA_STAGE_II`) | **Claim-First**: Forest Department share register rows materialize directly; auto-claimed. | 0% Solatium; 0% Escalation (Net Present Value NPV + CA). | Conveyance deed executed $\wedge$ Stage-II Forest Clearance approved in EDX. | Dual payees: CAMPA + State Forest Dept payments verified. |
| **Mode 6: Direct Purchase** | Private Consensual | `LAND_SCHEDULE_DP` | Registered Sale Deed Execution (`DeedExecuted`) | **Claim-First**: No bulk pre-population; share register rows born `CLAIMED` upon claim submission. | 0% Solatium; 0% Escalation (Negotiated lump-sum rate $\times$ acres). | Deed executed + Disbursement order recorded as `EXECUTED`/`RECONCILED`/`PAID`. | Deed registered (`deed_reg_no IS NOT NULL`) — possession pre-condition bypassed. |

---

## 5. Detailed Contract Handoff Walkthrough (C1 through C14)

### C1 & C2: Project Master (M1) → Proposal Lifecycle (M2)
- **The Contract**: No proposal can be created unless `master.project.status = 1` (`locked_at IS NOT NULL`). Furthermore, proposal submission enforces cumulative acreage checks against `master.project.totalApprovedArea`.
- **Enforcement Depth**:
  - `CreateProposalUseCase.ts:61-63`: Server-side check `if (!project.isLocked()) { return Fail('Project must be locked') }`.
  - `SubmitProposalUseCase.ts:50-56`: Calls `ProjectLimitService.checkProposalLimits(project, proposal)`. If cumulative acres breach `totalApprovedArea`, the proposal transitions to `BoardEscalation` requiring board sanction via EDX (`BOARD_DEVIATION`).
- **Why this status**: Prevents unauthorized project proposals from being drafted without approved project feasibility reports (PFR), verified budgets, and sanctioned quotas.

### C3, C4 & C5: Acquisition Proposal (M2) → Citizen Claims (M3)
- **The Contract**: Citizen claim intake and share register population require:
  1. Proposal must reach its statutory notification state: CBA `GazetteS9Published`, RFCTLARR `Sec19Published`, DP `DeedExecuted` (publishing `ACQUISITION_NOTIFIED`).
  2. Plots must satisfy Gate 1 (`acq_status != 'DROPPED'`), Gate 4 capacity (`available_area > 0`), and Annexure exclusion (`annexure_state != 'B'`).
  3. In register-first modes (CBA/RFCTLARR), `POST /api/claims/share-register?action=lock` sets `register_locked_ts` before citizen portals open. In claim-first modes (DP/Govt), share register entries are born `CLAIMED` via `SubmitClaimUseCase`.
- **Enforcement Depth**:
  - `ManualMilestoneService.ts:121-134`: Dispatches `ACQUISITION_NOTIFIED` when milestone is recorded.
  - `processDomainEvent.job.ts:34-75`: Automatically creates `claims.notification_publication` record with `publication_type = 'CLAIM_INTAKE'` and 21-day statutory objection window.
  - `src/app/api/claims/share-register/route.ts:258-266`: Filters out `DROPPED` plots and Annexure B plots on population.
  - `SubmitClaimUseCase.ts:333-360`: Updates existing unclaimed shares or materializes new claimed shares.
- **Why this status**: Prevents citizen claim filings on un-notified proposals, and completely walls off prior ECL acquisitions ($P \ge T$) from entering the claim or compensation stream.

### C6 & C7: Proposal & Claims (M2/M3) → Compensation Payroll (M4)
- **The Contract**: A plot schedule can be awarded compensation iff:
  1. Plot is active (`acq_status != 'DROPPED'`) and not fully purchased (`annexure_state != 'B'` and $P < T$).
  2. Partial plot capacity is respected: compensated `own_share_acres <= available_area`.
  3. Single-award per share: `payroll.check_double_award(share_reg_id)` must return `is_duplicated = FALSE`.
  4. The claim is adjudicated: `claims.form_i_claim.match_status != 'UNVERIFIED'`. An UNVERIFIED claim (claimant absent from the ROR-derived share register) is adjudication-pending and is refused even if its workflow state says `PaymentEligible`.
- **Enforcement Depth**:
  - `AddPayrollLineUseCase.ts`: refuses `match_status = 'UNVERIFIED'` claims with `claims.adjudication_required` before the `PaymentEligible` check; only `AdjudicateUnverifiedClaimUseCase` can flip `match_status` to `MATCH`.
  - `AddPayrollLineUseCase.ts:40-43`: Anti-double-award check `PAY-ALREADY-AWARDED`.
  - `AddPayrollLineUseCase.ts:52-60`: `PAY-ALREADY-PURCHASED` gate.
  - `AddPayrollLineUseCase.ts:63-71`: `PAY-EXCEEDS-AVAILABLE-AREA` gate.
  - `M42_compensation_payroll_m4_remediation.sql:160-230`: `payroll.get_eligible_shares` integrates `claims.share_register`, `master.khatian`, and `master.land_owner`, selecting statutory escalation dates (`gazette_s9_dt` or `s19_notified_dt`).
- **Why this status**: Protects public funds against double compensation awards and prevents paying for land already owned or partially acquired by ECL.

### C8 & C9: Compensation Award (M4) → Physical Possession (M5) → Master Unlock
- **The Contract**: Physical possession dispatch requires statutory unlock clearance (`possession.check_unlock_gate`). Once field demarcations are verified, dual Form-IV signatures transition `possession.record.status = 'SIGNED_LOCKED'`, which fires trigger `possession.on_possession_locked()` writing `plot_schedule.poss_status = 'TAKEN'`.
- **Enforcement Depth**:
  - `DispatchPossessionUseCase.ts:22-45`: Evaluates `checkUnlockGate`. Asserts `plot.poss_status === 'PENDING'` and `plot.acq_status !== 'DROPPED'`.
  - `M45_possession_immutability_and_gate_remediation.sql:218-375`: `possession.check_unlock_gate` asserts:
    - CBA/RF: `payroll.compensation.state = 'AwardPublished'` $\wedge$ `notification_publication.is_window_clear = TRUE` $\wedge$ `active_grievances = 0`.
    - DP: `deed_reg_dt IS NOT NULL` $\wedge$ `disbursement.order.status IN ('EXECUTED', 'RECONCILED', 'PAID')`.
  - `M45_possession_immutability_and_gate_remediation.sql:57-93`: Trigger `possession.on_possession_locked()` is the **SOLE LEGITIMATE WRITER** writing `poss_status = 'TAKEN'`.
- **Why this status**: Handing and taking over land without an award or while objections remain active is unlawful under statutory acquisition acts. Conversely, in consensual DP, payment must precede handover. `poss_status = 'TAKEN'` is the load-bearing gate for downstream money release and jobs.

### C10 & C11: Census (M6) + Payroll (M4/M7) + Possession (M5) → Disbursement Convergence (M8)
- **The Contract**: Payment execution on `disbursement.order` requires:
  1. Four-Eyes finance approval: `order.status = 'FINANCE_APPROVED'`.
  2. Procedural convergence: `disbursement.check_convergence(order_id)` must return `can_proceed = TRUE`.
  3. Land line convergence: `AwardPublished` $\wedge$ Claim `PaymentEligible` with `match_status != 'UNVERIFIED'` $\wedge$ Possession `SIGNED_LOCKED` (or DP `deed_reg_no IS NOT NULL`). `ConvergenceService` fails Pillar 2 for any UNVERIFIED claim regardless of state.
  4. R&R line convergence: `RnRAwardApproved` $\wedge$ Census `LOCKED` with `pan_verified = TRUE`.
  5. Per-payee isolation (BR-5): Landowners are evaluated independently by filtering schedule IDs; disputed claims route to Court Tribunals without halting unencumbered lines.
- **Enforcement Depth**:
  - `ExecuteDisbursementPaymentUseCase.ts:58-70`: Validates `FINANCE_APPROVED` state and executes inside `ITransactionManager.runInTransaction`.
  - `M44_disbursement_p0_remediation.sql:43-285`: Evaluates per-line convergence with JSONB containment (`pr.schedule_ids @> v_plot_sched_ids`).
- **Why this status**: Guarantees that public disbursements cannot occur without prior multi-tier statutory verification, physical possession handover, and clear title.

### C12: Disbursement (M8) → Nominee Pool Contribution & XOR Burn (M9)
- **The Contract**: Execution of a disbursement order creates an immutable Form-D ledger row (`disbursement.form_d_ledger`) with a cryptographic SHA-256 hash chain and `UNIQUE(idempotency_key)`.
  - **XOR Burn (BR-2)**: If `monetary_in_lieu = true`, `disbursement.exhaust_for_monetary` appends `AREA_EXHAUSTED_MONETARY` to `disbursement.entitlement_ledger` and updates `claims.share_register.share_status = 'EXHAUSTED_MONETARY'`, permanently terminating job rights for that share.
  - **Nomination Eligibility**: If `monetary_in_lieu = false`, `share_status` transitions to `'PAID'` (or `'CONFIRMED'`), retaining employment rights. Contribution use cases verify `share_status IN ('CONFIRMED', 'PAID')`, no exhaustion entries, and `plot_schedule.poss_status = 'TAKEN'`.
- **Enforcement Depth**:
  - `ExecuteDisbursementPaymentUseCase.ts:91-106`: Encloses payment, ledger write, and XOR burn loop in a single atomic transaction.
  - `CheckNominationEligibilityUseCase.ts:60-105`: Checks ledger, share confirmation, and plot possession status.
  - `SubmitFormAUseCase.ts:24-34` and `InternalNominateUseCase.ts:18-28`: Wire eligibility execution into all contribution paths.
- **Why this status**: Prevents double-benefits (money AND job) on the same land share, and ensures small land losers cannot contribute unpossessed land into an employment pool.

### C13: Nominee Pool (M9) → Permanent Employment Appointment (M10)
- **The Contract**: An employment application can only transition to `APPOINTED` when all 8 fail-closed gates pass inside an exclusive `SELECT ... FOR UPDATE` row lock on `master.project`:
  1. `nominee_pool.status = 'THRESHOLD_MET'` and `pooled_acreage >= 2.0000` (maintained by `trg_pool_progress`).
  2. All contributions `status = 'ACTIVE'` (zero `REVOKED`).
  3. `application.state = 'WEBSITE_PUBLICATION'` with 21-day notice cleared.
  4. Nominee PAN has zero prior `JOB_CONSUMED` records (BR-1: One Job per PAN lifetime limit).
  5. Project employment quota has remaining capacity: `totalEmpSanctioned - COUNT(JOB_CONSUMED) > 0`.
  6. Female candidates have verified Form-XXIII GM counselling (BR-11).
  7. Patta land plots have `poss_status = 'TAKEN'` verified via canonical FK join `ps.schedule_id = sr.schedule_id` (BR-31).
- **Enforcement Depth**:
  - `CheckApplicationGatesUseCase.ts:51-215`: Evaluates all 8 gates with loud failure reporting.
  - `employment.appoint_nominee` stored procedure (`M73_fix_gate8_patta_possession_join.sql`): Executes under row lock, mints sequential `JOB/<proj_cd>/<seq>`, appends `JOB_CONSUMED` and `AREA_CONSUMED` to `entitlement_ledger`, marks pool and contributions `CONSUMED`, and advances application to `APPOINTED`.
- **Why this status**: Prevents employment fraud, quota overruns, and multi-colliery appointment double-dipping across Coal India subsidiaries.

### C14: Appointment & Mutation → Loop Closure to Next Proposal (M10 + Mutation → M2)
- **The Contract**: Once employment is appointed and land is mutated:
  1. `master.mutation` and `master.mutation_share` record the transfer of rights to ECL.
  2. `master.khatian_share.status` transitions to `'MUTATED_TO_ECL'`, and an active ECL owner khatian share is created.
  3. When a new proposal is initiated covering that mouza, `PriorPurchaseResolutionService.resolvePurchasedAcres()` identifies ECL's active shares and pending mutations (Precedence 1), automatically returning $P$.
  4. PostgreSQL stored generated columns calculate `available_area = (total_ror_area - P)` and classify the plot as Annexure B ($P \ge T$) or Annexure C ($0 < P < T$), preventing double acquisition.
- **Enforcement Depth**:
  - `PriorPurchaseResolutionService.ts:86-114`: Precedence 1 resolution algorithm actively queries `khatian_share` and `mutation_share`.
  - Database stored generated columns on `acquisition.plot_schedule` (`available_area` and `annexure_state`).
### C15: Form-I Claim to PAF Family Claimant Promotion (M3 → M6)
- **The Contract**: When a citizen's Form-I land compensation claim reaches statutory maturity and title verification:
  1. `claims.form_i_claim.state` transitions to `'PaymentEligible'` **and** the claim is not adjudication-pending (`match_status != 'UNVERIFIED'`; UNVERIFIED claims only reach this point after officer adjudication flips them to `MATCH`).
  2. Domain event `CLAIM_PAYMENT_ELIGIBLE` triggers background reaction `onClaimPaymentEligible.reaction.ts`.
  3. `OnClaimPaymentEligibleHandler` invokes `PromoteVerifiedClaimantUseCase` with `idempotent = true`.
  4. Claimant's verified PAN, name, and address materialize or update a record in `paf.paf_family` with `source = 'FORM_I_VERIFIED'`.
  5. The family remains in `census_state = 'DRAFT'` until R&R surveyor field verification and `LockPafCensusUseCase` executes prior to R&R award compilation ($M7$).
- **Enforcement Depth**:
  - `src/core/jobs/handlers/onClaimPaymentEligible.reaction.ts:23-75`: Extracts claim, owner, and proposal context from domain event payload.
  - `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts`: refuses UNVERIFIED claims without an `adjudication` payload (`claims.adjudication_required`), so promotion can only follow adjudication.
  - `src/application/use-cases/payrolls/AddPayrollLineUseCase.ts` & `src/modules/disbursement/services/ConvergenceService.ts`: the payroll and convergence lockouts that keep an UNVERIFIED claim unpayable.
  - `src/modules/paf/handlers/OnClaimPaymentEligibleHandler.ts:14-36`: Idempotently handles duplicate PANs in proposal.
  - `src/application/use-cases/paf/PromoteVerifiedClaimantUseCase.ts`: Materializes PAF family entity.
- **Why this status**: Guarantees that every verified land loser who files a Form-I claim is automatically registered in the PAF census, eliminating manual re-entry errors and ensuring that displaced landowners are never omitted from statutory R&R entitlements.

---

## 6. Appendix: PRD vs. Code Truth Delta Register

| # | Feature / Boundary | Old PRD Claim | Live Code Truth | Disposition |
|---|---|---|---|---|
| **D1** | M1 → M2 Proposal Creation Lock Gate | PRD §5.3 / earlier audit stated proposal creation relied only on UI `lockedOnly` filter. | `CreateProposalUseCase.ts:61-63` strictly validates `project.isLocked()` server-side on every request, rejecting with `Fail('Project must be locked')`. | **RESOLVED**: Code truth affirmed; PRD updated to reflect verified server-side enforcement. |
| **D2** | Plot Usability Gate 1 ('CANCELLED' Status) | PRD and draft matrix claimed `acq_status NOT IN ('DROPPED', 'CANCELLED')`. | PostgreSQL constraint `chk_acq_status` on `acquisition.plot_schedule` permits only `('PROPOSED', 'VERIFIED', 'APPROVED', 'NOTIFIED', 'CLOSED', 'DROPPED')`. `'CANCELLED'` was dead vocabulary. | **CORRECTED**: Dead check removed from specs and matrix; canonical check pinned as `acq_status NOT IN ('DROPPED')`. |
| **D3** | Direct Purchase Possession Sequence | PRD §1.3 and §9.1 stated possession was strictly required before payment across all modes. | In Direct Purchase (Mode 6), possession follows payment. `disbursement.check_convergence` checks `deed_reg_no IS NOT NULL` instead of possession `SIGNED_LOCKED` (BR-4, M44). | **CORRECTED**: PRD §1.3, §9.2, and §12.2 updated with explicit Direct Purchase mode branching. |
| **D4** | R&R Payroll PAF Census Lock Gate | Earlier audit flagged that M7 R&R payroll builder query omitted `census_state = 'LOCKED'` check. | `M37_rnr_asset_payroll.sql:648` and `PrismaRnrPayrollRepository.ts:237-238` strictly enforce `census_state = 'LOCKED'` and `pan_verified = TRUE`. | **RESOLVED**: Audit confirmed closed; code matches statutory requirement. |
| **D5** | M10 Gate 8 Patta Possession Join Key | Code previously joined `ps.plot_no = sr.plot_no` and swallowed SQL error with vacuous pass. | Remediated in M73 and `CheckApplicationGatesUseCase.ts:192-212` to canonical FK join `ps.schedule_id = sr.schedule_id` with fail-loud error reporting (BR-21, BR-31). | **FIXED & RATIFIED**: Migration M73 applied; pinned in regression tests. |
| **D6** | Database Catalog Topology Counts | PRD §1.3, §4.2, and §17.3 cited 133 base tables, 8 views, 95 foreign keys. | Current live database catalog comprises **131 base tables** (post-M68 dropping `paf_id_sequence`), **8 views**, and **100 foreign keys** (post-M62/M63 FK identity remediation). | **SYNCHRONIZED**: PRD numbers updated to match live schema snapshot (`.agent-memory/schema-map.md`). |
| **D7** | Workflow State Machine Registry | PRD §6.2 cataloged 9 workflow machines including legacy `CLAIM` (8 states). | Canonical TypeScript registry `src/core/workflow/config/workflow-states.config.ts` (DEC-21) standardizes on 8 active workflow machines (59 proposal states + 42 operational states = 101 total states). | **HARMONIZED**: PRD state counts and machine inventory aligned with DEC-21 SSoT. |

---

## 7. Open Questions & Roadmap Invariants

1. **Mutation Module Vertical Workflow (P0 Roadmap)**:
   - *Status*: Database tables (`master.mutation`, `master.mutation_share`) exist in the schema, and `PriorPurchaseResolutionService` contains active queries checking Precedence 1. However, the dedicated Next.js App Router presentation screens and state machine for recording Land Revenue mutation orders are marked as vertical P0 roadmap items.
   - *Contract Grade*: Recorded honestly as `PARTIAL (DESIGNED LOOP)` in Row C14.
2. **Offline Mobile Synchronization Endpoint (DEC-19)**:
   - *Status*: Web-first field demarcation is fully operational (`RecordWebFieldInspectionUseCase`, KML/GeoJSON boundary upload). Database tables `possession.mobile_device` and `possession.sync_outbox` remain preserved with Ed25519 payload verification for future native Android field apps.
   - *Contract Grade*: Web capture is `VERIFIED`; offline mobile sync is `ASPIRATIONAL (FORWARD-COMPATIBLE)`.
3. **State Revenue Multi-Tenancy (Jharkhand vs. West Bengal Layer)**:
   - *Status*: Geography master tables support West Bengal and Jharkhand districts (`master.district`, `master.area`). Custom state-specific revenue forms and departmental officer mapping are declared roadmap items (§5.3 / §22).
