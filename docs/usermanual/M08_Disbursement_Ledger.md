# Module 08: Financial Disbursement & Cryptographic Form-D Ledger

Welcome to the operational manual for **Module 08: Disbursement Ledger**.

This module manages the execution of statutory financial payments, electronic bank fund transfers (SBI CMP / PFMS / DBT), transaction settlement, and immutable accounting. It enforces the **4-Way Convergence Gate**, executes the statutory **XOR Entitlement Burn (BR-02)**, and records every rupee into the **Cryptographic Form-D Ledger (BR-06)**.

---

## 1. Module Overview & Statutory Invariants

### 1.1 Purpose
Module 08 enables Area Finance Managers, Cashiers, and General Managers to:
1. Verify the **4-Way Convergence Gate** before releasing any financial compensation.
2. Group approved payroll lines from **Module 04 (Compensation)** and **Module 07 (R&R)** into structured **Disbursement Payment Orders**.
3. Generate standardized **Corporate Banking Payment CSV Files** formatted for the State Bank of India (SBI Corporate Cash Management Portal — CMP) and Public Financial Management System (PFMS).
4. Ingest electronic Bank Return Scrolls and update **Unique Transaction Reference (UTR)** numbers.
5. Strictly execute **BR-02 (Money OR Job XOR Entitlement Burn)**: If a claimant accepts monetary compensation in lieu of employment (`monetary_in_lieu = true`), the system permanently burns employment eligibility for that land share.
6. Record every financial debit into the append-only **Form-D Cryptographic Ledger (BR-06)** with tamper-evident SHA-256 blockchain-style hash chaining.
7. Perform daily **Bank Scroll Reconciliations** to account for failed transfers, bounced accounts, or unclaimed deposits.

### 1.2 Key Statutory & System Invariants
- **BR-04 (Possession-Before-Payment Sequence)**: Compensation for CBA and RFCTLARR statutory acquisitions can only be disbursed if physical possession is verified as `SIGNED_LOCKED` in `possession.record` (Module 05). *(Direct Purchase Mode 6 requires registered sale deed confirmation).*
- **BR-05 (Per-Payee Convergence Isolation)**: Convergence is evaluated strictly per-payee. An unencumbered landowner's payment cannot be blocked by an unrelated family's objection or incomplete survey on another plot.
- **BR-02 (XOR Entitlement Burn)**: Accepting monetary compensation in lieu of employment irreversibly exhausts nomination rights ($Money \oplus Job$). The system updates `claims.share_register.status = 'EXHAUSTED_MONETARY'` and registers a burn entry in `disbursement.entitlement_ledger`.
- **BR-06 (Append-Only Immutable Ledger)**: `disbursement.form_d_ledger` has `UPDATE` and `DELETE` database privileges permanently revoked. Every row computes `row_hash = SHA256(prev_hash + row_data)`. Corrections require an append-only reversal entry (`REV:`).
- **BR-12 (Four-Eyes Dual Control)**: Orders require explicit Area Finance Manager approval (`status = 'FINANCE_APPROVED'`) before execution.

---

## 2. Prerequisites & User Permissions

| Operational Step | Authorized Roles | Required Permission | Menu Navigation Path |
|:---|:---|:---|:---|
| View Payment Orders & Ledger | AFM, Cashier, Revenue Officer, GM Finance | `disbursement.view` | Sidebar > **Disbursement** (`/disbursement`) |
| Create Payment Order Batch | Area Finance Officer, Cashier | `disbursement.order.create` | Sidebar > **Disbursement** > **+ New Order** |
| Run 4-Way Convergence Gate | Area Finance Manager, System | `disbursement.gate.check` | Order Detail > **Convergence Verification** |
| Finance Approval (4-Eyes Check) | Area Finance Manager (AFM) | `disbursement.finance.approve` | Order Detail > **Finance Approval** |
| Export Bank Transfer CSV | Cashier, Area Finance Manager | `disbursement.export.bank_file` | Order Detail > **Bank Transmission** |
| Ingest Bank Return & Settle UTR | Cashier, Area Finance Officer | `disbursement.settle.utr` | Order Detail > **Upload Bank Scroll** |
| Inspect Form-D Ledger Hashes | Auditor, GM Finance, Director | `ledger.inspect` | Sidebar > **Payment Ledger** (`/payment-ledger`) |

---

## 3. Step-by-Step Operational Instructions

### Step 3.1: Navigating to the Disbursement Dashboard

1. Log into COALRR with your **Area Finance Manager (AFM)** or **Cashier** credentials.
2. In the left navigation menu, click **Disbursement** (`/disbursement`).
3. The **Payment Order Management Console** appears:

> 📸 **Screenshot Placeholder**: Disbursement Management Dashboard Screen
> *Visual Description*: Financial dashboard displaying: Total Disbursed YTD (₹ Cr), Pending Disbursement Queue, Failed / Bounced Transfers count, and data table listing active Disbursement Orders with status badges.
> *File Path*: `usermanual/screenshots/m08_disbursement_dashboard.png`

---

### Step 3.2: Creating a Disbursement Payment Order

1. Click the top-right button: **+ Create Payment Order**.
2. The **Payment Order Initialization Dialog** opens:

> 📸 **Screenshot Placeholder**: Create Payment Order Dialog
> *Visual Description*: Modal dialog with inputs for: Sponsoring Bank Account (ECL SBI Main Disbursing Account), Module Source (Module 04 Compensation / Module 07 R&R), Selection Filter, and 'Create Order Batch' button.
> *File Path*: `usermanual/screenshots/m08_create_order_modal.png`

3. Select the Disbursing Entity parameters:
   - **Corporate Disbursing Account**: Select your designated Area Bank Account (e.g., *SBI Asansol Branch — ECL Salanpur Area Land Acq A/c No. 38472910482*).
   - **Payroll Source**: Select `Module 04: Compensation Payroll` or `Module 07: R&R Asset Payroll`.
   - **Payroll Batch**: Select the approved batch (e.g., `Alkusha Mouza — Phase 1 Compensation Batch`).
4. Select Payee Selection Mode:
   - `Select All Approved Payees` (Full Batch).
   - `Select Specific Unencumbered Payees` (Selective Batch).
5. Click **Create Payment Order**.
6. The system groups the lines into a new order (e.g., `ORD-2026-SAL-0041`) with status `DRAFT`.

---

### Step 3.3: Running the 4-Way Convergence Gate

Before an order can be submitted for finance approval, every single payee line must satisfy the **4-Way Convergence Gate**:

1. Open the created order and navigate to the **Convergence Verification** tab.
2. Click the prominent blue button: **Execute 4-Way Convergence Check**.

```mermaid
flowchart TD
    PO["<b>Payment Order Payee Line</b>"] --> G1{"<b>Gate 1: Award Status</b><br>Is Module 04/07 Batch<br>Approved & Published?"}
    G1 -- Yes --> G2{"<b>Gate 2: Physical Possession</b><br>Is Module 05 Possession<br>SIGNED_LOCKED on Plot?"}
    G2 -- Yes --> G3{"<b>Gate 3: Identity & Bank</b><br>Is Bank Account Verified<br>& IFSC Active?"}
    G3 -- Yes --> G4{"<b>Gate 4: Entitlement Integrity</b><br>Zero Prior Duplicate<br>Disbursement on Line?"}
    
    G4 -- All 4 Pass --> PASS["🟢 <b>CONVERGENCE PASSED</b><br>Payee Cleared for DBT Transfer"]
    G1 -- Fail --> BLOCK["🔴 <b>BLOCKED</b><br>Hold Payment Line"]
    G2 -- Fail --> BLOCK
    G3 -- Fail --> BLOCK
    G4 -- Fail --> BLOCK
```

> 📸 **Screenshot Placeholder**: 4-Way Convergence Gate Results Grid
> *Visual Description*: Matrix table showing each payee line with 4 check columns: 1. Award Verified (✓), 2. Possession Locked (✓), 3. Bank Verified (✓), 4. Duplicate Check (✓). Passed lines show green badges; failed lines show specific red failure reasons.
> *File Path*: `usermanual/screenshots/m08_convergence_gate_view.png`

3. **Per-Payee Isolation (BR-05)**:
   - If 48 out of 50 payees pass all 4 gates, the 48 passing payees are marked `CONVERGENCE_VERIFIED`.
   - The 2 failing payees (e.g., uncompleted possession on plot #42) are placed on `ISOLATED_HOLD`. They do **not** block payment for the remaining 48 land losers.
4. Click **Confirm Convergence & Lock Eligible Lines**.
5. Order transitions to `CONVERGENCE_VERIFIED`.

---

### Step 3.4: Four-Eyes Finance Approval (BR-12)

1. The **Area Finance Manager (AFM)** logs into the system.
2. Open the order in status `CONVERGENCE_VERIFIED`.
3. Review the financial summary card:
   - Total Payees Cleared: `48 Payees`
   - Total Gross Payment: `₹ 4,82,50,000.00`
   - Total TDS Deductions: `₹ 4,82,500.00`
   - Net Transferable Outlay: `₹ 4,77,67,500.00`
4. Click **Execute Finance Approval (Four-Eyes Gate)**.
5. Enter your AFM digital authorization PIN.
6. Order status transitions to **`FINANCE_APPROVED`**.

---

### Step 3.5: Exporting the Bank Payment File (SBI CMP / PFMS)

1. Navigate to the **Bank Transmission** tab.
2. Select your banking interface standard:
   - `SBI Corporate Cash Management (CMP) — CSV format`
   - `PFMS Public Financial Management System — XML/CSV format`
   - `Direct RBI RTGS/NEFT Batch`

> 📸 **Screenshot Placeholder**: Bank Transmission CSV Export Screen
> *Visual Description*: Card showing corporate account balance preview, batch summary, cryptographic SHA-256 checksum of the export file, and 'Download Certified Payment CSV' button.
> *File Path*: `usermanual/screenshots/m08_bank_export_card.png`

3. Click **Generate & Encrypt Bank Payment File**.
4. The system validates the CSV formatting, calculates an MD5/SHA-256 transmission hash, and generates the encrypted payment batch file (e.g., `ECL_SAL_CMP_20260315_0041.csv`).
5. Click **Download Certified Payment CSV**.
6. The Cashier uploads this file into the official SBI CMP Banking Portal using the bank token key.
7. Order status transitions to `PAYMENT_DISPATCHED`.

---

### Step 3.6: Ingesting Bank Return Scrolls & Settling UTRs

Within 24 to 48 hours, the corporate bank provides an electronic return scroll detailing successful transaction UTR numbers and any rejected accounts:

1. Return to the Order in COALRR and click the **Upload Bank Scroll** tab.
2. Drag and drop the bank return file (CSV/Excel) received from SBI CMP.
3. Click **Parse Bank Return Scroll**.

> 📸 **Screenshot Placeholder**: Bank Return Scroll Settlement Screen
> *Visual Description*: Reconciliation interface comparing bank return lines with system order lines. Displays matched UTR numbers, settlement timestamps, and highlights any rejected lines with bank reason codes (e.g., 'Account Frozen / Name Mismatch').
> *File Path*: `usermanual/screenshots/m08_bank_scroll_reconciliation.png`

4. Click **Execute Automatic Settlement & UTR Ingestion**:
   - For successful transactions:
     - The UTR number (e.g., `SBIN42609817264`) is stamped into `disbursement.order_line.utr_number`.
     - Line status transitions to `PAID_CONFIRMED`.
   - For rejected transactions:
     - Marked `FAILED_BOUNCED` with bank failure code.
     - Automatically placed in the Re-issue Queue for account rectification.

---

### Step 3.7: Executing BR-02 (XOR Entitlement Burn)

During the settlement execution, the platform automatically enforces the statutory **XOR Entitlement Burn**:

$$\text{Choice} = \text{Money } (\oplus) \text{ Job}$$

1. If a payee line has `monetary_in_lieu = true` (claimant opted for financial compensation instead of employment nomination):
2. The database transaction immediately:
   - Updates `claims.share_register` for that land share to **`EXHAUSTED_MONETARY`**.
   - Inserts a permanent burn debit into `disbursement.entitlement_ledger` with `delta_type = 'AREA_EXHAUSTED_MONETARY'`.
3. If this claimant later attempts to apply for colliery employment under Module 09 using this land share, the system will reject the application immediately with: `ERR_ENTITLEMENT_ALREADY_EXHAUSTED`.

---

### Step 3.8: The Form-D Cryptographic Ledger (BR-06)

Every single settled rupee is committed to the append-only **Form-D Ledger**:

$$\text{row\_hash}_N = \text{SHA256}(\text{prev\_hash}_{N-1} + \text{order\_id} + \text{payee\_id} + \text{amount} + \text{utr} + \text{timestamp})$$

1. Navigate to **Payment Ledger** (`/payment-ledger`) in the sidebar.
2. The **Form-D Statutory Financial Ledger** appears:

> 📸 **Screenshot Placeholder**: Cryptographic Form-D Ledger Inspection Console
> *Visual Description*: High-integrity financial ledger table showing columns: Ledger Entry ID, Order ID, Beneficiary Name, Bank Account (Masked), UTR Number, Debit Amount (₹), Previous Hash, and Current Row Hash with green chain-link verification icons.
> *File Path*: `usermanual/screenshots/m08_form_d_ledger_view.png`

3. Click **Verify Cryptographic Chain Integrity**.
4. The system recalculates the SHA-256 hash sequence from entry #1 to the latest record:
   - Green banner displays: `Chain Integrity 100% Intact. Zero Tampering Detected.`
   - Notice that there is no 'Edit' or 'Delete' button anywhere on this screen; `UPDATE` and `DELETE` SQL commands are permanently revoked at the database level.
   - If an accidental overpayment occurs, the AFM must click **Post Append-Only Reversal Entry** to create an offsetting negative transaction prefixed with `REV:`.

---

## 4. Statutory Acquisition Mode-Wise Disbursement Protocols

Financial disbursement mechanics differ across statutory modes:

```mermaid
flowchart TD
    DISB["<b>Financial Disbursement Pipeline</b>"] --> MODE{"<b>Governing Acquisition Regime</b>"}
    
    MODE -->|Mode 1: CBA Act 1957| CBA_DISB["<b>CBA Act Disbursement</b><br>• Released post-Section 11 Form-IV possession<br>• Strict BR-04 possession pre-condition enforced<br>• Subject to Section 194LA TDS check<br>• Disbursed directly from CIL subsidiary bank account"]
    
    MODE -->|Mode 2: RFCTLARR Act 2013| RFCTLARR_DISB["<b>RFCTLARR Act Disbursement</b><br>• <b>Section 38 Prerequisite</b>: Must disburse/deposit<br>  PRIOR to taking physical land possession<br>• Advance Escrow / Collector Treasury Deposit<br>• 100% Tax-Exempt under Section 96 RFCTLARR"]
    
    MODE -->|Mode 6: Direct Purchase| DP_DISB["<b>Direct Purchase Settlement</b><br>• Released at/before Sub-Registrar Deed Registration<br>• Form-IV possession gate bypassed (`deed_reg_no`)<br>• Bank RTGS / Demand Draft handed over at registry"]
```

### 4.1 Mode 1: CBA Act 1957 Disbursement Specifics
- **Sequence**: Land is possessed first under Section 11 (Form-IV `SIGNED_LOCKED`), then compensation is released directly via DBT to the land loser's bank account.
- **Pre-Condition**: The **BR-04 Possession-Before-Payment** check is strictly mandatory.

### 4.2 Mode 2: RFCTLARR Act 2013 Disbursement Specifics
- **Sequence**: Under Section 38(1), payment must precede possession.
- **Treasury Deposit Option**: The Area Finance Manager can execute an **Advance Collector Treasury Transfer**, depositing the full award into the District Land Acquisition Officer's official bank account. The system registers this as `ESCROW_DEPOSITED`, satisfying the Section 38 mandate and allowing possession to occur.

### 4.3 Mode 6: Direct Purchase Settlement Specifics
- **Simultaneous Exchange**: Funds are released simultaneously with the execution of the Sale Deed before the Sub-Registrar.
- **Verification**: Once the Area Land Officer enters the official `deed_reg_no`, the system marks the payment order as `DEED_VERIFIED_SETTLED`, recording the entry in Form-D.

---

## 5. Field Edge Cases & Statutory Exception Protocols in Financial Disbursement

### Edge Case 8.1: Bank Bounced DBT Transfers (Dormant Account / Merged Bank IFSC)
- **Symptom**: During bank file processing, 3 transactions bounce because the landowner provided an old Allahabad Bank or Syndicate Bank IFSC code, or the account became dormant.
- **System Integrity Threat**: Re-initiating the entire 50-person order would double-pay 47 people or corrupt the transaction batch.
- **COALRR Protocol (Isolated Rectification Queue)**:
  1. The automated bank scroll parser flags the 3 failed rows with status `FAILED_BOUNCED` and captures the bank error code: `RC04: ACCOUNT_DORMANT / INVALID_IFSC`.
  2. The system isolates the 3 lines into the **Disbursement Rectification Queue**.
  3. The remaining 47 successful lines transition to `PAID_CONFIRMED`.
  4. The Cashier requests updated bank passbook proof from the citizen, edits the IFSC/Account in the isolated modal, and clicks **Re-dispatch Bounced Payment**.
  5. A micro-payment batch is generated without duplicating any successful transfers.

### Edge Case 8.2: Third-Party Garnishee Court Orders & Debt Attachments
- **Symptom**: Hours before bank transmission, a District Judge serves a Garnishee Order under Order XXI Rule 46 CPC directing ECL to freeze and deposit ₹ 12,00,000 of Landowner X's compensation into court for an unpaid bank loan.
- **Statutory Mandate**: Disbursing to the landowner after receiving a court garnishee order constitutes contempt of court.
- **COALRR Protocol**:
  1. Open the Payment Order before Finance Approval.
  2. Click on the affected payee row and select **Apply Judicial Garnishee Attachment**.
  3. Enter Court Case Reference, Judge Designation, and Attachment Amount (e.g., `₹ 12,00,000`).
  4. The system splits the payee line:
     - Sub-Line A: `₹ 12,00,000` routed to the District Court Registrar Account (`TRIBUNAL`).
     - Sub-Line B: Remaining surplus balance (if any) paid to the landowner.
  5. The garnishee docket is logged with cryptographic timestamping.

### Edge Case 8.3: Accidental Overpayment & Append-Only Ledger Reversal (`REV:`)
- **Symptom**: Due to a clerical error in tree counts, Payee Y was disbursed ₹ 3,50,000 instead of ₹ 3,00,000. An excess of ₹ 50,000 was settled via UTR.
- **Database Invariant**: `UPDATE` and `DELETE` commands are strictly revoked on `disbursement.form_d_ledger` under BR-06.
- **COALRR Protocol (Cryptographic Append-Only Reversal DEC-17)**:
  1. Navigate to **Payment Ledger** > **Post Reversal Entry**.
  2. Select the original transaction entry ID.
  3. Enter Reversal Amount: `- ₹ 50,000.00`.
  4. Enter Reversal Reason and Audit Committee Reference.
  5. The system generates an append-only transaction with idempotency key prefixed as `REV:<original_key>`.
  6. The system recalculates the cumulative ledger balance and issues an official recovery demand notice to the payee for the excess ₹ 50,000.

### Edge Case 8.4: Partial Convergence in Multi-Plot Order (BR-05 Per-Payee Isolation)
- **Symptom**: A compensation batch contains 30 landowners. One landowner's plot (Plot #9) has an active boundary dispute with an adjacent colliery, failing Gate 2 (Possession not locked).
- **Statutory Danger**: Historically, manual files stalled the entire village's payment, causing massive unrest.
- **COALRR Protocol (BR-05 Isolation)**:
  1. During the 4-Way Convergence Check, the system detects Plot #9 is unpossessed.
  2. The system automatically decouples that specific payee and marks their line as `ISOLATED_HOLD (PENDING_POSSESSION)`.
  3. The other 29 unencumbered landowners pass convergence and proceed to immediate payment.
  4. Once Plot #9's possession is resolved in Module 05, the held line automatically unlocks for execution in a subsequent micro-order.

### Edge Case 8.5: SBI CMP Batch File Transmission Checksum Mismatch
- **Symptom**: When uploading the encrypted CSV to the State Bank of India CMP portal, the bank rejects the batch with error: `CHECKSUM_MISMATCH / INVALID_HEADER_FORMAT`.
- **Root Cause**: Windows CRLF line-ending corruption or manual editing in Microsoft Excel.
- **COALRR Protocol**:
  1. The system's **Bank Transmission Engine** generates certified CSVs using strictly Unix LF line endings and UTF-8 encoding without BOM.
  2. It generates an accompanying `.sha256` checksum text file.
  3. Field officers are strictly instructed **never** to open the exported CSV in Excel prior to upload.
  4. In case of browser download corruption, click **Re-generate Bank Transmission File** to download a fresh binary stream.

---

## 6. Common Errors & Troubleshooting

| Error Code / Message | Root Cause | Practical Resolution Step |
|:---|:---|:---|
| `ERR_POSSESSION_NOT_LOCKED` | Attempted to disburse compensation for a plot where physical possession is not `SIGNED_LOCKED` (BR-04). | Open **Module 05 (Physical Possession)**. Complete field inspection, Form-IV execution, and Collector sign-off before releasing payment. |
| `ERR_ORDER_NOT_FINANCE_APPROVED` | Cashier attempted to export bank payment CSV while order status was still `DRAFT` or `CONVERGENCE_VERIFIED` (BR-12). | The Area Finance Manager must log in and click 'Execute Finance Approval' before export is permitted. |
| `ERR_BANK_RETURN_PARSE_FAILED` | Bank return CSV file has invalid column headers or corrupted encoding. | Ensure the file is downloaded directly from the SBI CMP / PFMS portal in standard CSV format without modifying headers. |
| `ERR_XOR_ALREADY_BURNED` | Claim had previously been marked as burned or used for employment nomination. | Inspect the Central Entitlement Ledger history. Duplicate payments or employment claims for the same share are barred by law. |
| `ERR_GARNISHEE_ATTACHMENT_EXCEEDS_AWARD` | Entered court attachment amount exceeds total gross award. | Cap the court deposit at 100% of the available award. Issue a partial satisfaction report to the court. |

---

*Proceed to [Module 09: Employment Management](./M09_Employment_Management.md) to manage land loser nominee recruitment.*
