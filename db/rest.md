The resettlement side works as a **statutory asset-driven payroll** keyed off the PAF family — plots aren't picked by an algorithm, they're an *entitlement option* gated by the family's classification. Here's the full chain as designed in PRD v3 / `paf.md` / DEC-36 / BR-46.

## 1. Eligibility gate: "Displaced" vs "Affected" (BR-46)

The PAF family carries a classification flag derived at census lock. **Only `Displaced` families can receive a colony plot.**

| Classification | Trigger | Plot entitlement | Shifting allowance |
|---|---|---|---|
| **Displaced** | Loss of residential dwelling / homestead structure (`paf.paf_asset` of class `STRUCTURE` marked demolished/vacated on acquired land) | ✅ Plot OR cash-in-lieu | ✅ ₹50,000 |
| **Affected** | Lost only agricultural / tenancy land (no homestead loss) | ❌ Barred by statute | ❌ Barred |

This is enforced inside `RnrEntitlementCalculationService` — the service reads the family's asset roster from `paf.paf_asset` and refuses to emit a housing entitlement line for `Affected` families. So the **asset survey in M6 determines plot eligibility**, not a separate "plot allotment" workflow.

## 2. The trigger chain M3 → M6 → M7

```
M3 Form-I claim reaches 'PaymentEligible'  (claim_state on claims.form_i_claim)
  │ TransitionClaimStateUseCase emits CLAIM_PAYMENT_ELIGIBLE (event #7 in event-bus)
  ▼
onClaimPaymentEligible.reaction.ts  →  PromoteVerifiedClaimantUseCase (idempotent)
  │ Creates paf.paf_family in 'AWAITING_CENSUS' state, category='LANDOWNER', pan_verified=true
  │ Pre-populates owner_id from master.land_owner (first-write-wins PAN backfill)
  │ Issues IDENTITY PAF Card immediately
  ▼
Surveyor / agency completes 5-step census wizard (Identification → Members → Assets → Socio-Economic → Review)
  │ MergeCensusIntoPafUseCase reconciles members + assets without mutating claimant identity
  │ SatelliteFreezeDiffService flags suspicious structures (built_ts > satellite_freeze.captured_ts)
  ▼
LockPafCensusUseCase  →  paf.paf_family.census_state = 'LOCKED' (terminal)
  │ Guards: pan_verified=true, zero unresolved FLAGGED assets, FULL card generated
  │ Emits PafCensusLockedEvent / CENSUS_LOCKED (event #5)
  ▼
PopulateRnrPayrollLinesUseCase reacts  →  builds rnr.rnr_award_payroll + rnr.rnr_payroll_line rows
```

**Key point:** the PAF is created **per family head** (`paf_id`), not per plot. A family may have assets across multiple acquired plots — those collapse into one PAF, one R&R payroll, one (potential) colony plot.

## 3. Asset → payroll line idempotency (C10b)

This is the bridge between PAF and the R&R payroll:

```
paf.paf_asset (one per physical structure/tree/crop/water-source)
   ↓ 1:1
rnr.rnr_payroll_line  (UNIQUE(paf_asset_id)  — DB-enforced)
```

Each physical asset produces **exactly one** R&R payroll line. The unique constraint on `paf_asset_id` is the idempotency guarantee — same asset can never be compensated twice, even across re-runs of `PopulateRnrPayrollLinesUseCase`. The line carries the entitlement type (housing / shifting / subsistence / cattle-shed / vulnerability) and the computed amount (Banker's Rounding, 2 dp).

The housing entitlement is itself a payroll line — when the family opts for **physical plot**, the line links to `rnr.colony_plot`; when they opt for **cash-in-lieu**, the line carries the cash amount (₹3,00,000 rural / ₹5,00,000 urban) with no plot link.

## 4. The 1-Plot-per-PAF invariant (BR-46, DEC-36)

```
rnr.colony_plot
  ├── plot_id           (PK — physical colony plot identifier)
  ├── paf_id            (FK → paf.paf_family.paf_id, NULLABLE when AVAILABLE)
  ├── area_m2           (100 rural / 50 urban statutory)
  ├── status            (AVAILABLE → ALLOTTED → [handover])
  └── UNIQUE(paf_id)    (or application-level check that fails with FAMILY_ALREADY_ALLOTTED)
```

The invariant: **at most one `colony_plot` row per `paf_id`**. Re-allotment attempts fail-closed with `FAMILY_ALREADY_ALLOTTED`. So the plot assignment is essentially a one-shot write — once `paf_id` is set on a `colony_plot` row, that family cannot be allotted another plot anywhere (across all ECL projects, since `paf_id` is globally unique).

The choice between physical plot and cash-in-lieu is recorded where the family declared it — most naturally on **Form-I Field 15 (per plot)** or in the **socio-economic step of the PAF census** (`paf_family.socioeconomic` JSONB). The `RnrEntitlementCalculationService` reads that choice to decide whether to allocate a `colony_plot` row or emit a cash line.

## 5. Plot inventory provenance (gap to confirm)

The PRD lists `rnr.colony_plot` as a table but **does not document**:
- Who seeds the plot inventory (presumably a resettlement colony master, possibly per-project)
- The `AVAILABLE → ALLOTTED` lifecycle and whether allotment is manual (officer picks plot #) or allocation-ordered (FIFO by PAF lock timestamp)
- Whether the same `colony_plot` table holds both rural (100 m²) and urban (50 m²) inventory with a discriminator
- Whether allotment happens at R&R award approval (`ApproveRnrAwardPayrollUseCase`) or at disbursement

This is the **single biggest unverified area** in the resettlement design — the invariant is clear (1 plot per PAF), but the allotment mechanism is not specified end-to-end.

## 6. Convergence into payment (Pillar 4)

Once `rnr.rnr_award_payroll.state = 'RnRAwardApproved'` (C10), the R&R side is convergence-ready. At M8 disbursement:

```
Pillar 1: payroll.compensation.state        = 'AwardPublished'           (M4)
Pillar 2: claims.form_i_claim.claim_state   = 'PaymentEligible'          (M3)
Pillar 3: plot_schedule.poss_status          = 'TAKEN' OR DP deed bypass  (M5)
Pillar 4: paf.paf_family.census_state        = 'LOCKED'                  (M6)
        + rnr.rnr_award_payroll.state         = 'RnRAwardApproved'         (M7)
```

When the disbursement batch settles, `EXECUTED`/`RECONCILED` status on `disbursement_order` releases the cash entitlements (shifting, subsistence, cattle-shed, vulnerability, or cash-in-lieu-of-house). **The physical colony plot itself is not "paid" through disbursement** — it's already been allotted on the R&R side at award approval; the cash side only settles the monetary entitlements.

## Summary in one diagram

```
                  ┌─────────────────────────────────────────────┐
                  │ paf.paf_family (LOCKED)                      │
                  │   classification: DISPLACED | AFFECTED      │
                  │   paf_id (globally unique)                  │
                  └────────┬────────────────────────────────────┘
                           │
              ┌────────────┴───────────────────────┐
              │ RnrEntitlementCalculationService  │
              │  reads assets + classification    │
              └────────────┬──────────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
   DISPLACED            DISPLACED          AFFECTED
   opts plot            opts cash          (any)
        │                  │                  │
        ▼                  ▼                  ▼
  rnr.colony_plot    rnr.rnr_payroll_line   rnr.rnr_payroll_line
   paf_id UNIQUE     type=HOUSING_CASH      type=SUBSISTENCE/CATTLE/
   FAMILY_ALREADY    amount=₹3L/₹5L         VULNERABILITY (no housing)
   _ALLOTTED guard   (Banker's 2dp)         (Banker's 2dp)
        │                  │                  │
        └────────┬─────────┴──────────────────┘
                 ▼
        rnr.rnr_award_payroll  →  'RnRAwardApproved'  (C10)
                 │
                 ▼
        ConvergenceGate (M8)  →  disbursement batch settles cash lines
```

## Open questions you should resolve in the M7 module doc

1. **`colony_plot` lifecycle & seeding** — who seeds inventory, who picks which plot, FIFO vs manual?
2. **Plot-vs-cash choice source of truth** — Form-I Field 15, PAF census socio-economic step, or R&R payroll line attribute?
3. **Allotment trigger point** — at `ApproveRnrAwardPayrollUseCase` (CMD sanction) or at disbursement settlement?
4. **PAF ID format** — `paf.md` Phase 3 still describes `XXXX-AAAA-XXXX-XXXX` hex card format, but PRD v3 (DEC-31, BR-36) ratifies the 16-digit numeric `4-11-1` Verhoeff structure. Which is the live implementation? This affects the `colony_plot.paf_id` FK type.
5. **Cross-project allotment check** — BR-46 says "at most once per PAF family head"; is the uniqueness check global across all ECL projects, or scoped per project? `paf_id` is globally unique, so a DB-level `UNIQUE(paf_id)` on `rnr.colony_plot` would naturally enforce global uniqueness — but this needs confirmation.

Want me to add an M6→M7→colony-plot review prompt to the e2e checklist (similar to the M1→M3 one) so an auditor can verify each of these in the codebase?

Let me pull the exact M6→M7 sections from the PRD-TRD v5.0 so the explanation matches the document precisely.
Here's the full M6 → M7 story exactly as specified in the v5.0 document (Chapters 9.8–9.16, 16.4, and the event map) — step by step.

## 1. What M6's lock actually does

The PAF census machine (`PAF_CENSUS`, entity `paf.paf_family`) is a stepper to a locked register:

| Step | Desk | Guards on the leaving edge |
|---|---|---|
| Family created (reaction or field survey) | Colliery Manager | – |
| Members & demographics | DEO + Colliery Manager | `membersVerified` (every head PAN-verified) |
| Asset inventory | DEO + Colliery Manager | `assetsRecorded` (flagged assets resolved) |
| Card issuance | Colliery Manager | `docsVerified` |
| **LOCKED** (terminal) | Colliery Manager | `membersVerified`, `assetsRecorded` |

The lock hop is one `route()` transaction: state → LOCKED, ledger row appended, and the outbox emits **`CENSUS_LOCKED`**. Per the event map, that one event wakes **M7 and M8**: *R&R payroll lines populated; convergence pillar satisfied; displaced set derived for allotment.*

## 2. What happens the moment the census locks

A single-writer reaction consumes `CENSUS_LOCKED` and does two things, both **idempotent** (replayed events can't duplicate anything):

1. **M7 payroll lines are populated** — one entitlement line per family asset, unique per asset, derived from census facts. Nobody types a roster.
2. **One `PendingAllotment` process per displaced family** is created via `engine.create` (RNR_ALLOTMENT machine). *Displaced* strictly means **homestead (residence) loss** — families losing only farmland are "affected" and statutorily barred from housing packages.

From that instant, **two parallel tracks** run and meet exactly once:

```
CENSUS_LOCKED (M6)
   ├── M7  RNR_PAYROLL ......... the money  (rnr.rnr_award_payroll + payroll_line)
   ├── RNR_ALLOTMENT ........... the plot   (one process per family)
   └── M8  pillar 4 of the convergence gate now reads "census locked" per payee
                    │
        R&R award approval edge:
        allChildrenIn(RNR_ALLOTMENT, [Allotted, PlotOptedOut])
```

## 3. Tables involved

| Area | Tables |
|---|---|
| Spine | `process`, `workflow_action` (ledger) |
| Census (M6) | `paf.paf_family` — members, assets, displaced flag, PAN |
| R&R payroll (M7) | `rnr.rnr_award_payroll`, `rnr.payroll_line`, `vulnerability_rate` |
| Plot allotment | `process` rows on `paf_family`; `colony`, `colony_plot` (unique nullable `paf_id`), `colony_land_parcel` |
| Checklist service | `checklist_submission` — **kept, service-owned**, exposed to the engine as the `checklistDone` guard |
| Documents | document tables (`docsVerified`) |
| Finance | budget head tables (`fundsAvailable`) |
| Plumbing | `outbox_events` (exactly one event type from the engine: `WORKFLOW_ROUTE_CHANGED`) |

## 4. How the R&R payroll is built (M7 machine: 8 states, `Building` → `RnRAwardApproved`)

1. **Build** — lines populated automatically by the census reaction (one per family asset).
2. **Entitlement computation** — per the CIL R&R Policy 2012 scale, Banker's Rounding to two decimals: housing (plot 100 m² rural / 50 m² urban **OR** cash in lieu ₹3,00,000 / ₹5,00,000), shifting ₹50,000, subsistence ₹36,000, cattle-shed/artisan ₹25,000, vulnerability grant ₹50,000. Guard: `entitlementCalculated`.
3. **Award assembled at GM LRE** — but the award edge carries `allChildrenIn(RNR_ALLOTMENT, [Allotted, PlotOptedOut])`: **every family's plot-or-cash choice must be resolved first.** If the colony runs out of plots, `supplyAvailable` fails by name, the family's file waits, and the award is blocked — shortage is visible, not silent.
4. **Award approved** — `fundsAvailable` also on the edge. The approval transaction records `RnRAwardApproved`, fires `RNR_PAYROLL_APPROVED`, and **in the same transaction** writes `colony_plot.paf_id` and flips the plot **Vacant → Allotted** — a plot can never be promised twice (physical rule: unique nullable `paf_id`, failure `FAMILY_ALREADY_ALLOTTED`).

## 5. Verification: forward & return, with checklist

**FORWARD** — one click runs the eight gates inside one transaction:

1. Login → 2. permission key of the edge → 3. scope (org ∧ entity) → 4. edge exists from this state → 5. justification ≥ 20 chars → 6. **guards run live**: `checklistDone`, `docsVerified`, `entitlementCalculated`, `allChildrenIn`… — any failure is a `409` with named codes → 7. state advances, claim clears, ledger row + outbox commit together → 8. inboxes/timeline refresh.

The checklist data flow is the key point: the officer ticks items → rows land in **`checklist_submission` inside the checklist service's own transaction** → the `checklistDone` guard *reads* them at the next hop. **The spine never stores checklist state.** And the readiness panel (`GET /process/:id/readiness`) evaluates the *same* guard functions in preview mode — so the officer sees exactly which checklist items are pending before acting, and that panel can never disagree with the engine or go stale.

**RETURN** — the return edge carries `guards: []` **by design**: a file comes back precisely *because* something is missing, so gating the return would deadlock the file. Permission, scope and the ≥20-char justification still apply. The file reappears in the origin desk's derived inbox, the officer fixes the checklist/documents, and re-submits forward.

**The allotment machine shows both paths in five states** (`16.4`): `PendingAllotment` (Land Officer desk, editable) → FORWARD with `plotChosen`, `sizeClassMatches`, `supplyAvailable` → `AllotmentReview` (GM LRE) → FORWARD with `onePlotPerPaf` → `Allotted` (terminal, statusSync `PLOT_ALLOTTED`); or RETURN → `PlotOptedOut` (terminal, `CASH_IN_LIEU`) when the family prefers money.

## 6. After M7: the handoff to money

`RNR_PAYROLL_APPROVED` → M8 authorizes the lines into disbursement batches. Still **no rupee moves** until the 4-way convergence holds for that payee: award published ∧ claim payment-eligible ∧ possession taken (or DP deed registered) ∧ **census locked** — asserted by the disbursement service in its own transaction, with every missing pillar named (`missing_pillars`). Then release with the SHA-256 idempotency key, settle, and `DISBURSEMENT_SETTLED` promotes claims to Paid and registers the cash-in-lieu burn.

Want me to add this as a diagram (M6 → M7 → RNR → M8 with tables and guards) into the document, or keep it as a chat explanation?
