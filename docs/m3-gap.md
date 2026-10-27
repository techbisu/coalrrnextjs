Invoked subagent

I have engaged a specialized **Master Data & Domain Mathematics** subagent to map out the exact database storage topology, primary key reuse cascades, deduplication guards, and mathematical closure formulas.

The subagent is currently:
1. Mapping the exact physical storage tables in the `master` schema (`master.land_plot`, `master.land_owner`, `master.khatian`, `master.khatian_share`).
2. Tracing the primary key reuse cascade (`plot_id`, `owner_id`, `khatian_id`, `share_reg_id`) down through `acquisition`, `claims`, `payroll`, `disbursement`, and `employment`.
3. Detailing the exact deduplication mechanics (natural keys, unique constraints, and pessimistic row locks).
4. Breaking down the mathematical calculations (`Decimal.js` per-plot closure, Golden Invariant `BR-9` $B + C \equiv T$, and fractional share reconciliation).

I will present the complete architectural breakdown as soon as the subagent finishes.

# Master Data Storage, Primary Key Reuse, Deduplication & Mathematical Invariants

---

## 🏛️ 1. WHERE is the Master Data Physically Stored?

In the COALRR architecture, all cadastral assets, civil ownership records, and tenancy slices are stored strictly in the **`master` PostgreSQL schema**. These four tables serve as the single source of truth across all 13 schemas:

```
                                  MASTER SCHEMA (SSoT)
 ┌────────────────────────────────────────────────────────────────────────────────────────┐
 │ 1. master.land_plot      │ PK: plot_id (BigInt, Identity)                              │
 │    The Cadastral Plot    │ UNIQUE (mouza_lgd, plot_ty, plot_number, bata_no)           │
 ├──────────────────────────┼─────────────────────────────────────────────────────────────┤
 │ 2. master.land_owner     │ PK: owner_id (UUID)                                         │
 │    The Legal Person      │ UNIQUE (pan_hash) [HMAC-SHA256 of PAN]                      │
 ├──────────────────────────┼─────────────────────────────────────────────────────────────┤
 │ 3. master.khatian        │ PK: khatian_id (UUID)                                       │
 │    The Tenancy Record    │ Composite Natural Key: (plot_id, khatian_no)                │
 ├──────────────────────────┼─────────────────────────────────────────────────────────────┤
 │ 4. master.khatian_share  │ PK: share_id (UUID)                                         │
 │    The Undivided Slice   │ UNIQUE (khatian_id, owner_id) WHERE status = 'ACTIVE'       │
 └────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 🔗 2. HOW are These Same Primary Keys Reused Everywhere?

No statutory module (Acquisitions, Claims, Payroll, Disbursements, Employment) ever generates synthetic IDs for land, owners, or khatians. Instead, the exact same primary keys cascade through foreign keys across the system:

```mermaid
flowchart TD
    LP["master.land_plot<br/><b>PK: plot_id (BigInt)</b>"]
    LO["master.land_owner<br/><b>PK: owner_id (UUID)</b>"]
    KH["master.khatian<br/><b>PK: khatian_id (UUID)</b>"]
    KS["master.khatian_share<br/><b>PK: share_id (UUID)</b>"]
    
    PS["acquisition.plot_schedule<br/>FK: plot_id"]
    SR["claims.share_register<br/><b>PK: share_reg_id (String)</b><br/>• FK plot_id<br/>• FK owner_id<br/>• FK khatian_id"]
    FIC["claims.form_i_claim<br/>• FK owner_id<br/>• FK share_reg_id"]
    
    CPL["payroll.compensation_payroll_line<br/>FK: share_reg_id (1:1 Unique)"]
    DOL["disbursement.order_line<br/>FK: share_reg_id (RESTRICT)"]
    NPC["employment.nominee_pool_contribution<br/>FK: share_reg_id"]
    XOR["disbursement.exhaust_for_monetary()<br/>Target: share_reg_id (BR-2 XOR Burn)"]
    
    LP -->|FK plot_id| PS
    LP -->|FK plot_id| KH
    LP -->|plot_id| SR
    
    LO -->|FK owner_id| KS
    LO -->|owner_id| SR
    LO -->|owner_id| FIC
    
    KH -->|FK khatian_id| KS
    KH -->|khatian_id| SR
    
    PS -->|schedule_id| SR
    
    SR -->|share_reg_id| CPL
    SR -->|share_reg_id| DOL
    SR -->|share_reg_id| NPC
    SR -->|share_reg_id| XOR
```

### The Universal Entitlement Bridge: `share_reg_id`
`claims.share_register` acts as the universal bridge linking the physical land parcel to all financial, award, and employment calculations:
1. **Compensation Payroll**: `payroll.compensation_payroll_line.share_reg_id` carries a unique constraint (`uq_compensation_payroll_line_share`), guaranteeing that **only one compensation award** is ever computed for a given land share.
2. **Direct Bank Disbursement**: `disbursement.order_line.share_reg_id` enforces a foreign key with `ON DELETE RESTRICT`, preventing uncoordinated updates or deletions while an RTGS payment order is active.
3. **Employment Nominee Pool**: `employment.nominee_pool_contribution.share_reg_id` tracks pooled acreage toward the 2.0-acre job threshold.
4. **Statutory XOR Entitlement Burn (`BR-2`)**: When cash compensation is disbursed (`monetary_in_lieu = true`), `disbursement.exhaust_for_monetary(p_share_reg_id)` transitions `share_status = 'EXHAUSTED_MONETARY'`, permanently revoking any associated employment quota.

---

## 🛡️ 3. HOW is Duplication Checked & Prevented?

### A. Database-Level Unique Constraints (The Relational Hard Gates)
- **Zero Duplicate Plots**: `master.land_plot` enforces `UNIQUE (mouza_lgd, plot_ty, plot_number, bata_no)`. A plot (e.g. Salanpur Mouza, LR, Plot 215, Bata "") can only exist once in the entire company database.
- **Zero Duplicate Owners**: `master.land_owner` enforces `UNIQUE (pan_hash)`. Identity is anchored by deterministic HMAC-SHA256. Two records with the same PAN cannot be inserted.
- **Zero Duplicate Active Slices**: `master.khatian_share` enforces a partial unique index:
  ```sql
  CREATE UNIQUE INDEX uq_khatian_owner_active 
    ON master.khatian_share (khatian_id, owner_id) 
    WHERE (status = 'ACTIVE');
  ```
  An owner cannot hold duplicate active slices in the same Khatian.

### B. The Get-or-Create Resolution Algorithm (With Row Locking)
When new acquisition schedules or deeds arrive, the system never executes blind inserts. It runs get-or-create resolution under a pessimistic row lock inside our ambient transaction manager:

```sql
-- 1. Pessimistic Row Lock on target master plot
SELECT plot_id, total_ror_area 
FROM master.land_plot 
WHERE mouza_lgd = $1 AND plot_ty = $2 AND plot_number = $3 AND bata_no = $4
FOR UPDATE;

-- 2. If missing, insert atomically (concurrency safe)
INSERT INTO master.land_plot (mouza_lgd, plot_ty, plot_number, bata_no, total_ror_area, entry_by)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (mouza_lgd, plot_ty, plot_number, bata_no)
DO UPDATE SET updt_ts = date_part('epoch', now())
RETURNING plot_id;
```

### C. Identity Conflict Guard (Fraud & Impersonation Prevention)
When a citizen claims a plot share:
1. The claimant's PAN is hashed using HMAC-SHA256 (`pan_hash`).
2. If `master.land_owner` already has a record for the seller/recorded owner:
   - **If hashes match**: Verified cleanly as `RECORDED_OWNER`.
   - **If hashes do NOT match**: Automatic fraud block (`ERR_IDENTITY_CONFLICT`). The claimant must either furnish verified legal heir certificates (`SUCCESSOR_LEGAL_HEIR`), or the claim is routed to the Legal Scrutiny Tribunal path (`BR-13`).

---

## 📐 4. Business Logic & Mathematical Calculations ("calculation2")

All calculations are enforced with **`Decimal.js`** using arbitrary-precision math (4 decimal places: `Decimal(12, 4)` for acreage, 2 decimal places: `Decimal(15, 2)` for currency), avoiding IEEE-754 floating-point errors.

### Invariant 1: Per-Plot Closure Invariant
For any plot, the sum of all individual tenancy shares cannot exceed the gross cadastral area:
$$\sum_{i=1}^{n} \text{share\_acres}_i \le \text{total\_ror\_area}$$
Before a new share or deed is materialized, the system evaluates:
```ts
const existingAcres = await getExistingMaterializedShares(plotId, tx);
const totalWithNewClaim = Decimal.add(existingAcres, incomingClaimAcres);

if (totalWithNewClaim.greaterThan(plot.total_ror_area)) {
  throw new DomainError('ERR_PLOT_OVERCLOSURE', 
    `Cumulative shares (${totalWithNewClaim}) exceed gross plot area (${plot.total_ror_area})`
  );
}
```

---

### Invariant 2: Statutory Golden Invariant $B + C \equiv T$ (BR-9)
Every plot schedule in an acquisition proposal maintains a mathematical balance between previously purchased area ($P$) and currently proposed area ($C$):

```
       GROSS ROR PLOT AREA (T)
 ┌──────────────────────┬────────────────────────┐
 │   PREVIOUSLY OWNED   │    TO BE ACQUIRED      │
 │        Area P        │      Area (T - P)      │
 │     [Annexure B]     │      [Annexure C]      │
 └──────────────────────┴────────────────────────┘
```

In `acquisition.plot_schedule`, these are implemented as **PostgreSQL Stored Generated Columns**:
```sql
available_area NUMERIC(12,4) GENERATED ALWAYS AS (
  total_ror_area - previously_purchased_area
) STORED,

annexure_state VARCHAR(1) GENERATED ALWAYS AS (
  CASE
    WHEN (previously_purchased_area = 0) THEN 'A'
    WHEN (previously_purchased_area = total_ror_area) THEN 'B'
    ELSE 'C'
  END
) STORED
```

**The Statutory Balance Equation**:
$$\sum \text{Annexure B Area} + \sum \text{Annexure C Area} \equiv \sum \text{Gross RoR Area } (T) \quad (\pm 0.0000 \text{ acres})$$

---

### Invariant 3: Fractional Share Reconciliation
In revenue records, landowners often hold undivided fractional shares (e.g. $1/3$, $5/16$ annas). The system derives exact acreage using banker's rounding to 4 decimal places:
$$\text{Share Acres} = \text{Decimal}(\text{total\_ror\_area}) \times \frac{\text{Decimal}(\text{numerator})}{\text{Decimal}(\text{denominator})}$$

---

### Invariant 4: Nominee Pool Aggregation (BR-10)
When co-sharers or family members pool land for employment benefits:
$$\text{Pooled Acreage} = \sum_{c \in \text{Active Contributions}} c.\text{share\_acres}$$
When $\text{Pooled Acreage} \ge 2.0000\text{ acres}$, the status transitions to `THRESHOLD_MET`, unlocking the statutory employment application.

---

## 🏁 Summary

| Area | Solution |
| :--- | :--- |
| **Where Master Data Lives** | `master.land_plot`, `master.land_owner`, `master.khatian`, `master.khatian_share`. |
| **How PKs Are Reused** | `plot_id`, `owner_id`, `khatian_id` flow directly into `acquisition` and `claims`. `share_reg_id` bridges `claims` &rarr; `payroll` &rarr; `disbursement` &rarr; `employment`. |
| **Deduplication** | Enforced at the DB level (`uq_land_plot`, `land_owner_pan_hash_key`, `uq_khatian_owner_active`) and resolved via get-or-create with `SELECT ... FOR UPDATE` row locks. |
| **Calculations** | Per-plot closure ($\sum \text{shares} \le \text{total\_ror\_area}$) and Golden Invariant $B + C \equiv T$ evaluated with `Decimal.js` and stored generated columns. |

I have initiated an in-depth audit of **Module M3 (Citizen Claims, Form-I, Share Register, Title Scrutiny, & Landholder Verification)** via a specialized subagent.

The subagent is currently:
1. Mapping all existing M3 code assets across the application, domain, infrastructure, API, and presentation layers (including `form_i_claim`, `form_i_claim_plot`, `share_register`, and `objection` models).
2. Documenting **what is already completed and functional** (Form-I citizen intake, KYC / PAN verification, Nomination Form-D, basic scrutiny approval, and Tribunal transformation).
3. Performing a gap analysis on **what still needs to be implemented** (the Family B `MaterializeClaimFirstUseCase`, decoupling eager share creation from `SubmitClaimUseCase`, the dual-mode Tally Engine, the 60-Day Unclaimed Tribunal Sweep, the Legal Title Scrutiny Workbench, and the dual-mode Share Register Desk).
4. Formulating a prioritized implementation roadmap to bring Module M3 to 100% production readiness.

I will deliver the complete audit report as soon as the subagent finishes.

# Module M3 Audit: Citizen Claims, Share Register & Title Scrutiny

Following [`AGENTS.md`](file:///d:/coalrrnextjs/AGENTS.md) and the binding v2 specification ([`db/m3.md`](file:///d:/coalrrnextjs/db/m3.md)), an exhaustive audit of **Module M3** was conducted across the database, domain layer, API routes, and presentation views.

---

## 📊 1. Executive Status & Maturity Score: 31%

Module M3 currently has a **functional 5-step citizen UI wizard and basic legal scrutiny screens**, but diverges from the binding §0 Identity Architecture and contains significant architectural debt:

* **The Core Architectural Flaw**: Current code treats Form-I as an isolated intake form that eagerly fabricates synthetic `share_register` rows from unverified citizen input, rather than acting as a **bridge between pre-populated land records and verified citizen identities via a Tally Engine**.
* **Clean Architecture Violations**: Several M3 routes execute direct Prisma queries bypassing use cases (violating DEC-16), lack ambient transaction rollback support (violating DEC-17), and swallow errors with silent `catch {}` blocks.

### Maturity Scorecard by Sub-System

| Sub-System | Maturity | Status | Primary Deficiencies |
|---|:---:|:---:|---|
| **1. Citizen Intake & Form-I Wizard** | **70%** | 🟡 Functional | Working 5-step UI wizard with citizen sessions. Missing Path B pre-populated plot selection. |
| **2. Share Register (The Bridge)** | **30%** | 🔴 Critical Defect | Physical table exists, but lacks dedicated `IShareRegisterRepository`. `SubmitClaimUseCase` directly mints unverified register rows from citizen input. |
| **3. Claim Tally Engine (`ShareMatchService`)** | **0%** | 🔴 Missing | **No code exists.** Missing hard-key matching (`khatian_no` + acreage $\pm 0.0001$), transliteration name normalization, and 3-Tier triage (`MATCH`, `PENDING_REVIEW`, `MISMATCH`). |
| **4. Title Scrutiny Desk & EDX** | **40%** | 🟠 Ad-hoc | Functional UI toggle, but runs un-transactioned direct DB queries (`/certify-plot`) and bypasses EDX Lawyer Title Search Reports. |
| **5. Objections & Tribunal Routing** | **30%** | 🟠 Incomplete | `TransformToTribunalUseCase` exists for M8 disbursements, but no citizen publication objection intake or co-sharer claim collision handling. |
| **6. Statutory Automated Sweeps** | **15%** | 🔴 Missing | No 21-day notice expiry sweep and no 60-day unclaimed share sweep into Tribunal court accounts. |
| **OVERALL M3 MATURITY** | **31%** | 🔴 **High Debt** | Requires systematic remediation to reach 100% production readiness. |

---

## ✅ 2. What is ALREADY DONE in Module M3

1. **Public Citizen Authentication & Session Realm (DEC-3 Compliant)**:
   - Dedicated citizen session cookie (`coalrr_citizen_session`) isolated from enterprise staff sessions ([`src/lib/citizen-auth.ts`](file:///d:/coalrrnextjs/src/lib/citizen-auth.ts)).
   - Deterministic HMAC-SHA256 PAN hashing ([`src/core/crypto/IdentityCryptoService.ts`](file:///d:/coalrrnextjs/src/core/crypto/IdentityCryptoService.ts)).
2. **Form-I 5-Step Citizen Intake UI Wizard**:
   - [`FormIWizardView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/views/FormIWizardView.tsx) handles identity check, raw plot declaration, bank details, statutory questions (Q9–Q15), and document uploads.
3. **Statutory Document Export Engine**:
   - [`/api/claims/[id]/download`](file:///d:/coalrrnextjs/src/app/api/claims/%5Bid%5D/download/route.ts) generates official Form-I `.docx` and `.pdf` files using `FormIResolver` and `PdfService`.
4. **PII Encryption Layer**:
   - Claimant bank accounts, Aadhaar/EPIC, and mobile numbers are AES-256 encrypted at rest in `claims.form_i_claim`.
5. **Basic Title Scrutiny UI**:
   - [`ClaimECLView.tsx`](file:///d:/coalrrnextjs/src/shared/components/coalrr/claims/ClaimECLView.tsx) allows desk officers to view declared plots and toggle verification statuses (`APPROVED`, `MODIFY_REQUIRED`, `REJECTED`).
6. **Tribunal Transformation Engine (`BR-13`)**:
   - [`TransformToTribunalUseCase.ts`](file:///d:/coalrrnextjs/src/application/use-cases/disbursement/TransformToTribunalUseCase.ts) safely reroutes disputed disbursements to District Legal Tribunal court accounts.

---

## 🚧 3. What NEEDS TO BE IMPLEMENTED in Module M3

```
                    ┌─────────────────────────────────────────────────────────────┐
                    │               MODE FORK (acquisition.mode_fork_reaction)     │
                    └──────────────────────────────┬──────────────────────────────┘
                                                   │
                  ┌────────────────────────────────┴──────────────────────────────┐
                  ▼                                                               ▼
    ┌───────────────────────────┐                                   ┌───────────────────────────┐
    │  FAMILY A (Register-First)│                                   │   FAMILY B (Claim-First)  │
    │  CBA (1) / RFCTLARR (2)   │                                   │   Direct Purchase (6)     │
    │  Govt (3) / Lease (4)     │                                   │   Jharkhand / Forest      │
    └─────────────┬─────────────┘                                   └─────────────┬─────────────┘
                  │                                                               │
  1. Surveyor pre-populates                                       1. No pre-populated register.
     claims.share_register from                                      Seller executes Sale Deed.
     State RoR before portal opens.                                               │
                  │                                               2. Citizen files Form-I Claim.
  2. Register LOCKED.                                                             │
                  │                                               3. MaterializeClaimUseCase:
  3. Citizen files Form-I Claim.                                     Atomic closure locks plot
                  │                                                  and writes share_register
  4. The Tally Engine (ShareMatchService):                           under SELECT FOR UPDATE.
     Hard-keys: khatian_no + share_acres ±0.0001                                  │
     Tier 1: MATCH -> Scrutiny                                    4. Short Title Scrutiny
     Tier 2: PENDING_REVIEW -> Clerk Triage                          (Sale Deed verification)
     Tier 3: MISMATCH -> Rejected / Grievance                                     │
                  │                                               5. Direct Payment Release
  5. Full Title Scrutiny -> PAN Backfill -> Form-II/III              (Bypasses 21-day freeze)
                  │
  6. 21-Day Publication Freeze Window
                  │
  7. 60-Day Unclaimed Sweep -> Tribunal Court Account
```

### Gap 1: The Claim Tally Engine (`ShareMatchService`)
* **Problem**: Currently missing. Claims are not checked against land records.
* **Needs Implementation**:
  - **Key 1 (Hard)**: Exact `khatian_no` match.
  - **Key 2 (Hard)**: Decimal acreage tolerance: `|claim.own_share_acres - register.share_acres| <= 0.0001`.
  - **Key 3 (Soft)**: Transliteration-tolerant name scoring (`NameNormalizer`) using Jaro-Winkler with Hindi/Bengali phonetics.
  - **3-Tier Triage Routing**:
    - `MATCH` (Score $\ge 0.85$ + Hard Keys) &rarr; Advances to Scrutiny.
    - `PENDING_REVIEW` (Score $< 0.85$ or Legal Heir) &rarr; Routes to Desk Officer Triage.
    - `MISMATCH` (Hard keys fail) &rarr; Immediate rejection with statutory explanation.

### Gap 2: Strip Eager Share Creation from `SubmitClaimUseCase`
* **Problem**: In [`SubmitClaimUseCase.ts:338-354`](file:///d:/coalrrnextjs/src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts#L338-L354), citizen submissions fabricate unverified `share_register` rows.
* **Needs Implementation**: Strip this code. For Family A, claims must attach to pre-existing locked rows via `ShareMatchService`. For Family B, the claim only saves declared plots; register rows are created only upon title verification.

### Gap 3: `MaterializeClaimUseCase` (Family B Atomic Materializer)
* **Problem**: No automated materialization exists for Direct Purchase deeds.
* **Needs Implementation**: An atomic transaction (DEC-17) that:
  1. Acquires a pessimistic lock (`SELECT ... FOR UPDATE`) on target plots.
  2. Enforces per-plot closure ($\sum \text{shares} \le \text{total\_ror\_area}$).
  3. Get-or-creates `master.land_owner` (with PAN set) and `master.land_plot`.
  4. Inserts `claims.share_register` born as `'CLAIMED'`.
  5. Retro-attaches `form_i_claim.share_reg_id`.

### Gap 4: Phase 7 PAN Backfill (`PanBackfillUseCase`)
* **Problem**: When a Family A claim clears title scrutiny, the verified PAN is not synchronized back to the pre-populated master tables.
* **Needs Implementation**: Atomic transaction updating `master.land_owner.pan_hash`, `claims.share_register.pan_hash`, and `citizen.account.owner_id`, followed by outbox event `REGISTER_PAN_LINKED`.

### Gap 5: Clean Title Scrutiny Desk (`CertifyClaimTitleUseCase`)
* **Problem**: `/api/claims/[id]/certify-plot` runs direct raw database queries bypassing use cases (violating DEC-16).
* **Needs Implementation**: Encapsulate in `CertifyClaimTitleUseCase` with Mode awareness (`FULL` for CBA/RFCTLARR, `SHORT` for Direct Purchase, `NONE` for Govt/Forest), linking to Title Search Reports.

### Gap 6: Statutory Background Sweeps via `JobDispatcherService` (DEC-5)
* **Needs Implementation**:
  1. **21-Day Publication Notice Sweep (`claimPublicationWindowSweep.job.ts`)**: Automatically lifts workflow freezes once the 21-day notice expires without open objections, advancing claims to `PaymentEligible`.
  2. **60-Day Unclaimed Share Sweep (`unclaimedShareSweep.job.ts`)**: Sweeps Family A `UNCLAIMED` shares into Tribunal court accounts after 60 days.

---

## 🛠️ 4. Step-by-Step Implementation Roadmap

```mermaid
flowchart TD
    subgraph Phase 1: Core Tally & Domain Repositories
        A["1. Create IShareRegisterRepository & Prisma Impl"] --> B["2. Create ShareMatchService (Tally Engine)"]
        B --> C["3. Refactor SubmitClaimUseCase (Strip Eager Creates)"]
    end

    subgraph Phase 2: Materialization & Title Scrutiny
        D["4. Implement MaterializeClaimUseCase (Family B)"] --> E["5. Implement CertifyClaimTitleUseCase (Scrutiny)"]
        E --> F["6. Implement PanBackfillUseCase (Phase 7)"]
    end

    subgraph Phase 3: Automation & API Hardening
        G["7. Implement Background Sweeps (21d & 60d)"] --> H["8. Remediate API Routes (DEC-16 Compliance)"]
        H --> I["9. Comprehensive Unit & Integration Test Suite"]
    end

    Phase 1 --> Phase 2
    Phase 2 --> Phase 3
```

1. **Phase 1: Domain Contracts & The Tally Engine**
   - Create `IShareRegisterRepository` and `PrismaShareRegisterRepository`.
   - Implement `ShareMatchService` with Jaro-Winkler transliteration scoring.
   - Refactor `SubmitClaimUseCase` to eliminate unverified register creation.
2. **Phase 2: Materialization & Title Scrutiny**
   - Implement `MaterializeClaimUseCase` with `SELECT ... FOR UPDATE` and `Decimal.js` closure.
   - Implement `CertifyClaimTitleUseCase` and `PanBackfillUseCase`.
3. **Phase 3: Statutory Sweeps & Verification**
   - Implement the 21-day notice sweep and 60-day unclaimed tribunal sweep via `JobDispatcherService`.
   - Remediate M3 API routes to enforce strict DEC-16 layering.
   - Write comprehensive unit tests for the Tally engine and materializer.

---

Would you like to begin with **Phase 1: Implementing the Tally Engine (`ShareMatchService`) and refactoring `SubmitClaimUseCase`**?