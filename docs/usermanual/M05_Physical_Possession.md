# Module 05: Physical Land Possession & Boundary Demarcation

Welcome to the operational manual for **Module 05: Physical Possession**.

This module manages the statutory and physical handover of acquired land parcels to the coal company. Under statutory mandates (including Section 11 of the Coal Bearing Areas (Acquisition & Development) Act 1957 and Section 38 of the RFCTLARR Act 2013), physical possession must be verified at the proposal level, demarcated on the ground, inspected for unvacated structures, verified against satellite baselines, and formally executed on **₹10 non-judicial stamp paper (Form-IV)** with dual sign-off before land can be excavated or compensation released under **BR-04 (Possession-Before-Payment Sequence)**.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 05 enables Colliery Surveyors, Mine Managers, Area Land Officers, and District Revenue Authorities (Collectors) to:
1. Divide large land acquisition proposals into manageable **5-Year Mining Phase Chunks** matching the mine excavation schedule.
2. Conduct the rigorous **CBA Proposal Statutory Verification Protocol (The 7-Point Unlock Gate)**, ensuring all gazette notifications, awards, and title clearance certificates are validated before field entry.
3. Verify the mandatory **M3 Form-II (13-Point Land Use & Title Clearance Certificate)** and ensure the **21-Day Transparency Window** has fully cleared with zero active grievances.
4. Record boundary demarcation survey pillars ($P_1, P_2 \dots P_n$) with precise differential GPS coordinates (Latitude/Longitude).
5. Compute cadastral **GPS Closure Error** and perimeter tolerance in real time ($1:5,000$ precision).
6. Execute **Geofence Verification** and in-memory ray-casting to guarantee survey pillars fall strictly within the notified acquisition polygon.
7. Enforce **BR-17 (Satellite Baseline Freeze Anti-Fraud Gate)**: Cross-reference on-ground structures against satellite imagery captured at statutory notification date (`master.satellite_freeze`) to block fraudulent post-notification encroachments.
8. Execute statutory **Form-IV Possession Certificate on ₹10 Stamp Paper (BR-16)**.
9. Capture District Collector / Revenue Authority physical counter-signature and upload certified proof.
10. Permanently seal possession into immutable **`SIGNED_LOCKED`** status, unlocking final disbursement in Module 08.

### 1.2 Key Statutory & System Invariants
- **BR-04 (Possession-Before-Payment Sequence)**: Under CBA Act Mode 1 and RFCTLARR Act Mode 2, financial compensation cannot be disbursed from the bank ledger until the corresponding plot schedules are verified as `SIGNED_LOCKED` in `possession.record`. *(Direct Purchase Mode 6 bypasses this gate in favor of registered sale deed verification).*
- **CBA Proposal Unlock Gate (`check_unlock_gate`)**: Field possession cannot be dispatched unless the parent proposal passes all statutory prerequisites: Section 9 gazette vesting, published compensation award, cleared 21-day public notice, zero open grievances, and signed Form-II title clearance.
- **BR-16 (Form-IV Dual-Signoff & Supersession Protocol)**: Physical possession requires dual execution: digital endorsement by the Mine Manager and physical signing by the District Collector. Once locked, records are immutable; post-lock boundary adjustments require an atomic amendment chain (`SupersedePossessionRecordUseCase`).
- **BR-17 (Satellite Baseline Freeze)**: Any physical structure erected after the statutory Section 9/19 notification date is disqualified from compensation. If unvacated standing structures exist, the record is flagged `INCOMPLETE`, halting Form-IV execution.

---

## 2. Prerequisites & User Permissions

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View Possession Records | Surveyor, Colliery Manager, Revenue Officer, AGM | `possession.view` | Sidebar > **Possession** (`/possession`) |
| Create Mining Chunk & Dispatch | Area Land Officer, Planning Officer | `possession.dispatch` | Proposal Detail > **Possession Schedule** |
| Run Proposal Verification Gate | Area Land Officer, Revenue Officer, System | `possession.gate.check` | Possession Detail > **Proposal Verification** |
| Record Survey Demarcation & GPS | Colliery Surveyor, Certified Mine Surveyor | `possession.demarcate` | Possession Detail > **Boundary Demarcation** |
| Field Inspection & Satellite Check | Colliery Surveyor, Revenue Inspector | `possession.inspect` | Possession Detail > **Field Inspection** |
| Sign Form-IV (Mine Manager) | Colliery Manager, Project Officer, Agent | `possession.sign.manager` | Possession Detail > **Form-IV Execution** |
| Upload Collector Sign & Lock | Area Land Officer, Revenue Officer, AGM | `possession.sign.collector` | Possession Detail > **Collector Sign-off** |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Chunking the Proposal into 5-Year Mining Phases

Large mining leases (e.g., 500+ acres) are excavated incrementally over decades. Possessing land 20 years before mining incurs security risks and premature R&R displacement. Therefore, land proposals are chunked into 5-year operational phases:

1. Log into COALRR and navigate to **Possession** (`/possession`).
2. Select the published Land Proposal (e.g., `PROP-ECL-SAL-2026-004`).
3. Click **+ Create Possession Phase Chunk**.

> 📸 **Screenshot Placeholder**: 5-Year Mining Chunk Setup Screen
> *Visual Description*: Modal showing list of available plots from Proposal Schedule, phase selection dropdown ('Phase 1: Year 1-5 Pit Expansion', 'Phase 2: OB Dump'), target acreage, and 'Create Possession Chunk' button.
> *File Path*: `usermanual/screenshots/m05_chunk_creation_modal.png`

4. Select the target operational phase: `Phase 1 (Years 1 to 5)`.
5. Select the specific Khasra/Plot numbers required for this immediate 5-year mining window.
6. Click **Initialize Possession Chunk**.
7. The system creates a new entry in `possession.record` with initial status `SCHEDULED`.

---

### Step 3.2: CBA Proposal Statutory Verification & Unlock Gate Protocol (The 7-Point Audit)

Under Coal Bearing Areas (Acquisition & Development) Act 1957 (Mode 1), entering upon private land to take physical possession is an exercise of sovereign statutory authority. Before the system allows any surveyor to be dispatched to the field, it executes the automated **7-Point CBA Proposal Verification & Unlock Gate** (`possession.check_unlock_gate` / `DispatchPossessionUseCase`):

1. Open the created Possession Record and click the **Proposal Verification & Unlock Gates** tab.
2. Click the prominent button: **Run Statutory Proposal Verification Audit**.

> 📸 **Screenshot Placeholder**: CBA Proposal Statutory Verification & Unlock Gate Console
> *Visual Description*: High-security verification dashboard showing 7 statutory inspection gates. Each gate displays statutory section reference, live database verification status (Green Check or Red Blocker), evidence document links, and the 'Authorize Field Dispatch' button.
> *File Path*: `usermanual/screenshots/m05_cba_proposal_verification_gate.png`

```mermaid
flowchart TD
    PROP["<b>CBA Acquisition Proposal (Mode 1)</b><br>Verification for Physical Possession"] --> G1{"<b>Gate 1: Section 9 Gazette</b><br>Is CBA Sec 9 published in<br>Gazette of India?"}
    G1 -- Yes --> G2{"<b>Gate 2: Compensation Award</b><br>Is Module 04 Award published<br>(state = AwardPublished)?"}
    G2 -- Yes --> G3{"<b>Gate 3: 21-Day Notice Window</b><br>Has M3 transparency window<br>completely expired?"}
    G3 -- Yes --> G4{"<b>Gate 4: Grievance Clearance</b><br>Are active grievances = 0<br>(Zero unresolved disputes)?"}
    G4 -- Yes --> G5{"<b>Gate 5: Form-II Title Certificate</b><br>Is M3 Form-II (13-Point Cert)<br>SIGNED & COMPLETED?"}
    G5 -- Yes --> G6{"<b>Gate 6: Form-III Traceability</b><br>Is Form-III public notice<br>cryptographically bound?"}
    G6 -- Yes --> G7{"<b>Gate 7: Plot Schedule Sanity</b><br>Are all plots un-dropped,<br>non-Annexure B & PENDING?"}
    
    G7 -- All 7 Gates Pass --> UNLOCK["🟢 <b>PROPOSAL VERIFICATION PASSED</b><br>can_dispatch = TRUE<br>Field Demarcation Team Unlocked"]
    G1 -- Fail --> BLK1["🔴 Blocker: GAZETTE_S9_NOT_PUBLISHED"]
    G2 -- Fail --> BLK2["🔴 Blocker: AWARD_NOT_PUBLISHED"]
    G3 -- Fail --> BLK3["🔴 Blocker: PUBLIC_WINDOW_OPEN"]
    G4 -- Fail --> BLK4["🔴 Blocker: ACTIVE_GRIEVANCE_PENDING"]
    G5 -- Fail --> BLK5["🔴 Blocker: FORM_II_TITLE_UNCERTIFIED"]
    G7 -- Fail --> BLK7["🔴 Blocker: PLOT_SCHEDULE_INVALID"]
```

#### Detailed Breakdown of the 7 CBA Proposal Verification Gates:

1. **Gate 1: Section 9 CBA Gazette Publication & Statutory Vesting (`s11_notified`)**:
   - **Statutory Mandate**: Under Section 9(1) of the CBA Act 1957, on the publication of the declaration in the Official Gazette, the land or the rights in or over such land shall vest absolutely in the Central Government / nominated government coal company free from all encumbrances.
   - **System Query**: Checks `acq_proposal.gazette_s11_dt` and verified Gazette Notification Number (e.g., `S.O. 1842(E)`).
   - **Validation Rule**: If Section 9 Gazette date is missing, the system aborts with blocker: `GAZETTE_S9_NOT_PUBLISHED`. Possession cannot be taken of land that has not legally vested in the government.

2. **Gate 2: Module 04 Statutory Compensation Award Published (`award_published`)**:
   - **Statutory Mandate**: The Competent Authority (CBA) must have finalized and published the formal compensation award before possession crews enter agricultural or homestead land.
   - **System Query**: Evaluates `compensation_payroll` where `proposal_id = X AND state = 'AwardPublished'`.
   - **Validation Rule**: If the award is still in draft, under finance vetting, or unsigned, the gate fails with blocker: `AWARD_NOT_PUBLISHED`.

3. **Gate 3: Module 03 21-Day Public Notice Window Cleared (`window_cleared`)**:
   - **Statutory Due Process (BR-08)**: Following preliminary share determination, public notices in Form-III must remain published for a minimum statutory window of 21 days for community inspection.
   - **System Query**: Checks `claims.form_i_claim` where `transparency_window_ends_at > NOW()`.
   - **Validation Rule**: If the countdown timer is active (e.g., 3 days remaining), the gate halts with blocker: `PUBLIC_WINDOW_OPEN`. Field entry is prohibited while the public objection period is live.

4. **Gate 4: Zero Active Grievances & Objections (`active_grievance_count === 0`)**:
   - **Integrity Invariant**: Taking physical possession while un-investigated citizen title disputes or boundary objections are pending invites contempt petitions in the High Court.
   - **System Query**: Evaluates `claims.grievance` where `related_id = proposal_id AND capa_status IN ('OPEN', 'IN_REVIEW')`.
   - **Validation Rule**: If active grievances $> 0$, the gate halts with blocker: `ACTIVE_GRIEVANCE_PENDING (X Open Objections)`. The Area Revenue Officer must either resolve the objections in Module 03 or execute a **BR-13 Tribunal Transformation** before proceeding.

5. **Gate 5: Module 03 Form-II (13-Point Land Use & Title Clearance Certificate) Verification**:
   - **Statutory Certificate**: Form-II is the formal 13-point statutory instrument issued by Module 03 Title Scrutiny. It certifies:
     1. Raiyati tenancy legitimacy against Jamabandi records.
     2. Non-violation of Scheduled Tribe land alienation restrictions (Section 46 Chota Nagpur Tenancy Act / Section 20 Santhal Parganas Tenancy Act / Section 14C West Bengal Land Reforms Act).
     3. Absence of unauthorized agricultural conversions.
     4. Verified genealogy and share apportionment.
   - **System Query**: Executes `repo.findM3FormIiInstance(proposal_id)`.
   - **Validation Rule**: Must be in status `SIGNED` or `COMPLETED`. If unissued, dispatch fails with:
     > *"Cannot dispatch possession field team: Form-II (Land Use Certificate) has not been issued and signed by M3 Title Scrutiny."*

6. **Gate 6: Form-III Public Notice Traceability Reference Binding**:
   - **Audit Trail**: The system invokes `repo.findM3FormIiiPublication(proposal_id)` to extract the unique publication reference and cryptographically embed it into the possession header. This links the field possession certificate directly to the published gazette notice.

7. **Gate 7: Cadastral Plot Schedule Sanity & Annexure Scrutiny**:
   - **Cadastral Integrity**: The system validates every plot schedule ID included in the possession chunk:
     - **Dropped Plots**: If `acq_status === 'DROPPED'`, dispatch fails with: `Cannot dispatch possession: plot X is DROPPED`.
     - **Annexure B Plots (BR-09)**: If `annexure_state === 'B'` (land previously purchased/acquired in prior proceedings), dispatch fails with: `Cannot dispatch possession: plot X is Annexure B (Prior Acquired)`.
     - **Possession Status**: Every plot must hold `poss_status === 'PENDING'`. If a plot is already marked `POSSESSED` or `IN_PROGRESS`, dispatch fails to prevent duplicate possession records.

---

### Step 3.3: Field Team Dispatch & Mobile Field Token Activation

Once the 7-Point Proposal Verification Audit displays **100% Green (`can_dispatch = TRUE`)**:

1. In the **Dispatch Field Team** card:
   - Select Designated Lead Surveyor: e.g., *Shri A. K. Banerjee, Certified Mine Surveyor*.
   - Select Accompanying Revenue Inspector: e.g., *Shri M. C. Ghosh, Area Land Cell*.
   - Select Target Demarcation Date: Pick scheduled field date.
2. Click the blue button: **Authorize & Dispatch Possession Field Team**.

> 📸 **Screenshot Placeholder**: Field Team Dispatch & Token Generation Screen
> *Visual Description*: Dispatch confirmation card displaying: Unique Possession ID (`POSS-PROP004-984210`), Dispatched Surveyor Name, QR Code sync token for the offline field tablet, and status transition badge to 'DISPATCHED'.
> *File Path*: `usermanual/screenshots/m05_dispatch_token_modal.png`

3. *Behind the scenes*:
   - The system calls `DispatchPossessionUseCase.ts`.
   - Generates unique ID: `POSS-<prop_short>-<epoch>`.
   - Inserts record into `possession.record` with status **`DISPATCHED`**.
   - Binds `form_ii_instance_id` and `form_iii_publication_id`.
   - Dispatches mobile field sync credentials allowing offline GPS collection on surveyor tablets.

---

### Step 3.4: Boundary Demarcation & Survey Pillars ($P_1 \dots P_n$)

On the ground, the Colliery Surveyor visits the boundary perimeter accompanied by the Colliery Revenue Inspector and village representatives:

1. In the Possession Detail view, open the **Boundary Demarcation** tab.
2. Click **+ Add Survey Pillar (DGPS)**.

> 📸 **Screenshot Placeholder**: Demarcation Pillar DGPS Input Screen
> *Visual Description*: Map view showing boundary polygon with red pin markers for pillars P1, P2, P3... Data entry sidebar displaying: Pillar ID, DGPS Latitude, Longitude, Elevation, Physical Pillar Type (Concrete / Stone / Iron Rail), and Geo-tag accuracy.
> *File Path*: `usermanual/screenshots/m05_pillar_entry_map.png`

3. **Enter Pillar Details**:
   - **Pillar Identifier**: Enter sequence (e.g., `P-01`, `P-02`, etc.).
   - **Pillar Material**: Select `RCC Concrete Monolith (1:2:4)`, `Dressed Stone Pillar`, or `Re-purposed Steel Rail`.
   - **GPS Coordinates**:
     - Latitude (WGS84): e.g., `23.812456° N`
     - Longitude (WGS84): e.g., `86.945123° E`
     - Elevation (MSL): e.g., `124.5 meters`
   - **DGPS Fix Quality**: Select `RTK Fixed (Centimeter accuracy)` or `Differential GPS (< 30 cm)`.
4. Click **Record Pillar & Proceed to Next**.
5. Continue entering all pillars along the closed perimeter until returning to $P_1$.

---

### Step 3.5: Automated GPS Closure Error & Geofence Verification

When all perimeter pillars ($P_1 \dots P_n \to P_1$) are recorded, click **Run Perimeter & Closure Calculation**:

$$\text{Closure Ratio} = \frac{\sqrt{(\Delta X_{\text{error}})^2 + (\Delta Y_{\text{error}})^2}}{\text{Total Perimeter Length}}$$

1. The system computes the **Geometric Closure Error**:
   - Standard Mining Regulation Tolerance: Must be finer than **$1 : 5,000$**.
   - If computed closure is $1 : 8,420$: System displays green badge: `DGPS Closure Error PASSED`.
2. **In-Memory Geofence Ray-Casting**:
   - The platform runs an internal Point-in-Polygon (PIP) ray-casting algorithm to verify that every single pillar falls strictly within the notified statutory mouza polygon.
   - If any pillar falls outside the boundary: Error displays `ERR_PILLAR_OUTSIDE_GEOFENCE`.
3. Once validated, click **Save Boundary Demarcation**.

---

### Step 3.6: Field Inspection & Satellite Baseline Freeze Check (BR-17)

Before physical possession can be endorsed, standing structures and crop status must be inspected:

1. Open the **Field Inspection & Encumbrance Check** tab.
2. Click **Record Field Inspection**.

> 📸 **Screenshot Placeholder**: Field Inspection & Satellite Diff Comparison
> *Visual Description*: Split-screen modal. Left side shows High-Resolution Satellite Freeze Image (as on Notification Date); right side shows Current Ground Photos. Discrepancy highlights any newly erected unauthorized tin sheds.
> *File Path*: `usermanual/screenshots/m05_satellite_freeze_diff.png`

3. **Ground Reality Affirmations**:
   - Are there unharvested standing crops? Select `Yes` / `No`. *(If Yes, harvest window must be granted or crop compensation added in Module 04).*
   - Are there standing dwelling structures? Select `Yes` / `No`.
4. **Satellite Freeze Validation (BR-17)**:
   - The system checks the coordinates of recorded dwelling structures against the pre-seeded satellite imagery in `master.satellite_freeze`.
   - If genuine: Marked `Verified Genuine Baseline Structure`.
   - If erected post-notification: Marked `Disqualified Post-Freeze Encroachment`.
   - If unvacated legitimate structures remain on site: Status sets to `INCOMPLETE`, blocking possession sign-off until the family is resettled under Module 07/10.
5. If the site is completely vacant and clear: Check **Site Vacated & Free from Encumbrances**.
6. Click **Submit Field Inspection Report**.
7. Record transitions to `INSPECTED`.

---

### Step 3.7: Executing Form-IV on ₹10 Non-Judicial Stamp Paper (BR-16)

Under statutory Coal Mining rules, physical taking-over of possession must be executed on a non-judicial stamp paper of ₹10 face value:

1. Log in as the **Colliery / Mine Manager**.
2. Navigate to the Possession Record and click the **Form-IV Handover** tab.
3. Review the auto-generated **Form-IV: Certificate of Handing Over & Taking Over of Physical Land Possession**:
   - Lists Area Name, Colliery Name, Mouza, Khasra Numbers, Boundary Description (North, South, East, West), and Demarcated Acreage.
4. Click **Generate Stamp Paper Printing Template**.
5. Print the document onto the physical **₹10 Non-Judicial Stamp Paper** purchased from the Treasury.
6. The Mine Manager signs the paper copy and then executes digital endorsement in COALRR:
   - Click **Endorse Form-IV (Mine Manager)**.
   - Enter your digital PIN.
7. Record transitions to `MANAGER_SIGNED`.

---

### Step 3.8: Collector Sign-Off, Proof Upload & Permanent Lock

1. The printed ₹10 Form-IV document is presented to the **District Collector / District Land Acquisition Officer (DLAO)** for statutory execution.
2. The District Collector signs and affixes the official revenue seal on the stamp paper.
3. Once received back at the Area Land Office:
   - The Area Land Officer logs in and opens the Possession Record.
   - Click the green button: **Record Collector Sign-off & Lock Possession**.

> 📸 **Screenshot Placeholder**: Collector Sign-off & Paper Upload Modal
> *Visual Description*: Modal with input fields: 'Collector / Signatory Name', 'Designation', 'Signing Date', 'Stamp Paper Serial Number', and PDF File Upload box for the scanned signed Form-IV document.
> *File Path*: `usermanual/screenshots/m05_collector_lock_modal.png`

4. Fill in the collector signing parameters:
   - **Signatory Name**: e.g., *Shri R. K. Sharma, IAS*.
   - **Designation**: Select `District Magistrate & Collector` or `Additional District Magistrate (LA)`.
   - **Signing Date**: Date written on physical document.
   - **Stamp Paper Serial No**: Enter the unique treasury serial number (e.g., `WB-STAMP-2026-99412`).
   - **Upload Scanned Proof**: Drag and drop the scanned high-resolution color PDF of the dual-signed ₹10 stamp paper.
5. Click **Execute Permanent Lock (SIGNED_LOCKED)**.
6. *Behind the scenes*:
   - The database status transitions to **`SIGNED_LOCKED`**.
   - Database trigger `on_possession_locked` revokes any further modifications.
   - The corresponding plot schedules in `acquisition.plot_schedule` are marked as physically possessed.
   - The **Possession-Before-Payment Gate (BR-04)** is officially unlocked for all payees mapped to these plots in **Module 08: Disbursement Ledger**.

---

## 4. Statutory Acquisition Mode-Wise Possession Protocol

Possession rules and pre-conditions differ substantially across legal regimes:

```mermaid
flowchart TD
    POSS["<b>Physical Land Possession</b>"] --> MODE{"<b>Governing Acquisition Regime</b>"}
    
    MODE -->|Mode 1: CBA Act 1957| CBA_POSS["<b>CBA Section 11 Statutory Possession</b><br>• Land already legally vested in Central Govt (Sec 9)<br>• Requires 7-Point Proposal Verification Gate<br>• M3 Form-II (13-Point Title Cert) mandatory<br>• Form-IV on ₹10 Stamp Paper mandatory (BR-16)<br>• <b>Mandatory prerequisite</b> for payment under BR-04"]
    
    MODE -->|Mode 2: RFCTLARR Act 2013| RFCTLARR_POSS["<b>RFCTLARR Section 38 Possession</b><br>• <b>Statutory Invariant</b>: Possession taken ONLY after<br>  100% full compensation & R&R payment/deposit<br>• Collector issues physical takeover certificate<br>• No entry without complete R&R shifting completion"]
    
    MODE -->|Mode 6: Direct Purchase| DP_POSS["<b>Bilateral Purchase Possession</b><br>• Possession taken at/before Sale Deed registration<br>• Form-IV bypassed in favor of Registered Deed (`deed_reg_no`)<br>• Mutual possession memo executed with vendor<br>• BR-04 possession pre-condition automatically satisfied"]
```

### 4.1 Mode 1: CBA Act 1957 Possession Execution
- **Statutory Authority**: Executed under Section 11 of the Coal Bearing Areas Act.
- **Vesting Reality**: Because land already vested unconditionally in the Central Government/CIL upon Section 9 publication, any private occupant remaining on the land is technically a statutory licensee.
- **Proposal Verification**: Must clear the 7-Point Unlock Gate (`check_unlock_gate`), including Section 9 gazette confirmation, published compensation award, and signed Form-II 13-point title certificate.
- **Form-IV Execution**: Form-IV execution on ₹10 stamp paper with dual sign-off (Mine Manager + District Collector) is the **absolute pre-condition** for compensation release under BR-04.

### 4.2 Mode 2: RFCTLARR Act 2013 Possession Execution
- **Statutory Invariant (Section 38)**: Under Section 38(1) of RFCTLARR Act 2013, the Collector cannot take possession of acquired land until full payment of compensation as well as rehabilitation and resettlement entitlements have been paid or deposited in the account of the entitled persons.
- **System Interlock**: For RFCTLARR proposals, the platform automatically interlocks Module 05 and Module 08. The system allows an **Escrow / Advance Deposit Order** in Module 08 before Section 38 possession, ensuring full statutory compliance.

### 4.3 Mode 6: Direct Purchase Possession Execution
- **Statutory Basis**: Transfer of Property Act 1882 & Registration Act 1908.
- **Bypass of Form-IV Gate**: Physical possession is handed over simultaneously with the payment cheque at the Sub-Registrar Office upon signing the Sale Deed.
- **System Record**: Entering a verified `deed_reg_no` and date in Module 02 automatically satisfies the BR-04 possession gate for the corresponding plots.

---

## 5. Field Edge Cases & Statutory Exception Protocols in Physical Possession

### Edge Case 5.1: Public Resistance & Villager Gherao During Demarcation
- **Symptom**: Colliery Surveyors arriving to erect boundary pillars $P_1 \dots P_n$ are gheraoed by 200 villagers blocking the DGPS equipment, demanding employment guarantees or road repairs.
- **Statutory Conflict**: Forcing possession risks violent clashes; delaying possession stops mining and risks coal stockout at power plants.
- **COALRR Protocol**:
  1. The surveyor opens the Possession Record and clicks **Log Field Encounter / Impasse**.
  2. Select Impasse Reason: `CIVIL_RESISTANCE_DEMARCATION_BLOCKED`.
  3. Upload the field inspection incident memo.
  4. The platform automatically triggers a statutory **Tripartite Reconciliation Workflow**:
     - Generates an automated formal intimation to the District Magistrate (DM) and Superintendent of Police (SP) requesting statutory police assistance under Section 11(2) CBA Act / Section 38(2) RFCTLARR.
     - Automatically schedules an assisted community hearing led by the Area General Manager and local Gram Pradhan.

### Edge Case 5.2: Sacred Groves, Religious Shrines & Tribal Burial Grounds (*Jaherthan / Sarna Sthal*)
- **Symptom**: Cadastral Dag #72 within the 5-year mining chunk contains a centuries-old Santhali sacred grove (*Jaherthan*) or village burial ground (*Sasandiri*).
- **Statutory Conflict**: Desecration of sacred tribal grounds triggers constitutional Scheduled Tribe unrest and criminal penalties under the SC/ST Prevention of Atrocities Act.
- **COALRR Protocol**:
  1. In the Demarcation Map screen, click on the affected plot and select **Statutory Religious / Sacred Cultural Enclave**.
  2. The system executes a **Cadastral Cut-Out / Carve-Out Protocol**:
     - Prompts the surveyor to measure an inviolable buffer perimeter (minimum 50-meter safety zone).
     - Carves out the sacred polygon from the active mining excavation schedule.
     - Coordinates with Module 07/10 to allocate alternate community land and relocation assistance if the community voluntarily consents to ritual relocation.

### Edge Case 5.3: Unvacated Homestead Dwellings & Reluctant Families (Monsoon Freeze)
- **Symptom**: Displaced families have received compensation awards, but refuse to demolish their houses and relocate during the heavy monsoon season (June to September).
- **Statutory Invariant**: Humanitarian regulations prohibit forcible eviction of families into open monsoon weather.
- **COALRR Protocol**:
  1. Open Field Inspection tab and record: `UNVACATED_DWELLING_MONSOON_HOLD`.
  2. The system enforces a **Conditional Humanitarian Possession Hold**:
     - Prevents the Colliery Manager from signing Form-IV until the monsoon window expires or temporary transit accommodation in Module 10 is formally occupied.
     - Plots are marked `PARTIALLY_POSSESSED_SURFACE_HOLD`, permitting overburden dumping on adjacent vacant agricultural parcels while sheltering the village cluster.

### Edge Case 5.4: DGPS Multi-Path Interference in Deep Opencast Highwalls
- **Symptom**: When surveying boundary pillars at the toe of a 90-meter opencast coal highwall, satellite signals reflect off the rock face, causing high Dilution of Precision (PDOP > 7.5) and failing the $1:5,000$ geometric closure check.
- **Operational Reality**: Highwall physics prevent clean DGPS satellite fixes.
- **COALRR Protocol**:
  1. In the Pillar Demarcation card, toggle Survey Mode to: `HYBRID_TOTAL_STATION_TRAVERSE`.
  2. Establish two primary DGPS control base stations on the stable surface rim ($CP_1$ and $CP_2$).
  3. Measure the toe boundary pillars using Electronic Total Station (ETS) optical prisms linked to the surface base stations.
  4. Enter the ETS raw traverse angles and distances; the system recalculates closure error and stamps the survey method as `Certified Hybrid Total Station Traverse`.

### Edge Case 5.5: Post-Lock Boundary Adjustment & Supersession Protocol (DEC-17)
- **Symptom**: Six months after a possession record was sealed as `SIGNED_LOCKED`, the Directorate General of Mines Safety (DGMS) mandates an additional 30-meter stability setback from a public highway, reducing the operational mine boundary.
- **Database Invariant**: `SIGNED_LOCKED` records are permanently immutable; raw SQL updates are blocked by triggers.
- **COALRR Protocol (Atomic Supersession Chain DEC-17)**:
  1. The Area Land Officer navigates to the locked record and clicks **Initiate Possession Supersession Amendment**.
  2. Enter the DGMS Safety Directive reference and justification.
  3. The system executes `SupersedePossessionRecordUseCase.ts`:
     - Creates a new linked draft possession record with sequential version suffix (e.g., `POSS-2026-SAL-004-V2`).
     - Binds the parent record's `superseded_by` foreign key to the new record.
     - Marks the original record as `SUPERSEDED_HISTORICAL`.
     - Re-opens survey demarcation for the new setback perimeter, requiring fresh Form-IV execution while maintaining 100% legal audit lineage.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_AWARD_NOT_PUBLISHED` | CBA proposal verification failed because Module 04 compensation award has not reached `AwardPublished` state. | Navigate to **Module 04 (Payrolls)**. Obtain AFM signature, allocate award numbers, and formally publish the award sheet. |
| `ERR_PUBLIC_WINDOW_OPEN` | CBA proposal verification failed because the 21-day public notice window (Form-III) is still active. | Wait for the statutory countdown timer to expire. Public notice window must be 100% elapsed before possession dispatch is authorized. |
| `ERR_ACTIVE_GRIEVANCE_PENDING` | One or more active objections or CAPA tickets remain unresolved in Module 03. | Open **Module 03 (Claims)** > Objections. Resolve all pending objections or execute BR-13 Tribunal Transformations for contested claims. |
| `ERR_FORM_II_MISSING` | M3 Form-II (13-Point Land Use & Title Clearance Certificate) is not signed or completed. | Module 03 Title Scrutiny team must review Jamabandi records and execute digital endorsement of Form-II before dispatch. |
| `ERR_PLOT_ANNEXURE_B_DROPPED` | Attempted to include a plot schedule that is dropped or marked as Annexure B (Prior Acquired). | Open the Plot Schedule selector. Deselect dropped plots or Annexure B parcels; only virgin Annexure A / C plots with `PENDING` status can be dispatched. |
| `ERR_PILLAR_OUTSIDE_GEOFENCE` | One of the survey pillar coordinates falls outside the gazetted acquisition boundary polygon. | Re-check the DGPS coordinate entry for that pillar. Confirm Latitude/Longitude entered in decimal degrees format (e.g., `23.812456`). |
| `ERR_CLOSURE_TOLERANCE_EXCEEDED` | Survey closure ratio is worse than $1:5,000$ (e.g., $1:2,300$). | Check for a transcription error between the physical surveyor field book and the system screen. If real, re-measure boundary traverse. |
| `ERR_UNVACATED_STRUCTURES_EXIST` | Field inspection logged unvacated standing dwellings on the plot. | Physical possession cannot be signed while citizens reside on site. Complete R&R grant disbursement (Module 07) and colony shifting (Module 10) first. |
| `ERR_COLLECTOR_PROOF_REQUIRED` | Attempting to seal record as `SIGNED_LOCKED` without uploading the scanned signed stamp paper PDF. | Scan the physically signed ₹10 stamp paper and attach the PDF before clicking 'Execute Permanent Lock'. |
| `ERR_RFCTLARR_PAYMENT_PREREQUISITE` | Attempted to take possession under RFCTLARR before 100% compensation was disbursed. | Under Section 38 RFCTLARR, full compensation must be paid or deposited first. Complete payment order in Module 08. |

---

*Proceed to [Module 06: PAF Census](./M06_PAF_Census.md) to manage demographic household surveys and family rosters.*
