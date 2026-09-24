# YES — Jharkhand Has a Different Land Revenue System

ECL operates in **BOTH West Bengal and Jharkhand**. The database must handle both without duplication. Here's the analysis and design:

---

## Key Differences Between the Two States

| Aspect | West Bengal | Jharkhand |
|---|---|---|
| **Administrative hierarchy** | State → District → Block → Mouza | State → District → Circle → Revenue Village |
| **Sub-district unit** | Block (BDO) | Circle (Circle Officer) |
| **Village unit** | Mouza | Revenue Village / Halka |
| **Land record document** | Khatian (per person per mouza) | Khata Khatiyan (per person per village) |
| **Record of Rights** | RoR via Khatian | Jamabandi via Khata Khatiyan |
| **Mutation authority** | BL&LRO / Sub-Registrar | Circle Officer (CO) |
| **District authority** | District Collector / DM | Deputy Commissioner (DC) |
| **Heir authentication** | BL&LRO | Circle Officer |
| **Tribal land protection** | CNT Act (limited) | CNT Act 1908 + SNT Act 1949 (strict) |
| **Forest authority** | WB Forest Dept | Jharkhand Forest Dept + CAMPA |
| **Land acquisition** | State LA Authority | Revenue Dept (Land Reforms) |
| **Language of records** | Bengali / English | Hindi / English |
| **Mutation form** | WB-specific | Jharkhand-specific |

---

## What Our Database Already Handles (No Changes)

```
Our master tables are already STATE-AWARE because of state_lgd FK:

master.state (state_lgd)
  → master.district (state_lgd FK)
    → master.block (district_lgd FK)     ← WB "Block" ≈ Jharkhand "Circle"
      → master.mouza (block_lgd FK)     ← WB "Mouza" ≈ Jharkhand "Revenue Village"
        → master.land_plot (mouza_lgd FK)
          → master.khatian (mouza_lgd FK)
            → master.khatian_share (plot_id + owner_id)

THE HIERARCHY MAPS 1:1:
  WB:    State → District → Block → Mouza → Plot
  JH:    State → District → Circle → Village → Khata/Plot

Same table structure works for both — just different data values.
The block_lgd in Jharkhand stores the Circle code.
The mouza_lgd in Jharkhand stores the Revenue Village code.
```

---

## What Needs State-Awareness

Three layers need to know which state they're operating in:

1. **EDX parties** — different officers in each state
2. **Workflow guards** — different statutory rules (CNT/SNT vs WB)
3. **Document templates** — different forms and languages

---

## New Table: `master.state_config`

```sql
CREATE TABLE master.state_config (
  config_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  state_lgd          BIGINT NOT NULL,
  
  -- ═══ Administrative structure mapping ═══
  sub_district_label VARCHAR(50) NOT NULL,
    -- WB: 'Block' | JH: 'Circle'
  sub_district_officer VARCHAR(100) NOT NULL,
    -- WB: 'Block Development Officer (BDO)' | JH: 'Circle Officer (CO)'
  village_label      VARCHAR(50) NOT NULL,
    -- WB: 'Mouza' | JH: 'Revenue Village'
  land_record_label  VARCHAR(50) NOT NULL,
    -- WB: 'Khatian' | JH: 'Khata Khatiyan'
  
  -- ═══ Officer titles (for EDX + forms) ═══
  district_authority VARCHAR(100) NOT NULL,
    -- WB: 'District Collector' | JH: 'Deputy Commissioner'
  heir_auth_officer  VARCHAR(100) NOT NULL,
    -- WB: 'BL&LRO' | JH: 'Circle Officer'
  land_la_authority  VARCHAR(100) NOT NULL,
    -- WB: 'State Land Acquisition Authority'
    -- JH: 'Department of Revenue & Land Reforms'
  tribal_act_applicable VARCHAR(200),
    -- WB: 'CNT Act (partial)' | JH: 'CNT Act 1908 + SNT Act 1949'
  
  -- ═══ Mutation process config ═══
  mutation_authority VARCHAR(100) NOT NULL,
    -- WB: 'BL&LRO / Sub-Registrar' | JH: 'Circle Officer'
  mutation_form_prefix VARCHAR(10),
    -- WB: 'WB-MUT' | JH: 'JH-MUT'
  
  -- ═══ Language ═══
  primary_language   VARCHAR(10) NOT NULL,
    -- WB: 'bn' (Bengali) | JH: 'hi' (Hindi)
  secondary_language VARCHAR(10),
    -- 'en' (English) for both
  
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  entry_by          VARCHAR(64) NOT NULL,
  entry_ts          BIGINT NOT NULL DEFAULT date_part('epoch',now())
);
```

---

## EDX Parties Become State-Specific

```sql
-- Instead of one party per role, we have state-specific parties:

INSERT INTO master.external_party
  (party_id, party_code, party_name, party_type, party_ref) VALUES

-- ═══ West Bengal parties ═══
  (gen_random_uuid(), 'WB_BLRO',        'BL&LRO (Block Land & Land Reforms Officer)', 'STATE_AUTHORITY', 'WEST_BENGAL'),
  (gen_random_uuid(), 'WB_DIST_COLL', 'District Collector',                          'STATE_AUTHORITY', 'WEST_BENGAL'),
  (gen_random_uuid(), 'WB_STATE_LA',  'State Land Acquisition Authority, WB',      'STATE_AUTHORITY', 'WEST_BENGAL'),
  (gen_random_uuid(), 'WB_FOREST',    'WB Forest Department',                      'FOREST',          'WEST_BENGAL'),

-- ═══ Jharkhand parties ═══
  (gen_random_uuid(), 'JH_CO',         'Circle Officer (Jharkhand)',               'STATE_AUTHORITY', 'JHARKHAND'),
  (gen_random_uuid(), 'JH_DC',         'Deputy Commissioner (Jharkhand)',          'STATE_AUTHORITY', 'JHARKHAND'),
  (gen_random_uuid(), 'JH_REVENUE',   'Dept of Revenue & Land Reforms, Jharkhand', 'STATE_AUTHORITY', 'JHARKHAND'),
  (gen_random_uuid(), 'JH_FOREST',    'Jharkhand Forest Department',              'FOREST',          'JHARKHAND'),
  (gen_random_uuid(), 'JH_SNT_AUTH',  'SNT Act Authority (Santhal Pargana)',      'STATE_AUTHORITY', 'JHARKHAND'),
  (gen_random_uuid(), 'JH_CNT_AUTH',   'CNT Act Authority (Chotanagpur)',          'STATE_AUTHORITY', 'JHARKHAND');
```

---

## Updated `department_registry` (Auto-Resolve Per State)

```sql
-- When resolving "who handles LAND_ACQUISITION for this district?"
-- The system checks the STATE first, then finds the state-specific authority:

CREATE OR REPLACE FUNCTION master.resolve_department(
  p_acq_mode_id   BIGINT,
  p_state_lgd     BIGINT,
  p_district_lgd  BIGINT DEFAULT NULL
)
RETURNS TABLE (...) AS $$
  -- Logic:
  -- 1. Check state_config for the state
  -- 2. Resolve the state-specific department
  -- 3. If the same state has district-level offices, resolve those too
  
  -- Example results:
  -- For State = WB (19), District = Bardhaman (353):
  --   LAND_ACQUISITION → State LA Authority, Bardhaman
  --   HEIR_AUTH → BL&LRO, Bardhaman
  
  -- For State = JH (20), District = Dhanbad (11):
  --   LAND_ACQUISITION → Dept of Revenue, Dhanbad
  --   HEIR_AUTH → Circle Officer, Dhanbad
$$
```

---

## Jharkhand-Specific Workflows

### Tribal Land (CNT/SNT) — More Restrictive

```
In Jharkhand, CNT/SNT land has EXTRA protections:

┌─────────────────────────────────────────────────────────────────┐
│  JHARKHAND TRIBAL LAND (CNT/SNT) WORKFLOW                      │
│                                                                 │
│  When surveyor populates the share register:                    │
│    IF land_type = 'TRIBAL' (from khatian_type)                │
│    AND state = JHARKHAND                                      │
│    → ADDITIONAL checks:                                       │
│      1. Is tribal transfer RESTRICTED under CNT/SNT?          │
│      2. Does ECL have special exemption?                      │
│      3. District authority permission (Mandatory)              │
│      4. Tribal Advisory Council notification (if required)    │
│                                                                 │
│  EDX exchange: 'JH_CNT_PERMISSION' or 'JH_SNT_PERMISSION'    │
│  Blocking: Cannot proceed without CNT/SNT permission           │
│  Party: JH_CNT_AUTH or JH_SNT_AUTH                            │
└─────────────────────────────────────────────────────────────────┘
```

### Mutation — Different Process

```
┌─────────────────────────────────────────────────────────────────┐
│  JHARKHAND MUTATION (vs West Bengal)                           │
│                                                                 │
│  WB:                                                            │
│    ECL applies at Revenue Office → BL&LRO processes →         │
│    Mutation order issued → Khatian updated                     │
│                                                                 │
│  JH:                                                            │
│    ECL applies at Circle Office → Circle Officer processes →   │
│    Jamabandi updated → DC countersigns → Mutation recorded    │
│    (If tribal land: additional CNT/SNT clearance)            │
│                                                                 │
│  System: Same master.mutation table, different EDX routing    │
│  The ecl_khatian_id still references ECL's khatian per mouza │
│  But the mutation_no prefix differs (WB-MUT vs JH-MUT)       │
└─────────────────────────────────────────────────────────────────┘
```

---

## Document Templates — State-Specific

```sql
-- Template registration becomes state-aware:

INSERT INTO document_template (id, template_code, template_name, ...) VALUES
-- Common templates (same for both states):
  (gen_random_uuid(), 'CLAIM_FORM_I',   'Application for Transfer of Land', ...),
  (gen_random_uuid(), 'CLAIM_FORM_II',  'Land Use Certificate', ...),
  (gen_random_uuid(), 'CLAIM_FORM_III', 'Synopsis for Taking Possession', ...),

-- State-specific templates:
  (gen_random_uuid(), 'WB_FORM_IV_POSSESSION', 'WB: Form-IV Physical Possession', ...),
  (gen_random_uuid(), 'JH_FORM_IV_POSSESSION', 'JH: Form-IV Physical Possession (Hindi)', ...),
  (gen_random_uuid(), 'WB_MUTATION_APPLICATION', 'WB: Mutation Application', ...),
  (gen_random_uuid(), 'JH_MUTATION_APPLICATION', 'JH: Jamabandi Mutation Application', ...),
  (gen_random_uuid(), 'JH_CNT_PERMISSION_FORM', 'JH: CNT Act Permission Form', ...),
  (gen_random_uuid(), 'JH_SNT_PERMISSION_FORM', 'JH: SNT Act Permission Form', ...);

-- Template selection logic:
-- resolveWorkflowCode(moduleCode, acqModeId, stateLgd)
-- → picks the state-specific template
```

---

## The Complete State-Aware Resolution Chain

```
┌─────────────────────────────────────────────────────────────────┐
│  WHEN A PROPOSAL IS CREATED (any mode):                         │
│                                                                 │
│  1. Surveyor creates proposal                                  │
│  2. System reads: acquisition.acq_proposal.mine_cd            │
│  3. System joins: master.mine → master.area → master.state    │
│  4. System knows: "This proposal is in JHARKHAND"             │
│                                                                 │
│  5. All downstream processes now know the state:              │
│     → EDX parties resolve to Jharkhand officers               │
│     → Document templates pick Jharkhand versions              │
│     → Tribal land checks apply (CNT/SNT)                      │
│     → Mutation process routes to Circle Officer               │
│     → Share register auto-populates with JH revenue records  │
│     → Forms display in Hindi + English                         │
└─────────────────────────────────────────────────────────────────┘
```

---

## What Does NOT Change (Already Generic)

| Component | Why It's Already Generic |
|---|---|
| `master.land_plot` | Keyed by mouza_lgd (works for WB mouza AND JH revenue village) |
| `master.khatian` | Keyed by mouza_lgd + khatian_no (works for both) |
| `master.khatian_share` | References plot_id + owner_id (same structure) |
| `master.land_owner` | PAN-keyed for persons, owner_code for departments |
| `claims.share_register` | References khatian_share_id (same) |
| `claims.form_i_claim` | References share_register (same) |
| `master.mutation` | References ecl_khatian_id (same) |
| `master.mutation_share` | References original_share_id + ecl_share_id (same) |
| All M4/M5/M6/M7/M8 tables | Generic — they work with any state's land records |
| `bank_account` | PAN-keyed (universal) |
| `paf.family` | PAN-keyed (universal) |
| `employment.*` | PAN-keyed (universal) |
| `entitlement_ledger` | PAN-keyed (universal) |
| `form_d_ledger` | Universal financial record |

---

## One-Line Summary

**Our database already handles both states structurally (the hierarchy maps: WB Block ≈ JH Circle, WB Mouza ≈ JH Revenue Village, WB Khatian ≈ JH Khata Khatiyan) — what's needed is a state-awareness layer: `master.state_config` stores each state's officer titles, administrative labels, mutation process, and language; EDX parties are registered per-state (WB BL&LRO vs JH Circle Officer, WB District Collector vs JH Deputy Commissioner, JH-specific CNT/SNT Act authorities for tribal land); document templates have state-specific variants (same content, different forms and languages); and the resolution chain (mine → area → state → config → parties → templates) automatically routes everything to the correct state's officers and forms — because ECL operates in both West Bengal and Jharkhand, and the system must handle both without any code changes, just configuration.**








# YES — Mutation Tracking Table Needed

You're right — after payment and possession, ECL must record the mutation (land transferred to ECL in government revenue records). This can be per-owner or bulk (all co-sharers together).

---

## The Real-World Process

```
AFTER M8 payment + M5 possession:

ECL applies for mutation at the State Revenue Office
  → Revenue office processes it
  → Mutation order issued (government mutation number)
  → Khatian updated: ECL becomes the owner of the acquired shares
  → The original owner's share is replaced by ECL's share

TWO MODES:
  SINGLE_OWNER: Only Ramesh's 0.50 acres mutated to ECL
                (Sita and Arjun still own their shares)

  BULK: All co-sharers' shares mutated to ECL together
        (Ramesh 0.50 + Sita 0.30 + Arjun 1.20 = 2.00 acres → ECL)
```

---

## The Design: Three Changes

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│  master.mutation          ← NEW: The mutation EVENT           │
│  (one row per mutation application)                            │
│                                                                 │
│  master.mutation_share     ← NEW: Which shares were mutated    │
│  (one row per affected khatian_share)                         │
│                                                                 │
│  master.khatian_share      ← MODIFIED: Add status column      │
│  (each share tracks whether it's been mutated to ECL)         │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Table 1: `master.mutation` — The Mutation Event

```sql
CREATE TABLE master.mutation (
  mutation_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- ═══ Which acquisition proposal triggered this ═══
  proposal_id         UUID NOT NULL,
    -- FK to acquisition.acq_proposal
    -- Links the mutation to the acquisition that caused it

  -- ═══ Government mutation reference ═══
  mutation_no         VARCHAR(50) NOT NULL,
    -- The official mutation number from the revenue office
    -- Example: "MUT-2027-BRD-001"
  mutation_date       DATE NOT NULL,
    -- Date the mutation order was issued

  -- ═══ Mutation type ═══
  mutation_type       VARCHAR(20) NOT NULL,
    -- 'SINGLE_OWNER' : one person's share mutated
    -- 'BULK'         : all co-sharers mutated together
    -- 'PARTIAL'      : some (not all) co-sharers mutated

  -- ═══ Who received the land (ECL) ═══
  ecl_owner_id        UUID NOT NULL REFERENCES master.land_owner(owner_id),
    -- ECL's owner record in master.land_owner
    -- owner_type = 'DEPARTMENT' (institutional owner)
    -- owner_code = 'ECL' (or 'ECL_MINE001' for per-mine)
    -- full_name = 'Eastern Coalfields Limited'
    -- NO pan_hash (company, not a person)

  -- ═══ What was transferred ═══
  total_area_mutated  NUMERIC(12,4) NOT NULL,
    -- Total acres transferred to ECL in this mutation
    -- For SINGLE_OWNER: that person's share acres
    -- For BULK: sum of all mutated shares

  mutation_mode       VARCHAR(20),
    -- How the land was acquired (links to M2's mode):
    -- 'CBA_SEC_11'      : CBA vesting
    -- 'RFCTLARR'        : RFCTLARR acquisition
    -- 'DIRECT_PURCHASE' : sale deed registration
    -- 'GOVT_TRANSFER'   : conveyance deed
    -- 'FOREST_DIVERSION': forest transfer

  -- ═══ Mutation status ═══
  status              VARCHAR(15) NOT NULL DEFAULT 'APPLIED',
    -- 'APPLIED'  : ECL submitted mutation application
    -- 'PROCESSED': Revenue office accepted (processing)
    -- 'RECORDED' : Mutation order issued, khatian updated
    -- 'REJECTED' : Revenue office rejected

  remarks             TEXT,

  -- ═══ Evidence ═══
  mutation_order_file_id TEXT,
    -- Scanned mutation order from revenue office

  -- ═══ Audit ═══
  entry_by            VARCHAR(64) NOT NULL,
  entry_ts            BIGINT NOT NULL DEFAULT date_part('epoch',now()),
  updt_by             VARCHAR(64),
  updt_ts             BIGINT,

  CONSTRAINT chk_mutation_type CHECK (
    mutation_type IN ('SINGLE_OWNER', 'BULK', 'PARTIAL')),
  CONSTRAINT chk_mutation_status CHECK (
    status IN ('APPLIED', 'PROCESSED', 'RECORDED', 'REJECTED'))
);
```

---

## Table 2: `master.mutation_share` — Which Shares Were Mutated

```sql
CREATE TABLE master.mutation_share (
  mutation_share_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- ═══ Link to the mutation event ═══
  mutation_id         UUID NOT NULL REFERENCES master.mutation(mutation_id),

  -- ═══ The ORIGINAL share that was mutated ═══
  khatian_share_id    UUID NOT NULL REFERENCES master.khatian_share(share_id),
    -- The specific co-sharer's share that was transferred to ECL
    -- Example: Ramesh's share-01 (0.50 acres on Khatian #101)

  original_owner_id   UUID NOT NULL REFERENCES master.land_owner(owner_id),
    -- Who owned it before the mutation
    -- (Same as khatian_share.owner_id — kept here for query convenience)

  -- ═══ How much was transferred ═══
  mutated_acres       NUMERIC(12,4) NOT NULL,
    -- How much of their share was transferred to ECL
    -- Usually = khatian_share.share_acres (full share)
    -- But could be partial (owner keeps remaining)

  -- ═══ Traceability to the acquisition ═══
  share_register_id   TEXT REFERENCES claims.share_register(share_reg_id),
    -- Links to the share register entry that initiated this acquisition
    -- Full chain: mutation → share_register → khatian_share → khatian → plot

  -- ═══ Audit ═══
  entry_by            VARCHAR(64) NOT NULL,
  entry_ts            BIGINT NOT NULL DEFAULT date_part('epoch',now())
);

CREATE INDEX idx_mutation_share_mutation ON master.mutation_share(mutation_id);
CREATE INDEX idx_mutation_share_khatian ON master.mutation_share(khatian_share_id);
CREATE INDEX idx_mutation_share_owner ON master.mutation_share(original_owner_id);
```

---

## Table 3: `master.khatian_share` — Add Status

```sql
-- Add status column to khatian_share:
ALTER TABLE master.khatian_share
  ADD COLUMN status VARCHAR(15) NOT NULL DEFAULT 'ACTIVE';

-- Status values:
-- 'ACTIVE'            : Person still owns this share
-- 'MUTATED_TO_ECL'    : Entire share transferred to ECL
-- 'PARTIALLY_MUTATED' : Some of this share transferred (owner keeps rest)
-- 'SUPERSEDED'        : Replaced by mutation (old record, kept for history)

-- Update the UNIQUE constraint to allow historical records:
-- (Remove old UNIQUE, add partial UNIQUE for ACTIVE shares only)
ALTER TABLE master.khatian_share DROP CONSTRAINT uq_khatian_owner;
CREATE UNIQUE INDEX uq_khatian_owner_active
  ON master.khatian_share(khatian_id, owner_id) WHERE status = 'ACTIVE';
-- Now: ECL can have an ACTIVE share while Ramesh has a MUTATED_TO_ECL share
-- on the same khatian (both reference the same khatian_id)
```

---

## How Mutation Works (The Flow)

```
BEFORE MUTATION:
master.khatian (Khatian #101, Plot 215, 2.00 acres):
┌─────────────┬────────────┬──────────┬─────────────┬────────────┐
│ khatian_id  │ khatian_no │ plot_id  │ khatian_type│ total_area │
├─────────────┼────────────┼──────────┼─────────────┼────────────┤
│ khat-101    │ 101        │ plot-215 │ TENANCY     │ 2.00       │
└─────────────┴────────────┴──────────┴─────────────┴────────────┘

master.khatian_share:
┌───────────┬─────────────┬──────────┬────────────┬───────────┐
│ share_id  │ khatian_id  │ owner_id │ share_acres│ status    │
├───────────┼─────────────┼──────────┼────────────┼───────────┤
│ share-01  │ khat-101    │ ramesh   │ 0.50       │ ACTIVE    │
│ share-02  │ khat-101    │ sita     │ 0.30       │ ACTIVE    │
│ share-03  │ khat-101    │ arjun    │ 1.20       │ ACTIVE    │
└───────────┴─────────────┴──────────┴────────────┴───────────┘


MUTATION EVENT (BULK — all co-sharers to ECL):
┌─────────────────────────────────────────────────────────────────┐
│  Area GM applies for mutation at the Revenue Office            │
│  Mutation No: "MUT-2027-BRD-001"                              │
│  Type: BULK (all 3 co-sharers together)                        │
│  Total: 2.00 acres → ECL                                      │
│                                                                 │
│  WRITE: master.mutation                                       │
│  ┌─────────────┬──────────────────┬─────────┬──────────────┐ │
│  │ mutation_id │ mutation_no      │ type    │ total_mutated│ │
│  ├─────────────┼──────────────────┼─────────┼──────────────┤ │
│  │ mut-001     │ MUT-2027-BRD-001 │ BULK    │ 2.00         │ │
│  └─────────────┴──────────────────┴─────────┴──────────────┘ │
│                                                                 │
│  WRITE: master.mutation_share (3 rows — one per co-sharer)   │
│  ┌──────────────┬─────────────┬──────────┬────────────────┐  │
│  │ mutation_id │ khatian_    │ original │ mutated_acres  │  │
│  │              │ share_id    │ owner_id │                │  │
│  ├──────────────┼─────────────┼──────────┼────────────────┤  │
│  │ mut-001      │ share-01    │ ramesh   │ 0.50           │  │
│  │ mut-001      │ share-02    │ sita     │ 0.30           │  │
│  │ mut-001      │ share-03    │ arjun    │ 1.20           │  │
│  └──────────────┴─────────────┴──────────┴────────────────┘  │
│                                                                 │
│  UPDATE: master.khatian_share (mark old shares as MUTATED)   │
│  ┌───────────┬───────────┐                                    │
│  │ share-01  │ MUTATED_TO_ECL │ (Ramesh's share → ECL)       │
│  │ share-02  │ MUTATED_TO_ECL │ (Sita's share → ECL)          │
│  │ share-03  │ MUTATED_TO_ECL │ (Arjun's share → ECL)        │
│  └───────────┴───────────────┘                                  │
│                                                                 │
│  INSERT: master.khatian_share (NEW — ECL's share)             │
│  ┌───────────┬─────────────┬──────────┬────────────┬─────────┐│
│  │ share-04  │ khat-101    │ ECL      │ 2.00       │ ACTIVE  ││
│  │           │             │ (owner)  │            │         ││
│  └───────────┴─────────────┴──────────┴────────────┴─────────┘│
│                                                                 │
│  UPDATE: master.khatian (update mutation reference)           │
│  ┌─────────────┬──────────────────┐                           │
│  │ khat-101    │ mutation_no = "MUT-2027-BRD-001"            │
│  └─────────────┴──────────────────┘                           │
└─────────────────────────────────────────────────────────────────┘


AFTER MUTATION:
master.khatian_share:
┌───────────┬─────────────┬──────────┬────────────┬─────────────────┐
│ share_id  │ khatian_id  │ owner_id │ share_acres│ status          │
├───────────┼─────────────┼──────────┼────────────┼─────────────────┤
│ share-01  │ khat-101    │ ramesh   │ 0.50       │ MUTATED_TO_ECL  │ ← history
│ share-02  │ khat-101    │ sita     │ 0.30       │ MUTATED_TO_ECL  │ ← history
│ share-03  │ khat-101    │ arjun    │ 1.20       │ MUTATED_TO_ECL  │ ← history
│ share-04  │ khat-101    │ ECL      │ 2.00       │ ACTIVE          │ ← current owner
└───────────┴─────────────┴──────────┴────────────┴─────────────────┘

The khatian's active shares sum: 2.00 (ECL's share only) = total ✅
Historical shares (MUTATED_TO_ECL) are kept for audit trail.
```

---

## SINGLE_OWNER Mutation (Partial)

```
Only Ramesh's 0.50 acres mutated (Sita and Arjun still own theirs):

BEFORE:
  share-01: ramesh, 0.50, ACTIVE
  share-02: sita, 0.30, ACTIVE
  share-03: arjun, 1.20, ACTIVE

MUTATION:
  master.mutation: {type: 'SINGLE_OWNER', total: 0.50}
  master.mutation_share: [{share-01, ramesh, 0.50}]

AFTER:
  share-01: ramesh, 0.50, MUTATED_TO_ECL  ← history
  share-02: sita, 0.30, ACTIVE            ← still owns
  share-03: arjun, 1.20, ACTIVE           ← still owns
  share-04: ECL, 0.50, ACTIVE             ← NEW: ECL's share

Active shares: 0.30 (Sita) + 1.20 (Arjun) + 0.50 (ECL) = 2.00 ✅
```

---

## How ECL Gets an Owner Record

```sql
-- ECL as a "land owner" in master.land_owner:
INSERT INTO master.land_owner (
  owner_id, owner_type, owner_code, full_name, dept_type
) VALUES (
  gen_random_uuid(),
  'DEPARTMENT',      -- institutional owner (not PERSON)
  'ECL',             -- or 'ECL_MINE001' for per-mine ownership
  'Eastern Coalfields Limited',
  'COMPANY'          -- dept_type distinguishes company from govt authority
);
-- No pan_hash (company has no PAN)
-- owner_code = 'ECL' is the identity key (for companies)
```

---

## How the Share Register Shows Mutation Status

```sql
-- Query: Has this share been mutated to ECL?
SELECT
  sr.share_reg_id,
  lo.full_name AS original_owner,
  sr.share_acres,
  ks.status AS share_status,
  CASE
    WHEN ks.status = 'MUTATED_TO_ECL' THEN 'YES'
    ELSE 'NO'
  END AS mutated_to_ecl,
  m.mutation_no,
  m.mutation_date,
  m.mutation_type
FROM claims.share_register sr
JOIN master.khatian_share ks ON sr.khatian_share_id = ks.share_id
JOIN master.land_owner lo ON ks.owner_id = lo.owner_id
LEFT JOIN master.mutation_share ms ON ms.khatian_share_id = ks.share_id
LEFT JOIN master.mutation m ON ms.mutation_id = m.mutation_id
WHERE sr.proposal_id = :this_proposal;

-- Result:
-- | share_reg | owner  | acres | share_status   | mutated | mutation_no      | type         |
-- |-----------|--------|-------|----------------|---------|------------------|--------------|
-- | SRG-001   | Ramesh | 0.50  | MUTATED_TO_ECL | YES     | MUT-2027-BRD-001 | BULK         |
-- | SRG-002   | Sita   | 0.30  | ACTIVE         | NO      | NULL             | NULL         |
-- | SRG-003   | Arjun  | 1.20  | ACTIVE         | NO      | NULL             | NULL         |
```

---

## One-Line Summary

**YES — we need two new tables to track mutation: `master.mutation` (the EVENT — one row per mutation application, recording the government mutation number, date, type as SINGLE_OWNER/BULK/PARTIAL, the total acres transferred, the acquisition mode, and the mutation order file) and `master.mutation_share` (the DETAIL — one row per affected khatian_share, linking the mutation event to the specific co-sharer's share that was transferred, with traceability back to the share_register entry); the `master.khatian_share` table gets a `status` column (ACTIVE → MUTATED_TO_ECL) and its UNIQUE constraint becomes partial (only for ACTIVE shares, so historical MUTATED rows and ECL's new ACTIVE share can coexist on the same khatian); when mutation is recorded, the original share is marked MUTATED_TO_ECL (kept for audit), a NEW khatian_share is created for ECL (or ECL's existing share is updated if it already has one on that khatian), and the khatian's mutation_no is updated — because every land share that ECL acquires must be traceable from acquisition → payment → possession → mutation → ECL ownership in the government revenue records.**