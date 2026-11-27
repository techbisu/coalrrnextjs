# GSD Remediation Plan: Critical Fallbacks, Security Bypasses & Codebase Hygiene

## Executive Summary
A comprehensive cross-verification of [Critical_Fallback_and_Deprecated_Code_Audit.md](file:///d:/coalrrnextjs/docs/gap/Critical_Fallback_and_Deprecated_Code_Audit.md) against the live source tree confirms that while recent workflow spine initiatives (`3ccd1d87`) successfully eliminated dead models (`workflow_review_task`, `IWorkflowStateRepository`, `IWorkflowTransitionRepository`) and hardened statutory watchdog guards, **the vast majority of critical security bypasses, data-fabricating fallbacks, and statutory freezes swallowed by bare `catch {}` blocks remain genuinely active in the live codebase**.

The audit identified **13 CRITICAL**, **26 HIGH**, **17 MEDIUM**, and **~55 Deprecated/Dead** items.
Of the 13 CRITICAL findings, **all 13 are active and unpatched in production paths**. Three are directly exploitable by unprivileged citizen sessions to achieve arbitrary privilege escalation and self-approval of financial claims.

---

## 1. Live Codebase Verification & Triage Analysis

### Category A: Mock / Stub Data & Data Fabrication in Production Paths
- **C1: Fabricated PAN Hash (`ApproveClaimUseCase.ts:139-145`)** — **ACTIVE & CONFIRMED**. `panHash = IdentityCryptoService.hashPAN(claim.id)!` generates a fake SHA-256 hash from the claim UUID when PAN is unverified. This fake hash is written to `master.land_owner.pan_hash`, `claims.share_register.pan_hash`, and `citizen.account.pan_hash`, corrupting the single source of identity truth and permanently defeating deduplication / anti-fraud gates.
- **C5: Synthetic `VIRTUAL-${share_id}` & Fabricated Area (`PrismaClaimRepository.ts:1137-1173`)** — **ACTIVE & CONFIRMED**. Returns synthetic `share_reg_id: 'VIRTUAL-...'` and falls back `share_acres` to plot-level gross `available_area` or `to_be_acquired_area`. Downstream `SubmitClaimUseCase:699` passes `VIRTUAL-...` to `linkShareToClaim()`, updating 0 rows while claiming success.
- **C6: Fabricated Official Claim Code (`PrismaClaimRepository.ts:1192-1215`)** — **ACTIVE & CONFIRMED**. On sequence allocation failure, falls through to `db.form_i_claim.count() + 1` (concurrent race) and ultimately hardcoded `FORM1-${year}-00001`, colliding with the real first claim of the year.
- **C7: Tally Engine Bypass (`MaterializeClaimUseCase.ts:226-239`)** — **ACTIVE & CONFIRMED**. Direct Purchase materialization hardcodes `match_status: 'MATCH'`, `match_score: 1.0000`, `state: 'TitleCleared'` directly without executing `ShareMatchService.match()`.
- **C8: Fabricated Approval Response (`ApproveClaimUseCase.ts:421-429`)** — **ACTIVE & CONFIRMED**. Always returns `{ ecl_approval_status: 'APPROVED', bank_account_created: true, land_owner_created: true }` regardless of whether bank details existed or if only an `account.updateMany` was executed.
- **H2: Fake Bank Account & Beneficiary (`AdvanceDisbursementUseCase.ts:147-155`)** — **ACTIVE & CONFIRMED**. Compiles bank batch CSV with `beneficiary_name: 'Beneficiary'` and `account_number: '0000000000'`, dispatching invalid RTGS records.
- **H3: Solatium Multiplier Default (`PrismaPayrollsRepository.ts:57`)** — **ACTIVE & CONFIRMED**. `multiplication_factor: data.multiplication_factor?.toString() ?? '1.0000'` masks statutory 1.0–2.0x multipliers, leading to massive underpayment of landowners.
- **H6: Fabricated PAF Project Code (`PrismaPafFamilyRepository.ts:145-149`)** — **ACTIVE & CONFIRMED**. Hardcoded `'204999M9990001'` attached to families when project lookup fails.
- **H16–H18: Hardcoded Demo Defaults in Form-I Wizard (`FormIWizardForm.tsx`)** — **ACTIVE & CONFIRMED**. SBI Main Branch, Hindu/Male/Agriculture defaults, and Paschim Bardhaman/Jamuria location codes hardcoded into production forms.

### Category B: Deprecated Database Columns, Tables & Models
- **@@ignore `notification_publication` Model (`schema.prisma:2608-2627`)** — **ACTIVE & CONFIRMED**. Targets Form-III 21-day publication. Because the model is ignored and may not exist in all environments, repository operations against it are wrapped in silent `catch {}`.
- **`current_stage_cd` and `plots_locked` (`docs/workflow-simplification-report.md`)** — **CONFIRMED STALE REPORT**. `docs/workflow-simplification-report.md` claimed M72/M73 dropped `current_stage_cd` and `plots_locked`. In reality, `current_stage_cd` remains in 7 files and `plots_locked` remains in 9 files.
- **Orphaned Migrations (`prisma/migrations/`)** — **ACTIVE & CONFIRMED**. Four unjournaled `.sql` files (`M88`, `M89`, `M90`, `M97`) sit directly in the `prisma/migrations/` root instead of timestamped Prisma migration directories.

### Category C: Fallback / Silent Swallow Anti-Patterns
- **C2: db-as-any Catch-and-Continue (`SubmitClaimUseCase.ts:705-720`)** — **ACTIVE & CONFIRMED**. Executes untyped duplicate write on `(db as any).share_register.update` inside a bare `catch {}`, masking repository failures and creating race conditions.
- **C3: Transaction Failure Retried Outside Transaction (`PrismaClaimRepository.ts:468-473`)** — **ACTIVE & CONFIRMED**. `try { createdClaim = await db.$transaction(...) } catch { createdClaim = await runCreate(db) }`. Completely defeats DEC-17 atomicity guarantees, duplicating or leaving orphaned records.
- **C4: Swallowed 21-Day Statutory Freeze (`PrismaClaimRepository.ts:815-841`)** — **ACTIVE & CONFIRMED**. Inserts into `claims.workflow_freeze` and `disbursement.workflow_freeze` wrapped in bare `catch {}`. Claims advance without statutory public objection freezes.
- **C9: EventBus Failures Swallowed (`ApproveClaimUseCase.ts:417-419`, `MaterializeClaimUseCase.ts:276-278`)** — **ACTIVE & CONFIRMED**. Swallows `CLAIM_APPROVED` and `SHARE_REGISTER_MATERIALIZED` publication failures with `console.warn`. The caller receives `Ok()`, but compensation payroll lines and BR-2 XOR burns never trigger.
- **H5: Silent Swallow on R&R Payroll Delete (`PrismaRnrPayrollRepository.ts:1004-1010`)** — **ACTIVE & CONFIRMED**. Swallows deletion failures, allowing stale payrolls to survive into disbursement sweeps.
- **H7/H8: Plot Queries Returning Empty Arrays / 0 on DB Error (`PrismaPlotRepository.ts`)** — **ACTIVE & CONFIRMED**. DB errors reported as legitimate "0 plots", advancing proposals past readiness checks.

### Category D: In-Memory / Local State Divergence
- **C10: No-Op Workflow Guards (`claims.guards.ts:11-25`)** — **ACTIVE & CONFIRMED**. `tallyMatched` and `titleScrutinyCleared` perform no database query; they simply check `if (ctx.meta?.tallyDiscrepancy === true) return { passed: false }` and pass by default.
- **C11: Citizen-Context Auth Bypass (`authorize.ts:57-90`)** — **ACTIVE & CONFIRMED**. Spoofable Referer `/citizen` check + `p.startsWith('claim.')` grants citizen sessions staff permissions: `claim.approve`, `claim.certify`, `claim.legal_scrutiny` with `scope: { all: true }`.
- **C12: Failed KYC Swallowed as Verified (`LandLoserKycStep.tsx:79-104`)** — **ACTIVE & CONFIRMED**. `setOtpVerified(true)` is called before checking `res.ok` and is also called in the `catch {}` block, unlocking statutory claim forms on network/server errors.
- **C13: Inverted Verification State Default (`FormIWizardForm.tsx:87`)** — **ACTIVE & CONFIRMED**. `const [otpVerified, setOtpVerified] = React.useState(true)`. Form mounts with identity verification pre-cleared.

### Category E: Dead / Unused / Orphaned Code
- **13 Orphaned Use Cases**: `AdvanceClaimWorkflowUseCase`, `AdvanceLandAcquisitionWorkflowUseCase`, `AdvancePafCensusWorkflowUseCase`, `AdvancePossessionWorkflowUseCase`, `AdvanceProjectWorkflowUseCase`, `AdvanceRnrAllotmentUseCase`, `AdvanceDisbursementUseCase`, `AddAreaToProjectUseCase`, `AddMouzaToProjectUseCase`, `GenerateFormIvCertificateUseCase`, `GetChecklistUseCase`, `IssuePossessionNoticeUseCase`, `ForwardToHqUseCase`.
- **Broken Barrel**: `src/application/use-cases/index.ts` re-exports non-existent modules.
- **Dead Routes**: `/api/claims/plot-search`, `/api/paf-census`, `/api/nominees`, `/api/schedules`, `/api/edx/exchanges`, `/api/authorization/matrix`.
- **Unprotected Dev Tooling**: `/api/workflow/repair`, `/api/checklists/clear-cache`, `/api/census/intake` lack `NODE_ENV === 'development'` guards.

---

## 2. GSD Remediation Plan: Phased Implementation Matrix

```mermaid
flowchart TD
    Phase1["Phase 1: Security & Identity Gate Hardening (P0 Blocker)"] --> Phase2["Phase 2: Core Persistence & Transactional Atomicity (P0 Blocker)"]
    Phase2 --> Phase3["Phase 3: Financial, Identity & Calculation Integrity (P1 Statutory Risk)"]
    Phase3 --> Phase4["Phase 4: Dead Code Elimination & Route Deprecation (P2 Hygiene)"]
    Phase4 --> Phase5["Phase 5: Documentation Synchronization & Memory Verification (P2)"]
```

---

### Phase 1: Security & Identity Gate Hardening (P0 Blocker)
*Target: Eliminate external privilege escalation, secure auth boundaries, and fix inverted client verification.*

#### 1.1 Remediate Citizen Auth Bypass (C11)
- **Where**: `src/core/authorization/middleware/authorize.ts:57-90`
- **Danger**: Unprivileged citizen session can invoke `/api/claims/[id]/approve-claim` and `/api/claims/[id]/certify-plot` and self-approve their own claims.
- **Fix**:
  1. Remove `p.startsWith('claim.')`, `p.startsWith('document.')`, and `p === '*'` bypass clauses.
  2. Enforce strict matching against `CITIZEN_CAPABILITIES` allowlist (`claim.view`, `claim.create`, `claim.submit`, `claim.edit`, `document.view`, `document.generate`, `document.save`).
  3. Replace spoofable `referer` header inspection with cryptographic session audience verification (`session.token.aud === 'citizen'`).
- **Verification Test**: `tests/unit/auth/citizen-privilege-escalation.test.ts` (asserts citizen session gets 403 Forbidden on `claim.approve`, `claim.certify`, and wildcard `*`).

#### 1.2 Remediate KYC Catch & Inverted Defaults (C12, C13)
- **Where**: `src/shared/components/coalrr/claims/LandLoserKycStep.tsx:79-104`, `src/shared/components/coalrr/claims/FormIWizardForm.tsx:87`
- **Danger**: Claims can be submitted with fake identity verification badges; failed KYC unlocks statutory intake forms.
- **Fix**:
  1. Initialize `otpVerified` to `false` in `FormIWizardForm.tsx`.
  2. In `LandLoserKycStep.tsx`, move `setOtpVerified(true)` strictly inside `if (res.ok && data?.exists && data?.profile)`.
  3. In `catch {}`, explicitly execute `setOtpVerified(false)` and emit `toast.error('Identity verification failed')`.
- **Verification Test**: Vitest component test asserting that mock 500 error leaves `otpVerified === false` and Form-I step 1 locked.

#### 1.3 Secure Dev/Admin Endpoints (Finding 6.7)
- **Where**: `/api/workflow/repair/route.ts`, `/api/checklists/clear-cache/route.ts`, `/api/census/intake/route.ts`
- **Danger**: Anyone satisfying unauthenticated or citizen session can execute administrative state repair or clear production caches.
- **Fix**: Add production guard:
  ```ts
  if (process.env.NODE_ENV === 'production' && !process.env.ENABLE_DEV_ENDPOINTS) {
    return NextResponse.json({ error: 'Endpoint disabled in production' }, { status: 404 })
  }
  ```
- **Verification Test**: Test that requests to `/api/workflow/repair` in `NODE_ENV=production` return 404.

---

### Phase 2: Core Persistence & Transactional Atomicity (P0 Blocker)
*Target: Restore database transactional integrity, unswallow statutory freezes, and ban ID fabrication.*

#### 2.1 Eliminate Fabricated PAN Hash (C1)
- **Where**: `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts:139-145`
- **Danger**: Corrupts `master.land_owner`, `claims.share_register`, and `citizen.account` with non-existent PAN hashes, bypassing deduplication.
- **Fix**: If `!panHash`, return `Fail('Cannot approve claim: Claimant PAN has not been verified through KYC')`. Never fabricate `hashPAN(claim.id)`.
- **Verification Test**: `tests/unit/claims/ApproveClaimUseCase.test.ts` verifying that approving an unverified claim returns a domain failure and writes nothing to `master.land_owner`.

#### 2.2 Purge Transaction Retry Outside Transaction (C3)
- **Where**: `src/infrastructure/persistence/repositories/PrismaClaimRepository.ts:468-473`
- **Danger**: On transaction abort/deadlock, re-runs non-transactionally, creating duplicate/orphaned records.
- **Fix**: Remove `catch { createdClaim = await runCreate(db); }`. If `db.$transaction` rejects, propagate the error directly.
- **Verification Test**: Mock transaction failure test ensuring error re-throws and no un-transactional execution occurs.

#### 2.3 Fail-Closed on Statutory 21-Day Publication & Freezes (C4)
- **Where**: `src/infrastructure/persistence/repositories/PrismaClaimRepository.ts:815-841`
- **Danger**: Claims advance to disbursement without the statutory 21-day public objection freeze mandated by RFCTLARR/CBA Acts.
- **Fix**: Remove empty `catch {}` blocks around `claims.workflow_freeze` and `disbursement.workflow_freeze`. Ensure execution occurs within the ambient transaction or throws on failure.
- **Verification Test**: Test verifying that database constraint failure on freeze INSERT aborts the workflow advancement.

#### 2.4 Eliminate Synthetic VIRTUAL IDs & Acreage Fallbacks (C5, C6)
- **Where**: `src/infrastructure/persistence/repositories/PrismaClaimRepository.ts:1137-1215`
- **Danger**: `VIRTUAL-...` IDs break foreign keys; acreage fallback uses gross plot area instead of claimant share; claim code fallback `FORM1-YYYY-00001` causes collision.
- **Fix**:
  1. Replace `share_reg_id: 'VIRTUAL-...'` with `is_virtual: true` and `share_reg_id: null`.
  2. If `ks.share_acres` is null, do NOT fall back to `sched.available_area` — flag candidate as incomplete.
  3. In `allocateClaimCode()`, remove count()+1 and hardcoded fallback. If `claims.allocate_claim_code` fails, throw a explicit `DatabaseError`.
- **Verification Test**: Test asserting that missing share acres returns an un-entitled status and allocation failure raises a proper exception.

#### 2.5 Stop Swallowing EventBus Failures (C9)
- **Where**: `src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts:417-419`, `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts:276-278`
- **Danger**: Claim marks approved but downstream compensation payroll and BR-2 XOR burns never run.
- **Fix**: Enforce the transactional outbox pattern or fail the use case if event publishing fails for statutory lifecycle events.
- **Verification Test**: Verify that a rejected `eventPublisher.publish` call causes `ApproveClaimUseCase` to return `Fail()`.

---

### Phase 3: Financial, Identity & Calculation Integrity (P1 Statutory Risk)
*Target: Remediate financial calculation defaults, plaintext fallback, and tally-engine bypass.*

#### 3.1 Plaintext Bank Account Fallback (H1)
- **Where**: `src/infrastructure/persistence/repositories/PrismaLandOwnerRepository.ts:173`, `ApproveClaimUseCase.ts:339`
- **Fix**: If encryption fails, throw an error. Never fall back to storing unencrypted raw account numbers in `_enc` fields.

#### 3.2 Bank Batch Fallback Elimination (H2)
- **Where**: `src/application/use-cases/disbursement/AdvanceDisbursementUseCase.ts:147-155`
- **Fix**: Reject bank batch compilation if any payee has null `account_number` or `beneficiary_name`. Disallow `'0000000000'` / `'Beneficiary'`.

#### 3.3 Statutory Solatium Multiplier Default (H3)
- **Where**: `src/infrastructure/persistence/repositories/PrismaPayrollsRepository.ts:57`
- **Fix**: Reject payroll creation if `multiplication_factor` is missing; do not silently default to `1.0000`.

#### 3.4 Direct Purchase Tally Engine Integrity (C7, C10)
- **Where**: `src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts:226-239`, `src/modules/claims/workflow/claims.guards.ts:11-25`
- **Fix**:
  1. In `MaterializeClaimUseCase`, invoke `ShareMatchService.match()` with the deed details. Do not hardcode `match_status: 'MATCH'` or `match_score: 1.0000`.
  2. In `claims.guards.ts`, update `tallyMatched` and `titleScrutinyCleared` to query `claims.share_register` and dispute tables directly rather than reading caller-provided `ctx.meta` flags.

---

### Phase 4: Dead Code Elimination & Route Deprecation (P2 Hygiene)
*Target: Safely purge orphaned use cases, broken barrels, and unrouted endpoints.*

#### 4.1 Delete Orphaned Pre-Spine Use Cases (Section 6.1)
- **Targets**:
  - `src/application/use-cases/land-acquisition/claims/AdvanceClaimWorkflowUseCase.ts`
  - `src/application/use-cases/land-acquisition/AdvanceLandAcquisitionWorkflowUseCase.ts`
  - `src/application/use-cases/paf/AdvancePafCensusWorkflowUseCase.ts`
  - `src/application/use-cases/possession/AdvancePossessionWorkflowUseCase.ts`
  - `src/application/use-cases/project/AdvanceProjectWorkflowUseCase.ts`
  - `src/application/use-cases/rnr-payrolls/AdvanceRnrAllotmentUseCase.ts`
  - `src/application/use-cases/disbursement/AdvanceDisbursementUseCase.ts`
  - `AddAreaToProjectUseCase.ts`, `AddMouzaToProjectUseCase.ts`, `GenerateFormIvCertificateUseCase.ts`, `IssuePossessionNoticeUseCase.ts`, `ForwardToHqUseCase.ts`.
- **Pre-condition**: Confirm 0 imports in `src/` and DI registrations.

#### 4.2 Fix Broken Application Barrel (Section 6.4)
- **Where**: `src/application/use-cases/index.ts`
- **Fix**: Update or delete barrel referencing non-existent paths.

#### 4.3 Deprecate/Archive Dead Route Groups (Section 6.3)
- **Targets**:
  - `/api/paf-census/` (superseded by `/api/paf/`)
  - `/api/nominees/` (superseded by `/api/nominee-pools/`)
  - `/api/schedules/` (superseded by `/api/proposals/[id]/plots/`)
  - `/api/edx/exchanges/`

#### 4.4 Clean Orphaned Migration SQL (Section 6.6)
- **Targets**: Move loose `prisma/migrations/M88*.sql`, `M89*.sql`, `M90*.sql`, `M97*.sql` into `db/migrations/archive/` so they do not confuse Prisma migration tooling.

---

### Phase 5: Documentation Synchronization & Memory Verification (P2)
*Target: Align documentation with architectural reality and update `.agent-memory/`.*

#### 5.1 Reconcile Stale Documentation
- **`docs/m3-gap.md`**: Update to reflect that `ShareMatchService` and `MaterializeClaimUseCase` exist, but require C7/C10 remediation.
- **`docs/workflow-simplification-report.md`**: Update status from "COMPLETE" to "PARTIAL — M72/M73 execution pending on secondary columns (`current_stage_cd`, `plots_locked`)".

#### 5.2 Agent Memory Regeneration & Invariant Registry
- Execute `npx tsx scripts/audit/generate-schema-memory.ts`.
- Append new invariants (BR-21 Zero Fabricated Identity, DEC-41 Fail-Closed Statutory Objections) to `.agent-memory/business-rules.md` and `.agent-memory/decisions.md`.
- Run full test suite: `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` and `npx tsc --noEmit`.

---

## 3. Verification & Safety Protocol

1. **Sandboxed Verification**: All code removals and refactorings must be verified with `npx tsc --noEmit` and relevant Vitest test suites.
2. **Zero Inlined Roles/Permissions**: In accordance with project rules, all auth guards must use `hasRole`, `hasPermission`, and `authorizeApi`.
3. **No Database Auto-Migration**: No direct `prisma migrate dev`. Any schema changes required for @@ignore models must be authored as explicit manual scripts.
