# Research Report: "Register Land Share Entry showing already CONFIRMED plots share claimed"

## 1. Executive Summary

When inspecting the **"Register Land Share Entry"** panel and Proposal Share Register (`/claims/share-register`), users observe that land plots whose shares have already reached **`CONFIRMED`** status are counted or displayed as **`Claimed`** (or flagged as `Already Claimed` when attempting to register or claim a share).

This behavior is **both an intentional statutory anti-fraud guard and a UI metric aggregation pattern**:

1. **Statutory Anti-Double-Claim Guard (Contract C1/C2, BR-2, BR-8)**:
   - Once a plot share in `claims.share_register` is claimed via a Citizen Form-I claim and passes statutory 21-day public notice clearance without objections (`claims.notification_publication`), its status transitions from `CLAIMED` to `CONFIRMED`.
   - A `CONFIRMED` share is a permanently verified, legally locked entitlement. Under statutory anti-fraud rules, it cannot be claimed a second time, nor can an unclaimed duplicate share entry be registered on the same parcel. Any attempt in the wizard or register to view or re-claim this slice flags it as `Already Claimed` (`row.share_status !== 'UNCLAIMED'`).

2. **Repository KPI Aggregation Logic (`PrismaShareRegisterRepository.ts:349`)**:
   - In `PrismaShareRegisterRepository.getShareRegisterView()`, the KPI metric for `claimedShares` is explicitly computed as:
     ```ts
     const claimedCount = rawEntries.filter((r) => ['CLAIMED', 'CONFIRMED', 'PAID'].includes(r.share_status)).length
     ```
   - In `ShareRegisterPanel.tsx:585-597`, the KPI stat card is labeled **"Claimed / Auto-Claimed"** and displays `{kpi.claimedShares + kpi.autoClaimedShares}` with the breakdown `{kpi.autoClaimedShares} Govt · {kpi.claimedShares} Citizen`.
   - Because `CONFIRMED` and `PAID` shares are grouped under `claimedShares` rather than having their own separate KPI metric card, all confirmed plots are presented under the "Claimed" umbrella.

---

## 2. Codebase Structure & Component Tracing

### 2.1 "Register Land Share Entry" Component
- **File**: `src/shared/components/coalrr/claims/ShareRegisterPanel.tsx`
- **Line 318**: Form section header:
  ```tsx
  <SectionCard
    title="Register Land Share Entry"
    icon={Plus}
    description="Register a landowner or government department parcel share for this acquisition proposal (M3 Bridge)."
    contentClassName="pt-4"
  >
  ```
- **Line 412–435**: The Plot Selection dropdown (`Select Plot from Land Schedule *`) populates from `data.plot_schedules` (all plot schedules for the proposal).
- **Line 665–680**: Toggled by the `"Add Share Entry"` button in the Proposal Share Register list view.

### 2.2 Form-I Wizard & Plot Candidate Search
- **File**: `src/shared/components/coalrr/claims/FormIWizardForm.tsx`
- **Line 1134–1136 & Line 2090–2105**:
  ```tsx
  row.share_status !== 'UNCLAIMED' && (
    <span>(Already Claimed)</span>
  )
  ```
  Candidate plot slices returned by `/api/claims/plot-search` that are in `CLAIMED`, `CONFIRMED`, or `PAID` status are explicitly labeled `(Already Claimed)`.

---

## 3. Database Schema & Lifecycle Analysis

### 3.1 Tables Involved
| Table | Role | Key Columns |
|---|---|---|
| `acquisition.plot_schedule` | Master land schedule for proposal | `schedule_id`, `plot_no`, `to_be_acquired_area`, `total_ror_area`, `available_area`, `acq_status` |
| `claims.share_register` | Authoritative M2 $\rightarrow$ M3 share allocation bridge | `share_reg_id`, `proposal_id`, `schedule_id`, `plot_id`, `owner_id`, `share_status`, `claim_id`, `register_locked_ts` |
| `claims.form_i_claim` | Citizen claim record | `id`, `claim_code`, `share_reg_id`, `state`, `match_status` |
| `claims.form_i_claim_plot` | Per-plot claim detail & acreage | `claim_id`, `plot_id`, `share_reg_id`, `own_share_acres`, `opted_monetary_in_lieu` |
| `employment.nominee_pool_contribution` | Pledged share for employment | `pool_id`, `share_reg_id`, `share_acres`, `status` |

### 3.2 SSoT State Machine for `claims.share_register.share_status`
The lifecycle of a share entry follows strict statutory progression:
1. **`UNCLAIMED`**: Created during RoR schedule population or parcel release (`PopulateShareRegisterUseCase.ts:242` or `ReleasePlotsToM3UseCase.ts:158`). Awaiting citizen Form-I submission.
2. **`CLAIMED`**: Citizen submits Form-I matching this slice, or Legal/ECL Officer approves title scrutiny (`ApproveClaimUseCase.ts:244`, `PrismaClaimRepository.ts:1142`). Linked to `claim_id`.
3. **`CONFIRMED`**: Statutory 21-day public notice window (`claims.notification_publication`, BR-8) expires with zero active grievances (`form3WindowExpirySweep.job.ts:271`). The claim transitions to `PaymentEligible` and the share is set to `CONFIRMED`.
4. **`PAID`**: Final compensation disbursed by M8 / Financial Ledger (`disbursement.order_line`).
5. **`AUTO_CLAIMED`**: Government/Forest Department lands that skip citizen claims (`PrismaShareRegisterRepository.ts:455`).

---

## 4. Why Does "Register Land Share Entry" Show Confirmed Plots Share as Claimed?

### Fact 1: `CONFIRMED` implies `CLAIMED` in the statutory domain
A parcel cannot reach `CONFIRMED` without first being `CLAIMED` by a titleholder and cleared through title scrutiny and public notice. Once `CONFIRMED`, the land entitlement is fully vested in that claimant.

### Fact 2: Anti-Fraud Double-Award & Double-Claim Invariant
- **Rule BR-3 & Phase 2 Guard (`db/m3.md:220`)**:
  `"one ACTIVE claim per row: partial UNIQUE(share_reg_id) WHERE active... second claimant on an already-claimed row enters grievance"`.
- If an operator tries to add another share entry for a plot where the entire `to_be_acquired_area` is already allocated and confirmed, allowing another claim would violate the statutory closure invariant $\sum \text{Shares} \le \text{Available Area}$ (BR-30, `PopulateShareRegisterUseCase.ts:280`).

### Fact 3: KPI Metrics Calculation in `PrismaShareRegisterRepository.ts:349`
In the backend repository query:
```typescript
// PrismaShareRegisterRepository.ts:349-351
const claimedCount = rawEntries.filter((r) => ['CLAIMED', 'CONFIRMED', 'PAID'].includes(r.share_status)).length
const unclaimedCount = rawEntries.filter((r) => r.share_status === 'UNCLAIMED').length
const autoClaimedCount = rawEntries.filter((r) => r.share_status === 'AUTO_CLAIMED').length
```
In `ShareRegisterPanel.tsx:585-596`:
- Metric 3: **"Claimed / Auto-Claimed"** = `kpi.claimedShares + kpi.autoClaimedShares`
- Subtitle: `kpi.autoClaimedShares Govt · kpi.claimedShares Citizen`
- Because `CONFIRMED` entries are counted in `claimedShares`, the UI aggregates them into the "Claimed" count. There is currently no 5th card dedicated to `Confirmed Shares` (even though the table filter at line 634 and badge at line 801 correctly support filtering and displaying `CONFIRMED`).

### Fact 4: Employment & Nominee Pooling Interaction
In `CheckNominationEligibilityUseCase.ts:62`:
```typescript
if (!['CONFIRMED', 'PAID'].includes(shareInfo.shareStatus)) {
  return Result.ok({ eligible: false, reason: 'nomination.share_not_confirmed' });
}
```
Only `CONFIRMED` shares can be pledged to the Nominee Pool. Once pledged, `CreateNomineePoolUseCase.ts:103` enforces double-pledge prevention (`employment.share_already_pledged`).

---

## 5. Conclusion & Recommendations

| Item | Assessment |
|---|---|
| **Is this an anti-fraud guard?** | **YES.** A CONFIRMED plot share is already legally claimed, vetted, and confirmed. It must not be re-registered or double-claimed. |
| **Is there a presentation gap?** | **YES.** In `ShareRegisterPanel.tsx`, KPI Card 3 combines `CLAIMED`, `CONFIRMED`, and `PAID` into a single "Claimed / Auto-Claimed" metric. Adding a dedicated KPI card or badge breakdown for `CONFIRMED` (`kpi.confirmedShares`) would prevent user confusion between pending `CLAIMED` shares and finalized `CONFIRMED` shares. |
