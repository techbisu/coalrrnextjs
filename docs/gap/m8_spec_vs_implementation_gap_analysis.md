# M8 "Application Plan & Dataflow" — Spec vs. Implementation Gap Analysis (commit 3ccd1d8)

**Repo:** `techbisu/coalrrnextjs` @ `biswajit` (`3ccd1d8`)
**Spec under review:** the M8 "Application Plan & Dataflow" document provided in the prompt (architecture, 9 owned tables, reads/writes, 6-step dataflow, mode-wise differences, 5 payment scenarios)
**Scope:** `prisma/schema.prisma` + `db/migrations/M38/M40/M86/M87/M44*.sql` + `src/modules/disbursement/**` + `src/application/use-cases/disbursement/**` + `src/core/config/disbursement.config.ts` + `src/core/workflow/flows/disbursement.flow.ts` + `src/core/jobs/handlers/onDisbursementCompleted.reaction.ts` + `docs/disbursement.md` + `docs/usermanual/M08_Disbursement_Ledger.md`
**Question:** Is the codebase a faithful implementation of the spec? Where does code diverge?

---

## TL;DR — ~70% faithful; 9 spec tables all exist with correct design; hash-chain + idempotency + REVOKE + per-payee convergence + XOR burn all MATCH; but DirectorFinance was added beyond spec, CSV round-trip replaced the spec's inline RTGS, tribunal transform is manual not auto, and the user manual contradicts both spec AND code on RFCTLARR §38

The codebase is a **~70% faithful implementation** of the M8 Application Plan spec. The structural core is solid: all 9 spec-prescribed tables exist with the stated key-design fields, the Form-D hash-chain is enforced by a DB trigger (`trg_ledger_hash`), `REVOKE UPDATE, DELETE` is applied to both `form_d_ledger` and `entitlement_ledger`, `UNIQUE(payroll_line_id)` + `UNIQUE(idempotency_key)` + `UNIQUE(schedule_id, seq)` are all enforced at the DB level, per-payee convergence independence (BR-05) is real (`evaluateCandidate` runs per candidate), the XOR burn fires all three reactions (`AREA_EXHAUSTED_MONETARY` + `share_register EXHAUSTED_MONETARY` + `pool_contribution REVOKED`) gated on `monetary_in_lieu===true`, and the tribunal transform strips bank details and routes to `court_id`.

**The 30% gap falls into three buckets:**

1. **Spec-prescribed but MISSING/PARTIAL (~20%):** automatic DISPUTED→TRIBUNAL transform (only manual API); `dept_account_enc` column on `master.land_owner` (spec says it exists, it doesn't); `PAYOUT_FROZEN`/`EMPLOYMENT_FROZEN` freeze types (only `POSSESSION_FROZEN` used); S-11 vesting unlock (CBA post-payment); mutation unlock (RFCTLARR post-payment); citizen SMS notification; auto-creation of `annuity_schedule` from disbursement for RFCTLARR annuity optants; GOVERNMENT payee dedicated routing (Mode 3/4/5); ack-scan upload step; `claims.grievance` read for auto-disputed detection.

2. **In code but NOT in spec (~10%):** `DirectorFinance` role at `disbursement.flow.ts:47,94,108` (spec says "Area Finance Manager" + "Finance officer", never DirectorFinance); CSV offline round-trip mechanism (DEC-56) replacing the spec's inline "goes to bank, executes RTGS manually" step; `Reversed`/`Archived` spine states; `ReconcileDisbursementOrderUseCase`; `ReverseLedgerEntryUseCase` with `REV:` prefix reversals.

3. **Doc/code/spec三方 contradiction on RFCTLARR §38:** the spec being verified says RFCTLARR convergence is "Same as CBA" (possession-before-payment) — the code matches this (`ConvergenceService.ts:10`). **BUT** the user manual (`M08_Disbursement_Ledger.md:214,223-225`) says the opposite — §38 mandates payment-before-possession + an `ESCROW_DEPOSITED` treasury path that does NOT exist in code (grep returns 0 hits). So the spec is internally consistent with the code, but both violate the actual RFCTLARR §38 statute, and the user manual correctly flags the violation that neither spec nor code resolves.

| Category | Count | Verdict |
|---|---|---|
| Spec tables fully MATCH | 7/9 | ✅ |
| Spec tables PARTIAL | 2/9 (`workflow_freeze` types, `order_sequence` no Prisma model) | ⚠️ |
| Spec cross-module reads MATCH | 7/9 | ✅ |
| Spec cross-module reads MISSING | 2/9 (`claims.grievance`, `dept_account_enc`) | 🔴 |
| Spec cross-module updates MATCH | 5/5 | ✅ |
| 6-step dataflow MATCH | 3/6 (assembly, approval, Form-D append) | ✅ |
| 6-step dataflow PARTIAL/MISMATCH | 3/6 (convergence auto-transform, bank execution, post-payment reactions) | ⚠️ |
| 5 payment scenarios route correctly | 4/5 (GOVERNMENT partial) | ⚠️ |
| Code additions beyond spec | 5 (DirectorFinance, CSV round-trip, reconcile, reverse, archived) | 🟡 |
| Spec/code/manual三方 contradiction | 1 (RFCTLARR §38) | 🔴 |

---

## Part 1 — Spec tables M8 OWNS (verification)

| # | Table | Verdict | Schema evidence | Key design field? | REVOKE? |
|---|---|---|---|---|---|
| 1 | `disbursement.order` | ✅ MATCH | `prisma/schema.prisma:2279-2320`; M38 `:68` | `order_no` unique (`:2281`), `payee_type` (`:2284`), `owner_id` FK to master.land_owner (`:2286`), `bank_details_enc Bytes?` (`:2290`), NULL for TRIBUNAL via `court_id` (`:2289`) | n/a (mutable by design) |
| 2 | `disbursement.order_line` | ✅ MATCH | `prisma/schema.prisma:2324-2346`; M38 `:160` | `UNIQUE(payroll_line_id)` — `uq_dol_once` (`:2329`); M38 `:194` | n/a |
| 3 | `disbursement.form_d_ledger` | ✅ MATCH | `prisma/schema.prisma:2247-2275`; M38 `:213` | `row_hash` (`:2259`), `previous_hash` (`:2260`), `UNIQUE(idempotency_key)` `uq_formd_once` (`:2262`, partial where NOT NULL) | ✅ M38 `:270-272`: `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger FROM app_role/PUBLIC` |
| 4 | `disbursement.entitlement_ledger` | ✅ MATCH | `prisma/schema.prisma:2217-2244`; M38 `:324` | `job_serial_no Int?` (`:2233`); `JOB_CONSUMED` is a valid `delta_type` (`disbursement.config.ts:57`) | ✅ M38 `:375-377`: `REVOKE UPDATE, DELETE ON disbursement.entitlement_ledger FROM app_role/PUBLIC` |
| 5 | `disbursement.workflow_freeze` | ⚠️ PARTIAL | `prisma/schema.prisma:2349-2362` | `freeze_type VarChar(30)` (`:2353`) exists, but spec's three named types (`PAYOUT_FROZEN`, `POSSESSION_FROZEN`, `EMPLOYMENT_FROZEN`) are NOT enforced as enum/CHECK. **Only `POSSESSION_FROZEN` appears in code** (`PrismaDisbursementRepository.ts:629`). `PAYOUT_FROZEN` + `EMPLOYMENT_FROZEN` are **MISSING**. | n/a |
| 6 | `disbursement.annuity_schedule` | ✅ MATCH | `prisma/schema.prisma:2197-2213`; M38 `:413` | `current_payee_citizen`/`current_payee_pan_hash` (successor fields `:2203-2204`), `successor_resolution Json?` (`:2205`) | n/a |
| 7 | `disbursement.annuity_installment` | ✅ MATCH | `prisma/schema.prisma:2181-2195`; M38 `:438` | `@@unique([schedule_id, seq], map:"uq_ai")` (`:2191`); M38 `:446` | n/a |
| 8 | `disbursement.order_sequence` | ⚠️ PARTIAL | **NO Prisma model** — exists only as SQL table in `db/migrations/M38_disbursement_permanent_ledger.sql:456`. `allocate_order_no(project_id)` SQL function called from `PrismaDisbursementRepository.ts:175-179`. `DISB/` prefix confirmed at `disbursement.config.ts:89` (`orderNoPrefix:'DISB'`). | Atomic allocation verified | n/a |
| 9 | `master.court_account` | ✅ MATCH | `prisma/schema.prisma:2166-2179`, `@@schema("master")` (`:2178`); M8 migration creates it. `acct_no_enc Bytes` (`:2172`, AES-GCM), `court_type` default `DISTRICT_TRIBUNAL` (`:2170`) | All fields present | n/a |

**Spec self-contradiction:** the spec lists `master.court_account` under BOTH "M8 OWNS" (#9) AND "M8 READS". Code places it in `master` schema but M8 migration creates it — so both claims are partially true.

---

## Part 2 — Spec tables M8 READS (verification)

| Table | Spec check | Read in code? | file:line |
|---|---|---|---|
| `payroll.compensation` | `state='AwardPublished'` | ✅ YES (via convergence candidate `award_state`) | `ConvergenceService.ts:79-80,36-41` (PILLAR 1) |
| `payroll.compensation_line` | lines with share_reg_id, owner_id, monetary_in_lieu | ✅ YES — `order_line.payroll_line_id` FKs to it | `prisma/schema.prisma:2329`; `CreateDisbursementOrderUseCase.ts:69` |
| `rnr.payroll` | `state='RnRAwardApproved'` | ⚠️ PARTIAL — `source_module='rnr.payroll'` enum exists (`disbursement.config.ts:51`) and `rnr.payroll_line` referenced, but no explicit `RnRAwardApproved` state assertion in convergence | `ConvergenceService.ts:36-41` accepts 'approved' generic |
| `rnr.payroll_line` | lines with paf_id, paf_asset_id, payee_pan_hash | ✅ YES — via `order_line.source_module='rnr.payroll'` | `disbursement.config.ts:51` |
| `possession.record` | `status='SIGNED_LOCKED'`, schedule_ids | ✅ YES — `possStatus === 'TAKEN' \|\| 'SIGNED_LOCKED'` | `ConvergenceService.ts:113-114` |
| `claims.form_i_claim` | `state='PaymentEligible'`, payee_type, bank_details_enc | ✅ YES — `PAYMENT_ELIGIBLE_CLAIM_STATES` set | `ConvergenceService.ts:43-47,83-84` |
| `claims.grievance` | `resolution_type='DISPUTED'` | 🔴 **MISSING** — no read of `claims.grievance` anywhere in ConvergenceService or TransformToTribunalUseCase. Tribunal transform is initiated by an explicit manual API call (`POST /api/disbursement/orders/[id]/transform-tribunal`), NOT auto-detected from grievance state. | grep `grievance` in `src/modules/disbursement/`: 0 hits |
| `master.land_owner` | owner_type, pan_hash, dept_account_enc | ⚠️ PARTIAL — `owner_id` FK read via `order.owner_id`; `owner_type`, `pan_hash` columns exist on `land_owner` (`prisma:2428,2431`); **`dept_account_enc` column is MISSING** (spec says it exists, it doesn't) | `prisma/schema.prisma:2426-2457` |
| `master.court_account` | court_id, bank_ifsc, acct_no_enc | ✅ YES | `TransformToTribunalUseCase.ts:49-55` |
| `master.project` | proj_cd | ✅ YES — `allocate_order_no(project_id)` + `entitlement_ledger.proj_cd` | `PrismaDisbursementRepository.ts:175`; `prisma:2219` |

---

## Part 3 — Spec tables M8 UPDATES (verification)

| Target update | Implemented? | file:line |
|---|---|---|
| `claims.form_i_claim` → `Paid` | ✅ YES (atomic, in-tx) | `SettleDisbursementBatchUseCase.ts:141-150`; `onDisbursementCompleted.reaction.ts:33-51` |
| `claims.form_i_claim` → `TribunalDeposited` | ✅ YES (note: code uses `TribunalDeposited`, spec says `TRIBUNAL_DEPOSITED` — casing differs) | `PrismaDisbursementRepository.ts:547` |
| `employment.pool_contribution` → `REVOKED`, `MONETARY_PAYOUT` | ✅ YES — `nomineePoolRepository.revokeAllForShare(share_reg_id, 'MONETARY_PAYOUT')` | `onDisbursementCompleted.reaction.ts:25-30` |
| `claims.share_register` → `EXHAUSTED_MONETARY` | ✅ YES — `disbursement.exhaust_for_monetary()` SQL proc, gated on `monetary_in_lieu===true` | `SettleDisbursementBatchUseCase.ts:154-167`; `PrismaDisbursementRepository.ts:637-647` |
| `entitlement_ledger` → `AREA_EXHAUSTED_MONETARY` / `AREA_CONSUMED` / `JOB_CONSUMED` | ✅ YES — `exhaustForMonetary` writes `AREA_EXHAUSTED_MONETARY`; `entitlementDeltaTypes` enum has all three | `disbursement.config.ts:55-60`; `SettleDisbursementBatchUseCase.ts:155-166` |

**All 5 spec-prescribed cross-module updates fire.** ✅

---

## Part 4 — 6-step dataflow verification

| Step | Spec prescription | Verdict | file:line |
|---|---|---|---|
| **1. Convergence Gate** | Automatic per-order; DISPUTED→TRANSFORM to TRIBUNAL (not block); writes `CONVERGENCE_VERIFIED` | ⚠️ PARTIAL — `evaluateCandidate` per-line (`ConvergenceService.ts:59-171`); `CONVERGENCE_VERIFIED` status exists (`disbursement.config.ts:30`). **BUT** the spec's "DISPUTED → TRANSFORM (not block)" is NOT automatic — `TransformToTribunalUseCase.ts:29-83` requires an explicit manual API call. The convergence gate BLOCKS disputed lines (`CLAIM_NOT_PAYMENT_ELIGIBLE` pillar), it does not auto-transform them. | `ConvergenceService.ts:138-140`; `TransformToTribunalUseCase.ts:29-83` |
| **2. Payment Order Assembly** | Finance officer; atomic `order_no`; INDIVIDUAL/GOVERNMENT/TRIBUNAL payee types | ✅ MATCH — `CreateDisbursementOrderUseCase.ts:48-91` (atomic header+lines in tx); `allocate_order_no` SQL function | `PrismaDisbursementRepository.ts:175-179` |
| **3. Finance Approval** | Area Finance Manager; writes `approved_by`, `approved_ts`, `FINANCE_APPROVED` | ✅ MATCH — `ApproveDisbursementOrderUseCase.ts:48-56` enforces `CONVERGENCE_VERIFIED` precondition; `order.approved_by`/`approved_ts` columns (`prisma:2299-2300`) | `:48-71` |
| **4. Bank Execution** | Manual RTGS; officer decrypts bank details on-screen (`BANK_DECRYPT` audit); goes to bank; records UTR + uploads ack scan; writes `rtgs_urn`, `rtgs_status='CONFIRMED'`, `EXECUTED` | 🔴 MISMATCH — Code implements an **offline CSV loop** (DEC-56): `ReleaseDisbursementBatchUseCase.ts:182-186` generates a CSV batch file + SHA-256 checksum, transitions to `RELEASED` (NOT `EXECUTED`); `SettleDisbursementBatchUseCase.ts` transitions to `SETTLED` on UTR ingestion. **NO inline "goes to bank" step, NO ack-scan upload.** `BANK_DECRYPT` audit event: `decrypt-bank/route.ts:34-37` logs a custom audit action but the activity string is free-text, NOT a structured `BANK_DECRYPT` event. | `ReleaseDisbursementBatchUseCase.ts:219-234`; `SettleDisbursementBatchUseCase.ts:178-191`; `decrypt-bank/route.ts:34-37` |
| **5. Form-D Ledger Append** | Automatic on execution; each payroll line gets hash-chained entry; `row_hash=SHA-256(all fields + previous_hash)`; `idempotency_key=payroll_line_id`; REVOKE UPDATE/DELETE | ✅ MATCH — `row_hash`+`previous_hash` computed by trigger `trg_ledger_hash` (M38 `:286-310`, `NEW.row_hash := encode(digest(...))`, `NEW.previous_hash := v_prev_hash`); idempotency via `FormDLedgerService.computeIdempotencyKey` (`:79-98`, SHA-256 of `batchId:lineId:claimId:amount:ifsc`); `UNIQUE(idempotency_key)` at DB (`prisma:2262`); REVOKE applied (M38 `:270-272`) | `FormDLedgerService.ts:79-98,117-235`; M38 `:286-310` |
| **6. Post-Payment Reactions** | `DISBURSEMENT_COMPLETED` event: claim→Paid; XOR burn if `monetary_in_lieu`; pool REVOKED; possession unfreeze (tribunal); S-11 vesting unlock (CBA); mutation unlock (RFCTLARR); citizen SMS | ⚠️ PARTIAL — XOR burn + claim→Paid + tribunal possession unfreeze + pool revocation: YES (`SettleDisbursementBatchUseCase.ts:154-176`; `onDisbursementCompleted.reaction.ts:16-75`; `PrismaDisbursementRepository.ts:598-635`). **MISSING**: S-11 vesting unlock, mutation unlock, citizen SMS. The reaction file (76 lines) only does XOR + claim-state update — no mode branching, no SMS, no S-11/mutation unlock. | `onDisbursementCompleted.reaction.ts:16-75` |

---

## Part 5 — Mode-wise spec vs. code

| Mode | Spec prescription | Code reality | Verdict |
|---|---|---|---|
| **CBA (Mode 1)** | M4+M3+M5+grievances convergence; COMBINED orders; tribunal route; XOR burn + S-11 vesting unlock | Convergence checks M4+M5+claim-state (`ConvergenceService.ts:79-114`); COMBINED order_type exists; tribunal transform works; XOR burn fires; **S-11 vesting unlock MISSING** | ⚠️ PARTIAL (S-11 missing) |
| **RFCTLARR (Mode 2)** | Spec says "Same as CBA" for convergence + payment order; post-payment is MUTATION unlock (not S-11); annuity if applicant chose annuity → `annuity_schedule` created | Code matches spec's "Same as CBA" (`ConvergenceService.ts:10` — RFCTLARR grouped with CBA, possession-before-payment). **BUT user manual contradicts both**: `M08_Disbursement_Ledger.md:214,223-225` says "Section 38 Prerequisite: Must disburse/deposit PRIOR to taking physical land possession" + `ESCROW_DEPOSITED` treasury path that doesn't exist in code (grep 0 hits). Mutation unlock MISSING. Annuity creation is manual API, not auto from disbursement. | 🔴 THREE-WAY CONTRADICTION (spec ↔ code ↔ manual on §38) |
| **DP (Mode 6)** | DIFFERENT convergence: deed executed + payment recorded (possession AFTER payment); 21-day window may be skipped; land only; no S-11; XOR if seller chose MONEY | `ConvergenceService.ts:67-74` `skipPillar3` when `acqModeStr==='DP' && hasDeedRegNo`. Comment `:13`: "Physical possession bypassed per BR-4." Matches spec. | ✅ MATCH |
| **Govt Transfer (Mode 3/4)** | Simplest: M4 approved + conveyance done; GOVERNMENT payee; no 21-day window; no grievances; no XOR | `GOVERNMENT` payee_type exists (`disbursement.config.ts:23`); `payee_dept_code` column on `form_d_ledger` (`prisma:2254`) but **NOT on `order`**. No dedicated Mode 3/4 routing logic. | ⚠️ PARTIAL (enum only, no routing) |
| **Forest Diversion (Mode 5)** | Stage-II + M4 (NPV/CA); TWO GOVERNMENT payees (Forest Division NPV + CAMPA CA); compliance tracking | 🔴 **MISSING** — no two-payee NPV+CA routing; no Forest/CAMPA split logic anywhere | 🔴 MISSING |

---

## Part 6 — 5 payment scenarios + GOVERNMENT

| Scenario | order_type | payee_type | Routes correctly? | file:line |
|---|---|---|---|---|
| COMBINED (land+R&R) | COMBINED | INDIVIDUAL | ✅ YES — lines from both M4 + M7 bundled via `CreateDisbursementOrderUseCase` | `disbursement.config.ts:13`; `CreateDisbursementOrderUseCase.ts:48-91` |
| LAND only | LAND | INDIVIDUAL | ✅ YES | `disbursement.config.ts:11` |
| R&R only | RNR | INDIVIDUAL | ✅ YES | `disbursement.config.ts:12` |
| ANNUITY | ANNUITY | INDIVIDUAL | ✅ YES — `CreateAnnuityScheduleUseCase` pre-generates installments; `ProcessMonthlyAnnuitiesUseCase` + `monthlyAnnuitySweep.job.ts` create monthly orders. **BUT** standalone API, not auto-triggered from disbursement settlement. | `disbursement.config.ts:15`; `CreateAnnuityScheduleUseCase.ts:41-49` |
| TRIBUNAL (disputed) | TRIBUNAL | TRIBUNAL | ✅ YES — `TransformToTribunalUseCase.ts:29-83` strips `bank_details_enc` (NULL), routes to `court_id`; only allowed from DRAFT/CONVERGENCE_VERIFIED. **BUT** manual trigger, not auto from grievance. | `TransformToTribunalUseCase.ts:49-55`; `PrismaDisbursementRepository.ts:519-571` |
| GOVERNMENT | LAND | GOVERNMENT | ⚠️ PARTIAL — payee_type enum exists; `payee_dept_code` on `form_d_ledger` but NOT on `order`; no dedicated Mode 3/4/5 routing logic | `disbursement.config.ts:23`; `prisma/schema.prisma:2254` |

---

## Part 7 — The 8 KEY QUESTIONS (direct answers)

### Q1. DirectorFinance — spec SILENT, code ADDED IT 🔴

The M8 Application Plan text says "Area Finance Manager" (approves, Step 3) and "Finance officer" (executes, Step 4) — **NO DirectorFinance anywhere in the spec**. The docs (`docs/disbursement.md`, `docs/usermanual/M08_Disbursement_Ledger.md`) likewise never mention DirectorFinance — both say "Area Finance Manager (AFM)" / "Finance Manager" / "Cashier" (e.g. `docs/disbursement.md:67,101`; `M08_Disbursement_Ledger.md:26,34-39,114`).

**Code added `DirectorFinance` beyond spec** at:
- `disbursement.flow.ts:47` — `RELEASED.assignedRole:'DirectorFinance'`
- `disbursement.flow.ts:94` — `RELEASE_FUNDS.requiredRoles:['DirectorFinance','FinanceManager','Admin']`
- `disbursement.flow.ts:108` — `REVERSE.requiredRoles:['FinanceManager','DirectorFinance','Admin']`

**Compounding issue — two divergent state machines:**
- `disbursement.flow.ts` (the spine) uses **7 states**: `Draft/BatchGenerated/PillarsConverged/Released/Settled/Reversed/Archived` — NO `FINANCE_APPROVED`/`EXECUTED`/`RECONCILED`.
- `disbursement.config.ts:27-36` (the use-case state model) uses **8 states**: `DRAFT/CONVERGENCE_VERIFIED/FINANCE_APPROVED/RELEASED/SETTLED/EXECUTED/RECONCILED/FAILED_EXECUTION`.

The spec's 6-step flow assumes the config's machine (it names `FINANCE_APPROVED` + `EXECUTED`); the spine flow file does not match. **The two state machines are not reconciled.**

### Q2. RFCTLARR "Same as CBA" = §38 by design — CONFIRMED, but manual contradicts 🔴

- **Spec says "Same as CBA"** for RFCTLARR convergence + payment order.
- **Code matches** — `ConvergenceService.ts:10` explicitly: "For CBA Act (Mode 1) and RFCTLARR (Mode 2): poss_status = 'TAKEN'". No Mode-2-specific branch (only Mode 6 DP bypass at `:68-74`). M44 migration (`M44_disbursement_p0_remediation.sql:299-302`) confirms: "LAND lines (CBA/RFCTLARR): payroll approved + 21-day window cleared + possession proven".
- **So per the spec, the §38 inverse-order violation is BY DESIGN** — the spec treats RFCTLARR as possession-before-payment, which is the inverse of actual §38 RFCTLARR (payment-before-possession).
- **BUT the user manual contradicts both spec and code**: `M08_Disbursement_Ledger.md:214`: "Section 38 Prerequisite: Must disburse/deposit PRIOR to taking physical land possession"; `:224`: "Under Section 38(1), payment must precede possession"; `:225`: "The Area Finance Manager can execute an Advance Collector Treasury Transfer... The system registers this as `ESCROW_DEPOSITED`".

**`ESCROW_DEPOSITED` status does NOT exist in code** (grep returns 0 hits across `src`). The manual prescribes a treasury-deposit path that was never built. So: spec ↔ code agree (both wrong on §38); manual ↔ statute agree (both say §38 inverse); code implements neither the manual's `ESCROW_DEPOSITED` path nor the statute's inverse order.

### Q3. Per-payee independence — YES ✅

`ConvergenceService.evaluateCandidate` runs per candidate (`:59-171`); `checkLine(payrollLineId)` (`:238-266`) and `checkClaim(claimId)` (`:208-236`) each fetch and evaluate a single line/claim. `validateBatch` (`:268-328`) loops independently per line and emits per-line `ConvergenceDiagnosis` — one failing line does NOT fail the batch (`allConverged` only if 100%, but individual results are returned). **Matches BR-05** (`M08_Disbursement_Ledger.md:24`). A land-only payee is never blocked by an unrelated family's R&R dispute.

### Q4. Form-D hash-chain — ALL THREE YES ✅

- **(a) `row_hash`+`previous_hash` computed and chained:** DB trigger `trg_ledger_hash` (M38 `:286-310`) — `NEW.row_hash := encode(digest(...))`, `NEW.previous_hash := v_prev_hash` (previous row's hash for the same proposal).
- **(b) REVOKE applied:** M38 `:270-272` — `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger FROM app_role/PUBLIC`.
- **(c) `UNIQUE(idempotency_key)` at DB level:** `prisma:2262` (`uq_formd_once`, partial where NOT NULL); M38 `:1057` warns if missing. Per-proposal scoping added by M40.
- **Tamper-evidence:** any historical row change breaks every subsequent hash (trigger recomputes forward chain).

### Q5. Tribunal transform — TRANSFORM not block, BUT manual only ⚠️

`TransformToTribunalUseCase.ts:49-55` validates order is DRAFT or CONVERGENCE_VERIFIED, then `PrismaDisbursementRepository.ts:519-571` calls `transformToTribunal()` which:
- Strips bank details (`bank_details_enc = NULL`)
- Routes to `court_id`
- Updates `claims.form_i_claim.state='TribunalDeposited'` (`:547`)

**The convergence gate itself does NOT auto-transform** — it would block (Pillar 2 fails for non-PaymentEligible claims). Spec's "DISPUTED → TRANSFORM (not block)" is **PARTIAL**: the transform path exists but is operator-initiated via `POST /api/disbursement/orders/[id]/transform-tribunal`, not automatic from `claims.grievance.resolution_type='DISPUTED'`.

### Q6. Annuity creation — PARTIAL (manual, not auto) ⚠️

`CreateAnnuityScheduleUseCase.ts:41-49` exists and pre-generates installments via `disbursementRepository.createAnnuitySchedule()`. **BUT** it is a standalone API (`POST /api/disbursement/annuity`, `docs/disbursement.md:343`), NOT auto-triggered from disbursement settlement based on "applicant chose annuity". `docs/disbursement.md:337-339` describes it as "Schedule Pre-generation" for "R&R claimants who choose recurring subsistence grants". Successor continuation exists (`TransferAnnuitySuccessorUseCase`). **Spec's "annuity if applicant chose annuity → annuity_schedule created [on disbursement]" — the link is manual, not automatic.**

### Q7. XOR burn reactions — ALL THREE FIRE (gated) ✅

- `AREA_EXHAUSTED_MONETARY` ledger entry: `SettleDisbursementBatchUseCase.ts:154-167` calls `exhaustForMonetary` inside the tx
- `share_register EXHAUSTED_MONETARY`: `disbursement.exhaust_for_monetary()` SQL proc (`PrismaDisbursementRepository.ts:637-647`)
- `pool_contribution REVOKED` with reason `MONETARY_PAYOUT`: `onDisbursementCompleted.reaction.ts:25-30` via `nomineePoolRepository.revokeAllForShare(share_reg_id, 'MONETARY_PAYOUT')`

**CRITICAL gating:** only fires when `line.monetary_in_lieu === true` (`SettleDisbursementBatchUseCase.ts:154`; `onDisbursementCompleted.reaction.ts:25`) — claimants who chose employment retain rights. **Matches spec exactly.**

### Q8. 5 payment scenarios — 4/5 route, GOVERNMENT partial ⚠️

All 5 `order_type` values exist (`disbursement.config.ts:11-15`: LAND/RNR/COMBINED/TRIBUNAL/ANNUITY); `GOVERNMENT` payee_type exists (`:23`). Routing:
- COMBINED/LAND/RNR → `CreateDisbursementOrderUseCase` ✅
- ANNUITY → `CreateAnnuityScheduleUseCase` + `ProcessMonthlyAnnuitiesUseCase` ✅ (but manual trigger)
- TRIBUNAL → `TransformToTribunalUseCase` ✅ (but manual trigger)
- **GOVERNMENT → no dedicated routing** — only the payee_type enum value + `payee_dept_code` on `form_d_ledger` (but NOT on `order`). No Mode 3/4/5 GOVERNMENT-specific convergence or two-payee Forest NPV+CA split.

---

## Part 8 — Spec/code mismatch summary (10 divergences)

| # | Divergence | Spec says | Code does | Severity |
|---|---|---|---|---|
| 1 | **DirectorFinance added beyond spec** | "Area Finance Manager" + "Finance officer" | `DirectorFinance` at `disbursement.flow.ts:47,94,108` | 🔴 High (DEC-56) |
| 2 | **Two divergent state machines** | 6-step flow names `FINANCE_APPROVED` + `EXECUTED` | Spine flow.ts has 7 states (no FINANCE_APPROVED/EXECUTED/RECONCILED); config.ts has 8 | 🔴 High |
| 3 | **CSV round-trip replaces inline RTGS** | Step 4: "goes to bank, executes RTGS manually, records UTR + uploads ack scan" | `ReleaseDisbursementBatchUseCase` generates CSV + `batch_hash`; transitions to `RELEASED`; `SettleDisbursementBatchUseCase` → `SETTLED` on UTR ingestion. No ack-scan upload. | 🟡 Medium (mechanism swap) |
| 4 | **`ExecuteDisbursementPaymentUseCase` MISSING** | docs reference it (`docs/disbursement.md:169`, mermaid `:419-453`) | Directory `src/application/use-cases/disbursement/` has NO such file. Code splits execution across Release + Settle use-cases. | 🟡 Medium |
| 5 | **Tribunal transform is manual, not auto-DISPUTED-detection** | "DISPUTED → TRANSFORM (not block)" | Manual API call required; convergence gate BLOCKS disputed lines; no `claims.grievance` read | 🟡 Medium |
| 6 | **`dept_account_enc` on `master.land_owner` MISSING** | Spec lists it under reads | Column does not exist (`prisma:2426-2457`); only `pan_hash`/`owner_type` present | 🟡 Medium |
| 7 | **`workflow_freeze` types** | `PAYOUT_FROZEN`, `POSSESSION_FROZEN`, `EMPLOYMENT_FROZEN` | Only `POSSESSION_FROZEN` used (`PrismaDisbursementRepository.ts:629`); other two spec-only | 🟢 Low |
| 8 | **Post-payment reactions MISSING** | S-11 vesting unlock (CBA), mutation unlock (RFCTLARR), citizen SMS | `onDisbursementCompleted.reaction.ts` (76 lines) only does XOR + claim→Paid | 🟡 Medium |
| 9 | **`order_sequence` has no Prisma model** | Atomic allocation table | Exists only as raw SQL in M38; `allocate_order_no()` function; not introspected by Prisma | 🟢 Low |
| 10 | **RFCTLARR §38 three-way contradiction** | Spec: "Same as CBA" (possession-before-payment) | Code matches spec (`ConvergenceService.ts:10`); **manual contradicts both** (`M08:214,223-225` says §38 inverse + `ESCROW_DEPOSITED` treasury path that doesn't exist) | 🔴 High (statutory) |

---

## Part 9 — Verdict

The codebase is a **~70% faithful implementation** of the M8 Application Plan spec.

### ✅ Spec-prescribed and MATCHING (~70%)
- All 9 owned tables exist with correct schema (7 fully, 2 partial)
- REVOKE on `form_d_ledger` + `entitlement_ledger` (M38 `:270-272`, `:375-377`)
- Hash-chain trigger `trg_ledger_hash` (M38 `:286-310`)
- `UNIQUE(payroll_line_id)` + `UNIQUE(idempotency_key)` + `UNIQUE(schedule_id, seq)` all enforced at DB level
- Per-payee convergence independence (BR-05) — `evaluateCandidate` per candidate
- Finance approval gate (BR-12) — `ApproveDisbursementOrderUseCase` enforces `CONVERGENCE_VERIFIED`
- XOR burn gated on `monetary_in_lieu===true` — all three reactions fire
- Tribunal transform strips bank + routes to court
- Annuity schedule + installment tables with successor continuation
- 5 order_types + 4 payee_types in config
- All 5 cross-module updates fire (claim→Paid, pool REVOKED, share_register EXHAUSTED_MONETARY, entitlement_ledger AREA_EXHAUSTED_MONETARY)

### ⚠️ Spec-prescribed but MISSING/PARTIAL (~20%)
- Automatic DISPUTED→TRIBUNAL transform (only manual API)
- `dept_account_enc` on `master.land_owner` (column missing)
- `PAYOUT_FROZEN`/`EMPLOYMENT_FROZEN` freeze types (only `POSSESSION_FROZEN` used)
- S-11 vesting unlock (CBA post-payment)
- Mutation unlock (RFCTLARR post-payment)
- Citizen SMS notification
- Auto-creation of `annuity_schedule` from disbursement for RFCTLARR annuity optants
- GOVERNMENT payee dedicated routing (Mode 3/4/5)
- Forest Diversion two-payee NPV+CA split (Mode 5)
- Ack-scan upload step
- `claims.grievance` read for auto-disputed detection
- `ExecuteDisbursementPaymentUseCase` (referenced in docs, missing in code)

### 🟡 In code but NOT in spec (~10%)
- `DirectorFinance` role (3 sites in `disbursement.flow.ts`) — the single biggest spec/code divergence
- CSV offline round-trip mechanism (DEC-56) replacing inline RTGS
- `Reversed`/`Archived` spine states
- `ReconcileDisbursementOrderUseCase` (EXECUTED→RECONCILED)
- `ReverseLedgerEntryUseCase` with `REV:` prefix reversals
- `DisbursementFactAdapter` (J.1)

### 🔴 Three-way contradiction flagged for humans
`docs/usermanual/M08_Disbursement_Ledger.md:214,223-225` asserts RFCTLARR §38 payment-before-possession + `ESCROW_DEPOSITED` treasury deposit option. **Neither exists in code**, which does possession-before-payment for RFCTLARR (matching the spec's "Same as CBA" but violating actual §38 statute). The spec is internally consistent with the code; both violate the statute; the manual correctly flags the violation that neither spec nor code resolves.

---

## Part 10 — Fix priorities

| Priority | Fix | Spec alignment | Effort |
|---|---|---|---|
| 🔴 P0 | **Remove `DirectorFinance` from `disbursement.flow.ts:47,94,108`** — spec says Area Finance Manager; restore spec fidelity + close DEC-56 | Aligns code to spec | 1.5 hr |
| 🔴 P0 | **Reconcile the two state machines** — either add `FINANCE_APPROVED`/`EXECUTED`/`RECONCILED` to `disbursement.flow.ts` spine OR remove them from `disbursement.config.ts`; spec's 6-step flow assumes the config's machine | Aligns code to spec | 1 hr |
| 🔴 P0 | **Resolve RFCTLARR §38 three-way contradiction** — decide: (a) implement §38 inverse + `ESCROW_DEPOSITED` treasury path per manual (statutorily correct), or (b) update manual to match spec's "Same as CBA" (statutorily wrong but internally consistent). Recommend (a). | Aligns spec+code+manual to statute | 4 hr |
| 🟡 P1 | **Auto-DISPUTED→TRIBUNAL transform** — read `claims.grievance.resolution_type='DISPUTED'` in convergence gate; auto-call `TransformToTribunalUseCase` instead of blocking | Aligns code to spec Step 1 | 1.5 hr |
| 🟡 P1 | **Add `dept_account_enc` column to `master.land_owner`** — spec prescribes it for GOVERNMENT payee bank routing | Aligns schema to spec | 30 min |
| 🟡 P1 | **Implement post-payment reactions** — S-11 vesting unlock (CBA), mutation unlock (RFCTLARR), citizen SMS — extend `onDisbursementCompleted.reaction.ts` | Aligns code to spec Step 6 | 2 hr |
| 🟡 P1 | **Auto-create `annuity_schedule` from disbursement** for RFCTLARR annuity optants — trigger `CreateAnnuityScheduleUseCase` from settle when `annuity_opted=true` | Aligns code to spec RFCTLARR mode | 1 hr |
| 🟡 P2 | **GOVERNMENT payee routing** (Mode 3/4) — add `payee_dept_code` to `order`; dedicated convergence for GOVERNMENT (M4 approved + conveyance done, no 21-day window, no grievances, no XOR) | Aligns code to spec Govt Transfer | 2 hr |
| 🟡 P2 | **Forest Diversion two-payee split** (Mode 5) — two GOVERNMENT orders (Forest Division NPV + CAMPA CA) | Aligns code to spec Forest Diversion | 2.5 hr |
| 🟢 P3 | **Add `PAYOUT_FROZEN`/`EMPLOYMENT_FROZEN` types** to `workflow_freeze` usage | Aligns code to spec table #5 | 30 min |
| 🟢 P3 | **Add Prisma model for `order_sequence`** | Aligns schema introspection to spec table #8 | 30 min |

**Total: ~17 hr** to bring the code from "~70% faithful with DirectorFinance beyond spec + RFCTLARR §38 three-way contradiction + CSV round-trip replacing inline RTGS + manual tribunal transform + missing post-payment reactions" to "~95% faithful with all three artifacts (spec, code, manual) aligned to the actual RFCTLARR §38 statute."

**The 3 P0 fixes (~6.5 hr) are the spec-fidelity unblock:** remove DirectorFinance + reconcile state machines + resolve the §38 contradiction. Those three bring the code back into alignment with the spec's intent (Area Finance Manager authority + the 6-step state machine + statutorily-correct RFCTLARR inverse order). The P1 fixes (~5 hr) close the automation gaps (auto-tribunal-transform, post-payment reactions, auto-annuity, dept_account_enc). The P2 fixes (~4.5 hr) add the missing GOVERNMENT + Forest modes.

---

## Bottom line

**The M8 Application Plan spec is a sound design** — per-payee convergence, hash-chained immutable Form-D ledger, idempotency-keyed double-payment prevention, XOR burn gated on monetary choice, tribunal transform that strips bank details, atomic order-number allocation. **The code implements ~70% of it faithfully**, and the structural core (tables, hash-chain, REVOKE, UNIQUE constraints, per-payee independence, XOR burn) is genuinely solid — these are not shallow implementations.

**The 30% gap is concentrated in three areas:**
1. **Authority model drift** — `DirectorFinance` was added to the spine flow beyond spec (which says Area Finance Manager), creating the DEC-56 production blocker. This is the single biggest spec/code divergence and the easiest to fix (1.5 hr).
2. **Execution mechanism swap** — the spec's "manual RTGS at bank + ack scan upload" was replaced by an offline CSV round-trip (DEC-56). The CSV round-trip is arguably better engineering (batch integrity, checksum, audit trail) but it's not what the spec prescribes, and it introduced the 3 critical CSV gaps (silent drop, reconcile mismatch, synthetic UTR) from the prior audit.
3. **RFCTLARR §38 three-way contradiction** — spec says "Same as CBA", code matches spec, but the user manual says the opposite (§38 inverse + `ESCROW_DEPOSITED` treasury path). The statute is clear: §38 requires payment before possession. **Neither spec nor code implements it; the manual correctly prescribes it but the code never built it.** This is the most dangerous gap because it's a statutory violation hiding behind an internally-consistent-but-wrong spec.

**The spec is not the source of truth on RFCTLARR §38 — the statute is.** The spec's "Same as CBA" line for RFCTLARR convergence should be corrected to "Inverse of CBA per §38: disbursement/deposit BEFORE possession, via ESCROW_DEPOSITED treasury path," and the code should implement it. Until then, the spec and code agree with each other but both violate the law, and the user manual — which correctly describes the statute — describes a system that doesn't exist.
