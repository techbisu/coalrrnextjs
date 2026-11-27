STANDARD  OPERATING  PROCEDURE 

# **M8 Payment Release & Finance Handoff** 

Excel-Based Disbursement Workflow Release Excel generation, finance-department handoff, and return ingestion 

Module:  M8  |  Disbursement & Permanent Ledger Document Type:  Standard Operating Procedure (SOP) SOP Version:  1.0  (scope-corrected) Issue Date:  26 November 2026 Supersedes:  RTGS-pipeline description in prior M8 Operations Manual (where applicable) Audience:  ECL Accounts Officers, Finance Department, Area Finance Managers Classification:  Internal Use Only 

Eastern Coalfields Limited  (ECL)                                                            Coal Land Acquisition & R&R Programme 

## **Table of Contents** 

|**1.  Scope & Purpose**<br>**..................................................................................................................**<br>**1**|
|---|
|1.1  Audience and Applicability<br>...........................................................................................<br>1|
|1.2  Document Conventions<br>.................................................................................................<br>2|
|**2.  The Payment Release Workflow**<br>**........................................................................................**<br>**3**|
|2.1  Workflow at a Glance<br>....................................................................................................<br>3|
|2.2  Step 1—Order Assembly and Convergence<br>................................................................<br>4|
|2.3  Step 2—Finance Concurrence<br>.....................................................................................<br>4|
|2.4  Step 3—Generate the Payment Release Excel<br>............................................................<br>5|
|2.5  Step 4—Finance Department Executes and Returns<br>...................................................<br>5|
|2.6  Step 5—Ingest the Payment Return Excel<br>..................................................................<br>6|
|**3.  SOP Review— Formatted Payment Release Document per Payee**<br>**...............................**<br>**7**|
|3.1  The Question<br>.................................................................................................................<br>7|
|3.2  Recommendation<br>...........................................................................................................<br>7|
|3.3  Rationale<br>........................................................................................................................<br>8|
|3.4  What the Sanction Order Contains<br>................................................................................<br>8|
|3.5  Generation and Distribution<br>..........................................................................................<br>9|
|3.6  Implementation Footprint<br>............................................................................................<br>10|
|**4.  UI/UX— Release Generation and Return Ingestion**<br>**.....................................................**<br>**11**|
|4.1  The Orders Tab—Release Generation Entry Point<br>...................................................<br>11|
|4.2  The Generate Payment Release Dialog<br>.......................................................................<br>11|
|Section A—Release Header (read-only)<br>....................................................................<br>11|
|Section B—Payee and Bank Detail Preview<br>..............................................................<br>12|
|Section C—Line Breakdown and Total<br>.....................................................................<br>12|
|Section D—Generation Actions<br>.................................................................................<br>12|
|4.3  The Payment Release & Return Tab (Ingest)<br>..............................................................<br>12|
|**5.  Payment Release Excel— Format Specification**<br>**............................................................**<br>**14**|
|5.1  File Structure<br>...............................................................................................................<br>14|



I 

|5.2  Data Table Columns (Release Format)<br>.......................................................................<br>14|
|---|
|5.3  Data Table Columns (Return Format)<br>.........................................................................<br>15|
|5.4  Checksum and Tamper Protection<br>..............................................................................<br>16|
|5.5  Validation Rules at Ingestion<br>......................................................................................<br>16|
|**6.  Edge Cases**<br>**..........................................................................................................................**<br>**17**|
|6.1  Return File Lost in Transit<br>..........................................................................................<br>17|
|6.2  Partial Payment—Some Lines Paid, Some Pending<br>.................................................<br>17|
|6.3  Failed Payment—Bank Details Wrong<br>.....................................................................<br>17|
|6.4  Amount Mismatch Between Release and Return<br>........................................................<br>18|
|6.5  Single UTR Entry (No Return File)<br>............................................................................<br>18|
|6.6  Government / Tribunal Payees—Different Return Handling<br>....................................<br>18|
|6.7  Return File Covers Multiple Orders (Batch Return)<br>...................................................<br>19|
|**7.  Responsibilities and Service Levels**<br>**..................................................................................**<br>**20**|
|7.1  Daily Operational Cadence<br>.........................................................................................<br>20|
|7.2  Weekly Audit Cadence<br>................................................................................................<br>20|
|**Appendix A.  Payment Release Sanction Order— Template**<br>**............................................**<br>**22**|
|A.1  Document Layout<br>.......................................................................................................<br>22|
|A.2  Field Mapping (Order Data → Sanction Order)<br>.........................................................<br>23|
|**Appendix B.  Excel Column Reference (Quick Card)**<br>**........................................................**<br>**24**|
|B.1  Status Values Reference<br>.............................................................................................<br>25|
|Right-click here and choose “Update Field” to generate the table of contents.|



_To populate page numbers: open in Microsoft Word or WPS, right-click the TOC above, and select “Update Field” → “Update entire table”._ 

II 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **1.  Scope & Purpose** 

This Standard Operating Procedure corrects and narrows the description of the M8 disbursement module to reflect what the application actually does today. An earlier operations manual described M8 as a digital RTGS pipeline with host-to-host bank execution. That description does not match the deployed business process. This SOP supersedes the RTGS-pipeline description wherever the two conflict, and is the authoritative reference for the payment release and finance-handoff functionality that the ECL teams operate daily. 

The M8 disbursement module is a payment-release and reconciliation engine, not a digital payment pipeline. The application does not execute any real bank transaction, does not hold funds, and does not connect to any banking network. Its job ends at generating a payment release file containing the final sanctioned amount and the payee's bank details, and at ingesting the finance department's returned file once the real payment has been executed manually. The actual money movement is performed by the ECL Finance Department through its existing banking channels (RTGS, NEFT, cheque, or demand draft) outside the application. This SOP documents only that generation-and-ingestion loop, plus the review of whether an additional formatted payment release document should be produced for each payee. 

###### **Scope of this SOP — what M8 does and does not do** 

M8 DOES: (a) assemble per-payee payment orders from approved payroll lines, (b) run the fourpillar convergence guard, (c) grant finance concurrence, (d) generate a Payment Release Excel with payee name, masked PAN, decrypted account number, IFSC, and the final sanctioned amount, (e) ingest the finance-returned Excel carrying the payment reference number and status, and (f) write the Form-D permanent ledger entry and update the citizen-facing status. M8 DOES NOT: connect to any bank, hold or move money, generate RTGS/NEFT instructions to a banking network, or reconcile against a bank statement directly. The Finance Department performs the real payment; M8 only records the outcome. 

#### **1.1  Audience and Applicability** 

This SOP applies to three roles. The Accounts Officer (ECL area office) creates the payment orders and generates the release Excel. The Finance Department (the ECL finance and accounts team that holds the banking relationship) receives the release Excel, executes the real payment through the bank, and returns the Excel with the payment reference number and status filled in. The Area Finance Manager grants finance concurrence before the release Excel is generated and reviews any exceptions in the returned file. The Director (Finance) or delegated competent authority sanctions the release. IT support maintains the 

I 

M8 Payment Release SOP  —  Excel Handoff Workflow 

application and the Excel parser. Every payment processed under the coal land acquisition and R&R programme, regardless of acquisition mode, follows this SOP. 

#### **1.2  Document Conventions** 

The release file generated by the application is referred to throughout this SOP as the Payment Release Excel. The file returned by the Finance Department, carrying the payment reference number and status for each payee, is referred to as the Payment Return Excel. The unique bank reference number (RTGS UTR, NEFT UTR, cheque number, or demand draft number) that the Finance Department fills in is referred to as the payment reference number or payment_ref_no. The status column in the return file carries one of three values: SUCCESS, FAILED, or PENDING. All example data in this SOP (payee names, PANs, account numbers, amounts, reference numbers) is illustrative and does not refer to real persons or live transactions. 

II 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **2.  The Payment Release Workflow** 

The complete workflow has five steps. Steps 1 through 3 occur inside the M8 application and are performed by the Accounts Officer and Area Finance Manager. Step 4 occurs entirely outside the application and is performed by the Finance Department. Step 5 returns to the application, where the Accounts Officer ingests the return file and the system records the outcome. The handoff boundary between the application and the Finance Department is the Payment Release Excel leaving the system and the Payment Return Excel entering it. 

#### **2.1  Workflow at a Glance** 

|**Ste**<br>**p**|**Where**|**Who**|**Action**|**Output**|
|---|---|---|---|---|
|1|In app|Accounts<br>Officer|Assemble per-payee payment order from<br>approved M4/M7 lines; convergence guard<br>passes|Order in<br>CONVERGENCE<br>_VERIFIED|
|2|In app|Area Finance<br>Manager|Grant finance concurrence (sanction<br>reference recorded)|Order in<br>FINANCE_APPR<br>OVED|
|3|In app|Accounts<br>Officer|Generate the Payment Release Excel (payee<br>details + final amount + checksum)|Payment Release<br>Excel (.xlsx) +<br>order in<br>RELEASED_PEN<br>DING|
|4|Outside<br>app|Finance<br>Department|Execute real payment<br>(RTGS/NEFT/cheque/DD) at the bank; fill<br>payment_ref_no + status per payee|Payment Return<br>Excel (.xlsx) with<br>ref + status|
|5|In app|Accounts<br>Officer|Ingest the Payment Return Excel; system<br>writes Form-D ledger + updates citizen<br>status|Order in<br>SETTLED<br>(SUCCESS) or<br>FAILED_EXECU<br>TION (FAILED)|



The boundary that matters operationally is the handoff at Step 3 to Step 4 and the return at Step 4 to Step 5. The application loses sight of the payment while it is in the Finance Department's hands; the only signal that returns is the Payment Return Excel. If the return file is lost, delayed, or partially filled, the application cannot determine the payment outcome and the affected orders remain in RELEASED_PENDING until the return is ingested or the orders are reversed. 

III 

M8 Payment Release SOP  —  Excel Handoff Workflow 

#### **2.2  Step 1 — Order Assembly and Convergence** 

The Accounts Officer opens the Disbursement workspace, selects the acquisition proposal, and on the Orders tab clicks New Order. The Create Order dialog captures the order type (LAND, RNR, COMBINED, TRIBUNAL, ANNUITY), the payee type (INDIVIDUAL, GOVERNMENT, TRIBUNAL, LEGAL_HEIR), the citizen UUID or department owner ID, and the total amount. On submit, the system allocates an order number atomically (format DISB/<projCd>/<seq>, for example DISB/PRJ0001/0001) and attaches the approved payroll lines from the Land track (M4) and the R&R track (M7) that belong to this payee. The order is now in DRAFT status. 

The Accounts Officer then clicks Check Convergence on the order row. The convergence guard runs the four-pillar check independently on each attached line: Pillar 1 (land payroll AwardPublished), Pillar 2 (claim PaymentEligible), Pillar 3 (possession SIGNED_LOCKED for land lines, bypassed for Direct Purchase when a deed_reg_no is present), and Pillar 4 (R&R census LOCKED for R&R lines). If every line passes, the order transitions to CONVERGENCE_VERIFIED. If any line fails, the dialog shows the specific failure (for example CONV-POSSESSION-MISSING: line 3) and the order stays in DRAFT. The underlying gap must be resolved in the source module (M4, M5, M7, or M3) before re-checking convergence. This step is identical to the prior workflow and is not affected by the scope correction. 

#### **2.3  Step 2 — Finance Concurrence** 

The Area Finance Manager clicks Approve (Finance Concurrence) on the order row. The Finance Concurrence Gate dialog opens with a statutory verification alert reminding the approver that granting concurrence certifies the award computation, statutory solatium, interest, and TDS deductions against the gazetted award schedule. The dialog shows the certified amount and order type, and a Concurrence Remarks / Sanction Reference field that the Finance Manager must fill with a specific sanction reference (for example Sanctioned per AFC minutes 24-Nov-2026 item 7). On confirm, the order transitions to FINANCE_APPROVED with approved_by, approved_ts, and the sanction reference recorded. This is the last in-application gate before the Payment Release Excel is generated. 

###### **Finance concurrence is the sanction point** 

Step 2 is where the competent authority sanctions the payment. The sanction reference recorded here is the statutory authorization for the release. It must be a real reference (sanction order number, finance committee minute, or board resolution), not a placeholder. The Payment Release Excel generated in Step 3 carries this sanction reference in its header so the Finance Department can trace every release back to its sanction. 

IV 

M8 Payment Release SOP  —  Excel Handoff Workflow 

#### **2.4  Step 3 — Generate the Payment Release Excel** 

Once the order is in FINANCE_APPROVED, the Accounts Officer clicks Generate Release Excel on the order row (visible at FINANCE_APPROVED status for the Accounts Officer and Admin roles). The system opens the Generate Payment Release dialog, which shows a preview of the release contents: the order number, the payee name (masked on screen, full in the file), the masked PAN, the decrypted account number and IFSC (displayed once for verification, then sealed in the file), the line breakdown (land amount, R&R amount), the total sanctioned amount in figures and in words, the sanction reference from Step 2, and the SHA-256 batch checksum. On confirm, the system generates the Payment Release Excel file (.xlsx) and transitions the order to RELEASED_PENDING — a status that means the release has been generated and is now awaiting the Finance Department's return. 

The generated Excel file is downloaded to the Accounts Officer's workstation. Its filename follows the convention Release_<orderNo>_<YYYYMMDD>.xlsx (for example Release_DISB-PRJ0001-0001_20261126.xlsx). The file contains a header block with the order metadata, a main data table with one row per payroll line, and a checksum row at the bottom. The exact column specification is given in Section 6. The Accounts Officer emails or hand-carries the file to the Finance Department; the application does not transmit the file anywhere. The handoff is logged in the application as a RELEASE_GENERATED audit event with the file checksum, so the audit trail records that a release for this order left the system on this date with this checksum. 

###### **The order is now RELEASED_PENDING, not RELEASED** 

Under the Excel-handoff workflow, the order sits in RELEASED_PENDING from the moment the release Excel is generated until the return Excel is ingested. This is deliberately distinct from RELEASED (which implied the RTGS had been sealed) in the prior pipeline description. The RELEASED_PENDING status tells the Finance Department and the audit trail that the ball is in Finance's court. Do not treat RELEASED_PENDING as a completed payment; the citizen-facing portal shows it as Payment Released — funds being processed. 

#### **2.5  Step 4 — Finance Department Executes and Returns** 

The Finance Department receives the Payment Release Excel. A finance officer verifies the payee name, account number, IFSC, and amount against the sanction reference, then executes the real payment through the ECL banking channel. The payment instrument depends on amount and policy: RTGS or NEFT for amounts at or above the RTGS threshold, cheque or demand draft for smaller amounts or where electronic transfer is not 

V 

M8 Payment Release SOP  —  Excel Handoff Workflow 

feasible. For each payee in the release file, the finance officer records the payment reference number (the UTR for RTGS/NEFT, the cheque number for a cheque, the DD number for a demand draft) and the payment status (SUCCESS if the bank confirmed credit, FAILED if the transaction was returned or bounced, PENDING if the payment was initiated but confirmation is awaited). 

The finance officer fills these two columns into a copy of the same Excel file (the Payment Return Excel) and returns it to the Accounts Officer by email or hand-carrier, typically within one banking day for electronic payments and within two banking days for instrument-based payments. The Finance Department does not modify any column other than the payment reference number and the status; if a payee's bank details were wrong and the payment could not be executed, the status is marked FAILED and a remark is added in the remarks column explaining the failure reason. The returned file carries the same filename prefix with _RETURN appended (for example Release_DISB-PRJ00010001_20261126_RETURN.xlsx). 

#### **2.6  Step 5 — Ingest the Payment Return Excel** 

The Accounts Officer returns to the Disbursement workspace, opens the RTGS Execution tab (relabeled conceptually as Payment Release & Return in this workflow), and clicks Ingest Return Excel. A file picker accepts the returned .xlsx file. The system parses the file, matches each row to the original release by the order number and line sequence, validates that the checksum in the returned header matches the checksum recorded at generation (tamper check), and for each row reads the payment reference number and status. 

For every row marked SUCCESS, the system writes the payment reference number to the order's rtgs_urn field, writes the Form-D permanent ledger entry (one per payroll line, hash-chained and idempotency-keyed), fires the post-payment reactions (claim transitions to PAID, XOR burn if the payee chose monetary-in-lieu, S-11 vesting or mutation unlock signal as applicable), and transitions the order to SETTLED. For every row marked FAILED, the system transitions the order to FAILED_EXECUTION, records the failure remark, and the order returns to FINANCE_APPROVED for correction and re-release after the bank details are fixed. For rows marked PENDING, the system leaves the order in RELEASED_PENDING and a reminder is logged; the Accounts Officer re-ingests an updated return once the Finance Department confirms the outcome. A bulk-summary toast at the end of ingestion reports how many rows were SUCCESS, FAILED, and PENDING. 

VI 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **3.  SOP Review — Formatted Payment Release Document per** 

### **Payee** 

This section reviews the question the programme office raised: in addition to the Payment Release Excel (which is a batch operational file), does the application need to generate an official formatted Payment Release Sanction Order for every individual payee? The review concludes with a clear recommendation and a specification of what that document should contain. This is the single design decision in this SOP that changes what the application produces; the rest of the SOP documents the existing Excel-handoff loop. 

#### **3.1  The Question** 

The Payment Release Excel is a machine-oriented batch file. It lists payees, account numbers, IFSC codes, and amounts in a tabular form designed for the Finance Department to execute quickly. It is not a document a payee can show as proof of payment, it is not a document an auditor can file as the sanction record, and it does not carry the statutory citations (the CBA Act section, the RFCTLARR section, the gazetted award number) that establish the legal basis for the payment. The question is whether the application should also generate, for each payee in a release, a formatted Payment Release Sanction Order — a printable, signed, statutory document that the payee receives and that the finance file retains. 

#### **3.2  Recommendation** 

Yes. The application should generate one formatted Payment Release Sanction Order per payee at Step 3, alongside the Payment Release Excel. The sanction order is the perpayee statutory record; the Excel is the batch operational transmission. Both are needed, and they serve different purposes. The sanction order should be generated as a PDF (so it cannot be altered after issuance) and attached to the order record, with the payee receiving a copy through the citizen portal and the finance file retaining a signed copy. 

**Recommendation: generate a Payment Release Sanction Order (PDF) per payee** 

Generate one sanction order PDF per payee at release time (Step 3), in addition to the batch Payment Release Excel. The sanction order is the statutory authorization and the payee's proof of payment; the Excel is the Finance Department's execution worksheet. Both are produced from the same order data, so there is no additional data entry. The sanction order is attached to the order record and pushed to the citizen portal; the Excel goes to Finance. 

VII 

M8 Payment Release SOP  —  Excel Handoff Workflow 

#### **3.3  Rationale** 

Four reasons compel this recommendation, each grounded in ECL's statutory and audit environment rather than in software preference. 

First, statutory requirement. Under the Coal Bearing Areas Acquisition and Development Act 1957 (Section 11 and the Form-D rules) and the RFCTLARR Act 2013 (Section 31), compensation paid to a landowner must be sanctioned by the competent authority and the landowner must be able to evidence the payment. A row in a batch Excel is not legally sufficient evidence; a signed sanction order citing the statute, the award, and the amount is. The Comptroller and Auditor General (CAG) audit and the internal audit of Coal India subsidiaries routinely demand per-payee sanction documents for land compensation disbursements, and their absence is a recurring audit finding across PSU land-acquisition programmes. 

Second, the payee's proof. A landowner who has received compensation often needs to show proof to a bank (for a loan closure), to a court (in a successor or partition matter), to the Sub-Registrar (for a mutation), or to a future purchaser. The citizen portal currently shows a payment-status badge and a UTR, but not a formal sanction document. A generated sanction order PDF that the payee can download and print closes this gap. The Excel, by contrast, contains other payees' rows (or at minimum the batch metadata) and is not a document the payee should receive in raw form, because it exposes batch-level operational data. 

Third, audit trail completeness. The Form-D permanent ledger records that a payment was made (amount, UTR, hash), but it does not carry the sanction reference in a humanreadable statutory format. The sanction order PDF, attached to the order and referenced by its sanction order number in the ledger entry, gives the auditor a single document per payee that ties the statutory basis, the sanction, the payee, the amount, and the payment reference together. This makes the annual statutory return (the Form-D consolidated return to the Ministry of Coal) straightforward to compile. 

Fourth, parity with existing ECL practice. ECL's existing manual disbursement process for non-land payments (vendor payments, salary disbursements) already produces a per-vendor or per-employee sanction voucher. The land acquisition compensation flow should not be the exception; bringing it in line with existing practice reduces the auditcomparison friction and lets the finance team reuse its existing filing and archival workflow. 

#### **3.4  What the Sanction Order Contains** 

The Payment Release Sanction Order is a one-page (occasionally two-page for combined land-plus-R&R orders) formatted PDF. It is generated from the same order data 

VIII 

M8 Payment Release SOP  —  Excel Handoff Workflow 

as the Payment Release Excel; no additional fields are entered. The document has six blocks. 

|**Block**|**Content**|**Source field**|
|---|---|---|
|Header|ECL letterhead; Sanction Order No (auto:<br>SO/<projCd>/<seq>/<payeeSeq>); Date; Place|Generated|
|Sanction<br>reference|Sanction authority (Director Finance / GM Finance);<br>sanction reference from Step 2 (AFC minute / board<br>resolution)|order.approval_remarks,<br>approved_by|
|Payee block|Payee name (full, unmasked); PAN; masked account (last<br>4); IFSC; bank name|claims.form_i_claim,<br>order.bank_details_enc<br>(decrypted)|
|Compensation<br>detail|Plot/land schedule reference; award number + gazette<br>date; acquisition mode + statute; line breakdown (land<br>amount, solatium, interest, R&R); total in figures + words|order.lines, acq_proposal,<br>payroll|
|Statutory<br>citations|CBA Act §11 / RFCTLARR §31 as applicable;<br>convergence certification (4 pillars passed, date);<br>idempotency note|acq_mode, convergence<br>record|
|Authorisation<br>block|Signature lines: Prepared by (Accounts Officer),<br>Approved by (Area Finance Manager), Sanctioned by<br>(Director Finance / competent authority); seal placeholder|Role-based|



#### **3.5  Generation and Distribution** 

The sanction order PDF is generated at Step 3, in the same transaction that generates the Payment Release Excel and transitions the order to RELEASED_PENDING. The generation is one PDF per payee in the release; a COMBINED order with two payees (rare, since most orders are per-payee) produces two PDFs. The PDF is stored in the application's document store and attached to the order record as sanction_order_pdf_url. The citizen portal's payment-status dialog gains a Download Sanction Order button that becomes available once the order reaches RELEASED_PENDING. The Finance Department receives the sanction order PDFs alongside the Payment Release Excel in the handoff (the Accounts Officer attaches the PDFs to the same email or handover packet), and retains a signed copy in the finance file after the payment is executed. 

The sanction order number (SO/<projCd>/<seq>/<payeeSeq>) is also written into the Form-D ledger entry as a new column sanction_order_no, so the permanent ledger carries a direct reference from each paid line back to its sanction document. This column is added by a small migration alongside the PDF generation feature; it is the only schema change this recommendation requires. 

IX 

M8 Payment Release SOP  —  Excel Handoff Workflow 

#### **3.6  Implementation Footprint** 

The recommendation's implementation footprint is modest. Three changes are required, all additive and none disruptive to the existing Excel-handoff loop. First, a PDF generation step added to the release use-case (using the same order data already assembled for the Excel). Second, a sanction_order_no column added to the form_d_ledger table and populated at settlement. Third, a Download Sanction Order link added to the citizen payment-status dialog and the order detail drawer. No change to the convergence guard, the finance concurrence gate, the Excel format, or the return ingestion logic is required. The feature can be delivered independently of any other module work. 

###### **What changes if the recommendation is accepted** 

Three additive changes: (1) a per-payee sanction-order PDF generator hooked into the existing release step; (2) one new column sanction_order_no on the form_d_ledger; (3) one new download link on the citizen portal and order detail. The Excel-handoff loop itself is unchanged. No existing field, table, or workflow step is altered. 

X 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **4.  UI/UX — Release Generation and Return Ingestion** 

This section describes the two application screens that the Accounts Officer and Finance Manager interact with for the Excel-handoff workflow: the Generate Payment Release dialog and the Ingest Return Excel dialog. Both live in the Disbursement workspace, on the tab labeled RTGS Execution in the current build (the label should be updated to Payment Release & Return to match the actual workflow; this is a cosmetic change documented here so users are not confused by the legacy label). 

#### **4.1  The Orders Tab — Release Generation Entry Point** 

The Orders tab lists every payment order for the selected proposal in a six-column table: Order No, Type, Payee, Amount, Status, and Actions. The Generate Release Excel button appears in the Actions column for any order whose status is FINANCE_APPROVED, and is enabled for the Accounts Officer and Admin roles. For orders in any other status, the button is greyed out and its tooltip shows the reason (for example, Requires FINANCE_APPROVED status or Requires Accounts Officer role). Clicking the button opens the Generate Payment Release dialog. 

The Status column shows the order's current state as a coloured badge. The status progression under the Excel-handoff workflow is: DRAFT (grey), CONVERGENCE_VERIFIED (blue), FINANCE_APPROVED (indigo), RELEASED_PENDING (amber — the new in-flight status), SETTLED (green), RECONCILED (dark green), FAILED_EXECUTION (red). The RELEASED_PENDING badge is the operational signal that a release Excel has been generated and the Finance Department has not yet returned the outcome; orders lingering in this status for more than two banking days should be chased with the Finance Department. 

#### **4.2  The Generate Payment Release Dialog** 

The dialog opens with a title showing the order number and a subtitle showing the payee name (masked) and the total amount. It has four sections, top to bottom. 

##### **Section A — Release Header (read-only)** 

This section displays the order metadata that will be written into the Excel header block: the order number, the proposal number, the acquisition mode and statute, the sanction reference from Step 2, the finance concurrence date, and the generation timestamp. The Accounts Officer verifies that the sanction reference is the correct one before generating; if the sanction reference is wrong or missing, the dialog offers a Cancel button that returns the order to FINANCE_APPROVED without generating anything. 

XI 

M8 Payment Release SOP  —  Excel Handoff Workflow 

##### **Section B — Payee and Bank Detail Preview** 

This section shows the payee's full name, the masked PAN (last four digits), and — on click of a Reveal Bank Details button (audit-logged as BANK_DECRYPT) — the decrypted account number and IFSC for the Accounts Officer to verify against the claim form. The bank details are displayed once for verification; they are sealed into the Excel file regardless of whether the Accounts Officer reveals them. A note under this section reads: Bank details are decrypted into the release file. Your decryption is audit-logged. 

##### **Section C — Line Breakdown and Total** 

This section shows a small table with one row per payroll line: the line sequence, the source (M4 land or M7 R&R), the plot or census reference, the line amount, and a ratesnapshot summary. A total row shows the sum in figures and in words (for example, Total: ₹21,06,000 (Rupees twenty-one lakh six thousand only)). The amount-in-words is generated by the application and is the authoritative figure; the Finance Department crosschecks it when executing. 

##### **Section D — Generation Actions** 

The bottom of the dialog has two buttons. The Generate & Download button produces the Payment Release Excel (.xlsx) and, if the Section 3 recommendation is accepted, the per-payee Payment Release Sanction Order PDF(s); transitions the order to RELEASED_PENDING; logs the RELEASE_GENERATED audit event with the file checksum; and closes the dialog with a success toast showing the filename and checksum. The Cancel button closes the dialog without generating anything. There is no Confirm-andedit-later state; generation is atomic. 

#### **4.3  The Payment Release & Return Tab (Ingest)** 

This tab (currently labeled RTGS Execution) is where the Accounts Officer ingests the Payment Return Excel from the Finance Department. The tab shows two panels. The left panel lists orders currently in RELEASED_PENDING status, each as a card showing the order number, payee, amount, the generation date, and the days-since-generation (a count that turns amber after one banking day and red after two, prompting a chase). The right panel is the Ingest Return Excel drop zone: a dashed-border file-accept area labeled Drop the returned Payment Return Excel here or click to browse. 

When a return file is dropped or selected, the system parses it and shows a preview table before committing. The preview has one row per line in the return file, with columns: Line Seq, Payee (masked), Amount, Payment Ref No (from Finance), Status (SUCCESS / FAILED / PENDING), Remarks (if any), and Match (a green check if the row matches an order in RELEASED_PENDING by order number and line sequence, a red cross if no 

XII 

M8 Payment Release SOP  —  Excel Handoff Workflow 

match). A checksum validation banner at the top of the preview shows either Checksum verified — file matches the generated release (green) or Checksum mismatch — the returned file does not match the generated release (red). A checksum mismatch blocks ingestion; the Accounts Officer must obtain a corrected return file from Finance. 

Below the preview, three counters summarise the outcome: X rows SUCCESS, Y rows FAILED, Z rows PENDING. The Commit Ingestion button at the bottom is enabled only when the checksum validates and every row shows a green Match. Clicking it writes the outcomes to the orders (SUCCESS → SETTLED + Form-D ledger + reactions; FAILED → FAILED_EXECUTION; PENDING → stays RELEASED_PENDING with a reminder logged) and closes with a summary toast. 

###### **No partial ingestion without explicit consent** 

The Commit Ingestion button is disabled if any row shows a red Match or if the checksum fails. This prevents a return file with a wrong order number or a tampered checksum from partially updating the ledger. If Finance returns a file that genuinely covers only some of the lines (a partial payment), the Accounts Officer must obtain a return file whose rows exactly match the released lines; partial returns are handled by marking the unreturned lines PENDING in the same file, not by ingesting a short file. 

XIII 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **5.  Payment Release Excel — Format Specification** 

This section specifies the exact format of the Payment Release Excel generated at Step 3 and the Payment Return Excel ingested at Step 5. The current build emits a CSV with the columns documented below; the SOP recommends emitting a native .xlsx (Excel workbook) instead, because the Finance Department works in Excel and a native workbook preserves the header block, the data types, and the checksum row in a form Finance can open, edit, and return without format drift. The column set is identical whether the file is CSV or XLSX; the difference is the container. The columns below are the authoritative specification; any change to them requires a versioned update to this SOP and a coordinated notice to the Finance Department. 

#### **5.1  File Structure** 

The file has three logical parts. The header block (rows 1-6) carries the order metadata and the sanction reference. The data table (starting row 8) carries one row per payroll line. The checksum row (last row) carries the SHA-256 batch hash. In a native .xlsx, the header block is a set of merged labeled cells; in a CSV it is a set of key,value rows prefixed with #. 

Payment Release Excel — structure (native .xlsx) 

Row 1:  [ECL letterhead / title]  (merged A1:H1) Row 2:  Order No:        DISB/PRJ0001/0001 Row 3:  Proposal:        AWD/PRJ0001/2026   |  Mode: CBA (§11) Row 4:  Sanction Ref:    AFC minutes 24-Nov-2026 item 7 Row 5:  Concurrence Dt:  25-Nov-2026  |  Generated: 26-Nov-2026 14:30 Row 6:  Payee:           Mahato, Ramesh  |  PAN: ABCD1234E Row 7:  (blank separator) Row 8:  [DATA TABLE HEADER] Row 9+: [one row per payroll line] Last:   #CHECKSUM: <sha256>  |  #LINE_COUNT: N  |  #TOTAL: <amount> 

#### **5.2  Data Table Columns (Release Format)** 

The data table has one row per payroll line. For a COMBINED order with a land line and an R&R line, there are two rows. For a LAND-only order, one row. The columns are: 

|**#**|**Column**|**Type**|**Example**|**Notes**|
|---|---|---|---|---|
|1|line_seq|int|1|Sequence within the order; matches the<br>return file|
|2|order_no|string|DISB/PRJ0001/0001|Human-readable order number|
|3|payee_name|string|Mahato, Ramesh|Full name (unmasked in the file; masked<br>on screen)|
|4|payee_pan|string|ABCD1234E|Full PAN (the file is handled under<br>confidentiality)|



XIV 

M8 Payment Release SOP  —  Excel Handoff Workflow 

|**#**|**Column**|**Type**|**Example**|**Notes**|
|---|---|---|---|---|
|5|account_num<br>ber|string|123456789012|Decrypted account number|
|6|ifsc_code|string|SBIN0001234|Bank IFSC|
|7|bank_name|string|State Bank of India|Resolved from IFSC where possible|
|8|source_type|string|M4_LAND / M7_RNR|Which payroll track the line came from|
|9|schedule_ref|string|SCH-014 / FAM-0023|Plot schedule or family census ID|
|1<br>0|amount|decimal(2)|1690000.00|Line amount in rupees|
|1<br>1|amount_in_w<br>ords|string|Sixteen lakh ninety<br>thousand only|Generated; authoritative|
|1<br>2|narration|string|CMP/AWD/DISB-<br>PRJ0001-0001|Bank narration string|
|1<br>3|transaction_re<br>f|string|TXN-a1b2c3d4-001|App-generated internal ref (not the bank<br>UTR)|



#### **5.3  Data Table Columns (Return Format)** 

The Payment Return Excel is the same file returned by the Finance Department with two columns filled in and one optional column added. The release columns (1-13 above) are preserved unchanged so the system can match each return row back to its release row by line_seq and order_no. The Finance Department fills in the following columns, which the application added as empty columns in the release file: 

|**#**|**Column**|**Type**|**Example**|**Filled by**|
|---|---|---|---|---|
|1|payment_ref_no|string|SBIN20261126000001234|Finance — the UTR / cheque no /|
|4||||DD no|
|1<br>5|payment_status|enum|SUCCESS / FAILED /<br>PENDING|Finance — one of the three values|
|1|payment_date|date|2026-11-26|Finance — the date the bank|
|6||||confirmed|
|1<br>7|remarks|string|Account closed; new a/c<br>required|Finance — only for FAILED /<br>PENDING|



###### **Finance must not alter columns 1-13** 

The Finance Department fills only columns 14-17. If a payee's bank details in columns 5-7 are wrong, Finance marks payment_status = FAILED and explains in remarks; the corrected bank details are re-entered in the application (via the claims module) after the return is ingested, and a fresh release Excel is generated. Finance must never overwrite the account_number or ifsc_code 

XV 

M8 Payment Release SOP  —  Excel Handoff Workflow 

columns in the return file, because doing so breaks the checksum validation and the audit trail. 

#### **5.4  Checksum and Tamper Protection** 

The last row of the file carries a SHA-256 checksum computed over the concatenation of every data row's fields, in column order, separated by pipe characters. The checksum is written both into the file (the #CHECKSUM row) and into the order record at generation time (the batch_hash column). At ingestion, the system recomputes the checksum over the returned file's data rows (ignoring the Finance-filled columns 14-17, which are not part of the original hash) and compares it to the stored batch_hash. A match confirms the returned file is the same file that was generated (no row added, removed, or altered). A mismatch blocks ingestion and surfaces a red banner; the Accounts Officer must obtain a clean return file. 

The checksum does not prevent the Finance Department from filling in the return columns — that is the intended edit. It prevents the file from being structurally altered (rows added or removed, payee names or amounts changed) between generation and ingestion. This is the application's only tamper-protection mechanism across the manual handoff, and it must not be bypassed. 

#### **5.5  Validation Rules at Ingestion** 

|**Rule**|**Action on violation**|
|---|---|
|Checksum matches stored batch_hash|Block ingestion; red banner; demand clean return<br>file|
|Every row's order_no matches the released order|Block ingestion; red Match on the offending row|
|Every row's line_seq is present in the release|Block ingestion; red Match on the offending row|
|payment_status is one of SUCCESS / FAILED /<br>PENDING|Block ingestion; flag the row for correction|
|payment_ref_no is non-empty when status =<br>SUCCESS|Block ingestion; flag the row for correction|
|payment_ref_no is unique within the return file|Block ingestion; flag the duplicate for correction|
|amount in the return row matches the release row|Warn (amber); require Accounts Officer<br>confirmation before commit|



XVI 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **6.  Edge Cases** 

This section catalogues the edge cases specific to the Excel-handoff workflow. The general edge cases (disputed claim transformation, annuity successor, hash chain break) are unchanged from the prior M8 Operations Manual and are not repeated here. 

#### **6.1  Return File Lost in Transit** 

The Finance Department executes the payment but the return Excel is lost (email misdelivery, hand-carrier misplaced the USB, the finance officer who prepared it went on leave). The order sits in RELEASED_PENDING beyond the two-banking-day SLA. Handling: the Accounts Officer contacts the Finance Department, requests a re-issue of the return file for the specific order numbers still pending. The Finance Department reconstructs the return from its own payment records (the UTRs and statuses are in the bank statement and the finance voucher register). The reconstructed return must use the same line_seq and order_no structure so the checksum validates; if Finance cannot reconstruct row-by-row, the Accounts Officer uses the Single UTR Entry path (Section 6.5) to enter each payment reference manually against the released order. 

#### **6.2  Partial Payment — Some Lines Paid, Some Pending** 

A COMBINED order with two lines is released; the Finance Department pays the land line (SUCCESS) but the R&R line is held because of a census-data query (PENDING). The return file marks line 1 SUCCESS with a UTR and line 2 PENDING with a remark. On ingestion, the system settles line 1 (writes its Form-D entry, fires its reactions) and leaves line 2 in RELEASED_PENDING with a reminder. The order as a whole stays in RELEASED_PENDING until line 2's outcome is returned. Once Finance returns an updated file with line 2 SUCCESS, the second ingestion settles line 2 and the order transitions to SETTLED. The Form-D ledger carries two entries with different paid_at timestamps, which is correct and auditable. 

#### **6.3  Failed Payment — Bank Details Wrong** 

The Finance Department attempts the payment but the bank returns it (wrong account number, closed account, IFSC mismatch, name mismatch). The return file marks the row FAILED with a remark explaining the failure. On ingestion, the order transitions to FAILED_EXECUTION and returns to FINANCE_APPROVED. The Accounts Officer redecrypts the bank details, verifies the correct account with the claimant, updates the claim's bank_details_enc via the claims module, and re-runs the release (Step 3) with the corrected details. A fresh Payment Release Excel is generated with a new checksum; the old release's 

XVII 

M8 Payment Release SOP  —  Excel Handoff Workflow 

RELEASE_GENERATED audit event remains as the history. The claim does not revert to DRAFT; it stays PaymentEligible throughout. 

#### **6.4  Amount Mismatch Between Release and Return** 

The Finance Department filled in an amount in the return that differs from the release amount (for example, a partial payment was made, or a rounding difference). The ingestion validator flags this as an amber warning and requires the Accounts Officer to confirm before committing. If the difference is a genuine partial payment (Finance paid less than sanctioned), the Accounts Officer must not confirm; instead, the row should be marked PENDING or FAILED by Finance and re-issued. If the difference is a rounding artefact (the bank rounded to the nearest rupee), the Accounts Officer confirms and the system records the actual paid amount in the ledger. Rounding differences of more than one rupee must be escalated, not confirmed. 

#### **6.5  Single UTR Entry (No Return File)** 

When the return file is unavailable or covers only one order, the Accounts Officer can use the Single UTR Entry path: on the RELEASED_PENDING order card, click Enter Payment Ref, and a dialog accepts the payment_ref_no, the payment_date, and the status (SUCCESS / FAILED) for that single order. The system writes the outcome to the order without requiring a return file. This path bypasses the checksum validation (because there is no file) and is therefore audit-flagged as SINGLE_UTR_ENTRY; the Area Finance Manager must counter-sign these entries. Use this path only when the batch return file is genuinely unavailable; do not use it routinely, because it loses the batch-level tamper protection. 

#### **6.6  Government / Tribunal Payees — Different Return Handling** 

Government and Tribunal orders follow the same Excel-handoff loop, but the payment_ref_no carries a different meaning. For a GOVERNMENT payee (State Land Authority, Forest Division, CAMPA), the payment_ref_no is the treasury challan number or the bank UTR for the departmental transfer. For a TRIBUNAL payee, the payment_ref_no is the court deposit reference number issued by the court registry. The status semantics are the same (SUCCESS / FAILED / PENDING). The Finance Department handles these through its treasury desk rather than the retail banking desk, and the return file may come from the treasury desk separately from the retail batch; the Accounts Officer ingests both into the same workspace. 

XVIII 

M8 Payment Release SOP  —  Excel Handoff Workflow 

#### **6.7  Return File Covers Multiple Orders (Batch Return)** 

The Finance Department may batch-execute several orders' payments in one banking session and return a single combined Payment Return Excel covering multiple order numbers. The ingestion parser handles this: it groups the return rows by order_no and settles each order independently within the single commit. The bulk-summary toast reports the outcome per order. This is the efficient path for high-volume payment days and should be encouraged; the only requirement is that every row carries the correct order_no and line_seq so the checksum per order validates. The system computes the checksum per order (not per file) precisely to support batch returns. 

XIX 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **7.  Responsibilities and Service Levels** 

Clear ownership of each step and a service level for the handoff are what make the Excel-based workflow reliable. Without them, orders accumulate in RELEASED_PENDING and the citizen-facing portal shows a stale status. The table below assigns each step to a role and states the target turnaround. 

|**Step**|**Owner**|**Target SLA**|**Escalation if**<br>**breached**|
|---|---|---|---|
|1. Order assembly +<br>convergence|Accounts Officer|Same day as readiness|Area Finance Manager<br>next day|
|2. Finance concurrence|Area Finance<br>Manager|1 business day from Step<br>1|Director (Finance)|
|3. Generate release Excel|Accounts Officer|Same day as Step 2|Area Finance Manager|
|4a. Finance executes<br>payment|Finance Department|1 banking day<br>(electronic) / 2<br>(instrument)|GM (Finance)|
|4b. Finance returns Excel|Finance Department|Same day as execution|GM (Finance)|
|5. Ingest return + settle|Accounts Officer|Same day as return<br>received|Area Finance Manager|
|Reconciliation (bank scroll<br>match)|Accounts Officer|Next banking day after<br>settle|Area Finance Manager|



#### **7.1  Daily Operational Cadence** 

The Accounts Officer runs a daily cadence at the start of each banking day. First, scan the Payment Release & Return tab for orders in RELEASED_PENDING longer than one banking day; chase the Finance Department for their return. Second, ingest any return files received overnight. Third, process any orders in FAILED_EXECUTION (re-verify bank details, re-release). Fourth, generate release Excels for any orders that reached FINANCE_APPROVED the prior day. Fifth, reconcile any SETTLED orders against the prior day's bank scroll. This cadence keeps the pipeline flowing and catches stuck orders within one banking day. 

#### **7.2  Weekly Audit Cadence** 

The Area Finance Manager runs a weekly review. First, verify the Form-D ledger hash chain (Form-D Ledger tab → Audit & Hash Verification). Second, scan for any synthetic or single-UTR entries from the prior week and confirm each was counter-signed. Third, confirm every order in RELEASED_PENDING at the start of the week has either settled or has an active chase logged. Fourth, reconcile the week's settled total against the 

XX 

M8 Payment Release SOP  —  Excel Handoff Workflow 

Finance Department's weekly payment summary. This weekly cadence is the control that keeps the manual handoff auditable. 

XXI 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **Appendix A.  Payment Release Sanction Order — Template** 

This appendix specifies the template for the per-payee Payment Release Sanction Order PDF recommended in Section 3. The template is a one-page document (two pages only for combined land-plus-R&R orders with many line items). It is generated from the order data at Step 3 and stored as a PDF attached to the order record. The template below is the authoritative layout; the generation feature must reproduce it faithfully. 

#### **A.1  Document Layout** 

+---------------------------------------------------------------+ |  EASTERN COALFIELDS LIMITED                                   |   <- letterhead band |  (A Subsidiary of Coal India Limited)                         | |  Office of the General Manager (Finance)                      | +---------------------------------------------------------------+ Sanction Order No:  SO/PRJ0001/2026/0001        Date: 26-Nov-2026 Proposal:           AWD/PRJ0001/2026 Order No:           DISB/PRJ0001/0001 Sanction Reference: AFC minutes 24-Nov-2026, item 7 

--------------------------------------------------------------PAYMENT RELEASE SANCTION ORDER (Compensation for Land Acquired under the Coal Bearing Areas Acquisition and Development Act, 1957 — Section 11) 

--------------------------------------------------------------TO:  The Payee / Legal Heir named below Payee Name:      Mahato, Ramesh PAN:             ABCD1234E Bank A/c:        ••••••••578    IFSC: SBIN0001234 Bank:            State Bank of India, Salanpur Branch Land Schedule:   Plot SCH-014, Mouza Salanpur, JL No 47, Khaitan No 112, Plot No 14, Area 1.20 acre Award Reference: Award No AWD/PRJ0001/2026 dt 15-Sep-2026 (gazetted under CBA Act §11) COMPENSATION BREAKDOWN (a) Land value (1.20 ac × circle rate)        Rs  9,50,000 (b) Solatium @ 100% of (a)                    Rs  9,50,000 (c) Interest @ 12% p.a. (312 days)            Rs    9,68,219  -> (illustrative) (d) R&R entitlement (affected family)         Rs  4,16,000 ---------------TOTAL SANCTIONED                              Rs 21,06,000 (Rupees twenty-one lakh six thousand only) CONVERGENCE CERTIFICATION This release has passed the four-pillar convergence guard: Pillar 1 — Land payroll AwardPublished Pillar 2 — Claim PaymentEligible Pillar 3 — Possession SIGNED_LOCKED (Form-IV dt 18-Nov-2026) Pillar 4 — R&R census LOCKED (FAM-0023) Verification date: 26-Nov-2026 

STATUTORY BASIS <u>Payment is sanctioned under CBA Act §11 read with the Form-D</u> 

XXII 

M8 Payment Release SOP  —  Excel Handoff Workflow 

rules, and the RFCTLARR Act 2013 §31 (R&R component). Idempotency: this line is paid once only; ref idempotency_key PL-0007-M4-0003 is recorded in the Form-D permanent ledger. AUTHORISATION Prepared by:           ____________________ (Accounts Officer)     Name / Date / Seal Approved by:           ____________________ (Area Finance Manager) Name / Date / Seal Sanctioned by:         ____________________ (Director / Finance)   Name / Date / Seal --------------------------------------------------------------This is a system-generated sanction order. The original signed copy is retained in the ECL Finance file. A copy is delivered to the payee via the citizen portal. --------------------------------------------------------------- 

#### **A.2  Field Mapping (Order Data → Sanction Order)** 

|**Sanction order field**|**Order / system source**|
|---|---|
|Sanction Order No|Generated: SO/<projCd>/<year>/<payeeSeq>, allocated atomically|
|Date / Place|Generation timestamp; area office location|
|Sanction Reference|order.approval_remarks (from Step 2 finance concurrence)|
|Payee Name / PAN|claims.form_i_claim.payee_name, payee_pan|
|Bank A/c (masked) / IFSC / Bank|order.bank_details_enc decrypted, masked to last 4; IFSC resolved to<br>bank name|
|Land Schedule|order.lines[].plots JSONB (schedule_id, mouza, JL, khaitan, plot,<br>area)|
|Award Reference|acq_proposal.award_no, award_date, gazette_ref|
|Compensation Breakdown|order.lines[].amount with rate_snapshot JSONB (land, solatium,<br>interest, rnr)|
|Total in figures + words|order.total_amount + amount-in-words generator|
|Convergence Certification|convergence record (4-pillar per-line diagnoses + dates)|
|Statutory Basis|acq_proposal.acq_mode_id → statute citation|
|Idempotency Key|payroll_line_id (written into Form-D ledger)|
|Authorisation signatures|Role-based placeholder lines (signed offline on the retained copy)|



XXIII 

M8 Payment Release SOP  —  Excel Handoff Workflow 

### **Appendix B.  Excel Column Reference (Quick Card)** 

A consolidated quick-reference of every column in the Payment Release Excel and the Payment Return Excel, with the responsible party for each. Print this page and keep it at the cashier's and the finance officer's workstation. 

|**#**|**Column**|**Release (app**<br>**fills)**|**Return (Finance**<br>**fills)**|**Notes**|
|---|---|---|---|---|
|1|line_seq|✓|—|Match key|
|2|order_no|✓|—|Match key|
|3|payee_name|✓|—|Full name in file|
|4|payee_pan|✓|—|Full PAN in file|
|5|account_number|✓|— (do NOT edit)|Decrypted; if wrong, mark FAILED|
|6|ifsc_code|✓|— (do NOT edit)|Decrypted|
|7|bank_name|✓|—|Resolved from IFSC|
|8|source_type|✓|—|M4_LAND / M7_RNR|
|9|schedule_ref|✓|—|Plot / census ID|
|1<br>0|amount|✓|—|Rupees, 2 dp|
|1<br>1|amount_in_wor<br>ds|✓|—|Authoritative|
|1<br>2|narration|✓|—|Bank narration|
|1<br>3|transaction_ref|✓|—|Internal ref (not bank UTR)|
|1<br>4|payment_ref_no|(blank)|✓|UTR / cheque no / DD no / challan no|
|1<br>5|payment_status|(blank)|✓|SUCCESS / FAILED / PENDING|
|1<br>6|payment_date|(blank)|✓|Bank confirmation date|
|1<br>7|remarks|(blank)|✓<br>(FAILED/PENDIN<br>G only)|Failure or pending reason|
|—|#CHECKSUM<br>row|✓|— (do NOT edit)|SHA-256; tamper check|



XXIV 

M8 Payment Release SOP  —  Excel Handoff Workflow 

#### **B.1  Status Values Reference** 

|**Status**|**Meaning**|**Effect on ingestion**|**Order transition**|
|---|---|---|---|
|SUCCES<br>S|Bank confirmed credit to payee|Settle; write Form-D ledger; fire<br>reactions|RELEASED_PEN<br>DING →<br>SETTLED|
|FAILED|Payment returned / bounced /<br>could not execute|Record failure remark; return for<br>correction|RELEASED_PEN<br>DING →<br>FAILED_EXECU<br>TION →<br>FINANCE_APPR<br>OVED|
|PENDIN<br>G|Payment initiated, confirmation<br>awaited|Leave in flight; log reminder; re-<br>ingest later|RELEASED_PEN<br>DING<br>(unchanged)|



XXV 

