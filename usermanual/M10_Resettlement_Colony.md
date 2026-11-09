# Module 10: Resettlement Colony & Residential Plot Allotment

Welcome to the operational manual for **Module 10: Resettlement Colony**.

This module manages the physical planning, boundary demarcation, plot earmarking, family pairing, and statutory handover of residential plots in dedicated **Resettlement Colonies (R&R Townships)** developed by the coal company for displaced project-affected families under the **Coal India Limited (CIL) R&R Policy 2012** and the **Second Schedule of the RFCTLARR Act 2013**.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 10 enables Town Planners, Civil Engineers, Area Welfare Officers, and Project Officers to:
1. Register and configure **Resettlement Colony Master Sites** with planned civic infrastructure (internal asphalt roads, street lighting, drainage, drinking water pipelines, primary school, community hall, and health center).
2. Layout and demarcate individual residential plots conforming to statutory area norms:
   - **Rural Acquisition Zones**: Standard plot size of **$150 \dots 200 \text{ sq. meters}$** ($1,615 \dots 2,152 \text{ sq. ft.}$).
   - **Urban / Peri-Urban Acquisition Zones**: Standard plot size of **$100 \text{ sq. meters}$** ($1,076 \text{ sq. ft.}$).
3. Match and pair verified, locked **Displaced PAFs (Module 06)** with demarcated colony plots under **BR-46**.
4. Advance applications through the statutory 10-state **`RNR_ALLOTMENT`** workflow spine:
   $$\text{Draft} \to \text{PAF Verified} \to \text{Displaced Confirmed} \to \text{Plot Selected} \to \text{Sanctioned} \to \text{Possession Given} \to \text{Closed}$$
5. Generate formal statutory **Allotment Orders** with survey layout coordinates.
6. Conduct on-site physical possession handover, erect demarcation corner stones, and facilitate registered perpetual lease/deed execution with the District Revenue Authority.

### 1.2 Key Statutory & System Invariants
- **DEC-36 / BR-46 (Single Plot per Displaced PAF)**: A displaced family (`paf.paf_family`) can be allotted at most one residential colony plot across the entire lifecycle of the acquisition. The system checks `AdvanceRnrAllotmentUseCase.ts` and blocks duplicate plot pairings with error `FAMILY_ALREADY_ALLOTTED`.
- **Exclusion of Non-Displaced Affected PAFs**: Only families whose residential homestead dwellings were physically acquired and demolished are eligible for colony plot allotment. Families losing agricultural land only are barred from plot allotment (they receive financial rehabilitation under Module 07).
- **Civic Infrastructure Mandatory Verification**: A colony cannot transition to physical handover until civic basic amenities (drinking water connection, access road, power grid) are formally certified by the Area Civil Engineer.

---

## 2. Prerequisites & User Permissions

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View Colony Master & Plots | Town Planner, Welfare Officer, AGM, Public | `colony.view` | Sidebar > **Resettlement Colony** |
| Create Colony Master Site | Town Planner, Area Civil Engineer, Admin | `colony.create` | Colony Master > **+ New Colony** |
| Demarcate Residential Plots | Certified Mine Surveyor, Town Planner | `colony.plot.demarcate` | Colony Detail > **Plot Demarcation** |
| Initiate PAF Allotment Docket | Liaison Officer, Revenue Officer, Welfare Mgr | `colony.allotment.initiate` | Colony Detail > **Allotment Docket** |
| Sanction Statutory Allotment | Area General Manager, Project Officer | `colony.allotment.sanction` | Allotment Detail > **Sanction Allotment** |
| Record Physical Handover | Project Officer, Colliery Manager | `colony.possession.handover` | Allotment Detail > **Handover Possession** |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Registering a New Resettlement Colony Master Site

1. Log into COALRR as the **Town Planner** or **Area Civil Engineer**.
2. In the navigation sidebar, navigate to **Resettlement Colony** > **Colony Directory**.
3. Click the top-right button: **+ New Resettlement Colony**.

> 📸 **Screenshot Placeholder**: Resettlement Colony Master Setup Screen
> *Visual Description*: Master registration card displaying: Colony Code, Colony Name, Parent Mining Area, Revenue Village (Mouza), Total Acquired Township Area (Acres), Number of Planned Residential Plots, and Civic Amenities Checkboxes.
> *File Path*: `usermanual/screenshots/m10_create_colony_master.png`

4. Fill in the colony master parameters:
   - **Colony Code**: Unique alphanumeric identifier (e.g., `COL-SAL-DAL-01`).
   - **Colony Name**: Enter official title (e.g., *'Dalmiya Phase-1 Model Resettlement Colony'*).
   - **Administrative Area**: Select mining area (e.g., `Salanpur Area`).
   - **Location / Mouza**: Select revenue mouza where the colony is constructed.
   - **Total Township Acreage**: e.g., `25.5000 Acres`.
   - **Total Planned Residential Plots**: e.g., `120 Plots`.
   - **Zone Classification**: Select `Rural ($150 \dots 200 \text{ sqm plots}$)` or `Urban ($100 \text{ sqm plots}$)`.
5. Check the **Planned Civic Infrastructure Provisions**:
   - [x] Blacktopped Internal Roads (minimum 7-meter carriage width).
   - [x] Piped Potable Water Supply & Overhead Storage Reservoir.
   - [x] Underground Storm Water Drainage & Sanitation Network.
   - [x] Overhead Electricity Distribution Network & Street Lights.
   - [x] Earmarked Primary School & Anganwadi Center.
   - [x] Earmarked Community Center / Panchayat Hall.
   - [x] Cremation / Burial Ground Access.
6. Click **Save Colony Master**.

---

### Step 3.2: Residential Plot Demarcation & Sector Layout

Once the master colony boundary is saved, individual residential parcels must be mapped:

1. Open the Colony Master and select the **Cadastral Plot Layout** tab.
2. Click **+ Add Earmarked Plot** (or **Bulk Import Cadastral Layout**).

> 📸 **Screenshot Placeholder**: Colony Plot Cadastral Demarcation Grid
> *Visual Description*: Interactive township master plan map displaying numbered plots in green (Available), blue (Earmarked), and purple (Handed Over). Data entry card shows: Sector, Plot No, Dimensions (Length × Breadth), Total Area (sqm), and Coordinates.
> *File Path*: `usermanual/screenshots/m10_plot_demarcation_map.png`

3. **Enter Individual Plot Particulars**:
   - **Sector / Block**: e.g., `Sector A`.
   - **Plot Number**: e.g., `Plot No. A-14`.
   - **Dimensions**: Length: `15.0 meters` $\times$ Breadth: `10.0 meters`.
   - **Plot Area**: Auto-calculated: `150.00 sq. meters`.
   - **Four Boundaries**:
     - North: *10-meter Road No. 2*
     - South: *Plot No. A-21*
     - East: *Plot No. A-15*
     - West: *Plot No. A-13*
   - **Center GPS Coordinate**: e.g., `23.821405° N, 86.951230° E`.
4. Click **Save Demarcated Plot**. Status sets to `AVAILABLE`.

---

### Step 3.3: Creating the Allotment Docket for a Displaced PAF

Under the **`RNR_ALLOTMENT`** workflow (`rnr.flow.ts`), every plot allotment progresses through a structured 10-state machine:

```mermaid
flowchart LR
    DRAFT["1. Draft Docket"] --> PAF_VER["2. PAF Verified"]
    PAF_VER --> DISP_CONF["3. Displaced Confirmed"]
    DISP_CONF --> PLOT_DRAFT["4. Plot Drafted"]
    PLOT_DRAFT --> PLOT_SEL["5. Plot Selected"]
    PLOT_SEL --> ORDER_DRAFT["6. Order Drafted"]
    ORDER_DRAFT --> SANCT["7. Sanctioned (GM)"]
    SANCT --> POSS["8. Possession Given"]
    POSS --> CLOSED["9. Deed Registered & Closed"]
```

1. Navigate to **Allotment Dockets** and click **+ New Plot Allotment**.
2. Select the target **Displaced PAF** from the dropdown list.
   - *Note: Only PAF families from Module 06 in `LOCKED` status with `is_displaced = true` appear in this list.*
3. If this family has already received a plot, the system immediately rejects with: `ERR_FAMILY_ALREADY_ALLOTTED (DEC-36/BR-46)`.
4. Click **Initiate Allotment Docket**.
5. Docket enters state `Draft`.

---

### Step 3.4: Verifying Eligibility & Earmarking the Specific Plot

1. **State 1 $\to$ 2: Verify PAF Identity**:
   - The Revenue Officer inspects the family's Digital PAF Card and clicks **Verify PAF Identity**. Status advances to `PAFEligibilityVerified`.
2. **State 2 $\to$ 3: Confirm Homestead Loss**:
   - The Project Officer reviews the field inspection report confirming that the family's original house has been vacated/demolished.
   - Click **Confirm Displaced Status**. Status advances to `DisplacedStatusConfirmed`.
3. **State 3 $\to$ 5: Earmarking the Specific Colony Plot**:
   - The Town Planner selects an available plot from the interactive township map (e.g., `Sector A / Plot No. A-14`).

> 📸 **Screenshot Placeholder**: Colony Plot Selection & Pairing Modal
> *Visual Description*: Map-based modal allowing officer to click on an available green plot. Selected plot turns blue and displays: Plot Dimensions, Facing (East), Adjoining Road Width, and 'Earmark Plot for Claimant' button.
> *File Path*: `usermanual/screenshots/m10_plot_pairing_modal.png`

   - Click **Earmark Plot for Family**.
   - Plot status changes from `AVAILABLE` to `EARMARKED`.
   - Docket transitions to `PlotSelected`.

---

### Step 3.5: Sanctioning the Statutory Allotment Order

1. The Project Officer reviews the draft allotment docket:
   - Includes PAF head particulars, family roster, original acquired village house details, and newly earmarked colony plot details.
2. Click **Generate Draft Allotment Order**. Status advances to `AllotmentOrderDrafted`.
3. The **Area General Manager (AGM)** reviews the docket.
4. Click the prominent green button: **Sanction Allotment Order**.
5. Enter your administrative authorization PIN.
6. Docket status transitions to **`Sanctioned`**.
7. The system renders the certified **Statutory Resettlement Plot Allotment Certificate** in PDF format bearing the official seal of the General Manager.

---

### Step 3.6: On-Site Physical Ground Handover & Permanent Deed Registration

Once the physical colony infrastructure is ready:

1. The Project Officer, Colliery Surveyor, and the Head of Family assemble at the designated colony plot.
2. The Surveyor points out the concrete corner boundary stones demarcating the $150 \text{ sqm}$ boundaries.
3. The **Possession Handover Certificate** is signed on-site by both parties.
4. Return to COALRR, open the Allotment Docket, and click the **Physical Possession Handover** tab.

> 📸 **Screenshot Placeholder**: Resettlement Possession Handover Screen
> *Visual Description*: Handover completion card with inputs for: Actual Handover Date, Physical Corner Stone Inspection confirmation checkbox, Family Head Signature Upload box, and 'Confirm Ground Handover' button.
> *File Path*: `usermanual/screenshots/m10_possession_handover_view.png`

5. Check the confirmation box: *'I certify that physical boundary stones have been fixed on site and possession handed over peacefully to the allottee.'*
6. Upload the signed on-ground physical certificate.
7. Click **Confirm Possession Handed Over**.
8. Docket transitions to **`PossessionGiven`**.
9. **Final Title Registration**:
   - When the District Sub-Registrar executes the registered title deed or perpetual lease:
   - Enter the **Deed Registration Number** and **Registration Date**.
   - Click **Record Registered Deed & Close Docket**.
   - The docket transitions to the terminal immutable state: **`Closed`**.
   - The resettlement of this displaced family is officially complete.

---

## 4. Statutory Acquisition Mode-Wise Resettlement Colony Standards

Township planning norms and infrastructure requirements are anchored to the governing statute:

```mermaid
flowchart LR
    subgraph M1_TOWN["<b>Mode 1: CBA Act (CIL 2012 Policy)</b>"]
        M1_SIZE["Plot Size: 150 - 200 sqm (Rural) / 100 sqm (Urban)"]
        M1_CIVIC["Essential Civic Amenities (Roads, Water, Power)"]
        M1_ALT["Cash-in-Lieu Alternative: ₹1.5L - ₹3.0L"]
    end
    
    subgraph M2_TOWN["<b>Mode 2: RFCTLARR Act (Sch II & III)</b>"]
        M2_SIZE["Constructed Unit $\ge 50$ sqm plinth OR 150 sqm plot"]
        M2_INFRA["Mandatory 25 Infrastructure Amenities (Schedule III)"]
        M2_PMAY["Built to Pradhan Mantri Awas Yojana (PMAY) norms"]
    end
    
    subgraph M6_TOWN["<b>Mode 6: Direct Purchase</b>"]
        M6_COND["Private Resettlement Funded via Commercial Sale"]
        M6_OPT["Optional Subsidized Plot Allotment by Board Sanction"]
    end
```

### 4.1 Mode 1: CBA Act 1957 Township Planning
- **Plot Dimensions**: Standardized under CIL R&R Policy 2012 as $150 \dots 200 \text{ sq. meters}$ in rural zones, and $100 \text{ sq. meters}$ in urban clusters.
- **Title Nature**: Executed as a perpetual 99-year lease or freehold grant from the coal company to the family head.

### 4.2 Mode 2: RFCTLARR Act 2013 Resettlement Township
- **Statutory Mandate (Section 31 & Schedules II & III)**:
  - If rural: Requires a constructed house of minimum 50 sqm carpet area (PMAY standard) or a developed plot of not less than 150 sqm.
  - Schedule III mandates **25 Infrastructural Facilities**: All-weather approach roads, pucca internal roads, dedicated piped drinking water network, electrical sub-station and street lights, drainage network, sanitation facilities, primary school building, health sub-center, community center, playground, burial/cremation ground, grazing land, fair price shop, and public transport terminal.

### 4.3 Mode 6: Direct Purchase Township Practice
- **Standard Practice**: Commercial price covers land and relocation costs. However, if an entire village cluster is acquired via negotiated deeds, the coal company can offer subsidized resettlement plots in an existing company colony upon payment of nominal infrastructure development charges.

---

## 5. Field Edge Cases & Statutory Exception Protocols in Resettlement Colony

### Edge Case 10.1: Plot Rejection by Displaced PAF (Vastu / Cultural / Clan Clustering)
- **Symptom**: A displaced Santhal tribal family is allotted Plot #B-14. The family refuses to take possession, stating that their clan members and village priest (*Naike*) are in Sector A, and that Sector B faces an inauspicious direction.
- **Social Impact Reality**: Forcing a tribal family into an isolated sector causes severe cultural alienation and refusal to demolish old pit-mouth dwellings.
- **COALRR Protocol (Social Preference Allotment Exchange)**:
  1. Open the Allotment Docket in state `PlotSelected`.
  2. Click **Request Cultural / Clan Clustering Re-allocation**.
  3. Enter reason: `TRIBAL_CLAN_KINSHIP_ALIGNMENT`.
  4. The Town Planner selects an alternative available plot in Sector A (e.g., Plot #A-22).
  5. The original plot #B-14 is released back to `AVAILABLE`.
  6. Docket updates to the new plot without resetting the verified PAF status.

### Edge Case 10.2: Encroachment & Squatting on Demarcated Colony Plots
- **Symptom**: During on-ground plot demarcation, the surveyor finds that local outsiders from an adjoining village have built cattle sheds and boundary bamboo fences over Plots #A-05 to #A-08.
- **Operational Threat**: Handing over an encroached plot to a displaced family triggers violent land disputes.
- **COALRR Protocol**:
  1. In the Cadastral Plot Layout map, click on the affected plots and select: `ENCROACHED_CIVIL_INTERFERENCE`.
  2. The system locks these plots from all incoming family pairings.
  3. The platform generates an automated **Section 133 CrPC / Eviction Docket** for the Sub-Divisional Magistrate (SDM) and local police station.
  4. The plots remain quarantined until the Area Civil Engineer and Security Officer upload an official **Encroachment Removal & Boundary Demarcation Certificate**.

### Edge Case 10.3: Joint Family Splitting Demands for Multiple Colony Plots
- **Symptom**: A father and his two adult sons who lived in an ancestral joint house demand 3 separate residential plots in the resettlement colony, claiming each son has his own family.
- **Statutory Invariant (DEC-36 / BR-46 Single Plot Rule)**: One colony residential plot per displaced household.
- **COALRR Protocol**:
  1. The system checks the family's dwelling survey from Module 06.
  2. If the family resided in a single physical dwelling, the system enforces **One Dwelling = One Resettlement Plot**:
     - System allows only 1 primary residential plot allotment to the Head of Family.
  3. Under CIL Policy Clause 6.4, if adjacent plots are available, the Town Planner can utilize the **Contiguous Plot Preference Feature**, earmarking adjacent vacant plots for purchase by the adult sons at the company's subsidized development rate if spare plots exist.

### Edge Case 10.4: Civic Infrastructure Delay vs Pit Excavation Deadline
- **Symptom**: The opencast coal shovel must blast within 30 days, but the colony's drinking water overhead reservoir and internal roads are delayed by 3 months due to contractor default.
- **Humanitarian Mandate**: Shifting families to a colony without potable water violates statutory human rights.
- **COALRR Protocol (Interim Transit Shelter Provision)**:
  1. In the Allotment Docket, select: `INTERIM_TRANSIT_SHELTER_ACTIVATION`.
  2. The company arranges temporary transit rental quarters or pays a **Temporary Rental Allowance** of ₹ 5,000/month for up to 6 months.
  3. Old homestead is vacated and possessed for mining (Module 05).
  4. Once the Area Civil Engineer certifies 100% completion of drinking water pipelines and roads, the system generates the final Allotment Order and coordinates permanent physical shifting.

### Edge Case 10.5: Attempted Unauthorized Resale / Commercial Transfer of R&R Plots
- **Symptom**: An allottee who received a subsidized 150 sqm colony plot attempts to sell the plot to a commercial builder via an unnotarized power of attorney or non-judicial agreement.
- **Statutory Invariant**: R&R colony plots are strictly non-transferable and non-alienable for a minimum statutory lock-in period (typically 10 to 20 years).
- **COALRR Protocol**:
  1. Every Allotment Certificate and Deed generated by COALRR embeds a statutory restriction clause:
     > *"This plot is granted for personal homestead rehabilitation under CIL R&R Policy / RFCTLARR Act and is inalienable. Any sale, lease, mortgage, or transfer within 15 years without prior written sanction of the Chairman & Managing Director is null and void."*
  2. The system coordinates with the District Sub-Registrar to flag the colony survey plot numbers in the government land registry, preventing unauthorized title registration by third parties.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_FAMILY_ALREADY_ALLOTTED` | The selected PAF family has already received a colony plot in this or another proposal (DEC-36/BR-46). | Under statutory rules, maximum one plot is permitted per family. Search the Allotment Register to view the family's prior allotment. |
| `ERR_PLOT_ALREADY_EARMARKED` | The chosen colony plot has already been selected for another family. | Return to the Cadastral Plot Layout map. Choose an unassigned plot highlighted in green (`AVAILABLE`). |
| `ERR_PAF_NOT_DISPLACED` | Selected family is classified as 'Affected' only (no loss of residential house). | Families losing agricultural land only are not eligible for colony plots; they receive monetary rehabilitation under Module 07. |
| `ERR_CIVIC_AMENITIES_INCOMPLETE` | Attempting to execute physical handover before water/road infrastructure is certified. | The Area Civil Engineer must certify completion of drinking water pipelines and access roads before ground handover is permitted. |
| `ERR_TRANSFER_LOCKIN_VIOLATION` | Attempted to register title transfer for an allottee within the statutory 15-year inalienability period. | Colony plots are non-transferable under statutory covenants. Title deed transfer to third-party commercial buyers is barred. |

---

*This concludes the complete 10-module user manual for the COALRR platform. For technical assistance or bug reports, refer to [Master Manual Index](./README.md) or contact the Central ECL Land Helpdesk.*
