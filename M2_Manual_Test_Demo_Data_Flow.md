# COALRR M2 — Manual Test Demo Data Flow

**Module:** M2 — Land Acquisition Proposals  
**Scope:** End-to-end proposal flow for all 3 acquisition modes (CBA Mode 1, DP Mode 6, RFCTLARR Mode 2)  
**Demo Data:** 10 plots per mode → share register population → citizen Form-I claims (registered & unregistered plots) → ECL officer adjudication → materialization → M3 handoff  
**Target:** 100% ready for manual testing

---

## 0. Common Setup Data

### 0.1 Project (Master Data)

| Field | Value |
|-------|-------|
| Project Code | `PROJ-2026-ECL-001` |
| Project Name | ECL Raniganj Coalfield Land Acquisition |
| Area Office | Raniganj Area |
| Budget Ceiling | ₹50,00,00,000 |
| Employment Quota | 45 |

### 0.2 Demo Users & Credentials

| User ID | Role | Tier | Password | Purpose |
|---------|------|------|----------|---------|
| `USR-ECL-001` | `UNIT_SURVEYOR` | unit_office | `12345` | Drafting, plot schedule entry, plot validation |
| `USR-ECL-002` | `COLLIERY_MANAGER` | unit_office | `12345` | Unit review, adjacent colliery concurrence |
| `USR-ECL-003` | `AREA_LAND_OFFICER` | area_office | `12345` | Area vetting, Gazette/Sec milestones, share register population |
| `USR-ECL-004` | `AREA_GENERAL_MANAGER` | area_office | `12345` | Cross-colliery concurrence sign-off |
| `USR-ECL-005` | `GM_LRE` | hq_office | `12345` | HQ vetting, CMD sanction, Board escalation |
| `USR-ECL-006` | `LAND_OFFICER_LRE` | hq_office | `12345` | Director Consent file |
| `USR-ECL-007` | `AREA_FINANCE_MANAGER` | area_office | `12345` | DP cost deposit, compensation payment |
| `USR-ECL-008` | `PROJECT_AGENT` | unit_office | `12345` | DP negotiation, rate finalization |
| `CITIZEN-REG-001` | `CITIZEN` | public | `12345` | Citizen whose plot IS in share_register (PAN: `ABCDE1234F`) |
| `CITIZEN-UNREG-001` | `CITIZEN` | public | `12345` | Citizen whose plot is NOT in share_register (PAN: `XYZAB9876C`) |

### 0.3 Base API URL

```
http://localhost:3000/api
```

---

## PART A — CBA Mode 1 (Coal Bearing Areas Act 1957)

### A.1 Demo Data — 10 Plots

| # | Plot No | Mouza | ROR Area (ac) | Previously Purchased (ac) | Available Area (ac) | Annexure | Status | Share Register? |
|---|---------|-------|---------------|---------------------------|---------------------|----------|--------|-----------------|
| 1 | PLOT-CBA-01 | Mouza-A | 5.0 | 0.0 | 5.0 | None | Active | ✅ YES (SRG-CBA-01) |
| 2 | PLOT-CBA-02 | Mouza-A | 3.5 | 0.0 | 3.5 | None | Active | ✅ YES (SRG-CBA-02) |
| 3 | PLOT-CBA-03 | Mouza-A | 2.0 | 0.0 | 2.0 | None | Active | ✅ YES (SRG-CBA-03) |
| 4 | PLOT-CBA-04 | Mouza-B | 4.0 | 0.0 | 4.0 | None | Active | ✅ YES (SRG-CBA-04) |
| 5 | PLOT-CBA-05 | Mouza-B | 6.0 | 0.0 | 6.0 | None | Active | ✅ YES (SRG-CBA-05) |
| 6 | PLOT-CBA-06 | Mouza-B | 2.5 | 0.0 | 2.5 | None | Active | ✅ YES (SRG-CBA-06) |
| 7 | PLOT-CBA-07 | Mouza-C | 3.0 | 0.0 | 3.0 | None | Active | ✅ YES (SRG-CBA-07) |
| 8 | PLOT-CBA-08 | Mouza-C | 1.5 | 0.0 | 1.5 | None | Active | ✅ YES (SRG-CBA-08) |
| 9 | PLOT-CBA-09 | Mouza-C | 4.5 | 4.5 | 0.0 | Annexure B | Dropped | ❌ EXCLUDED |
| 10 | PLOT-CBA-10 | Mouza-D | 8.0 | 0.0 | 8.0 | None | Active | ✅ YES (SRG-CBA-10) |

**Eligible for claims:** Plots 1–8, 10 → **9 plots**  
**Excluded:** Plot 9 (Annexure B / fully purchased)

### A.2 Step-by-Step Execution

#### Step A1 — Login as UNIT_SURVEYOR (`USR-ECL-001`)

Create proposal:

```
POST /api/proposals
Content-Type: application/json

{
  "proposal_no": "CBA-2026-001",
  "proposal_title": "Land Acquisition Mouza-A-B-C-D (CBA Mode 1)",
  "acq_mode_id": 1,
  "proj_cd": "PROJ-2026-ECL-001",
  "area_office": "Raniganj Area",
  "mine_cd": "MINE-001",
  "adjacent_collieries": ["MINE-002", "MINE-003"],
  "total_area_acres": "27.5",
  "notification_date": null,
  "mode_specific_checklist": "CBA_CHECKLIST_V1"
}
```

**Expected:** `201 Created` — proposal `DRAFTING` state, `proposal_id` returned.

#### Step A2 — Add 10 Plot Schedules

```
POST /api/proposals/{proposal_id}/plots
```

Submit each plot from table A.1. Plot 9 (PLOT-CBA-09) marked `acq_status='DROPPED'`, `annexure_state='B'`.

**Expected:** All 10 plots stored; 9 eligible under Contract C3 / BR-9.

#### Step A3 — Validate Plots & Forward to Unit Submitted

```
PATCH /api/proposals/{proposal_id}/transition
{
  "action": "FORWARD",
  "from": "DRAFTING",
  "to": "UNIT_SUBMITTED",
  "actor_user_id": "USR-ECL-001"
}
```

**Guards checked:** `plotsValidated`, `draftingRequirementsCleared`, `checklistComplete`  
**Expected:** Proposal → `UNIT_SUBMITTED`

#### Step A4 — Login as COLLIERY_MANAGER (`USR-ECL-002`)

Internal unit handoff / peer review (optional self-loop):

```
PATCH /api/proposals/{proposal_id}/transition
{
  "action": "PEER_FORWARD",
  "from": "UNIT_SUBMITTED",
  "to": "UNIT_SUBMITTED",
  "actor_user_id": "USR-ECL-002"
}
```

#### Step A5 — Forward to Area Vetting

```
PATCH /api/proposals/{proposal_id}/transition
{
  "action": "FORWARD",
  "from": "UNIT_SUBMITTED",
  "to": "AREA_VETTING",
  "actor_user_id": "USR-ECL-002"
}
```

**Guards:** `plotsValidated`, `checklistComplete`  
**Expected:** Proposal → `AREA_VETTING`

#### Step A6 — Login as AREA_LAND_OFFICER (`USR-ECL-003`)

Dispatch for Cross-Colliery Verification:

```
PATCH /api/proposals/{proposal_id}/transition
{
  "action": "FORWARD",
  "from": "AREA_VETTING",
  "to": "CROSS_COLLIERY_VERIFICATION",
  "actor_user_id": "USR-ECL-003"
}
```

**Guard:** `hasAdjacentCollieries` — passes because `adjacent_collieries=["MINE-002","MINE-003"]` recorded.

#### Step A7 — Login as AREA_GENERAL_MANAGER (`USR-ECL-004`)

Adjacent colliery user concurrence:

```
PATCH /api/proposals/{proposal_id}/transition
{
  "action": "FORWARD",
  "from": "CROSS_COLLIERY_VERIFICATION",
  "to": "AREA_VETTING",
  "actor_user_id": "USR-ECL-004"
}
```

**Guards:** `adjacentConcurrenceSigned`, `formViiCleared`  
**Expected:** Proposal → `AREA_VETTING` (concurrence granted)

#### Step A8 — Login as GM_LRE (`USR-ECL-005`)

Forward to HQ Vetting:

```
PATCH /api/proposals/{proposal_id}/transition
{
  "action": "FORWARD",
  "from": "AREA_VETTING",
  "to": "HQ_VETTING",
  "actor_user_id": "USR-ECL-005"
}
```

**Guards:** `plotsValidated`, `formViiCleared`

#### Step A9 — Director Consent → CMD Sanction → Administrative Approval

```
PATCH /api/proposals/{proposal_id}/transition  // HQ_VETTING → DIRECTOR_CONSENT_PENDING
PATCH /api/proposals/{proposal_id}/transition  // DIRECTOR_CONSENT_PENDING → CMD_SANCTION_PENDING
PATCH /api/proposals/{proposal_id}/transition  // CMD_SANCTION_PENDING → ADMINISTRATIVE_APPROVAL
```

**Guard on CMD Sanction edge:** `dossierSealed`, `milestoneRecorded`, `documentsSigned`, `requiredMilestone: CMD_SANCTION`  
**Required signature:** Form XXI at AREA_VETTING stage

#### Step A10 — Gazette Staircase (CBA Statutory Path)

| Transition | From | To | Milestone Recorded | Actor |
|------------|------|-----|-------------------|-------|
| FORWARD | ADMINISTRATIVE_APPROVAL | GAZETTE_S4_PENDING | — | GM_LRE |
| PUBLISH_S4 | GAZETTE_S4_PENDING | GAZETTE_S4_PUBLISHED | SECTION_4_NOTIFICATION | AREA_LAND_OFFICER |
| FORWARD | GAZETTE_S4_PUBLISHED | SEC7_PREPARATION | — | AREA_GM |
| PUBLISH_S7 | GAZETTE_S7_PENDING | GAZETTE_S7_PUBLISHED | SECTION_7_NOTIFICATION | AREA_LAND_OFFICER |
| FORWARD | GAZETTE_S7_PUBLISHED | CENSUS_IN_PROGRESS | — | AREA_LAND_OFFICER |
| FORWARD | CENSUS_IN_PROGRESS | GAZETTE_S9_PENDING | — | AREA_LAND_OFFICER + GM_LRE |
| PUBLISH_S9 | GAZETTE_S9_PENDING | GAZETTE_S9_PUBLISHED | SECTION_9_NOTIFICATION | AREA_LAND_OFFICER |
| FORWARD | GAZETTE_S9_PUBLISHED | GAZETTE_S11_PENDING | — | GM_LRE |
| PUBLISH_S11 | GAZETTE_S11_PENDING | GAZETTE_S11_PUBLISHED | SECTION_11_NOTIFICATION | AREA_LAND_OFFICER |

**Vesting milestone:** `SECTION_11_NOTIFICATION` at `GAZETTE_S11_PUBLISHED`  
This is the trigger point for M3 claims window.

#### Step A11 — Login as AREA_LAND_OFFICER (`USR-ECL-003`)

Open claims window at vesting milestone:

```
POST /api/claims/open-window
Content-Type: application/json

{
  "proposalId": "<cba-proposal-id>",
  "actorUserId": "USR-ECL-003",
  "gazetteRef": "GAZ-CBA-S11-2026-001",
  "notificationRefNo": "S11-REF-001",
  "notificationDate": "2026-12-01",
  "notificationAuthority": "Collector, Raniganj"
}
```

**Expected Result (`OpenClaimsWindowUseCase`):**
- 9 eligible plots → `acq_status = 'PUBLISHED'`
- 9 `share_register` entries created with `status='UNCLAIMED'`, `owner_type='CITIZEN'`
- `employment_nominee_pool.register_locked_ts` stamped
- `notification_publication` created with 21-day window
- `acq_proposal.m3_triggered_at` stamped
- Event `PLOTS_RELEASED_TO_M3` emitted
- HTTP 200 with `status: 'CLAIMS_OPEN'`

#### Step A12 — Verify Terminal State

```
GET /api/proposals/{proposal_id}
```

**Expected:** `overall_status = 'PUBLISHED'` (terminal, `isTerminal: true`), `m3_triggered_at` set

---

## PART B — DP Mode 6 (Direct Purchase / Negotiated Private Treaty)

### B.1 Demo Data — 10 Plots

| # | Plot No | Mouza | ROR Area (ac) | Available Area (ac) | Annexure | Status | Share Register? |
|---|---------|-------|---------------|---------------------|----------|--------|-----------------|
| 1 | PLOT-DP-01 | Mouza-E | 2.0 | 2.0 | None | Active | ✅ YES (SRG-DP-01) |
| 2 | PLOT-DP-02 | Mouza-E | 3.0 | 3.0 | None | Active | ✅ YES (SRG-DP-02) |
| 3 | PLOT-DP-03 | Mouza-E | 1.5 | 1.5 | None | Active | ✅ YES (SRG-DP-03) |
| 4 | PLOT-DP-04 | Mouza-F | 4.0 | 4.0 | None | Active | ✅ YES (SRG-DP-04) |
| 5 | PLOT-DP-05 | Mouza-F | 5.5 | 5.5 | None | Active | ✅ YES (SRG-DP-05) |
| 6 | PLOT-DP-06 | Mouza-F | 2.0 | 2.0 | None | Active | ✅ YES (SRG-DP-06) |
| 7 | PLOT-DP-07 | Mouza-G | 3.5 | 3.5 | None | Active | ✅ YES (SRG-DP-07) |
| 8 | PLOT-DP-08 | Mouza-G | 2.5 | 2.5 | None | Active | ✅ YES (SRG-DP-08) |
| 9 | PLOT-DP-09 | Mouza-G | 1.0 | 0.0 | Annexure B | Dropped | ❌ EXCLUDED |
| 10 | PLOT-DP-10 | Mouza-H | 7.0 | 7.0 | None | Active | ✅ YES (SRG-DP-10) |

**Eligible for claims:** Plots 1–8, 10 → **9 plots**

### B.2 Step-by-Step Execution

#### Step B1 — Login as UNIT_SURVEYOR (`USR-ECL-001`)

```
POST /api/proposals
{
  "proposal_no": "DP-2026-001",
  "proposal_title": "Direct Purchase Mouza-E-F-G-H (DP Mode 6)",
  "acq_mode_id": 6,
  "proj_cd": "PROJ-2026-ECL-001",
  "area_office": "Raniganj Area",
  "mine_cd": "MINE-004",
  "adjacent_collieries": ["MINE-005"],
  "total_area_acres": "24.0"
}
```

**Expected:** `201 Created` — proposal `DRAFTING`

#### Step B2 — Add 10 Plot Schedules

Same as A.2 but with DP plot data.

#### Step B3 — Drafting → Unit Submitted → Area Vetting

Same transitions as A3–A5.

#### Step B4 — Cross-Colliery Verification

Same as A6–A7 (uses `adjacent_collieries=["MINE-005"]`).

#### Step B5 — Area Vetting → HQ Vetting → Director Consent → CMD Sanction → Administrative Approval

Same as A8–A9.

#### Step B6 — Direct Purchase Pipeline

| Transition | From | To | Actor |
|------------|------|-----|-------|
| ISSUE_DOCKET | ADMINISTRATIVE_APPROVAL | DOCKET_ISSUED | GM_LRE |
| START_NEGOTIATION | DOCKET_ISSUED | NEGOTIATION_IN_PROGRESS | AREA_LAND_OFFICER |
| FINALIZE_RATE | NEGOTIATION_IN_PROGRESS | RATE_FINALIZED | AREA_LAND_OFFICER |
| PREPARE_DEED | RATE_FINALIZED | DEED_EXECUTION_PENDING | AREA_LAND_OFFICER |
| EXECUTE_DEED | DEED_EXECUTION_PENDING | DEED_EXECUTED | AREA_LAND_OFFICER |
| FORWARD_PAYMENT | DEED_EXECUTED | COMPENSATION_PENDING | AREA_LAND_OFFICER |
| APPLY_MUTATION | COMPENSATION_PENDING | MUTATION_PENDING | AREA_LAND_OFFICER |
| PUBLISH | MUTATION_PENDING | PUBLISHED | AREA_LAND_OFFICER + AREA_GM |

**Guard on EXECUTE_DEED:** `deedVerified`, `requiredMilestone: DEED_EXECUTED`  
**Vesting milestone:** `DEED_EXECUTED` at `DEED_EXECUTED` state

#### Step B7 — Login as AREA_LAND_OFFICER (`USR-ECL-003`)

```
POST /api/claims/open-window
{
  "proposalId": "<dp-proposal-id>",
  "actorUserId": "USR-ECL-003",
  "gazetteRef": null,
  "notificationRefNo": "DP-DEED-REF-001",
  "notificationDate": "2026-12-05",
  "notificationAuthority": "Sub-Registrar, Raniganj"
}
```

**Expected:** `OpenClaimsWindowUseCase` fires at `DEED_EXECUTED` vesting milestone. Same outputs as A11 (9 plots published, share_register populated, register locked, 21-day window).

---

## PART C — RFCTLARR Mode 2 (RFCTLARR Act 2013 Gazette Route)

### C.1 Demo Data — 10 Plots

| # | Plot No | Mouza | ROR Area (ac) | Available Area (ac) | Annexure | Status | Share Register? |
|---|---------|-------|---------------|---------------------|----------|--------|-----------------|
| 1 | PLOT-RR-01 | Mouza-I | 3.0 | 3.0 | None | Active | ✅ YES (SRG-RR-01) |
| 2 | PLOT-RR-02 | Mouza-I | 4.5 | 4.5 | None | Active | ✅ YES (SRG-RR-02) |
| 3 | PLOT-RR-03 | Mouza-I | 2.0 | 2.0 | None | Active | ✅ YES (SRG-RR-03) |
| 4 | PLOT-RR-04 | Mouza-J | 5.0 | 5.0 | None | Active | ✅ YES (SRG-RR-04) |
| 5 | PLOT-RR-05 | Mouza-J | 3.5 | 3.5 | None | Active | ✅ YES (SRG-RR-05) |
| 6 | PLOT-RR-06 | Mouza-J | 1.5 | 1.5 | None | Active | ✅ YES (SRG-RR-06) |
| 7 | PLOT-RR-07 | Mouza-K | 4.0 | 4.0 | None | Active | ✅ YES (SRG-RR-07) |
| 8 | PLOT-RR-08 | Mouza-K | 2.5 | 2.5 | None | Active | ✅ YES (SRG-RR-08) |
| 9 | PLOT-RR-09 | Mouza-K | 6.0 | 0.0 | Annexure B | Dropped | ❌ EXCLUDED |
| 10 | PLOT-RR-10 | Mouza-L | 5.0 | 5.0 | None | Active | ✅ YES (SRG-RR-10) |

**Eligible for claims:** Plots 1–8, 10 → **9 plots**

### C.2 Step-by-Step Execution

#### Step C1 — Login as UNIT_SURVEYOR (`USR-ECL-001`)

```
POST /api/proposals
{
  "proposal_no": "RFCTLARR-2026-001",
  "proposal_title": "Land Acquisition Mouza-I-J-K-L (RFCTLARR Mode 2)",
  "acq_mode_id": 2,
  "proj_cd": "PROJ-2026-ECL-001",
  "area_office": "Raniganj Area",
  "mine_cd": "MINE-006",
  "adjacent_collieries": ["MINE-007"],
  "total_area_acres": "26.0"
}
```

#### Step C2–C5 — Drafting → Unit Submitted → Area Vetting → Cross-Colliery → HQ Vetting → Director Consent → CMD Sanction → Administrative Approval

Same as A-series transitions.

#### Step C6 — RFCTLARR State LA Route

| Transition | From | To | Actor |
|------------|------|-----|-------|
| SUBMIT_STATE_LA | ADMINISTRATIVE_APPROVAL | STATE_LA_APPLICATION_PENDING | GM_LRE |
| DEPOSIT_COST | STATE_LA_APPLICATION_PENDING | COST_DEPOSIT_PENDING | AREA_FINANCE_MANAGER |
| REQUEST_SEC19 | COST_DEPOSIT_PENDING | SEC19_PENDING | GM_LRE |
| PUBLISH_SEC19 | SEC19_PENDING | SEC19_PUBLISHED | AREA_OFFICE + GM_LRE |
| APPLY_MUTATION | SEC19_PUBLISHED | MUTATION_PENDING | AREA_LAND_OFFICER |
| PUBLISH | MUTATION_PENDING | PUBLISHED | AREA_LAND_OFFICER + AREA_GM |

**Guard on PUBLISH_SEC19:** `milestoneRecorded`, `edxOutcome`, `requiredMilestone: SEC_19_NOTIFIED`  
**Vesting milestone:** `SEC_19_NOTIFIED` at `SEC19_PUBLISHED` state

#### Step C7 — Login as AREA_LAND_OFFICER (`USR-ECL-003`)

```
POST /api/claims/open-window
{
  "proposalId": "<rfctlarr-proposal-id>",
  "actorUserId": "USR-ECL-003",
  "gazetteRef": "GAZ-RR-SEC19-2026-001",
  "notificationRefNo": "SEC19-REF-001",
  "notificationDate": "2026-12-10",
  "notificationAuthority": "Collector, Raniganj"
}
```

**Expected:** Same outputs as A11 (9 plots published, share_register populated, register locked, 21-day window).

---

## PART D — Citizen Portal: Form-I Claim Submission

### D.1 Test A — Citizen with Plot IN Share Register (MATCH Track)

**Login as:** `CITIZEN-REG-001` (PAN: `ABCDE1234F`)  
**Target Proposal:** CBA Mode 1  
**Target Plot:** PLOT-CBA-01 (SRG-CBA-01 exists in share_register)

```
POST /api/citizen/claims/form-i
Content-Type: application/json

{
  "pan_number": "ABCDE1234F",
  "claimant_name": "Raj Kumar Singh",
  "father_husband_name": "Late Ram Singh",
  "present_address": "Village Mouza-A, Raniganj",
  "permanent_address": "Village Mouza-A, Raniganj",
  "occupation": "Agriculture",
  "gender": "M",
  "date_of_birth": "1980-05-15",
  "nationality": "Indian",
  "caste_category": "GENERAL",
  "primary_mobile_no": "9876543210",
  "ownership_source": "RECORDED_OWNER",
  "share_reg_id": "SRG-CBA-01",
  "plot_id": "PLOT-CBA-01",
  "khatian_no": "KH-101",
  "own_share_acres": "2.5",
  "total_claim_share_acres": "2.5",
  "is_free_from_disputes": true,
  "is_free_from_encumbrances": true,
  "can_handover_possession": true,
  "opted_monetary_in_lieu_of_employment": false,
  "false_claim_declaration_accepted": false,
  "signed_form_i_doc_id": null
}
```

**Expected Results:**

| Gate | Check | Result |
|------|-------|--------|
| Gate 1 | Plot exists, not CANCELLED/WITHDRAWN/DROPPED, not Annexure B | ✅ PASS |
| Gate 2 | Proposal statutorily notified (GAZETTE_S11_PUBLISHED) | ✅ PASS |
| Gate 3 | Share register locked (CBA mode) | ✅ PASS |
| Gate 4 | Share register match — PAN matches slice, status UNCLAIMED | ✅ PASS |

**Response:**
```json
{
  "id": "<claim-id>",
  "claim_code": "FORM1-2026-00001",
  "state": "DRAFTING",
  "match_status": "MATCH",
  "match_score": 1.0,
  "matched_share_id": "SRG-CBA-01",
  "form_v_eligible": false
}
```

**Citizen uploads signed Form-I:**

```
PATCH /api/citizen/claims/{claim-id}/upload-signed-form
{
  "signed_form_i_doc_id": "DOC-SIGNED-FORM-001"
}
```

**Expected:** `state → UNIT_SUBMITTED`, claim visible in citizen dashboard.

---

### D.2 Test B — Citizen with Plot NOT in Share Register (UNVERIFIED Track)

**Login as:** `CITIZEN-UNREG-001` (PAN: `XYZAB9876C`)  
**Target Proposal:** CBA Mode 1  
**Target Plot:** PLOT-CBA-02 (SRG-CBA-02 exists but PAN `XYZAB9876C` does NOT match any slice)

```
POST /api/citizen/claims/form-i
Content-Type: application/json

{
  "pan_number": "XYZAB9876C",
  "claimant_name": "Sunita Devi",
  "father_husband_name": "Mohan Lal",
  "present_address": "Village Mouza-A, Raniganj",
  "permanent_address": "Village Mouza-A, Raniganj",
  "occupation": "Daily Wage",
  "gender": "F",
  "date_of_birth": "1985-08-20",
  "nationality": "Indian",
  "caste_category": "SC",
  "caste_certificate_doc_id": "DOC-CASTE-002",
  "primary_mobile_no": "9123456789",
  "ownership_source": "UNREGISTERED_CLAIMANT",
  "plot_id": "PLOT-CBA-02",
  "khatian_no": "KH-102",
  "own_share_acres": "1.5",
  "total_claim_share_acres": "1.5",
  "is_free_from_disputes": true,
  "is_free_from_encumbrances": true,
  "can_handover_possession": true,
  "opted_monetary_in_lieu_of_employment": false,
  "false_claim_declaration_accepted": true,
  "title_deed_doc_id": "DOC-DEED-002",
  "magistrate_affidavit_doc_id": "DOC-AFFIDAVIT-002",
  "signed_form_i_doc_id": null
}
```

**Expected Results:**

| Gate | Check | Result |
|------|-------|--------|
| Gate 1 | Plot exists, PUBLISHED, not Annexure B | ✅ PASS |
| Gate 2 | Proposal statutorily notified | ✅ PASS |
| Gate 3 | Share register locked | ✅ PASS |
| Gate 4 | No share_register match for PAN `XYZAB9876C` on PLOT-CBA-02 | ✅ → UNVERIFIED track |

**Response:**
```json
{
  "id": "<claim-id>",
  "claim_code": "FORM1-2026-00002",
  "state": "DRAFTING",
  "match_status": "UNVERIFIED",
  "match_score": 0,
  "matched_share_id": null,
  "ownership_source": "UNREGISTERED_CLAIMANT",
  "form_v_eligible": false
}
```

**Key behavior:** Claim is created UNLINKED from share_register. No register row is fabricated. Officer adjudication is required before title clearance.

---

## PART E — ECL Officer: Adjudicate Unverified Claim

**Login as:** `AREA_LAND_OFFICER` (`USR-ECL-003`)  
**Target Claim:** Sunita Devi's claim (`FORM1-2026-00002`)  
**Target Slice:** SRG-CBA-02 (UNCLAIMED, 3.5 acres, plot PLOT-CBA-02)

```
POST /api/claims/adjudicate-unverified
Content-Type: application/json

{
  "claim_id": "<sunita-claim-id>",
  "share_reg_id": "SRG-CBA-02",
  "remarks": "Verified against ROR Khatian KH-102. Claimant Sunita Devi is legal heir of recorded owner. PAN mismatch (deed in husband's name) but title deed and magistrate affidavit validate inheritance claim. Area declared 1.5 ac ≤ slice area 3.5 ac.",
  "actor_user_id": "USR-ECL-003"
}
```

**Validation checks performed:**
1. Claim is UNVERIFIED → passes `isClaimUnverified()`
2. Claim state is DRAFTING (not inactive) → passes
3. Slice SRG-CBA-02 exists → passes
4. Slice status = UNCLAIMED → passes
5. Slice belongs to PLOT-CBA-02 (declared plot) → passes plot mismatch check
6. PAN mismatch allowed (officer override via remarks) → passes
7. Declared area (1.5 ac) ≤ slice area (3.5 ac) + tolerance (0.0001) → passes

**Expected Response:**
```json
{
  "claim_id": "<sunita-claim-id>",
  "claim_code": "FORM1-2026-00002",
  "share_reg_id": "SRG-CBA-02",
  "match_status": "MATCH",
  "state": "TITLE_CLEARED"
}
```

**Post-adjudication state:**
- Share register slice SRG-CBA-02 now linked to Sunita's claim
- Claim `match_status = 'MATCH'`, `state = 'TITLE_CLEARED'`
- No duplicate register row created — linked to existing UNCLAIMED slice

---

## PART F — Materialize Claim (Verified Track Only)

```
POST /api/claims/materialize
Content-Type: application/json

{
  "claim_id": "<raj-claim-id>",
  "actor": "USR-ECL-003"
}
```

**Expected Result:**
- `master.land_plot` created/get for PLOT-CBA-01
- `master.khatian` created (KH-101, Mouza-A)
- `master.khatian_plot` created
- `master.land_owner` created with PAN hash of `ABCDE1234F`
- `master.khatian_share` created (ACTIVE, 2.5 ac)
- `claims.share_register` row: `share_status='CLAIMED'`, `claimSource='CITIZEN'`, linked to claim
- `form_i_claim_plot.title_approval_status = 'CLEAR'`
- Claim: `state='TITLE_CLEARED'`, `match_status='MATCH'`, `match_score=1.0`

**Hard Stop Verification:** Attempting to materialize Sunita's claim BEFORE adjudication throws:
```
'claims.adjudication_required: This claim is UNVERIFIED. Link an existing register slice through adjudication; the register is never fabricated from a citizen claim.'
```

---

## PART G — M3 Handoff Confirmation

```
GET /api/claims/share-register?proposalId=<cba-proposal-id>
```

**Expected Output — All 9 eligible plots:**

| Share Reg ID | Plot No | Share Status | Claim Source | Linked Claim | Acres |
|-------------|---------|-------------|-------------|-------------|-------|
| SRG-CBA-01 | PLOT-CBA-01 | CLAIMED | CITIZEN | FORM1-2026-00001 (Raj Kumar Singh) | 2.5 |
| SRG-CBA-02 | PLOT-CBA-02 | CLAIMED | CITIZEN | FORM1-2026-00002 (Sunita Devi) | 1.5 |
| SRG-CBA-03 | PLOT-CBA-03 | UNCLAIMED | — | — | 2.0 |
| SRG-CBA-04 | PLOT-CBA-04 | UNCLAIMED | — | — | 4.0 |
| SRG-CBA-05 | PLOT-CBA-05 | UNCLAIMED | — | — | 6.0 |
| SRG-CBA-06 | PLOT-CBA-06 | UNCLAIMED | — | — | 2.5 |
| SRG-CBA-07 | PLOT-CBA-07 | UNCLAIMED | — | — | 3.0 |
| SRG-CBA-08 | PLOT-CBA-08 | UNCLAIMED | — | — | 1.5 |
| SRG-CBA-10 | PLOT-CBA-10 | UNCLAIMED | — | — | 8.0 |

**M3 Readiness:**
- ✅ Plots marked `acq_status='PUBLISHED'` → available for M3 claims
- ✅ Share register populated and locked
- ✅ 21-day notification_publication window active
- ✅ `PLOTS_RELEASED_TO_M3` event emitted
- ✅ `m3_triggered_at` stamped on proposal

---

## PART H — Cross-Colliery User Dropdown Verification

**Context:** At AREA_VETTING → CROSS_COLLIERY_VERIFICATION transition, the officer selects adjacent colliery users from a dropdown.

**Test:** Login as `AREA_LAND_OFFICER` (`USR-ECL-003`), open Forward/Return dialog at AREA_VETTING state.

**Expected:**
- Dropdown shows colliery users from `adjacent_collieries` recorded on proposal (`MINE-002`, `MINE-003` for CBA)
- Each entry shows: colliery code, assigned role (`COLLIERY_MANAGER` / `UNIT_SURVEYOR`), contact
- Selection populates `adjacent_collieries_raw` / `adjacent_collieries` on proposal
- Guard `hasAdjacentCollieries` passes only when at least one adjacent colliery is selected
- Fix applied: `Proposal.update()` allows `adjacent_collieries` updates in any pre-final state (no longer blocked by `canBeEdited()` DRAFTING-only check)

---

## PART I — Guard & Signature Permission Matrix

| Transition Edge | Guard(s) | Required Role | Signature Required |
|----------------|----------|---------------|-------------------|
| DRAFTING → UNIT_SUBMITTED | `plotsValidated`, `draftingRequirementsCleared`, `checklistComplete` | UNIT_SURVEYOR / LAND_CLERK / tier.unit_office | — |
| UNIT_SUBMITTED → AREA_VETTING | `plotsValidated`, `checklistComplete` | COLLIERY_MANAGER / tier.unit_office | — |
| AREA_VETTING → CROSS_COLLIERY_VERIFICATION | `hasAdjacentCollieries` | AREA_LAND_OFFICER / tier.area_office | — |
| CROSS_COLLIERY_VERIFICATION → AREA_VETTING | `adjacentConcurrenceSigned`, `formViiCleared` | AREA_GENERAL_MANAGER / AREA_LAND_OFFICER | — |
| AREA_VETTING → HQ_VETTING | `plotsValidated`, `formViiCleared` | AREA_LAND_OFFICER / tier.area_office | — |
| HQ_VETTING → DIRECTOR_CONSENT_PENDING | — | GM_LRE / tier.hq_office | — |
| DIRECTOR_CONSENT_PENDING → CMD_SANCTION_PENDING | — | LAND_OFFICER_LRE / GM_LRE / tier.hq_office | — |
| CMD_SANCTION_PENDING → ADMINISTRATIVE_APPROVAL | `dossierSealed`, `milestoneRecorded`, `documentsSigned`, `requiredMilestone: CMD_SANCTION` | GM_LRE / tier.hq_office | Form XXI at AREA_VETTING |
| PUBLISH_S11 (CBA) / PUBLISH_SEC19 (RFCTLARR) / EXECUTE_DEED (DP) | `milestoneRecorded`, `edxOutcome`, `requiredMilestone` | AREA_LAND_OFFICER + tier.area/hq_office | Gazette/Deed document |
| MUTATION_PENDING → PUBLISHED | `milestoneRecorded` | AREA_LAND_OFFICER / AREA_GM | Mutation order |

**Citizen permissions:**
- `allowApply=true` on `/citizen` portal → Form-I submit, draft edit, upload signed Form-I
- `allowApply=false` on `/claims` registry → view only, no new claims
- `claim.publish_form_iii` / `*` → publish 21-day public notice

---

## PART J — Manual Test Checklist (Sign-Off)

| # | Test Case | Mode | Expected | Pass/Fail |
|---|-----------|------|----------|-----------|
| 1 | Create proposal with 10 plots (1 dropped/Annexure B) | CBA | 9 eligible plots | |
| 2 | Drafting → Unit Submitted → Area Vetting | CBA | All guards pass | |
| 3 | Cross-Colliery dropdown shows adjacent colliery users | CBA | Users from MINE-002, MINE-003 | |
| 4 | Cross-Colliery → Area Vetting (concurrence) | CBA | `adjacentConcurrenceSigned` guard passes | |
| 5 | Gazette staircase S4→S7→S9→S11 | CBA | Milestones recorded at each publish | |
| 6 | Open claims window at S11 (vesting) | CBA | Share register populated (9 slices), register locked, 21-day window | |
| 7 | Citizen claim on share_register plot → MATCH | CBA | `match_status='MATCH'`, linked to SRG-CBA-01 | |
| 8 | Citizen claim on non-share_register plot → UNVERIFIED | CBA | `match_status='UNVERIFIED'`, officer adjudication required | |
| 9 | ECL officer adjudicates unverified claim | CBA | `match_status='MATCH'`, `state='TITLE_CLEARED'` | |
| 10 | Materialize verified claim | CBA | share_register row `CLAIMED`, title CLEAR | |
| 11 | Materialize unverified claim (hard stop) | CBA | Error: adjudication_required | |
| 12 | Share register shows CLAIMED + UNCLAIMED slices | CBA | 2 claimed, 7 unclaimed | |
| 13 | Proposal terminal = PUBLISHED, m3_triggered_at set | CBA | `isTerminal: true` | |
| 14–24 | Repeat 1–13 for DP Mode 6 (deed execution vesting) | DP | Same expectations | |
| 25–35 | Repeat 1–13 for RFCTLARR Mode 2 (Sec 19 vesting) | RFCTLARR | Same expectations | |

---

## PART K — Notes for Manual Testers

1. **Vesting milestone opens claims window, not terminal.** Plots become claimable at GAZETTE_S11_PUBLISHED (CBA), DEED_EXECUTED (DP), or SEC19_PUBLISHED (RFCTLARR). Terminal PUBLISHED comes later via mutation.

2. **Share register is populated at vesting.** `OpenClaimsWindowUseCase` creates UNCLAIMED slices for all eligible plots. Citizens can claim these directly (MATCH track).

3. **Non-register plots go to UNVERIFIED track.** Citizens can file Form-I on plots not in the share_register. The claim is UNLINKED and requires ECL officer adjudication before materialization. No register row is fabricated from citizen declaration.

4. **Adjacent colliery dropdown.** The `UpdateAdjacentMinesDialog` renders at Cross-Colliery Verification. The `adjacent_collieries` field can now be updated in any pre-final state (fix applied to `Proposal.update()`).

5. **Rates tab.** All 4 rate rows (Tenancy with/without Emp, Govt Land, Forest Land) now display values via fallback logic in `getProposalValuationRateRows()`.

6. **All passwords:** `12345` for all demo users (as requested).

---

## PART L — Citizen Portal UI: Step-by-Step Claim Application Guide

### L.1 Entry Points

| Portal | URL | `allowApply` | Who Can Use |
|--------|-----|-------------|-------------|
| Citizen Portal | `/citizen` | `true` | Citizens with `CITIZEN` role / `tenant_id === "public"` |
| Internal Registry | `/claims` | `false` | ECL staff only (view/review, no new claims) |
| Offline Intake | `/claims/offline-intake` | `true` | Staff-assisted counter desk |

### L.2 Wizard Step Map (FormIWizardForm)

| Step | Key | Title | Purpose |
|------|-----|-------|---------|
| 0 | `identity` | Personal & KYC | Q1–Q7 profile, PAN/Aadhaar/EPIC verification, OTP |
| 1 | `plot` | Plot & Share Discovery | Search plots, select share register slices, add to schedule table |
| 2 | `bank` | Financial & Bank | RTGS compensation payout account details |
| 3 | `declarations` | Documents & Declarations | Upload docs (Photo, Affidavit, Passbook, Title Deed, Caste Cert if non-general), Q9–Q15, Field 15 monetary election, Ownership Source declaration |
| 4 | `review` | Review & Certification | Final review of all entered data + "Certified Accurate" checkbox → Submit |

### L.3 Journey A — Citizen Claiming a Plot IN Share Register (MATCH Track)

**Prerequisites:** ECL internal user has opened claims window at vesting milestone (`OpenClaimsWindowUseCase` ran). Share register slices exist with `status='UNCLAIMED'`.

#### Step-by-Step UI Flow:

1. **Login** as `CITIZEN-REG-001` (PAN: `ABCDE1234F`) at `/citizen`
2. **Dashboard** → Click **"New Form-I Claim"** button → Wizard opens in `wizard` mode
3. **Step 0 — Personal & KYC:**
   - Select auth type: PAN (default) / Aadhaar / EPIC
   - Enter identifier → Click "Verify Identity" → OTP verified = `true`
   - Citizen profile auto-loaded from session (name, address, etc.)
   - **Blocker if not verified:** Submit disabled with toast: *"Identity verification required: PAN/KYC must be verified before submitting this claim."*
4. **Step 1 — Plot & Share Discovery:**
   - Search plot by number (e.g., `PLOT-CBA-01`)
   - Plot card shows **"Registered Shares:"** badge with share register slices
   - Click slice button: `Kh {khatian_no}: {share_acres} ac — {owner_name}`
   - Plot added to schedule table with `share_reg_id` pre-populated
   - Optionally choose **"Custom / Manual Khatian"** from dropdown to enter manual khatian
5. **Step 2 — Financial & Bank:**
   - Enter Bank Name, Branch, Account Number, IFSC
   - **Blocker:** Next disabled until Account Number + IFSC filled
6. **Step 3 — Documents & Declarations:**
   - Upload mandatory docs via dropdown:
     - Passport Size Photograph * (LAND_LOSER_PHOTO)
     - First-Class Magistrate Affidavit * (MAG_AFFIDAVIT)
     - Bank Passbook / Cheque * (BANK_PASSBOOK)
     - Parcha / Title Deed Proof * (LINK_DEED)
     - Caste Certificate * (CASTE_CERTIFICATE) — **only if non-general caste**
   - Answer Q9–Q14 statutory declarations (radio YES/NO)
   - **Ownership Source Declaration:** Select **"Recorded Owner (Share Register Match)"** (default)
   - Field 15: Per-plot monetary compensation election (checkbox per plot)
   - **Blocker if mandatory docs missing:** Next disabled, error lists missing docs
7. **Step 4 — Review & Certification:**
   - Review personal info, plot schedule, bank details, declarations, documents
   - Check **"Certified Accurate"** checkbox
   - **Blocker:** Submit disabled until checkbox checked
   - Click **"Submit Form-I Claim"**
8. **Expected Result:**
   - `match_status='MATCH'`, `match_score=1.0`, claim linked to share register slice
   - `state='DRAFTING'`
   - Citizen uploads signed Form-I → `state='UNIT_SUBMITTED'`

### L.4 Journey B — Citizen Claiming a Plot NOT in Share Register (UNVERIFIED Track)

**Prerequisites:** Same as Journey A. Plot exists and is PUBLISHED, but citizen's PAN is not in any share register slice for that plot.

#### Step-by-Step UI Flow:

1. **Login** as `CITIZEN-UNREG-001` (PAN: `XYZAB9876C`) at `/citizen`
2. **Steps 0–2** — Same as Journey A
3. **Step 3 — Documents & Declarations:**
   - Upload mandatory docs (including Title Deed and Magistrate Affidavit — **mandatory for unverified track**)
   - **Ownership Source Declaration:** Select **"Unregistered Claimant (Not in Share Register)"**
   - **Unregistered Claimant Track panel appears** with requirements:
     - Title Deed / Paracha proof upload
     - First-Class Magistrate Affidavit upload
     - False Claim Declaration (Q16) checkbox
   - **False Claim Declaration text:** *"I declare that the title proof furnished with this Form-I is true and that I am lawfully entitled to the share claimed. I understand that filing a false claim is an offence and that this claim will be treated as UNVERIFIED until an authorised officer adjudicates it against the share register."*
   - **Blocker if not accepted:** Error: *"You must accept the False Claim Declaration to proceed on the Unregistered Claimant track."*
   - **validateStep3 enforcement:** If `ownership_source === UNREGISTERED_CLAIMANT`:
     - `false_claim_declaration_accepted` must be `true`
     - Title Deed (`LINK_DEED`) must be uploaded
     - Magistrate Affidavit (`MAG_AFFIDAVIT`) must be uploaded
4. **Step 4 — Review & Certification:**
   - Ownership Source shows: **"Unregistered Claimant"** (warning badge)
   - False Claim Declaration (Q16): **"Accepted — claim routed to officer adjudication track."**
   - Check "Certified Accurate" → Submit
5. **Expected Result:**
   - `match_status='UNVERIFIED'`, `match_score=0`, `matched_share_id=null`
   - Claim UNLINKED from share_register (no register row fabricated)
   - ECL officer must adjudicate before materialization

### L.5 Journey C — Citizen Claiming on DP Mode 6

Same UI flow as Journey A/B, but:
- Vesting milestone = `DEED_EXECUTED` (not Gazette S11)
- Share register opened at `DEED_EXECUTED` state
- Plot schedule may include deed_reg_no fields

### L.6 Journey D — Citizen Claiming on RFCTLARR Mode 2

Same UI flow as Journey A/B, but:
- Vesting milestone = `SEC19_PUBLISHED` (Section 19 Gazette)
- Share register opened at `SEC19_PUBLISHED` state

---

### L.7 Role-Wise Permission Matrix — Citizen Portal Form-I

| UI Element / Action | Citizen (`CITIZEN`) | ECL Staff (non-citizen) | Super Admin |
|---------------------|---------------------|------------------------|-------------|
| `/citizen` portal access | ✅ Yes | ❌ No (redirects) | ✅ Yes |
| `allowApply=true` (New Claim button) | ✅ Yes | ❌ No | ✅ Yes |
| `allowApply=false` (registry view only) | N/A | ✅ Yes | ✅ Yes |
| Step 0 KYC / OTP verification | ✅ Required | N/A | N/A |
| Step 1 Plot selection + share register slice | ✅ Yes | N/A | N/A |
| Step 3 Document upload | ✅ Yes | N/A | N/A |
| Step 3 Ownership Source selector | ✅ Yes | N/A | N/A |
| Step 3 False Claim Declaration (Q16) | ✅ Yes (unverified track) | N/A | N/A |
| Step 4 Certified Accurate + Submit | ✅ Yes | N/A | N/A |
| Upload signed Form-I | ✅ Yes | N/A | N/A |
| View own claims in dashboard | ✅ Yes (scoped by PAN/owner) | ✅ Yes (all claims) | ✅ Yes |
| Edit draft claim | ✅ Yes (own, unsigned) | N/A | N/A |
| Adjudicate unverified claim | ❌ No | ✅ Yes (`AREA_LAND_OFFICER`+) | ✅ Yes |
| Materialize claim | ❌ No | ✅ Yes (`AREA_LAND_OFFICER`+) | ✅ Yes |
| Publish Form-III 21-day notice | ❌ No | ✅ Yes (`claim.publish_form_iii` / `*`) | ✅ Yes |
| Open claims window (vesting) | ❌ No | ✅ Yes (`AREA_LAND_OFFICER`+) | ✅ Yes |

### L.8 Role-Wise Permission Matrix — M2 Workflow (ECL Internal)

| Action | UNIT_SURVEYOR | COLLIERY_MANAGER | AREA_LAND_OFFICER | AREA_GM | GM_LRE | LAND_OFFICER_LRE | AREA_FM | PROJECT_AGENT | CITIZEN |
|--------|--------------|------------------|-------------------|---------|--------|------------------|---------|---------------|---------|
| Create proposal (Drafting) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Add plot schedules | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Forward Drafting→UnitSubmitted | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ |
| Cross-Colliery Verification dispatch | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Adjacent colliery concurrence | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Area Vetting → HQ Vetting | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| HQ Vetting → Director Consent | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| CMD Sanction | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Gazette S4/S7/S9/S11 publish | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Open claims window (vesting) | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Share register population | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Citizen claim submit | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Adjudicate unverified claim | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Materialize claim | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Publish Form-III notice | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |

---

## PART M — UI/UX Re-Verification Checklist

| Component | File | Verified | Notes |
|-----------|------|----------|-------|
| Citizen Dashboard (FormIWizardView entry) | `CitizenDashboard.tsx` | ✅ | `allowApply={true}`, citizen-scoped queries |
| Form-I Wizard (4 steps) | `FormIWizardForm.tsx` | ✅ | Steps 0–4, OTP guard, certified guard |
| KYC / OTP verification | `LandLoserKycStep` | ✅ | PAN/Aadhaar/EPIC, fail-closed until verified |
| Plot search + share register slices | `FormIWizardForm.tsx:2318-2344` | ✅ | Registered Shares badge, slice buttons |
| Custom / Manual Khatian option | `FormIWizardForm.tsx:2510` | ✅ | Dropdown fallback |
| Document upload (all types) | `FormIWizardForm.tsx:2860-2950` | ✅ | CitizenFileUploader, mandatory tracking |
| Caste Certificate (non-general) | `claim.schema.ts:605-611` | ✅ | Auto-added to DOC_TYPES when non-general |
| Ownership Source selector | `FormIWizardForm.tsx:3524-3607` | ✅ | Recorded Owner vs Unregistered Claimant |
| False Claim Declaration (Q16) | `FormIWizardForm.tsx:3557-3604` | ✅ | Conditional on unverified track |
| validateStep3 unverified enforcement | `FormIWizardForm.tsx:902-927` | ✅ | Blocks submit if title deed/affidavit/declaration missing |
| Step 4 Review display | `FormIWizardForm.tsx:4218-4241` | ✅ | Ownership source + Q16 status in review |
| Submit button guards | `FormIWizardForm.tsx:1293-1309` | ✅ | OTP + certified_accurate required |
| API submit endpoint | `route.ts:78-188` | ✅ | Citizen/staff dual-realm, schema validation |
| SubmitClaimUseCase Gates 1-4 | `SubmitClaimUseCase.ts:288-364` | ✅ | Plot status, proposal notified, register locked, share match |
| AdjudicateUnverifiedClaimUseCase | `AdjudicateUnverifiedClaimUseCase.ts` | ✅ | Officer path UNVERIFIED→MATCH |
| MaterializeClaimUseCase | `MaterializeClaimUseCase.ts` | ✅ | Hard stop for unverified claims |
| Cross-colliery dropdown | `UpdateAdjacentMinesDialog.tsx` | ✅ | Adjacent colliery user selection |
| Adjacent mines update fix | `Proposal.ts` | ✅ | updatable in any pre-final state |
| Rates tab (all 4 rates) | `proposal.utils.ts` | ✅ | toRate() fallback for 0-valued primary |
| TypeScript compile | `tsc --noEmit` | ✅ | 0 errors |

---

## PART N — Test User Credentials Summary

| User ID | Role | Password | Portal | Can Submit Claim | Can Adjudicate | Can Materialize |
|---------|------|----------|--------|------------------|----------------|-----------------|
| `USR-ECL-001` | UNIT_SURVEYOR | `12345` | Internal | ❌ | ❌ | ❌ |
| `USR-ECL-002` | COLLIERY_MANAGER | `12345` | Internal | ❌ | ❌ | ❌ |
| `USR-ECL-003` | AREA_LAND_OFFICER | `12345` | Internal | ❌ | ✅ | ✅ |
| `USR-ECL-004` | AREA_GENERAL_MANAGER | `12345` | Internal | ❌ | ✅ | ✅ |
| `USR-ECL-005` | GM_LRE | `12345` | Internal | ❌ | ✅ | ✅ |
| `USR-ECL-006` | LAND_OFFICER_LRE | `12345` | Internal | ❌ | ❌ | ❌ |
| `USR-ECL-007` | AREA_FINANCE_MANAGER | `12345` | Internal | ❌ | ❌ | ❌ |
| `USR-ECL-008` | PROJECT_AGENT | `12345` | Internal | ❌ | ❌ | ❌ |
| `CITIZEN-REG-001` | CITIZEN | `12345` | Citizen | ✅ (register plot) | ❌ | ❌ |
| `CITIZEN-UNREG-001` | CITIZEN | `12345` | Citizen | ✅ (non-register plot) | ❌ | ❌ |

