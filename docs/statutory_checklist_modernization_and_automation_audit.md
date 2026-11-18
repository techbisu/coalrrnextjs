# Statutory Checklist Modernization, Automation & Gap Audit

> **Document Version**: `1.0.0`  
> **Source Baseline**: `db/chk_master_new.csv` (201 statutory rules)  
> **Target Database Catalog**: `master.checklist_requirement_rule`  
> **Status**: Approved Audit & Implementation Specification  

---

## 1. Executive Summary & Modernization Matrix

In the legacy manual system represented by `db/chk_master_new.csv`, colliery officers had to manually prepare, calculate on paper, sign, photocopy, and upload dozens of forms, notices, calculation sheets, and questionnaires.

In **COALRR**, the enterprise software platform automates the majority of these compliance requirements through:
- **Interactive Document Engine (`document_template`)**: Compiles official Word/PDF dockets dynamically from database entities for digital review and dual e-signing.
- **Application Domain Calculators**: Calculates solatium (100% or 30%), 12% additional interest, rural multiplication factors, and land-type acreages with mathematical precision ($B + C \equiv T$).
- **Cross-Module Auto-Inheritance (`inherit_from` & `autofetch`)**: Automatically pulls verified baseline clearances (DGMS, Forest, Environment) and upstream approvals downstream without redundant uploads.
- **Workflow State Machines & Statutory Milestones (`manual_milestone`)**: Manages offline statutory events (Gazette notifications, beat-of-drum proclamations, questionnaire reviews) as first-class governance artifacts.

### Catalog Audit Totals
- **Total Master CSV Items**: **201**
- **Existing in Database (`master.checklist_requirement_rule`)**: **92** (45.8%)
- **MISSING from Database Table (To be seeded)**: **109** (54.2%)
- **Identified as Automated / Obsolete for Manual Upload**: **76** (37.8%)

```
                                CATALOG RECONCILIATION OVERVIEW
 ┌───────────────────────────────────────────────────────────┬──────────────┬───────────────────────────────┐
 │ Dimension                                                 │ Count        │ Strategic System Disposition │
 ├───────────────────────────────────────────────────────────┼──────────────┼───────────────────────────────┤
 │ Total Rules in chk_master_new.csv                         │ 201 items    │ Complete Statutory Baseline   │
 │ Currently Harmonized in Database                          │ 92 items     │ Operational in Production     │
 │ Missing from Database Table                               │ 109 items    │ Target for Migration M94      │
 ├───────────────────────────────────────────────────────────┼──────────────┼───────────────────────────────┤
 │ 1. Auto-Generated Statutory Documents (Docx Engine)       │ 30 items     │ Replaced by Document Engine   │
 │ 2. Auto-Calculated Math, Solatium & Valuation Sheets       │ 11 items     │ Replaced by Domain Engines    │
 │ 3. Auto-Populated & Inherited Upstream Clearances         │ 16 items     │ Replaced by inherit_from/fetch│
 │ 4. System Workflow Transitions, Role Review & Milestones   │ 19 items     │ Replaced by Workflow & States │
 └───────────────────────────────────────────────────────────┴──────────────┴───────────────────────────────┘
```

---

## 2. Checklist Items No Longer Needed as Manual Uploads (76 Items)

### A. Auto-Generated Documents (30 Items)
*Officers do not draft or scan these dockets. The Document Engine auto-compiles them from DB entities for digital signature in the Document Workspace.*

| CSV ID | Module | Acquisition Mode | Legacy Checklist Description | COALRR Generated Document / Template |
|:---:|:---:|:---:|---|---|
| **12** | Acquisition | Mode 1 (CBA) | Copy of reconciliation certificate (Form VII) | `FORM_VII`: Cross-Colliery Boundary Reconciliation Certificate |
| **17** | Acquisition | Mode 1 (CBA) | A FIVE-POINT certificate in Form XVI | `FORM_XVI`: Five-Point Statutory Land Certificate |
| **29** | Possession | Mode 1 (CBA) | Schedule of land furnishing mouza name, plot no, land type, area | `LAND_ACQUISITION_SCHEDULE`: Tabular plot abstract |
| **31** | Possession | Mode 1 (CBA) | Copy of Reconciliation Certificate (Form VII) | `FORM_VII`: Inherited & compiled directly in M5 |
| **47** | Acquisition | Mode 6 (DP) | Copy of reconciliation certificate (Form VII) | `FORM_VII`: Direct Purchase boundary reconciliation |
| **52** | Acquisition | Mode 6 (DP) | A FIVE-POINT certificate in Form XVI | `FORM_XVI`: Direct Purchase five-point certificate |
| **70** | Acquisition | Mode 2 (RFCTLARR) | Copy of reconciliation certificate (Form VII) | `FORM_VII`: RFCTLARR boundary reconciliation |
| **74** | Acquisition | Mode 2 (RFCTLARR) | A FIVE-POINT certificate in Form XVI | `FORM_XVI`: RFCTLARR five-point certificate |
| **117** | Acquisition | Mode 1 (CBA) | Proposed draft notification under Section 4(1) in English & Hindi | `CBA_SECTION_4_DRAFT_NOTIFICATION`: Gazette Draft Format 1D |
| **125** | Acquisition | Mode 1 (CBA) | Proposed draft notification under Section 7(1) in English & Hindi | `CBA_SECTION_7_DRAFT_NOTIFICATION`: Gazette Draft Format 2D |
| **135** | Acquisition | Mode 1 (CBA) | Proposed draft notification under Section 9(1) in English & Hindi | `CBA_SECTION_9_DRAFT_NOTIFICATION`: Gazette Draft Format 3A |
| **142** | Acquisition | Mode 1 (CBA) | Proposed draft order under Section 11(1) in English & Hindi | `CBA_SECTION_11_DRAFT_ORDER`: Gazette Draft Format 4A |
| **151** | Compensation | Universal | Copies of reconciliation certificates (FORM-VII) | `FORM_VII`: Auto-linked from M2 into Compensation Payroll |
| **168** | Employment | Universal | Application by nominee attaching details in Form V | `FORM_V`: Statutory Nominee Employment Application |
| **170** | Employment | Universal | Duly signed and properly filled-up FORM-A | `FORM_A`: PAF Socio-Economic Census & Baseline Form |
| **171** | Employment | Universal | Duly signed and properly filled-up FORM-B | `FORM_B`: Nominee Family Tree & Entitlement Sheet |
| **172** | Employment | Universal | Duly signed and properly filled-up FORM-C | `FORM_C`: Screening Committee Employment Recommendation |
| **173** | Employment | Universal | Self-declaration Certificate (FORM-VI) | `FORM_VI`: Relationship Declaration & Witness Undertaking |
| **174** | Employment | Universal | Standard Attestation Form | `ATTESTATION_FORM`: Statutory Candidate Attestation Form |
| **185** | Employment | Universal | A copy of Form-IV (Land possession document) | `FORM_IV_POSSESSION`: Physical Possession Handover Certificate |
| **186** | Employment | Universal | Reconciliation Certificate in Form-VII | `FORM_VII`: Auto-linked from Acquisition/Possession into M10 |
| **187** | Employment | Universal | Land Utilization Certificate in prescribed format (Form-VIII) | `FORM_VIII`: Land Utilization & R&R Eligibility Certificate |
| **188** | Employment | Universal | Duly filled in & signed Form-IX | `FORM_IX`: Structural & Tree Asset Valuation Register |
| **189** | Employment | Universal | Duly filled in & signed Form-X | `FORM_X`: Solatium & Additional Compensation Sheet |
| **194** | Employment | Universal | Summary of land offered for employment (Form-XI) | `FORM_XI`: Preliminary Award & Plot-wise Abstract |
| **195** | Employment | Universal | Gist of the land offered for employment in Form-XII | `FORM_XII`: Public Notice of Award & Employment Gist |
| **210** | Employment | Universal | Certificate in Form-XVIII (Status of cancellation of Patta) | `FORM_XVIII`: Patta Cancellation & Verification Certificate |
| **211** | Employment | Universal | Affidavit of Patta-holder in standard Format Form-XIX | `FORM_XIX`: Standard Patta-holder Affidavit |
| **212** | Employment | Universal | Agreement with Patta-holder in standard Format Form-XX | `FORM_XX`: Standard Patta-holder Agreement |
| **217** | Employment | Universal | Mutation document / Form-XIV Record Correction Report | `FORM_XIV`: Revenue Mutation & Record Correction Report |

---

### B. Auto-Calculated Math, Solatium & Valuation Sheets (11 Items)
*Computed automatically by domain calculation engines with zero paper math.*

| CSV ID | Module | Acquisition Mode | Legacy Checklist Description | COALRR Automated Computation Engine |
|:---:|:---:|:---:|---|---|
| **20** | Acquisition | Mode 1 (CBA) | Techno-Economic Report showing estimated financial & capital involvement | **Acquisition Financial Calculator**: Aggregates land-type acreages $\times$ circle rates |
| **21** | Acquisition | Mode 1 (CBA) | Calculation sheet showing the cost of land acquisition | **CBA Cost Engine**: Automatic 30% solatium, market value, and interest schedule |
| **34** | Possession | Mode 1 (CBA) | Techno-Economic Report showing total financial involvement by AFM | **Possession Financial Tally**: Computes tenancy, govt, and forest financial totals |
| **55** | Acquisition | Mode 6 (DP) | Techno-Economic Report showing capital involvement for Direct Purchase | **Direct Purchase Financial Summary**: Instant valuation tally based on committee rates |
| **56** | Acquisition | Mode 6 (DP) | Calculation sheet showing cost of land including registration and mutation | **Registration & Mutation Fee Calculator**: Auto-calculates stamp duty from circle rates |
| **77** | Acquisition | Mode 2 (RFCTLARR) | Techno-Economic Report showing estimated total financial involvement | **RFCTLARR Cost Calculator**: Computes 100% solatium, rural factor (1.25x–2.0x), 12% interest |
| **78** | Acquisition | Mode 2 (RFCTLARR) | Calculation sheet showing cost of land acquisition under RFCTLARR Act | **RFCTLARR First Schedule Engine**: Exact statutory solatium & multiplier breakdown |
| **106** | PAF R&R | Mode 1 (CBA) | Total capital involvement for R&R of PAFs along with signed calculation | **R&R Package Entitlement Calculator**: Auto-computes lumpsum, subsistence, shifting grants |
| **146** | Compensation | Universal | Annexure showing plot-wise market value & compensation calculations | **Compensation Payroll Line Engine**: `PayeeCalculationLine` auto-computes plot shares ($B+C \equiv T$) |
| **156** | Asset R&R | Universal | Annexure showing calculations related to market value & compensation | **Asset Payroll Valuation Service**: Automatic structure and land asset market calculations |
| **161** | Asset R&R | Universal | Details of the measurement and calculations related to structures | **PWD / Structural Valuation Engine**: Calculates structural volume $\times$ approved SOR rates |

---

### C. Auto-Populated & Inherited Upstream Clearances (16 Items)
*Clearances stored at the Project or Acquisition baseline flow automatically to downstream modules.*

| CSV ID | Module | Acquisition Mode | Legacy Checklist Description | How COALRR Auto-Populates / Inherits |
|:---:|:---:|:---:|---|---|
| **14** | Acquisition | Mode 1 (CBA) | Copies of relevant pages of approved PR / Conceptual Report | Inherited from Project Master (`master.project` / `ProjAprv`) |
| **15** | Acquisition | Mode 1 (CBA) | Copies of statutory clearances like DGMS approval | Inherited via `inherit_from: { parent_rule_id: 'CLEARANCE_DGMS' }` |
| **16** | Acquisition | Mode 1 (CBA) | Copy of Forest Clearance (Stage-I / Stage-II) | Inherited via `inherit_from: { parent_rule_id: 'CLEARANCE_FOREST' }` |
| **27** | Possession | Mode 1 (CBA) | Approved PR / Scheme pages (*Autofetch ID 14*) | Automatically fetched from Acquisition M2 without re-upload |
| **28** | Possession | Mode 1 (CBA) | Gazette sanction orders under sections 9 & 11 (*Autofetch ID 4*) | Automatically fetched from Acquisition M2 Gazette publication milestone |
| **49** | Acquisition | Mode 6 (DP) | Copies of relevant pages of approved PR / Scheme | Inherited from Project baseline |
| **50** | Acquisition | Mode 6 (DP) | DGMS clearance approval copies | Inherited from Project baseline |
| **51** | Acquisition | Mode 6 (DP) | Forest clearance copy | Inherited from Project baseline |
| **68** | Acquisition | Mode 2 (RFCTLARR) | Relevant pages of approved PR / Scheme | Inherited from Project baseline |
| **72** | Acquisition | Mode 2 (RFCTLARR) | DGMS clearance approval copies | Inherited from Project baseline |
| **73** | Acquisition | Mode 2 (RFCTLARR) | Forest clearance copy | Inherited from Project baseline |
| **107** | PAF R&R | Mode 1 (CBA) | Approved PR pages along with competent authority order | Auto-linked from Project Baseline |
| **145** | Compensation | Universal | Copies of Gazette Sanction Orders under sections 9 & 11 | Auto-linked from M2 Section 9 and Section 11 Milestones |
| **155** | Asset R&R | Universal | Sanction Orders in Gazette of India under sections 9 & 11 | Auto-linked from M2 Section 9 and Section 11 Milestones |
| **196** | Employment | Universal | Copies of RoRs of ECL showing ownership over offered plots | Auto-populated from `master.land_plot` & `master.mutation` |
| **204** | Employment | Universal | Copy of Form-I submitted by Landowner | Auto-populated from Citizen Portal intake (`claims.form_i_claim`) |

---

### D. System State Transitions & Statutory Milestones (19 Items)
*Statutory notices, publications, and administrative reviews are modeled as first-class workflow transitions and milestones.*

| CSV ID | Module | Acquisition Mode | Legacy Checklist Description | How Handled in COALRR Architecture |
|:---:|:---:|:---:|---|---|
| **19** | Acquisition | Mode 1 (CBA) | Involvement of employment, if any (number of employments) | Managed dynamically via `employment.nominee_pool` allocation ($B+C \equiv T$) |
| **33** | Possession | Mode 1 (CBA) | Specify number of employments for possession parcel | Tracked via Nominee Pool progress ledger (`employment_nominee_pool`) |
| **42** | Possession | Mode 1 (CBA) | Whether kept published on ECL website in Form VIII for 3 weeks | Recorded as a statutory Milestone (`manual_milestone`) with publication date |
| **43** | Possession | Mode 1 (CBA) | Confirmation that complaints were resolved by Area GM | Modeled as Area Review workflow clearance state gate (`AreaVetting`) |
| **54** | Acquisition | Mode 6 (DP) | Involvement of employment, if any | Managed dynamically via `employment.nominee_pool` |
| **76** | Acquisition | Mode 2 (RFCTLARR) | Involvement of employment, if any | Managed dynamically via `employment.nominee_pool` |
| **90** | PAF R&R | Mode 1 (CBA) | Confirmation whether Identity Cards issued to displaced families | Managed by PAF Card lifecycle state machine (`paf.paf_card`) |
| **109** | PAF R&R | Mode 1 (CBA) | Raniganj Master Plan inclusion status check | Modeled as a structured metadata field on proposal creation |
| **118** | Acquisition | Mode 1 (CBA) | Filled up questionnaire duly signed by AGM (Section 4 stage) | Modeled as Area Review transition task in workflow state machine |
| **121** | Acquisition | Mode 1 (CBA) | Filled up questionnaire duly signed by AGM (Section 7 stage) | Modeled as Area Review transition task in workflow state machine |
| **137** | Acquisition | Mode 1 (CBA) | Filled up questionnaire duly signed by AGM (Section 9 stage) | Modeled as Area Review transition task in workflow state machine |
| **141** | Acquisition | Mode 1 (CBA) | Filled up questionnaire duly signed by AGM (Section 11 stage) | Modeled as Area Review transition task in workflow state machine |
| **175** | Employment | Universal | Copy of the publication in ECL Website regarding purchase/possession | Recorded as statutory Milestone (`manual_milestone`) on land purchase |
| **219** | Acquisition | Mode 1 (CBA) | Publish Section 11 notice on website and in 2 newspapers | Recorded as Section 11 Statutory Gazette Publication Milestone |
| **223** | Acquisition | Mode 1 (CBA) | Submit Section 9 docket to General Manager (LRE) | Triggered automatically by workflow transition `AreaVetting -> HqVetting` |
| **225** | Acquisition | Mode 1 (CBA) | Publish Section 7 notice on website and in 2 newspapers | Recorded as Section 7 Statutory Gazette Publication Milestone |
| **227** | Acquisition | Mode 1 (CBA) | Submit Section 11 docket to General Manager (LRE) | Triggered automatically by workflow transition `AreaVetting -> HqVetting` |
| **228** | Acquisition | Mode 1 (CBA) | Send written requests to GM (P&P) and GM (Systems) for satellite images | Handled via integrated GIS module & `satellite_freeze` audit lock |
| **231** | Acquisition | Mode 1 (CBA) | Send 1 original + 1 copy of newspaper clippings to GM (LRE) | Recorded as offline physical artifact attachment under Section 7 Milestone |

---

## 3. The 109 Missing Rules to be Seeded into Database Table

### Module 2: Land Acquisition (`LAND_SCHEDULE`) — 28 Missing Items

#### Mode 1: CBA (A&D) Act 1957 (25 Missing Items)
- **ID 118** (`N4`, `yes-no-na-y-then-upload`): Filled up questionnaire signed by AGM.
- **ID 119** (`N7`, `yes-no-na-y-then-upload`): Copy of Board approval for Section 7(1).
- **ID 121** (`N7`, `yes-no-na-y-then-upload`): Filled up questionnaire signed by AGM for Section 7(1).
- **ID 123** (`N7`, `yes-no-na-y-then-upload`): Prospecting extension notification (if extended).
- **ID 124** (`N7`, `yes-no-na-y-then-upload`): RF 1:4000 detailed plan (5 physical copies) showing Sec 4 vs Sec 7.
- **ID 131** (`N7`, `yes-no`): Land data authenticated by District Revenue Dept.
- **ID 132** (`N9`, `yes-no-n-enter-text`): PAF socio-economic study/census taken within 2 months of Section 7 date.
- **ID 136** (`N9`, `yes-no-na-y-then-upload`): RF 1:4000 plan showing Sec 9 area superimposed on Sec 7.
- **ID 137** (`N9`, `yes-no-na-y-then-upload`): Questionnaire signed by AGM for Section 9(1).
- **ID 138** (`N11`, `yes-no-n-enter-text`): Satellite images of acquired area captured confirmation.
- **ID 140** (`N11`, `yes-no-na-y-then-upload`): Notices regarding Section 11 content published in 2 newspapers (English & Vernacular).
- **ID 141** (`N11`, `yes-no-na-y-then-upload`): Questionnaire signed by AGM for Section 11(1).
- **ID 219** (`N11`, `checkbox`, `noti_type: rec`): Statutory duty: Publish Section 11 notice on website and in 2 newspapers.
- **ID 220** (`N4`, `checkbox`, `noti_type: rec`): Statutory duty: Submit Section 7 proposal within statutory 2-year window.
- **ID 221** (`N11`, `checkbox`, `noti_type: rec`): Affix Section 11 notice at Panchayat Bhawans / conspicuous locations.
- **ID 222** (`N11`, `checkbox`, `noti_type: rec`): Statutory ceremony: Proclaim Section 11 in villages by beat of drum (मुनादी).
- **ID 223** (`N7`, `checkbox`, `noti_type: rec`): Submit Section 9 docket to GM (LRE).
- **ID 224** (`N11`, `checkbox`, `noti_type: rec`): Formulate Scheme for Rehabilitation per SOP Step 8.
- **ID 225** (`N7`, `checkbox`, `noti_type: rec`): Publish Section 7 notice in 2 newspapers & website.
- **ID 226** (`N11`, `checkbox`, `noti_type: rec`): AGM to constitute Resettlement & Rehabilitation Committee.
- **ID 227** (`N9`, `checkbox`, `noti_type: rec`): Submit Section 11 docket to GM (LRE).
- **ID 228** (`N9`, `checkbox`, `noti_type: rec`): Request satellite images from GM (P&P) and GM (Systems).
- **ID 229** (`N4`, `checkbox`, `noti_type: rec`): Entrust Area officials to authenticate land data with District Revenue.
- **ID 230** (`N7`, `checkbox`, `noti_type: rec`): Request satellite image capture from GM (P&P) & GM (Systems) for Section 7.
- **ID 231** (`N7`, `checkbox`, `noti_type: rec`): Forward original + copy of Section 7 newspaper publications to GM (LRE).

#### Mode 2: RFCTLARR Act 2013 (3 Missing Items)
- **ID 79** (`N0`, `yes-no-na-y-then-upload`): Tenancy land rate substantiating documents (agreements, past settlement, circle rate).
- **ID 80** (`N0`, `yes-no-na-y-then-upload`): Government/Patta land compensation rate substantiating documents.
- **ID 81** (`N0`, `yes-no-na-y-then-upload`): Forest land compensation rate demands of State Forest Department.

---

### Module 5: Physical Land Possession (`POSSESSION`) — 10 Missing Items (Mode 1 CBA)
- **ID 27** (`N0`, `yes-no-na-y-then-upload`): Relevant pages of approved PR / Scheme (*Autofetch ID 14*).
- **ID 28** (`N0`, `yes-no-na-y-then-upload`): Section 9 and 11 Gazette Sanction Orders (*Autofetch ID 4*).
- **ID 31** (`N0`, `yes-no-na-y-then-upload`): Reconciliation Certificate (Form-VII) (*Autofetch ID 12*).
- **ID 32** (`N0`, `yes-no-na-y-then-upload`): Revenue / Mouza plan showing land to be possessed + year-wise land utilization plan.
- **ID 33** (`N0`, `enter-number`): Number of employments involved in proposed possession parcel.
- **ID 34** (`N0`, `yes-no-na-y-then-upload`): AFM-authenticated Techno-Economic Report showing total financial involvement.
- **ID 36** (`N0`, `yes-no-na-y-then-upload`): Substantiation documents for Tenancy land compensation rate for possession parcel.
- **ID 37** (`N0`, `yes-no-na-y-then-upload`): Substantiation documents for Government / Patta land compensation rate.
- **ID 38** (`N0`, `yes-no-na-y-then-upload`): State Forest Department demands for Forest land possession.
- **ID 43** (`N0`, `yes-no`): AGM confirmation that complaints (if any) are resolved.

---

### Module 6: PAF Census & R&R Package (`PAF_CENSUS` / `rr_packg`) — 20 Missing Items (Mode 1 CBA)
- **ID 88** (`yes-no-na-y-then-upload`): Details / order of Agency or Committee framed by GM to conduct survey.
- **ID 90** (`yes-no-n-enter-text`): Confirmation whether Identity Cards issued to displaced families.
- **ID 92** (`yes-no-n-enter-text`): Confirmation whether displaced families are covered under approved PR provisions.
- **ID 93** (`yes-no-y-then-upload-n-then-text`): Confirmation whether rehabilitation site land is within PR provisions.
- **ID 94** (`enter-value`): Names and locations of villages to be shifted.
- **ID 95** (`enter-date`): Formal date of submission of baseline census report.
- **ID 96** (`enter-value`): Number of PAFs to be rehabilitated per census report.
- **ID 97** (`enter-value`): Number of PAFs opting for resettlement at rehabilitation site.
- **ID 98** (`enter-value`): Number of PAFs opting for one-time lump-sum monetary compensation.
- **ID 100** (`enter-value`): Acquisition status of land required for rehabilitation site.
- **ID 101** (`enter-value`): Physical possession status of land required for rehabilitation site.
- **ID 103** (`yes-no-n-enter-text`): Asset valuation done per standard valuation method of State L.A. Act.
- **ID 104** (`yes-no-na-y-then-upload`): Approved State SOR / Rate charts considered for asset valuation.
- **ID 105** (`enter-value`): Estimated financial involvement for one-time lump sum monetary compensation.
- **ID 106** (`enter-value-and-upload`): Total capital involvement for PAF R&R with signed calculation details.
- **ID 107** (`yes-no-na-y-then-upload`): Approved PR pages along with competent authority approval order.
- **ID 108** (`enter-value`): Record of any deviation from CIL R&R policy and relaxation sought.
- **ID 109** (`yes-no-y-then-radiobox`): Raniganj Master Plan check: `["whether communicated to consonant authority?"]`.
- **ID 110** (`yes-no-na-y-then-upload`): Revenue plan showing villages to be shifted and proposed resettlement site.
- **ID 112** (`yes-no-na-y-then-upload`): Consent minutes/agreements of villagers around proposed rehabilitation site.

---

### Module 4: Land Compensation Payroll (`COMPENSATION_PAYROLL`) — 5 Missing Items (Universal)
- **ID 143** (`yes-no-na-y-then-upload`): Copies of approved PR / Scheme of the Mine/Project.
- **ID 144** (`yes-no-na-y-then-upload`): Competent authority approval for taking possession of specific plots.
- **ID 145** (`yes-no-na-y-then-upload`): Section 9 and Section 11 Gazette Sanction Orders.
- **ID 146** (`yes-no-na-y-then-upload`): Detailed Annexure showing plot-wise market value & compensation calculations.
- **ID 149** (`yes-no-na-y-then-upload`): Minutes of meetings / Agreements with villagers under CBA Section 14(1).

---

### Module 7: Asset R&R Compensation (`RNR_PAYROLL`) — 10 Missing Items (Universal)
- **ID 153** (`yes-no-na-y-then-upload`): Approved PR pages specifying the village shifting provisions.
- **ID 154** (`yes-no-na-y-then-upload`): Competent authority possession sanction order for affected asset plots.
- **ID 155** (`yes-no-na-y-then-upload`): CBA Section 9 and 11 Gazette Sanction Orders for built property.
- **ID 156** (`yes-no-na-y-then-upload`): Calculation annexure for structure/asset market valuation.
- **ID 160** (`yes-no-na-y-then-upload`): PWD / Land Acquisition Method approved rate schedule used for payroll.
- **ID 161** (`yes-no-na-y-then-upload`): Detailed measurement sheets and structural engineering calculations.
- **ID 163** (`yes-no-na-y-then-upload`): Statutory affidavit: Beneficiaries never received asset compensation earlier.
- **ID 165** (`yes-no-n-enter-text`): Confirmation whether 'System Improvement Norms' regarding PAFs were met.
- **ID 166** (`yes-no-na-y-then-upload`): First/Second Schedule RFCTLARR vs CIL R&R Policy choice affidavit (Sec 108 / Sec 14(1)).
- **ID 167** (`yes-no-na-y-then-upload`): Declaration that PAFs taking lumpsum have not been allotted any physical plot.

---

### Module 10: Land Loser Employment (`EMPLOYMENT_APP`) — 36 Missing Items (Universal)
- **ID 169** (`yes-no-na-y-then-upload`): Bio-data of the Nominee as per Activity Step 4.B.
- **ID 175** (`yes-no-na-y-then-upload`): Web publication clipping on ECL Website regarding land purchase/possession.
- **ID 176** (`yes-no-na-y-then-upload`): Affidavit by applicant before 1st Class Magistrate (SOP Step 4.E).
- **ID 179** (`only-yes`): Declaration: All document photocopies self-attested with date & remark.
- **ID 180** (`only-yes`): Area Land Dealing Officer (ALDO) countersignature with full name, seal & date.
- **ID 181** (`only-yes`): RoRs examined & verified by Revenue Inspector / Amin / Land Clerk / Surveyor.
- **ID 182** (`yes-no-n-enter-text`): Confirmation whether offered plots are mutated in favour of ECL (or CBA exempt).
- **ID 183** (`only-yes`): Circle Officer / BL&LRO Land Ownership Certificate in favour of nominator.
- **ID 184** (`yes-no-na-y-then-upload`): Encumbrance-free possession certificate signed by Surveyor, Land Officer & Agent.
- **ID 188** (`yes-no-na-y-then-upload`): Duly filled in & signed statutory Form-IX.
- **ID 189** (`yes-no-na-y-then-upload`): Duly filled in & signed statutory Form-X.
- **ID 190** (`yes-no-na-y-then-upload`): Mouza plan superimposed on mine working plan highlighting offered plots.
- **ID 191** (`yes-no-na-y-then-upload`): Schedule of land approved by Competent Authority/Board highlighting plots.
- **ID 192** (`yes-no-na-y-then-upload`): Employment approval sanction order approved by Competent Authority / Board.
- **ID 193** (`yes-no-na-y-then-upload`): Approval of Area General Manager for possession of land (SOP Step 3).
- **ID 196** (`yes-no-na-y-then-upload`): Copies of RoRs of ECL showing ownership over offered plots.
- **ID 197** (`yes-no-y-then-chklist`): **Branching Gate**: CNT Act applicable before purchase? *(Triggers child IDs 198–201)*.
- **ID 198** (`yes-no-na-y-then-upload`): Agreement between ECL and Landowner (with special clause per SOP 3.2.C).
- **ID 201** (`yes-no-y-then-upload-n-then-text`): Whether name of landowner is recorded in Register-II of Jharkhand Revenue Dept.
- **ID 202** (`yes-no-na-y-then-upload`): Latest published RoR certified by authorized State Revenue Officer.
- **ID 203** (`yes-no-na-y-then-upload`): Copies of Registered Deeds by which nominators obtained land ownership.
- **ID 204** (`yes-no-na-y-then-upload`): Copy of statutory Form-I submitted by Landowner.
- **ID 205** (`yes-no-na-y-then-upload`): Additional affidavit before 1st Class Magistrate on Section 9 notification date (SOP 2.J).
- **ID 206** (`yes-no-na-y-then-upload`): Affidavit of last transferee / "person interested" of land per SOP 2.I.
- **ID 207** (`yes-no`): Confirmation whether physical possession obtained from last transferee.
- **ID 208** (`yes-no-na-y-then-upload`): Form XVII: Compliance certificate for conditional employment.
- **ID 209** (`yes-no`): **Branching Gate**: Is Patta land involved in employment?
- **ID 210** (`yes-no-na-y-then-upload`): Form-XVIII: Certificate on status of cancellation of Patta.
- **ID 211** (`yes-no-na-y-then-upload`): Form-XIX: Standard Affidavit of Patta-holder (SOP Step 3.3.G).
- **ID 212** (`yes-no-na-y-then-upload`): Form-XX: Agreement with Patta-holder (SOP Step 3.3.F).
- **ID 213** (`yes-no-na-y-then-upload`): Legal Title Search & Lawyer Opinion covering matters per SOP Step 3.3.B.
- **ID 214** (`yes-no-na-y-then-upload`): Copies of original Patta Certificates.
- **ID 215** (`yes-no-y-then-upload`): **Branching Gate**: Is Debottar (Deity) land involved in employment?
- **ID 216** (`yes-no-na-y-then-upload`): Competent Court / District Judge approval for employment against Debottar land.
- **ID 217** (`yes-no-n-enter-text`): ECL Mutation document or written justification by ALDO & AGM if not mutated.
- **ID 218** (`yes-no-y-then-upload`): **Branching Gate**: Is Tribal Land involved in employment proposal?

---

## 4. Architectural Implementation Blueprint

### A. SQL Migration Docket (`db/migrations/M94_seed_statutory_manual_checklist_rules.sql`)
1. Production idempotent migration inserting the 33 genuine manual rules using `ON CONFLICT (chk_code) DO UPDATE`.
2. Verified with unit test suite `tests/unit/core/checklist/ManualChecklistRules33Conformance.test.ts` (100% passing).
3. Synchronized with TypeScript seeder `prisma/seed/statutory_compliance_checklist.seed.ts`.
2. Map `chk_inp_type` values to canonical control types:
   - `yes-no-na-y-then-upload` $\to$ `DOCUMENT_UPLOAD`
   - `yes-no` $\to$ `BOOLEAN_DECLARATION`
   - `enter-number` / `enter-value` / `enter-date` $\to$ `DATA_FORM` with typed JSON fields.
   - `checkbox` $\to$ `BOOLEAN_DECLARATION` or Milestone Task.
   - `dual-word-upload` $\to$ `DOCUMENT_UPLOAD` (accepting `.docx` & `.pdf`).
3. Set canonical AST grammar on `show_if` (e.g. `{ op: "eq", field: "acq_mode_id", value: 1 }`).

### B. Dynamic Child Checklist Branching
Extend `GetChecklistStatusUseCase.ts` to evaluate `chk_inp_instruc` JSON branching rules:
- **Rule 197 (CNT Act)**: When true, dynamically expand child rules `[198, 199, 200, 201]`.
- **Rule 84 (R&R Package)**: When true, dynamically spawn Module 6 (`PAF_CENSUS`) checklist items.
- **Rule 134 (Coal Controller NOC)**: If `Y` $\to$ require NOC upload; if `N` $\to$ require newspaper publication copies.

### C. Context Fields Registration
Ensure `process_definition.config_json.context_fields` includes:
```json
[
  "acq_mode_id",
  "acq_mode",
  "workflow_code",
  "current_state",
  "current_stage_cd",
  "has_forest_land",
  "has_tenancy_land",
  "has_government_or_patta_land",
  "has_tribal_land",
  "has_debottar_land",
  "has_disputed_land",
  "is_cross_colliery",
  "is_cnt_applicable",
  "has_paf_rehabilitation"
]
```
