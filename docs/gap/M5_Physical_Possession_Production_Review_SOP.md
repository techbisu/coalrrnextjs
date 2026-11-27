MODULE  05  —  PHYSICAL  POSSESSION 

**Production-Readiness Review & Mode-Wise SOP** Deep review of current state + production-ready design Simplified DP & RFCTLARR flow  ·  CBA possession proposal + checklist 

Document Type:  Deep Review + Standard Operating Procedure Version:  1.0 Issue Date:  26 November 2026 Scope:  M5 Physical Possession module — production hardening & mode bifurcation Acquisition Modes Covered:  CBA (§11)  ·  RFCTLARR (§38)  ·  Direct Purchase Audience:  ECL Area Land Officers, Surveyors, District Collector desk, IT engineering Classification:  Internal Use Only 

Eastern Coalfields Limited  (ECL)                                                            Coal Land Acquisition & R&R Programme 

# **Table of Contents** 

|**1.  Executive Summary & Headline Findings**<br>**........................................................................**<br>**1**|
|---|
|1.1  The Eight Critical Findings<br>...........................................................................................<br>1|
|1.2  What Production-Ready Means for M5<br>........................................................................<br>2|
|**2.  Current M5 Architecture— What Is Built**<br>**......................................................................**<br>**3**|
|2.1  The Single Possession Staircase<br>....................................................................................<br>3|
|2.2  Finding F3—CBA Section 11 Gate Silently Unenforced<br>...........................................<br>4|
|2.3  Finding F1—RFCTLARR Section 38 Inverse-Order Defect<br>......................................<br>4|
|2.4  Finding F2—Direct Purchase Form-IV Contradiction<br>................................................<br>5|
|2.5  Finding F4—The Orphan POSSESSION_VERIFIED Event<br>.....................................<br>6|
|2.6  Findings F5 & F6—The Dead Spine and Dead Use-Cases<br>.........................................<br>6|
|2.7  Finding F7—No Runtime Verification Checklist<br>.......................................................<br>7|
|**3.  Per-Mode Statutory Review— Documentation vs Implementation**<br>**..............................**<br>**9**|
|3.1  Mode-by-Mode Comparison<br>.........................................................................................<br>9|
|3.2  The RFCTLARR Section 38 Deadlock in Detail<br>........................................................<br>10|
|3.3  Documentation Contradictions Found<br>.........................................................................<br>10|
|**4.  UI/UX Gap Analysis**<br>**..........................................................................................................**<br>**12**|
|4.1  Mode-Awareness Gaps<br>................................................................................................<br>12|
|4.2  Missing Components<br>...................................................................................................<br>13|
|4.3  Hardcoded Stubs and Mock Data<br>................................................................................<br>13|
|4.4  Broken Interactions<br>.....................................................................................................<br>13|
|**5.  Design Principle— Bifurcate by Mode**<br>**...........................................................................**<br>**16**|
|5.1  The Two Flows at a Glance<br>.........................................................................................<br>16|
|**6.  Simplified Physical Possession Flow— DP & RFCTLARR**<br>**.........................................**<br>**18**|
|6.1  Preconditions<br>...............................................................................................................<br>18|
|6.2  The Four Steps<br>.............................................................................................................<br>18|
|Step 1—Select Plots<br>...................................................................................................<br>19|
|Step 2—Capture Field Evidence<br>................................................................................<br>19|



I 

|Step 3—Verify Geotag<br>.................................................................|..............................<br>19|
|---|---|
|Step 4—Sign & Lock<br>...................................................................|..............................<br>19|
|6.3  Step Summary<br>...............................................................................|..............................<br>20|
|6.4  Edge Cases for the Simplified Flow<br>..............................................|..............................<br>20|
|**7.  CBA Possession Proposal + Checklist Flow**<br>**......................................**|**..............................**<br>**22**|
|7.1  Preconditions<br>.................................................................................|..............................<br>22|
|7.2  The Eight Steps<br>.............................................................................|..............................<br>22|
|Step 1—Create the Possession Proposal<br>......................................|..............................<br>22|
|Step 2—Pass the 7-Point Unlock Gate<br>.........................................|..............................<br>22|
|Step 3—Complete the Verification Checklist<br>..............................|..............................<br>23|
|Step 4—Dispatch the Field Team<br>................................................|..............................<br>24|
|Step 5—Capture Field Evidence<br>..................................................|..............................<br>24|
|Step 6—Verify Geotag and Geodesic Closure<br>.............................|..............................<br>24|
|Step 7—Record the Collector Sign-Off<br>.......................................|..............................<br>24|
|Step 8—Sign, Lock, and Generate Form-IV<br>................................|..............................<br>24|
|7.3  Step Summary<br>...............................................................................|..............................<br>25|
|7.4  Edge Cases for the CBA Flow<br>......................................................|..............................<br>25|
|**8.  Critical Fixes— Consolidated**<br>**............................................................**|**..............................**<br>**26**|
|**9.  Status Machine Reconciliation**<br>**...........................................................**|**..............................**<br>**28**|
|9.1  Authoritative Transition Table<br>......................................................|..............................<br>28|
|9.2  The Single Invariant<br>......................................................................|..............................<br>28|
|**10.  UI/UX Production Design**<br>**.................................................................**|**..............................**<br>**30**|
|10.1  Workspace Entry—Mode Bifurcation<br>.......................................|..............................<br>30|
|10.2  The Simplified Flow Screen (new)<br>.............................................|..............................<br>30|
|10.3  The CBA Checklist Drawer (new)<br>..............................................|..............................<br>30|
|10.4  StateBadge Production Colours<br>...................................................|..............................<br>31|
|10.5  Stub Removal Checklist<br>..............................................................|..............................<br>31|
|**11.  Implementation Roadmap**<br>**................................................................**|**..............................**<br>**32**|
|11.1  P0—Statutory Compliance (ship first)<br>......................................|..............................<br>32|



II 

|11.2  P1—Architectural Integrity (ship next)<br>...................................................................<br>32|
|---|
|11.3  P2—The Two Flows (functional delivery)<br>.............................................................<br>32|
|11.4  P3—UI/UX Polish (ship last)<br>..................................................................................<br>33|
|11.5  Effort and Sequencing<br>...............................................................................................<br>33|
|**Appendix A.  Per-Mode Statutory Citations**<br>**........................................................................**<br>**34**|
|**Appendix B.  Possession Status— Quick Reference**<br>**...........................................................**<br>**35**|
|**Appendix C.  CBA Possession Verification Checklist**<br>**.........................................................**<br>**36**|
|Right-click here and choose “Update Field” to generate the table of contents.|



_To populate page numbers: open in Microsoft Word or WPS, right-click the TOC above, and select “Update Field” → “Update entire table”._ 

III 

M5 Physical Possession — Production Review & Mode-Wise SOP 

###### **PART I** 

#### **Deep Review of Current State** 

## **1.  Executive Summary & Headline Findings** 

This document is a deep production-readiness review of the M5 Physical Possession module, followed by a production-ready design that fixes every gap found. The review covers the backend use-cases and services, the frontend views and dialogs, the documented statutory behaviour per acquisition mode, and the UI/UX gaps between them. The design then prescribes two distinct possession flows — a simplified direct flow for Direct Purchase (DP) and RFCTLARR modes, and a formal possession-proposal-plus-checklist flow for CBA mode — together with the critical statutory and event-bus fixes that must ship before the module can be called production-ready. 

The single most important finding is that the M5 module today treats every acquisition mode identically. All six modes — CBA, RFCTLARR, Government Transfer, Lease, Forest Diversion, and Direct Purchase — are driven through the same linear staircase: dispatch a field team, capture GPS and structure evidence, verify the geotag, and sign-and-lock a Form-IV. The only mode discrimination in the entire module is two inline conditionals in the lock use-case (Collector signature for CBA/RFCTLARR, Seller acknowledgment for DP) and one in the dispatch use-case (Form-II requirement). There is no per-mode possession configuration object, no mode-specific workflow machine, and no checklist gate anywhere in the runtime path. 

###### **The headline: one staircase for six very different statutes** 

The codebase runs every acquisition mode through a single physical-possession staircase built around CBA Section 11 statutory vesting. RFCTLARR's Section 38 invariant (possession only after full compensation and R&R are paid) is entirely absent from the unlock gate — it is documented in the user manual and even has a named error code (ERR_RFCTLARR_PAYMENT_PREREQUISITE) that is never thrown. Direct Purchase still generates a Form-IV possession certificate even though its own documentation says DP bypasses Form-IV in favour of the registered sale deed. CBA's Section 11 gazette notification is computed by the unlock gate but is silently not enforced as a blocker. The module is functionally a CBA-only possession engine with the other modes bolted on. 

### **1.1  The Eight Critical Findings** 

The review identifies eight findings that block production readiness. Each is detailed in the sections that follow; this list is the executive index. The first four are statutory compliance defects that carry legal or audit exposure. The next three are architectural 

I 

M5 Physical Possession — Production Review & Mode-Wise SOP 

defects that cause silent data loss or broken workflows. The last is the UI/UX gap that makes the module unusable for the simplified DP and RFCTLARR flows the business needs. 

|**#**|**Finding**|**Severity**|**Section**|
|---|---|---|---|
|F<br>1|RFCTLARR §38 inverse-order not modelled: possession taken<br>before payment, violating the statute|Critical<br>(statutory)|§2.3|
|F<br>2|DP still generates Form-IV possession certificate; contradicts docs<br>(DP bypasses Form-IV via registered deed)|Critical<br>(statutory)|§2.4|
|F<br>3|CBA Section 11 gazette notification computed by unlock gate but<br>not enforced as a blocker|Critical<br>(statutory)|§2.2|
|F<br>4|POSSESSION_VERIFIED domain event defined and consumed<br>but never published; pg_notify has no Node listener (orphan event,<br>milestone sync never fires)|Critical<br>(architectural)|§2.5|
|F<br>5|Two unreconciled status machines: 7-state record.status column<br>(live) vs 9-state possessionFlow spine (dead code, unreachable)|High<br>(architectural)|§2.6|
|F<br>6|AdvancePossessionWorkflowUseCase (202 lines) and<br>GenerateFormIvCertificateUseCase fully implemented but never<br>wired into DI, API, or UI (dead code)|High<br>(architectural)|§2.6|
|F<br>7|No runtime verification checklist exists; the CBA-only checklist<br>items are upstream LAND_SCHEDULE documentation rules, not<br>M5 gates|High<br>(functional)|§2.7|
|F<br>8|Only 1 of 11 possession UI components is mode-aware; no<br>simplified DP/RFCTLARR path; hardcoded stubs (fake Collector<br>name, mock GPS, placeholder Form-IV id); StateBadge has no<br>possession colours|High (UX)|§4|



### **1.2  What Production-Ready Means for M5** 

M5 is production-ready when three conditions hold. First, every acquisition mode follows the correct statutory sequence for possession: CBA takes possession after the Section 11 gazette and award, with a formal possession proposal and a verification checklist; RFCTLARR takes possession only after full compensation and R&R are paid or deposited, per Section 38; Direct Purchase takes symbolic possession at or immediately after deed registration, with a seller acknowledgment and no formal proposal. Second, the POSSESSION_VERIFIED event actually fires when a record is locked, so the downstream POSSESSION_TAKEN milestone and the M8 convergence guard receive the signal. Third, the field officer and the District Collector desk can complete possession for a simple DP or RFCTLARR plot in under ten minutes through a guided step-by-step screen, without encountering hardcoded mock data, broken empty states, or mode-mismatched prompts. 

II 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **2.  Current M5 Architecture — What Is Built** 

This section documents the M5 module as it exists in the codebase today, so that the production-ready design in Part II can be understood as a set of targeted changes against a known baseline. The module spans fourteen use-case files, one repository with twenty methods, one Prisma entity (possession.record), four React dialogs, one workspace view, and four tabs. The architecture is coherent at the data level but fractured at the workflow and event levels, with two parallel state machines and one orphaned domain event. 

### **2.1  The Single Possession Staircase** 

Every acquisition mode enters the same possession lifecycle on the possession.record entity. The record is created in AWAITING_DISPATCH, advanced to DISPATCHED when a field team is sent, to CAPTURED when GPS and structure evidence are recorded, to GEOTAG_VERIFIED when the geofence check passes, and finally to SIGNED_LOCKED when the Form-IV is executed and the record is sealed. The terminal SIGNED_LOCKED state is immutable and is the signal consumed by the M8 disbursement convergence guard (Pillar 3). The seven statuses are defined identically in the Zod schema and the workflow-states config, and are the only statuses the use cases actually write. 

possession.record.status  — the live 7-state machine (what the use cases write) 

AWAITING_DISPATCH  ── DispatchPossessionUseCase ──→  DISPATCHED 

- │                                          │ 

- │               RecordWebFieldInspectionUC │ 

- │               CapturePossessionUC        │ │               SyncOfflineCaptureUC       ├→ CAPTURED / INCOMPLETE / REJECTED │                                          │ │               VerifyGeotagUseCase         ├→ GEOTAG_VERIFIED │                                          │ │               LockPossessionUseCase       ├→ SIGNED_LOCKED  (terminal, immutable) │                                             │ DB trigger poss_status='TAKEN' on plot_schedule 

Transitions written directly by use cases; no central transition table. Every use case rejects mutation when status === 'SIGNED_LOCKED'. 

The staircase is sound for CBA statutory possession, which is what it was designed around. The problem is not the staircase itself but that DP and RFCTLARR are forced through it without the mode-specific preconditions and post-conditions their statutes require. A DP plot that has had its sale deed registered still has to be dispatched, captured, geotagged, and Form-IV-locked — even though the deed registration is itself the act of symbolic possession. An RFCTLARR plot can be locked before a single rupee of compensation is paid, directly violating Section 38. 

III 

M5 Physical Possession — Production Review & Mode-Wise SOP 

### **2.2  Finding F3 — CBA Section 11 Gate Silently Unenforced** 

The unlock gate (the SQL function possession.check_unlock_gate and its Prisma fallback) computes, for CBA and RFCTLARR proposals, three preconditions: award_published, window_cleared (no open Form-III transparency window), and zero active grievances. It also computes s11_notified — whether the Section 11 gazette notification has been published — but returns this field as informational only, not as a blocker. The result is that a CBA proposal whose Section 11 gazette has not yet been published can still be dispatched for possession. Under the Coal Bearing Areas Act, the Section 11 declaration is the statutory vesting of land in the Central Government; taking possession before it is published has no legal basis. The gate must add s11_notified to the v_blockers array for CBA mode so that dispatch is refused until the gazette is on record. 

###### **F3 fix — make s11_notified a hard blocker for CBA** 

In possession.check_unlock_gate (M78 migration) and the TS fallback evaluateUnlockGateFallback, add s11_notified=false to the v_blockers array when acq_mode_id = 1 (CBA). The field is already computed; it only needs to be promoted from informational to blocking. No new data needs to be captured. 

### **2.3  Finding F1 — RFCTLARR Section 38 Inverse-Order Defect** 

Section 38 of the RFCTLARR Act 2013 is unambiguous: possession of land acquired under the Act shall be taken only after the full compensation and the rehabilitation and resettlement entitlements have been paid or deposited. This inverts the dependency that the CBA flow assumes. In CBA, possession (M5 SIGNED_LOCKED) is a prerequisite for disbursement (M8) — the land must be in hand before payment releases. In RFCTLARR, payment must precede possession. The current code lumps RFCTLARR with CBA in the unlock gate, checking only award_published and the Form-III window, so an RFCTLARR proposal can be locked for possession before any compensation is paid. This is a statutory violation and, because M8's convergence guard (Pillar 3) requires SIGNED_LOCKED before disbursement, it creates a statutory deadlock: BR-4 says possess before pay, Section 38 says pay before possess, and RFCTLARR plots can therefore never be disbursed through the current convergence logic. 

The resolution is to bifurcate the unlock gate by mode for RFCTLARR. For RFCTLARR, the possession unlock gate must check that the disbursement order for the proposal is in SETTLED or RECONCILED status (compensation paid) and that the R&R entitlements are paid or deposited (in the tribunal where the claim is disputed). The M8→M5 dependency inverts for RFCTLARR: the disbursement order is created and finance-concurred and the actual bank payment is executed first, and only then does the 

IV 

M5 Physical Possession — Production Review & Mode-Wise SOP 

possession unlock gate open. This requires the convergence guard (Pillar 3) to be modeaware too — for RFCTLARR, Pillar 3 is satisfied by payment_recorded (the disbursement order is SETTLED), not by possession SIGNED_LOCKED. The existing DP Pillar-3 bypass in ConvergenceService (which skips Pillar 3 when acqModeStr === 'DP' and a deed_reg_no is present) is the template for this mode-aware convergence. 

###### **F1 fix — invert the M5↔M8 dependency for RFCTLARR** 

For RFCTLARR (acq_mode_id = 2): (a) the possession unlock gate must require payment_recorded (disbursement order SETTLED/RECONCILED) + R&R paid or deposited, not award_published alone; (b) the M8 convergence Pillar 3 must be satisfied by payment_recorded, not by possession SIGNED_LOCKED. This breaks the statutory deadlock. The disbursement order is created and paid first; possession is taken second; the order is then marked fully RECONCILED. Implement the named error ERR_RFCTLARR_PAYMENT_PREREQUISITE that already exists in the docs but is never thrown. 

### **2.4  Finding F2 — Direct Purchase Form-IV Contradiction** 

The M5 user manual (M05_Physical_Possession.md) and the technical doc (possession.md) both state that Direct Purchase bypasses the Form-IV physical possession certificate and the BR-04 gate, because the registered sale deed (deed_reg_no) is itself the act of symbolic possession. The SOP form template (FORM-IV Handing cum Taking) on the other hand has explicit columns for Direct Purchase acreage, suggesting Form-IV is prepared as a record even for DP. The code resolves this contradiction the wrong way: LockPossessionUseCase unconditionally calls createFormIvDocumentInstance with template_code FORM_IV_POSSESSION for every mode including DP, generating a Form-IV possession certificate for a mode whose statute does not require one. The deed_reg_no is not recorded on the possession record as the possession instrument. 

The production-ready resolution, consistent with the user's instruction that DP needs a simple step-by-step flow with no extra proposal, is to treat DP possession as symbolic and deed-based. The possession record for DP carries the deed_reg_no as the possession instrument, the seller_acknowledged flag and seller_signed_name as the sign-off, and a Form-IV is generated only as an internal record (not a statutory vesting certificate) if the colliery manager chooses to prepare one. The DP unlock gate already checks deed_executed (acq_proposal.deed_reg_dt) and payment_recorded, which is correct; the fix is at the lock step, where Form-IV generation must be conditional on mode. 

###### **F2 fix — conditional Form-IV generation at lock** 

In LockPossessionUseCase, wrap the createFormIvDocumentInstance call in a mode check: generate FORM_IV_POSSESSION for CBA (and RFCTLARR if a Form-IV is statutorily required there); for DP, record the deed_reg_no as the possession instrument and make Form-IV generation 

V 

M5 Physical Possession — Production Review & Mode-Wise SOP 

optional (a manager may prepare one as an internal record, but it is not the statutory vesting act). The SIGNED_LOCKED terminal state and the DB trigger that sets poss_status='TAKEN' remain unchanged — they are the convergence signal regardless of how possession was achieved. 

### **2.5  Finding F4 — The Orphan POSSESSION_VERIFIED Event** 

The event registry defines POSSESSION_VERIFIED as a domain event with delivery mode REACTION_SUBSCRIDED and an SSE broadcast, and describes it as the signal that syncs the POSSESSION_TAKEN manual milestone. The consumer exists: processDomainEvent.job.ts lines 484-498 call manualMilestoneService.recordMilestone for the POSSESSION_TAKEN milestone when the event arrives. But a grep across the entire source tree finds zero publishers of POSSESSION_VERIFIED. The database trigger trg_possession_locked does emit a Postgres LISTEN/NOTIFY on the possession_verified channel when a record transitions to SIGNED_LOCKED, but there is no Node.js subscriber listening on that channel anywhere in src/. The event is therefore orphaned: it is defined, it is consumed, but it is never produced, and the POSSESSION_TAKEN milestone is never recorded through the application layer. This violates the registry's own Zero Orphan Events guarantee. 

The consequence is that the citizen-facing portal and the milestone timeline never reflect the POSSESSION_TAKEN milestone automatically; it must be recorded manually or not at all. The fix is to publish the event from the LockPossessionUseCase at the moment the record transitions to SIGNED_LOCKED, passing the proposal_id, the schedule_ids, and the locked_ts. The existing consumer then records the milestone without any further change. The pg_notify path can be retained as a belt-and-braces secondary trigger, but the primary publication must come from the application layer so it carries the actor and the audit context. 

###### **F4 fix — publish POSSESSION_VERIFIED from LockPossessionUseCase** 

At the end of LockPossessionUseCase.execute, after the record is set to SIGNED_LOCKED and the DB trigger has run, call EventBus.publish('POSSESSION_VERIFIED', { proposal_id, schedule_ids, locked_ts, actor }). The consumer in processDomainEvent.job.ts already handles it. Optionally add a Node LISTEN on the possession_verified Postgres channel as a secondary path, but the application-layer publish is the primary fix and is sufficient on its own. 

### **2.6  Findings F5 & F6 — The Dead Spine and Dead Use-Cases** 

The codebase contains two parallel state machines for possession that do not agree. The first is the 7-state record.status column machine described in Section 2.1, which the 

VI 

M5 Physical Possession — Production Review & Mode-Wise SOP 

use cases write directly. The second is a 9-state workflow-spine flow called possessionFlow, defined in possession.flow.ts with states PendingSurvey, SurveyScheduled, PillarsErected, GeodesicValidated, JointInspectionPending, SignedCollector, SignedProjectOfficer, SignedLocked, and Superseded. This spine flow is registered in the workflow registry, and a fully-implemented 202-line AdvancePossessionWorkflowUseCase exists to advance it. But the advance use-case is never exported from the possession DI module, has no API route, and is called by no component. It is dead code. The two machines share only the terminal name SignedLocked; there is no adapter between them. 

The same fate befell GenerateFormIvCertificateUseCase, which is a complete implementation (223 lines) of real Form-IV docx generation using the FormIVPossessionResolver, the DocxGeneratorEngine, and the BoundaryDemarcationService pillar-sequence verifier. It is never registered in DI, has no API route, and is invoked by no UI. Instead, LockPossessionUseCase creates a placeholder document instance with the id DOC-FORM-IV-{timestamp} via createFormIvDocumentInstance, which inserts a row but does not render any actual document. The real generator is orphaned while a stub runs in its place. The MobileFieldCaptureModal in the frontend suffers the same fate: it ships hardcoded mock GPS traces, a fake device id, and fake officer names, and is never imported by the workspace view. 

###### **F5/F6 fix — retire the dead spine, wire the real generator** 

Two actions. (a) Delete the 9-state possessionFlow and AdvancePossessionWorkflowUseCase, or formally mark them deprecated; the 7-state record.status machine is the single source of truth. Update the StageProgressLine and UnifiedWorkflowTimeline components to render against the 7- state machine, not the dead spine. (b) Wire GenerateFormIvCertificateUseCase into the lock flow (or call it from LockPossessionUseCase after the placeholder is created) so that a real Form-IV docx is rendered and stored, replacing the DOC-FORM-IV-{timestamp} stub. Remove the mock MobileFieldCaptureModal or replace its mock data with real device-registration and offline-sync data. 

### **2.7  Finding F7 — No Runtime Verification Checklist** 

The codebase has a generic checklist engine (the chklist_requirement_rule, chklist_submission, and chklist_entity_context tables, with CHECKLIST_ITEM_SUBMITTED and CHECKLIST_STAGE_SATISFIED events), and it has possession-tagged checklist items in the seed data: POSSESSION_MOUZA_UTILIZATION_PLAN, POSSESSION_TENANCY_RATE_PROOF, POSSESSION_GOVT_RATE_PROOF, and 

VII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

POSSESSION_FOREST_RATE_PROOF. But these items are all CBA-only (acq_mode_id: 1 in their show_if rules) and they are attached to the LAND_SCHEDULE module's approval step, not to the M5 possession runtime. There is no checklist gate at dispatch, at capture, at geotag verification, or at lock. The structure_check JSON on the possession record (an array of per-structure statuses: DEMOLISHED, VACATED, STANDING, NOT_FOUND) is a hard gate at lock (it blocks if any structure is STANDING), but it is not a staged or per-mode verification checklist. 

The user's instruction is explicit that CBA mode must do verification with a checklist before physical possession is done. This requires building a runtime checklist gate for CBA at the possession-proposal stage, reusing the existing checklist engine but binding it to MODULE_CODES.POSSESSION and gating the dispatch (or the lock) on CHECKLIST_STAGE_SATISFIED. The simplified DP and RFCTLARR flow deliberately does not have a checklist — those modes take possession directly once their statutory preconditions (deed + payment for DP; payment + R&R for RFCTLARR) are met. The checklist is a CBA-specific gate, and the design in Part II specifies its items. 

VIII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **3.  Per-Mode Statutory Review — Documentation vs Implementation** 

This section compares what the ECL documentation and the statutory SOPs require for possession in each primary mode against what the M5 code actually does. The three primary modes — CBA, RFCTLARR, and Direct Purchase — are the ones the user has asked to harden; the other modes (Government Transfer, Lease, Forest Diversion) are secondary and follow the same bifurcation logic with their own deed-based preconditions. The table is the single most important artifact in Part I: it shows, mode by mode, where the statute and the code diverge. 

### **3.1  Mode-by-Mode Comparison** 

|**Mode**|**Statute &**<br>**section**|**Docs require**|**Code does**|**Verdict**|
|---|---|---|---|---|
|CBA (1)|CBA Act<br>1957 §§9, 10,<br>11, 12|Section 11 gazette vesting →<br>award → Form-IV on 10<br>₹<br>stamp, dual-signed (Mine<br>Manager + District<br>Collector); 7-Point Unlock<br>Gate incl. S11|Single staircase; s11_notified<br>computed by gate but NOT a<br>blocker; Form-IV generated;<br>Collector sign required at<br>lock|Partial —<br>S11 gate<br>silently<br>unenforce<br>d (F3)|
|RFCTLA<br>RR (2)|RFCTLARR<br>Act 2013<br>§§19, 25, 38,<br>42|Section 38: possession<br>ONLY after 100%<br>compensation + R&R<br>paid/deposited; §25 12-<br>month lapsing; §42 post-<br>award lapsing|Same CBA staircase; gate<br>checks award_published<br>only; §38 absent;<br>ERR_RFCTLARR_PAYME<br>NT_PREREQUISITE never<br>thrown; §25 watchdog exists<br>(manual), §42 absent|Fail —<br>statutory<br>deadlock<br>(F1)|
|Direct<br>Purchase<br>(6)|Indian Stamp<br>Act 1899 +<br>Registration<br>Act; CNT Act<br>§49<br>(Jharkhand)|Symbolic possession at/after<br>deed registration; Form-IV<br>prepared as record (per SOP<br>form) OR bypassed (per user<br>manual); seller<br>acknowledgment; mutation|Full physical staircase; Form-<br>IV generated<br>unconditionally; seller fields<br>required; deed_reg_no not<br>recorded as possession<br>instrument|Fail —<br>Form-IV<br>contradict<br>ion (F2)|
|Govt<br>Transfer<br>(3)|Conveyance<br>deed<br>execution|Conveyance deed executed;<br>Form-II only if patta claims|Deed check in gate; Form-II<br>conditional; no<br>Collector/Seller sign at lock|Pass<br>(secondar<br>y)|
|Lease<br>Govt (4)|Lease deed<br>execution|Lease deed executed; Form-II<br>only if patta claims|Same as Govt Transfer|Pass<br>(secondar<br>y)|



IX 

M5 Physical Possession — Production Review & Mode-Wise SOP 

|**Mode**|**Statute &**<br>**section**|**Docs require**|**Code does**|**Verdict**|
|---|---|---|---|---|
|Forest|Forest|Conveyance deed + Stage-II|Gate checks deed +|Pass|
|Diversion|Conservation|forest clearance (edx|FCA_STAGE_II; no extra|(secondar|
|(5)|Act 1980;<br>MoEFCC|FCA_STAGE_II<br>APPROVED)|sign at lock|y)|
||Stage-II||||



### **3.2  The RFCTLARR Section 38 Deadlock in Detail** 

The RFCTLARR deadlock deserves a dedicated explanation because it is the single defect that makes the module non-compliant for an entire acquisition mode. The RFCTLARR Act Section 38 states that possession shall not be taken until the full compensation and the R&R entitlements have been paid or, where the person is not traceable or refuses to receive it, deposited in the tribunal. This is a payment-beforepossession statute. The M8 disbursement convergence guard (Pillar 3), however, requires that the land be in possession (M5 SIGNED_LOCKED) before a disbursement order can be released. For CBA this is correct: possess first, then pay. For RFCTLARR the two rules are mutually exclusive — the land cannot be possessed until it is paid, and it cannot be paid until it is possessed. 

The deadlock is invisible to the user today because the M5 unlock gate does not enforce Section 38 (it lets RFCTLARR proposals be possessed on award_published alone), and the M8 convergence guard does not enforce Pillar 3 for RFCTLARR specifically. The result is that an RFCTLARR plot can be possessed before payment (violating Section 38) and then paid (satisfying the broken convergence), or it can be stuck in a state where neither gate recognises the correct order. The fix is to make both gates mode-aware: for RFCTLARR, the M5 gate requires payment first, and the M8 Pillar 3 is satisfied by payment_recorded rather than by possession. This inverts the dependency cleanly and respects the statute. 

### **3.3  Documentation Contradictions Found** 

The review surfaced three contradictions between the ECL documentation files themselves, which the production design must reconcile. First, the M05 user manual states that DP bypasses Form-IV in favour of the registered deed, while the SOP form template (FORM-IV Handing cum Taking) has explicit Direct Purchase acreage columns, implying Form-IV is prepared for DP. The production design resolves this by treating the deed as the statutory possession instrument for DP and the Form-IV as an optional internal record, which satisfies both readings. Second, the M05 manual names the error ERR_RFCTLARR_PAYMENT_PREREQUISITE but no code throws it; the design 

X 

M5 Physical Possession — Production Review & Mode-Wise SOP 

implements it. Third, the technical doc possession.md distinguishes Physical Handover (CBA Section 10 / RFCTLARR Section 16 statutory vesting) from Symbolic Handover (DP registered deed), but the code's PossessionHandoverType enum (PHYSICAL / SYMBOLIC) is never set from the mode at runtime; the design sets it automatically. 

XI 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **4.  UI/UX Gap Analysis** 

This section catalogues the UI/UX gaps that block production readiness. The frontend investigation found that only one of the eleven possession UI components is genuinely mode-aware, that no checklist component exists, that no simplified path exists for DP or RFCTLARR, and that several active screens ship hardcoded mock data or broken empty states. The gaps are grouped into four categories: mode-awareness gaps, missing components, hardcoded stubs, and broken interactions. 

### **4.1  Mode-Awareness Gaps** 

The SignLockPossessionModal is the only component that branches on acquisition mode: it shows a District Collector paper sign-off card for CBA and RFCTLARR, a Seller Physical Handover card for Direct Purchase, and an info banner for Government, Lease, and Forest modes. Every other component — the Dispatch Wizard, the Field Inspection modal, the Record Collector Sign modal, the workspace status badges, the plot schedule table, the documents tab — is identical for all modes. The Record Collector Sign modal is shown for every mode at CAPTURED or GEOTAG_VERIFIED status, even though only CBA and RFCTLARR require a Collector signature; a DP or Government user is prompted to record a Collector sign-off that the lock step will then ignore. The workspace silently defaults acqModeId to CBA (1) when the gate lookup fails to return a mode, which would wrongly show the Collector card in the SignLock modal. 

|**Component**|**Mode-**<br>**aware?**|**Gap**|
|---|---|---|
|SignLockPossessionModal|Yes (the only<br>one)|Correct — Collector/Seller/Govt branching|
|DispatchWizardModal|No|Same 3-step wizard + CBA-shaped gate for all modes|
|FieldInspectionModal|No|Same GPS + structure capture for all modes|
|RecordCollectorSignModal|No|Shown for ALL modes; only CBA/RFCTLARR need it|
|PossessionWorkspaceView|Partial|acq_mode_id silently defaults to CBA(1) on gate failure|
|PossessionOverviewTab|No|Plot table identical for all modes; no mode context|
|PossessionDocumentsTab|No|Form-II/III badges hardcoded green regardless of data|
|StateBadge|No|No possession statuses in DEFAULT_STATE_META;<br>no semantic colours|
|StageProgressLine|No|Fed dead 9-state spine codes, not the live 7-state machine|
|MobileFieldCaptureModal|No|Dead code; mock data; never imported|
|PossessionListView|No|"Dispatch Team" button always dispatches rows[0]<br>regardless of selection|



XII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

### **4.2  Missing Components** 

Three components that the production design requires do not exist in the current frontend. First, there is no simplified possession screen for DP and RFCTLARR — the user's explicit ask for a simple step-by-step flow. The current Dispatch Wizard is a threestep CBA-shaped flow with a gate check, a plot selector, and an officer assignment; it does not collapse to a single guided screen for modes that do not need a formal proposal. Second, there is no checklist component bound to MODULE_CODES.POSSESSION. The reusable checklist infrastructure (ChecklistActionDrawer, ChecklistTab) exists but is registered only for LAND_SCHEDULE. Third, there is no CBA possession-proposal creation dialog; proposal creation lives in M2, and the possession workspace inherits the proposal rather than letting the land officer assemble a possession-specific schedule of plots. 

### **4.3  Hardcoded Stubs and Mock Data** 

Several active screens contain hardcoded values that must be replaced with real data before production. The RecordCollectorSignModal prefills the Collector name as Dr. A. Banerjee and the designation as District Collector & District Magistrate — a fake signatory that an inattentive officer could lock in. The DispatchWizardModal hardcodes the purpose of possession as Coal Mining & Associated Surface Operations, the authorized mobile device as MOBILE-A1923 (Android 14, last sync 3m ago), and falls back to schedule_ids: [1] (plot id 1) when the user deselects every plot, silently dispatching against the wrong plot. The PossessionDocumentsTab hardcodes Form-II as Verified in M3 (Signed), FormIII as 21d Window Cleared and 0 Active Grievances, and a Form-III publication id of PUB-FORM-III-CBA-TRANSPARENCY — all green regardless of the actual M3 data. The LockPossessionUseCase creates the Form-IV document instance as DOC-FORM-IV{timestamp}, a placeholder id with no rendered document behind it. 

### **4.4  Broken Interactions** 

Five interactions are broken or inconsistent. The Record Field Inspection button in the desk actions panel appears at every non-terminal status including AWAITING_DISPATCH when no possession record exists, so the Field Inspection modal is opened with possessionId undefined and posts a capture with no parent record. The StateBadge component has no entries for any possession status, so every possession badge renders in a generic muted style with no semantic colour (no green for SIGNED_LOCKED, no amber for INCOMPLETE, no red for REJECTED). The StageProgressLine and UnifiedWorkflowTimeline are fed the dead 9-state spine flow codes, which never match the actual record.status values, so the progress line likely renders incorrectly. The PossessionListView Dispatch Team button dispatches against rows[0] 

XIII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

regardless of which row the user selected. The PossessionOverviewTab plot table shows Loading plot records... indefinitely when no plots exist, with no real empty state. 

###### **The production UI must be bifurcated at the workspace entry** 

The single highest-leverage UI change is to bifurcate the possession workspace entry by mode. When a DP or RFCTLARR proposal is opened, the workspace shows the simplified 4-step guided flow (Section 6). When a CBA proposal is opened, it shows the formal 8-step flow with the possession-proposal creation, the 7-point gate, and the verification checklist (Section 7). The same possession.record entity and the same SIGNED_LOCKED terminal state back both flows; only the screens and the gates differ. This one change eliminates most of the mode-awareness gaps in the table above, because each flow's components are built mode-correct from the start. 

XIV 

M5 Physical Possession — Production Review & Mode-Wise SOP 

XV 

M5 Physical Possession — Production Review & Mode-Wise SOP 

###### **PART II** 

#### **Production-Ready Design** 

## **5.  Design Principle — Bifurcate by Mode** 

The production-ready design rests on a single principle: the possession flow must bifurcate at the workspace entry by acquisition mode, because the three primary modes have fundamentally different statutory bases for possession. CBA possession is a statutory vesting act that requires a formal possession proposal, a gazette notification, a transparency window, and a dual-signed Form-IV on stamp paper. Direct Purchase possession is a symbolic handover effected by the registered sale deed, requiring only a seller acknowledgment and a simple field record. RFCTLARR possession is a statutory taking that may occur only after full compensation and R&R are paid, requiring a paymentverified gate and a Collector sign-off but no formal proposal. Forcing all three through one CBA-shaped staircase is the root cause of every finding in Part I. 

The bifurcation is implemented at two layers. At the backend, the unlock gate and the lock use-case become mode-aware (the gate checks mode-specific preconditions; the lock generates the mode-appropriate instrument and collects the mode-appropriate signatures). At the frontend, the possession workspace opens into one of two flows based on the proposal's acquisition mode: the Simplified Flow for DP and RFCTLARR, and the Formal Flow for CBA. Both flows write to the same possession.record entity and terminate in the same SIGNED_LOCKED state, so the downstream M8 convergence guard, the Form-D ledger, and the citizen portal need no change — they consume the terminal state, not the path that reached it. 

### **5.1  The Two Flows at a Glance** 

||**Simplified Flow (DP & RFCTLARR)**|**Formal Flow (CBA)**|
|---|---|---|
|Modes|DP (6), RFCTLARR (2)|CBA (1)|
|Possession<br>proposal|Not required — plots taken directly<br>from the land schedule|Required — select plots into a<br>possession schedule|
|Unlock gate|DP: deed + payment; RFCTLARR:<br>payment + R&R paid/deposited|7-Point Gate: S11 gazette, award, Form-<br>III window, grievances, Form-II,<br>encroachment, freeze baseline|
|Verification<br>checklist|None|Required — CBA possession checklist<br>(8 items)|
|Field capture|Simple: GPS boundary + photos +<br>structure status|Full: GPS trace + pillars + structures +<br>freeze-diff|
|Sign-off|DP: seller acknowledgment;<br>RFCTLARR: Collector sign|Dual: Mine Manager + District<br>Collector|



XVI 

M5 Physical Possession — Production Review & Mode-Wise SOP 

||**Simplified Flow (DP & RFCTLARR)**|**Formal Flow (CBA)**|
|---|---|---|
|Form-IV|DP: optional internal record;|Mandatory — on 10 stamp paper,<br>₹|
||RFCTLARR: generated|dual-signed|
|Steps|4 guided steps|8 formal steps|
|Target time|Under 10 minutes per plot|1–2 field days per proposal|
|Terminal state|SIGNED_LOCKED|SIGNED_LOCKED|



###### **One entity, two paths, one terminal state** 

Both flows write to possession.record and both end in SIGNED_LOCKED. The M8 convergence guard, the Form-D ledger, the citizen portal, and the POSSESSION_VERIFIED milestone all consume the terminal state. The bifurcation is therefore additive: it adds mode-specific screens and gates without requiring any downstream consumer to change. This keeps the blast radius of the production hardening small and auditable. 

XVII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **6.  Simplified Physical Possession Flow — DP & RFCTLARR** 

This section specifies the simplified step-by-step physical possession flow for Direct Purchase and RFCTLARR modes. The user's instruction is explicit: in these modes the plots do not need any extra proposal for verification, and the flow must be simple enough to work very easily, with all edge cases handled. The flow has four guided steps, takes a field officer under ten minutes per plot, and requires no formal possession proposal, no verification checklist, and no dual-signed Form-IV (though a Form-IV may be generated for RFCTLARR as a statutory record). The plots are taken directly from the proposal's existing land schedule. 

### **6.1  Preconditions** 

Before the simplified flow can be started, the proposal must satisfy its mode-specific statutory precondition. For Direct Purchase, the sale deed must be registered (acq_proposal.deed_reg_dt is set and deed_reg_no is present) and the disbursement order for the purchase consideration must be SETTLED or RECONCILED — the land has been paid for. For RFCTLARR, the disbursement order must be SETTLED or RECONCILED (full compensation paid) and the R&R entitlements must be paid or deposited in the tribunal where the claim is disputed. The unlock gate (check_unlock_gate) enforces these; if a precondition is not met, the Start Possession button is disabled and the gate card shows the specific blocker (for example, Deed not yet registered or Compensation not yet disbursed — RFCTLARR §38). 

###### **RFCTLARR §38 is the gate, not a checklist** 

For RFCTLARR, the Section 38 payment-before-possession rule is enforced by the unlock gate, not by a checklist. The officer does not tick a box saying payment is done; the gate reads the disbursement order status directly. This is deliberate: statutory preconditions must be machineverified from the system of record, not self-attested, so they cannot be bypassed by a checkbox click. 

### **6.2  The Four Steps** 

The simplified flow is a single guided screen with four steps, presented as a vertical stepper. The officer moves through them in order; each step validates before the next is enabled. The screen replaces the current three-step Dispatch Wizard and the separate Field Inspection, Geotag, and Sign-Lock modals for DP and RFCTLARR — everything happens on one page. 

XVIII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

##### **Step 1 — Select Plots** 

The officer opens the possession workspace for a DP or RFCTLARR proposal. The screen shows the proposal's land schedule as a selectable list of plots (plot no, mouza, JL no, area, current poss_status). The officer selects the plots to be possessed today — typically all plots whose poss_status is PENDING. Plots that are already TAKEN are shown greyed out and unselectable. Plots that are DROPPED or in Annexure-B are hidden. A running total of selected area is shown. The officer clicks Next. No possession proposal entity is created; the selected schedule_ids are carried in the workspace state for the remaining steps. 

##### **Step 2 — Capture Field Evidence** 

The officer (or the surveyor in the field) records the field evidence for the selected plots. This step captures three things, all on one screen: the GPS boundary trace (walked or driven around the plot perimeter, with accuracy shown live; alternatively a GeoJSON or KML import, or a browser GPS detect for a single point), one or more site photographs with captions, and the status of each structure on the plot (DEMOLISHED, VACATED, STANDING, NOT_FOUND) with a remark. The structure status is the only hard gate in this step: if any structure is marked STANDING, the officer must either re-mark it (after demolition or vacation) or record an incomplete_reason and a follow-up date, which leaves the record in INCOMPLETE rather than proceeding. The step saves a draft to the possession.record as it goes, so a field interruption does not lose the capture. 

##### **Step 3 — Verify Geotag** 

The officer clicks Verify. The system runs the geofence validation (the GPS trace is checked against the plot boundary from the land schedule; the closure error of the trace is checked against the 0.50-metre geodesic tolerance). If the trace passes, the record advances to GEOTAG_VERIFIED and the step shows a green check. If the trace fails (the walked perimeter does not match the plot boundary, or the closure error exceeds tolerance), the step shows the specific failure and the officer returns to Step 2 to re-walk the boundary or correct the import. A force-override is available to a Manager role for genuine survey disputes, audit-logged, but it is never the default path. 

##### **Step 4 — Sign & Lock** 

The officer (or the competent signatory) completes the sign-off. For Direct Purchase, the screen shows the seller acknowledgment: seller_acknowledged (a checkbox), seller_signed_name, seller_signed_date, and an optional seller_proof_file_id (a scanned acknowledgment). For RFCTLARR, the screen shows the District Collector sign-off: collector_signed, collector_signed_name, collector_designation, collector_signed_date, and collector_proof_file_id (the scanned Collector memo). The Mine Manager signature 

XIX 

M5 Physical Possession — Production Review & Mode-Wise SOP 

(manager_signature_text) is universal. On confirm, the record transitions to SIGNED_LOCKED, the DB trigger sets poss_status='TAKEN' on the selected plots, the POSSESSION_VERIFIED event is published, and the terminal banner appears. For RFCTLARR, a Form-IV is generated as a statutory record; for DP, a Form-IV is generated only if the manager opts in (it is an internal record, not a statutory vesting certificate). 

### **6.3  Step Summary** 

|**Ste**|**Action**|**Status after**|**Hard gate**|**Target**|
|---|---|---|---|---|
|**p**||||**time**|
|1|Select plots from land schedule|(workspace<br>state)|None — plots must be<br>PENDING|1 min|
|2|Capture GPS + photos + structure<br>status|CAPTURED /<br>INCOMPLETE|No structure may be<br>STANDING (else<br>INCOMPLETE)|5 min|
|3|Verify geotag (geofence + closure)|GEOTAG_VER<br>IFIED|Closure ≤ 0.50 m;<br>geofence match|1 min|
|4|Sign & lock (seller for DP / Collector<br>for RFCTLARR)|SIGNED_LOC<br>KED|Mode-specific sign-off<br>fields present|2 min|



### **6.4  Edge Cases for the Simplified Flow** 

The user asked for all edge cases handled. The simplified flow handles eight edge cases, each with a defined resolution that keeps the record auditable and the plot's poss_status truthful. 

|**Edge case**|**Resolution**|
|---|---|
|Encroachment found on the plot<br>during capture|The officer records the encroachment via the encroachment flow<br>(RecordEncroachmentUseCase) before locking. The lock is blocked<br>until the encroachment is resolved (zeroEncroachments guard).<br>Possession of that plot is deferred; other selected plots in the same<br>session can proceed.|
|Disputed plot (succession or<br>partition pending)|The officer deselects the disputed plot in Step 1. If the dispute is on<br>the tribunal track, the plot's poss_status stays PENDING until the<br>tribunal resolves; the compensation is deposited in the tribunal per<br>RFCTLARR §38, and possession is taken after the deposit and the<br>tribunal order.|
|Partial possession — some plots<br>ready, some not|The officer selects only the ready plots in Step 1 and completes the<br>flow for them. The not-ready plots remain PENDING and are<br>possessed in a later session. Each session creates its own<br>possession.record; the proposal's overall possession progress is the<br>count of TAKEN plots over the total.|



XX 

M5 Physical Possession — Production Review & Mode-Wise SOP 

|**Edge case**|**Resolution**|
|---|---|
|Structure still standing (cannot be<br>demolished yet)|Step 2 marks the structure STANDING with an incomplete_reason<br>and a follow-up date. The record lands in INCOMPLETE, not<br>CAPTURED. The officer returns after demolition/vacation, updates<br>the structure status, and proceeds. The plot is not possessed until the<br>structure is cleared.|
|GPS capture fails (no signal,<br>device dead, offline)|The officer records the capture offline on the registered mobile<br>device (the offline-sync path,<br>SyncPossessionOfflineCaptureUseCase, with Ed25519-signed<br>payload). The capture syncs when connectivity returns. If no mobile<br>device is available, the officer records a paper field note and a<br>Manager creates the record from the note with a paper-capture<br>remark (audit-logged).|
|Geofence mismatch (walked<br>perimeter does not match plot<br>boundary)|Step 3 fails with the specific mismatch shown. The officer re-walks<br>the boundary (Step 2). If the plot boundary in the land schedule is<br>itself wrong (a survey error), the officer escalates to the Land<br>Records correction flow (M2); possession is deferred until the<br>boundary is corrected. A Manager force-override is available only<br>for genuine survey disputes, audit-logged.|
|Seller refuses to acknowledge<br>(DP) or Collector memo delayed<br>(RFCTLARR)|The record stays in GEOTAG_VERIFIED. For DP, if the seller<br>refuses, the deed registration itself is the legal possession; the officer<br>records the deed_reg_no as the possession instrument and locks with<br>a manager-only signature and a remark Seller did not acknowledge;<br>deed registration is the statutory act. For RFCTLARR, if the<br>Collector memo is delayed, the record waits; the Collector sign is a<br>statutory prerequisite for RFCTLARR possession and cannot be<br>bypassed.|
|Re-possession needed after<br>supersession (boundary corrected<br>after lock)|The SupersedePossessionRecordUseCase creates an amendment<br>record in AWAITING_DISPATCH, marks the old record<br>superseded_by, and the officer runs the simplified flow again on the<br>new record. The old SIGNED_LOCKED record and its Form-IV<br>remain in the audit trail; the new record becomes the authoritative<br>one. The plot's poss_status is reset to PENDING by the supersession<br>and set to TAKEN again on the new lock.|



###### **Why DP and RFCTLARR share the simplified flow** 

DP and RFCTLARR share the simplified flow because, despite their different statutes, both take possession of plots that already exist on the land schedule without needing a separate possessionproposal entity, and both have a single mode-specific sign-off (seller for DP, Collector for RFCTLARR) rather than a dual CBA sign-off. The only difference between them is the precondition gate (deed + payment for DP; payment + R&R for RFCTLARR) and the sign-off party in Step 4. The four-step screen handles both by branching only at the gate and the sign-off, keeping the rest identical and simple. 

XXI 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **7.  CBA Possession Proposal + Checklist Flow** 

This section specifies the formal physical possession flow for CBA mode. The user's instruction is explicit: in CBA mode a possession proposal must be created with a schedule of plots, a verification checklist must be completed, and finally the physical possession is done. The flow has eight formal steps, takes one to two field days per proposal, and produces a dual-signed Form-IV on stamp paper as the statutory vesting certificate. This is the flow the current code was built around, so much of it exists; the production hardening adds the missing possession-proposal creation step, the runtime checklist gate, the enforced Section 11 gate, and the real Form-IV generation. 

### **7.1  Preconditions** 

Before the CBA flow can start, the proposal must have its Section 9 declaration gazetted (the land is vested in the Central Government), its Section 11 notice published (the notice to take possession), and its compensation award published by the M4 payroll module (AwardPublished status). These are the statutory prerequisites for CBA possession under the Coal Bearing Areas Act. The unlock gate checks all three; the Section 11 gate (s11_notified) is the one currently computed-but-not-enforced, and the production hardening promotes it to a hard blocker (Finding F3). 

### **7.2  The Eight Steps** 

##### **Step 1 — Create the Possession Proposal** 

The Area Land Officer opens the possession workspace for a CBA proposal and clicks Create Possession Proposal. A dialog opens showing the proposal's full land schedule as a selectable table. The officer selects the plots to be included in this possession proposal — typically a contiguous batch that will be possessed together in one field operation — and assigns a possession proposal reference (auto-generated, format PP/<projCd>/<seq>, for example PP/PRJ0001/0003). The selected plots' schedule_ids are recorded against the possession proposal; the proposal is the scheduling artefact that ties a specific field operation to a specific set of plots. This step does not exist in the current code (the workspace inherits the M2 proposal directly); it is a new lightweight artefact stored as a row on acq_proposal or a new possession_proposal table, referencing the selected schedule_ids. 

##### **Step 2 — Pass the 7-Point Unlock Gate** 

The possession proposal must pass the 7-Point Unlock Gate before a field team can be dispatched. The gate is the existing check_unlock_gate, hardended to enforce all seven points as blockers. The seven points are: (1) Section 11 gazette notification published 

XXII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

(s11_notified — currently not enforced, Fix F3), (2) compensation award published by M4 (award_published), (3) the 21-day Form-III transparency window cleared (window_cleared), (4) zero active grievances, (5) Form-II signed where the mode requires it (CBA requires it unconditionally), (6) zero active encroachments on the selected plots, (7) the satellite freeze baseline established (the structure snapshot date from which demolition/vacation is measured). Each point is shown as a card with a green check or a red blocker; the Dispatch button is enabled only when all seven are green. 

|**#**|**Gate point**|**Source**|**Currently**|
|---|---|---|---|
||||**enforced?**|
|1|Section 11 gazette notification<br>published|acq_proposal.s11_gazette_ref /<br>s11_notified|No — computed but<br>not a blocker (F3)|
|2|Compensation award published (M4)|payroll state = AwardPublished|Yes|
|3|21-day Form-III transparency window<br>cleared|form_iii publication + window|Yes|
|4|Zero active grievances|grievance count on proposal|Yes|
|5|Form-II signed (CBA unconditional)|M3 form_ii_instance status|Yes|
|6|Zero active encroachments on selected<br>plots|encroachment active count|Yes (at lock, not at<br>dispatch)|
|7|Satellite freeze baseline established|freeze baseline date on structures|Partial|



##### **Step 3 — Complete the Verification Checklist** 

Before dispatch, the officer completes the CBA Possession Verification Checklist. This is the runtime checklist the user explicitly asked for, bound to MODULE_CODES.POSSESSION and gated on CHECKLIST_STAGE_SATISFIED before dispatch is allowed. The checklist reuses the existing chklist engine but with eight possession-specific items, each with a defined evidence source and an officer who attests it. The checklist does not exist in the current runtime; it is a new gate built on existing infrastructure. The eight items are specified in Appendix C. 

The checklist is CBA-only. DP and RFCTLARR do not have a possession checklist — their statutory preconditions are machine-verified by the unlock gate (deed + payment for DP; payment + R&R for RFCTLARR), not self-attested by an officer. The checklist is shown only when the proposal's acquisition mode is CBA. Each item requires either a document attachment (a file_id) or an officer attestation (a checkbox with the officer's name and timestamp); the CHECKLIST_STAGE_SATISFIED event fires when all eight are complete, and only then does the Dispatch button enable. 

XXIII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

##### **Step 4 — Dispatch the Field Team** 

The officer dispatches the field team to the selected plots. The Dispatch Wizard (existing) captures the assigned surveyor (from the UserSelect with roleFilter surveyor), the purpose of possession, and the authorized mobile device. The possession.record is created in DISPATCHED status. A surveyor notification is sent. This step exists in the current code and needs only the removal of the hardcoded purpose-of-possesson string and the mock device id, replaced with real data. 

##### **Step 5 — Capture Field Evidence** 

The surveyor records the full field evidence: the GPS boundary trace (walked perimeter, with pillar sequence for demarcated plots), the demarcation pillar positions (pillar_name, lat, lon, accuracy, remarks), site photographs with captions, the structure status for each PAF structure (DEMOLISHED, VACATED, STANDING, NOT_FOUND) with remarks, and where applicable the freeze-diff against the baseline. This is the existing FieldInspectionModal; the production version removes the mock GPS data, ensures the modal always has a parent possession record (Fix for the AWAITING_DISPATCH-norecord bug), and supports the offline mobile capture path with real device registration. 

##### **Step 6 — Verify Geotag and Geodesic Closure** 

The surveyor or officer verifies the geotag. The system runs the geofence validation (GPS trace vs plot boundary) and the geodesic closure check (the pillar sequence must close within 0.50 metres, verified by the BoundaryDemarcationService). If both pass, the record advances to GEOTAG_VERIFIED. If the closure error exceeds tolerance, the officer re-surveys the pillars. This step exists; the production version ensures the geodesic guard reads the correct column (the current spine guard has a column-name bug reading gps_trace into pillars; the module-local guard is correct and should be the one used). 

##### **Step 7 — Record the Collector Sign-Off** 

The District Collector (or the delegated competent authority) signs the possession memorandum on paper. The officer records the paper sign-off: collector_memo_no, collector_memo_date, collector_name (real, not the hardcoded Dr. A. Banerjee), collector_designation, and the scanned proof file. This step exists as the RecordCollectorSignModal; the production version removes the hardcoded Collector name and gates the modal to CBA and RFCTLARR only (it should not appear for DP or Government modes). 

##### **Step 8 — Sign, Lock, and Generate Form-IV** 

The Mine Manager and the Collector complete the dual sign-off. The SignLockPossessionModal (existing, mode-correct for CBA) captures the 

XXIV 

M5 Physical Possession — Production Review & Mode-Wise SOP 

manager_signature_text and confirms the collector_signed fields from Step 7. On confirm, the record transitions to SIGNED_LOCKED, the DB trigger sets poss_status='TAKEN' on the selected plots, the POSSESSION_VERIFIED event is published (Fix F4), and the real Form-IV is generated (Fix F6 — the GenerateFormIvCertificateUseCase is wired in, replacing the DOC-FORM-IV-{timestamp} placeholder). The Form-IV is a docx rendered from the Form-IV-Template.docx via the FormIVPossessionResolver, carrying the plot schedule table, the demarcation pillar table, the gazette reference, and the signature blocks. The terminal banner appears, signalling M8 that Pillar 3 (possession) is satisfied. 

### **7.3  Step Summary** 

|**Ste**|**Action**|**Status after**|**New / exists?**|
|---|---|---|---|
|**p**||||
|1|Create possession proposal + select plots|(proposal created)|NEW — possession-<br>proposal artefact|
|2|Pass 7-Point Unlock Gate|(gate checked)|Exists; harden S11 +<br>encroachment at dispatch|
|3|Complete CBA verification checklist (8<br>items)|CHECKLIST_STAGE<br>_SATISFIED|NEW — runtime checklist<br>gate|
|4|Dispatch field team|DISPATCHED|Exists; remove hardcoded<br>strings|
|5|Capture field evidence (GPS + pillars +<br>structures)|CAPTURED /<br>INCOMPLETE|Exists; remove mock data,<br>fix no-record bug|
|6|Verify geotag + geodesic closure|GEOTAG_VERIFIED|Exists; use correct guard|
|7|Record Collector paper sign-off|(no status change)|Exists; remove hardcoded<br>Collector name|
|8|Sign & lock + generate real Form-IV|SIGNED_LOCKED|Exists; wire real generator<br>+ publish event|



### **7.4  Edge Cases for the CBA Flow** 

The CBA flow handles the same eight edge cases as the simplified flow (encroachment, disputed plot, partial possession, standing structure, GPS failure, geofence mismatch, sign-off delay, supersession) with one CBA-specific addition: the tribunal deposit. When a CBA claim is disputed and on the tribunal track, the compensation is deposited with the tribunal under CBA Section 13(5)/14(1), and possession of that specific plot is taken only after the tribunal order. The possession proposal excludes the disputed plot; the plot's poss_status remains PENDING until the tribunal resolves and the deposit is recorded. The other plots in the proposal proceed normally. 

XXV 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **8.  Critical Fixes — Consolidated** 

This section consolidates the eight fixes from Part I into a single actionable list, each with the exact code location, the change, and the verification. These are the hardening changes that must ship before the module is production-ready, independent of the two new flows. The flows (Sections 6 and 7) build on top of a correctly-hardened baseline. 

|**Fi**<br>**x**|**What**|**Where**|**Verification**|
|---|---|---|---|
|F<br>1|RFCTLARR §38: possession gate<br>requires payment_recorded + R&R;<br>M8 Pillar 3 satisfied by payment for<br>RFCTLARR|check_unlock_gate (M78<br>SQL + TS fallback);<br>ConvergenceService Pillar 3|RFCTLARR proposal<br>cannot dispatch until<br>disbursement SETTLED;<br>disbursement Pillar 3<br>passes on<br>payment_recorded for<br>RFCTLARR|
|F<br>2|DP Form-IV: conditional generation;<br>deed_reg_no recorded as possession<br>instrument|LockPossessionUseCase<br>L67-92|DP lock does not generate<br>FORM_IV_POSSESSIO<br>N by default;<br>deed_reg_no on record|
|F<br>3|CBA S11 gate: s11_notified added to<br>v_blockers|check_unlock_gate + TS<br>fallback|CBA proposal without<br>S11 gazette cannot<br>dispatch|
|F<br>4|POSSESSION_VERIFIED event<br>published from<br>LockPossessionUseCase|LockPossessionUseCase.exec<br>ute end|POSSESSION_TAKEN<br>milestone auto-recorded<br>on lock|
|F<br>5|Retire dead 9-state possessionFlow<br>spine; single 7-state machine|possession.flow.ts,<br>AdvancePossessionWorkflo<br>wUseCase,<br>StageProgressLine,<br>UnifiedWorkflowTimeline|Progress line renders 7<br>live states; no dead-code<br>references|
|F<br>6|Wire<br>GenerateFormIvCertificateUseCase;<br>remove DOC-FORM-IV-{timestamp}<br>placeholder; remove mock<br>MobileFieldCaptureModal|possession.di.ts,<br>LockPossessionUseCase,<br>MobileFieldCaptureModal|Real Form-IV docx<br>rendered and stored; no<br>mock modal|
|F<br>7|Build CBA runtime checklist gate (8<br>items) on chklist engine|new checklist rules bound to<br>MODULE_CODES.POSSES<br>SION; gate dispatch on<br>CHECKLIST_STAGE_SATI<br>SFIED|CBA dispatch blocked<br>until 8 checklist items<br>complete|
|F<br>8|Bifurcate workspace by mode; remove<br>hardcoded stubs; add StateBadge<br>colours; fix no-record field-inspection<br>bug|PossessionWorkspaceView,<br>all modals, StateBadge|DP/RFCTLARR show<br>simplified flow; CBA<br>shows formal flow; no<br>fake Collector name|



XXVI 

M5 Physical Possession — Production Review & Mode-Wise SOP 

XXVII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **9.  Status Machine Reconciliation** 

The production design adopts the 7-state record.status machine as the single source of truth and retires the 9-state possessionFlow spine. This section documents the authoritative transition table and the single invariant that every use case must respect: SIGNED_LOCKED is terminal and immutable. 

### **9.1  Authoritative Transition Table** 

|**From**|**To**|**Triggered by**|**Guard**|
|---|---|---|---|
|AWAITING_DISPATCH|DISPATCHED|DispatchPossessionUseC<br>ase|Unlock gate passes for the<br>mode; plots are PENDING|
|DISPATCHED|CAPTURED|RecordWebFieldInspecti<br>onUseCase|GPS trace + structure<br>check recorded|
|DISPATCHED /<br>CAPTURED|INCOMPLETE|Capture/Inspection use<br>case|A structure is STANDING<br>or incomplete_reason set|
|DISPATCHED /<br>CAPTURED /<br>INCOMPLETE /<br>AWAITING_DISPATCH|GEOTAG_VER<br>IFIED|VerifyGeotagUseCase|Geofence matches; closure<br>≤ 0.50 m|
|DISPATCHED /<br>CAPTURED /<br>INCOMPLETE /<br>AWAITING_DISPATCH|REJECTED|Capture/Verify use case|Geofence fail without<br>override; or hard validation<br>fail|
|GEOTAG_VERIFIED /<br>CAPTURED|SIGNED_LOC<br>KED|LockPossessionUseCase|Mode-specific sign-off<br>present; zero<br>encroachments; no<br>STANDING structure|
|SIGNED_LOCKED|(none —<br>terminal)|—|Immutable; every use case<br>rejects mutation|
|(any non-terminal)|AWAITING_DI<br>SPATCH (new<br>record)|SupersedePossessionRec<br>ordUseCase|Old record marked<br>superseded_by; new record<br>created|



### **9.2  The Single Invariant** 

###### **SIGNED_LOCKED is terminal and immutable** 

Every possession use case must reject any mutation when the target record's status is SIGNED_LOCKED. The only way to correct a locked record is supersession: create a new record in AWAITING_DISPATCH, mark the old one superseded_by, and re-run the flow. This invariant is already enforced in the current use cases; the production design preserves it and the bifurcation respects it — both the simplified and the formal flow terminate in SIGNED_LOCKED and neither 

XXVIII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

can be edited after lock. 

XXIX 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **10.  UI/UX Production Design** 

This section specifies the production frontend that delivers the two flows and fixes the UI gaps from Section 4. The design keeps the existing PossessionWorkspaceView as the shell but bifurcates its content by mode at entry, and it adds the two missing components (the simplified flow screen and the CBA checklist) and removes the hardcoded stubs. 

### **10.1  Workspace Entry — Mode Bifurcation** 

When a proposal is opened in the possession workspace, the view reads the acquisition mode from the gate status (with no silent default — if the mode is unknown, the workspace shows an error card, not a CBA assumption). For DP and RFCTLARR, the workspace renders the Simplified Possession panel: the four-step vertical stepper (Select Plots, Capture Evidence, Verify Geotag, Sign & Lock) on a single page, with the gate card showing the mode-specific precondition. For CBA, the workspace renders the Formal Possession panel: the eight-step flow with the Create Possession Proposal button, the 7- Point Gate console, the checklist drawer, and the existing dispatch, capture, verify, collector-sign, and sign-lock modals wired in sequence. Government, Lease, and Forest modes use the simplified flow with their deed-based gate. 

### **10.2  The Simplified Flow Screen (new)** 

A new component, SimplifiedPossessionFlow, renders the four-step stepper for DP and RFCTLARR. Each step is a collapsible panel that validates on expand and locks on completion (a green check and the summary appear; the panel collapses). The screen carries the selected schedule_ids in workspace state across the steps, so no separate proposal entity is needed. The Sign & Lock panel branches on mode: the seller card for DP, the Collector card for RFCTLARR. The screen targets a ten-minute completion time and is designed for a tablet in the field, with large touch targets and an offline-tolerant capture step. 

### **10.3  The CBA Checklist Drawer (new)** 

A new component, PossessionChecklistDrawer, renders the eight-item CBA verification checklist. It reuses the existing chklist engine (ChecklistActionDrawer pattern) but is bound to MODULE_CODES.POSSESSION and gated on CHECKLIST_STAGE_SATISFIED before the Dispatch button enables. Each item shows its title, the responsible role, the evidence type (document attachment or officer attestation), and a complete/incomplete state. The drawer slides in from the right when the officer clicks Verification Checklist on the CBA workspace. The eight items are listed in Appendix C. 

XXX 

M5 Physical Possession — Production Review & Mode-Wise SOP 

### **10.4  StateBadge Production Colours** 

The StateBadge component's DEFAULT_STATE_META must be extended with the seven possession statuses so they render with semantic colours rather than the generic muted style. The production colour mapping is: AWAITING_DISPATCH (slate, neutral), DISPATCHED (blue, in progress), CAPTURED (indigo, evidence recorded), GEOTAG_VERIFIED (teal, verified), SIGNED_LOCKED (green, success terminal), INCOMPLETE (amber, blocked), REJECTED (red, failed). This single change makes the possession workspace legible at a glance. 

### **10.5  Stub Removal Checklist** 

|**Stub**|**Location**|**Replacement**|
|---|---|---|
|Collector name 'Dr. A.<br>Banerjee'|RecordCollectorSignModal<br>L40|Empty field; officer enters real name|
|Collector designation default|RecordCollectorSignModal<br>L41|Empty field; officer enters|
|Purpose 'Coal Mining &<br>Associated Surface<br>Operations'|DispatchWizardModal L114|Configurable per proposal; default from<br>acq purpose|
|Mock device 'MOBILE-<br>A1923'|DispatchWizardModal L402|Real device from<br>possession.mobile_device registration|
|Fallback schedule_ids:[1]|DispatchWizardModal L112|Disable Next if no plots selected; no<br>silent fallback|
|Form-II/III badges hardcoded<br>green|PossessionDocumentsTab|Data-driven from M3 instance status|
|Form-III publication id<br>fallback|PossessionDocumentsTab<br>L107|Real publication id or empty|
|Freeze baseline '15 Jan 2026'|PossessionStructuresTab<br>L148|Real freeze date from structure baseline|
|Form-IV id 'DOC-FORM-<br>IV-{timestamp}'|LockPossessionUseCase L67|Real docx via<br>GenerateFormIvCertificateUseCase|
|Mock GPS trace / officer /<br>structures|MobileFieldCaptureModal|Remove component or wire to real<br>offline sync|



XXXI 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **11.  Implementation Roadmap** 

The roadmap sequences the eight fixes and the two new flows into three priority bands, ordered by statutory-risk reduction first, then functional delivery, then UX polish. Each band is independently shippable; a band's items can land in any order within the band. 

### **11.1  P0 — Statutory Compliance (ship first)** 

The P0 band closes the three statutory defects that carry legal or audit exposure. These must ship before any RFCTLARR or DP possession is taken in production, because every such possession taken under the current code is potentially non-compliant. 

- F1 — RFCTLARR §38 gate + M8 Pillar 3 mode-aware convergence (breaks the statutory deadlock) 

- F2 — DP conditional Form-IV + deed_reg_no as possession instrument 

- F3 — CBA Section 11 gazette as a hard unlock-gate blocker 

### **11.2  P1 — Architectural Integrity (ship next)** 

The P1 band fixes the event-bus orphans and the dead code, so the possession terminal state actually propagates and the Form-IV is a real document. These are not statutory but they are correctness defects that cause silent data loss. 

- F4 — Publish POSSESSION_VERIFIED from LockPossessionUseCase 

- F5 — Retire the dead 9-state spine; single 7-state machine; fix StageProgressLine + UnifiedWorkflowTimeline 

- F6 — Wire GenerateFormIvCertificateUseCase; remove the placeholder Form-IV id; remove the mock MobileFieldCaptureModal 

### **11.3  P2 — The Two Flows (functional delivery)** 

The P2 band delivers the two flows the user asked for. The simplified flow is the higher business value because it unblocks DP and RFCTLARR possession for daily use; the CBA formal flow adds the possession-proposal and checklist gates. 

- Simplified Possession Flow screen for DP & RFCTLARR (Section 6) — new SimplifiedPossessionFlow component 

- F7 — CBA runtime verification checklist (8 items) bound to MODULE_CODES.POSSESSION 

- CBA possession-proposal creation step (Step 1 of the formal flow) 

XXXII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

### **11.4  P3 — UI/UX Polish (ship last)** 

The P3 band closes the UI gaps that do not block correctness but block usability: the StateBadge colours, the stub removal, the no-record field-inspection bug, the mode-gating of the Collector sign modal, and the workspace bifurcation entry. 

- F8 — Bifurcate workspace entry by mode; StateBadge possession colours; remove all hardcoded stubs; fix Record Field Inspection no-record bug; gate RecordCollectorSignModal to CBA/RFCTLARR only 

### **11.5  Effort and Sequencing** 

|**Band**|**Items**|**Effort**|**Ships**|
|---|---|---|---|
|P0|F1, F2, F3|~3 engineering days|Before any<br>RFCTLARR/DP<br>production possession|
|P1|F4, F5, F6|~4 engineering days|Immediately after P0|
|P2|Simplified flow, F7, CBA proposal step|~6 engineering days|After P1; simplified flow<br>first|
|P3|F8 (UI polish)|~3 engineering days|After P2; can overlap P2<br>tail|



###### **Total: ~16 engineering days to production-ready** 

The four bands total roughly sixteen engineering days. P0 and P1 (seven days) deliver a statutorycompliant, architecturally-sound baseline. P2 (six days) delivers the two flows. P3 (three days) polishes the UI. The simplified DP/RFCTLARR flow can be in users' hands within two weeks of starting P0, with the CBA formal flow following a week behind. 

XXXIII 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **Appendix A.  Per-Mode Statutory Citations** 

This appendix lists the statutory citations that the M5 possession module must respect for each primary acquisition mode, with the source SOP or manual reference. These citations are the legal basis for the mode-specific gates and sign-offs prescribed in Part II. 

|**Mode**|**Statute & section**|**Possession basis**|**ECL source**|
|---|---|---|---|
|CBA|CBA Act 1957 §9 (declaration/vesting),<br>§10 (encumbrance-free vesting), §11<br>(notice to take possession), §12 (power<br>to take possession), §13(5)/14(1)<br>(compensation award), §17<br>(compensation delegated to CIL)|Statutory vesting via §11<br>gazette + Form-IV dual-<br>signed on 10 stamp<br>₹|M05 user manual<br>L11/L22/L69/L10<br>0/L280; PF-1 SOP<br>L37/L162; PF-5<br>SOP L54-80|
|RFCTLA<br>RR|RFCTLARR Act 2013 §19<br>(declaration), §25 (12-month lapsing),<br>§38 (possession after full comp+R&R),<br>§42 (post-award lapsing)|Statutory taking only after<br>100% compensation +<br>R&R paid/deposited (§38)|M05 user manual<br>L282/L293/L372;<br>PF-5 SOP<br>L28/L42/L48|
|Direct<br>Purchase|Indian Stamp Act 1899 + Registration<br>Act 1908; CNT Act §49 (Jharkhand<br>Collector permission)|Symbolic handover via<br>registered sale deed; seller<br>acknowledgment; mutation|PF-2 SOP<br>L4/L36/L67/L73/<br>L79; M05 user<br>manual<br>L284/L297|



XXXIV 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **Appendix B.  Possession Status — Quick Reference** 

The seven possession statuses, their meaning, the badge colour in the production UI, and the next allowed action. This is the quick-reference card for the land officer and the collector desk. 

|**Status**|**Meaning**|**Badge colour**|**Next action**|
|---|---|---|---|
|AWAITING_DIS<br>PATCH|Record created; field team not<br>yet sent|Slate (neutral)|Dispatch field team<br>(after gate)|
|DISPATCHED|Field team sent to plots|Blue (in progress)|Record field inspection /<br>capture|
|CAPTURED|GPS + structures recorded; not<br>yet verified|Indigo (evidence<br>recorded)|Verify geotag|
|GEOTAG_VERIF<br>IED|Geofence + closure check<br>passed|Teal (verified)|Record Collector sign-<br>off (CBA/RFCTLARR)<br>→ Sign & Lock|
|SIGNED_LOCKE<br>D|Possession complete; Form-IV<br>executed; immutable|Green (success<br>terminal)|None — terminal;<br>supersede only if<br>correction needed|
|INCOMPLETE|A structure is standing or<br>capture is partial|Amber (blocked)|Re-capture after<br>clearance; update<br>structure status|
|REJECTED|Geofence fail or hard validation<br>fail|Red (failed)|Re-dispatch or supersede|



XXXV 

M5 Physical Possession — Production Review & Mode-Wise SOP 

## **Appendix C.  CBA Possession Verification Checklist** 

The eight-item runtime checklist for CBA possession, gated on CHECKLIST_STAGE_SATISFIED before the field team is dispatched (Step 3 of the formal flow). Each item is bound to MODULE_CODES.POSSESSION with show_if acq_mode_id = 1 (CBA only). The checklist reuses the existing chklist_requirement_rule engine; the eight items below are the seed rules to add. 

|**#**|**Checklist item**|**Evidence**|**Attested by**|
|---|---|---|---|
|1|Section 11 gazette notification verified and<br>on record|Gazette document attachment<br>(file_id)|Area Land Officer|
|2|Compensation award published and 21-day<br>window elapsed|M4 award status + Form-III<br>publication date|System (machine-<br>verified)|
|3|Form-II (claim form) signed by all claimants<br>on the selected plots|M3 form_ii_instance status =<br>SIGNED|Area Land Officer|
|4|Plot boundaries demarcated and pillars<br>erected|Demarcation sketch + pillar<br>count|Surveyor|
|5|All PAF structures on selected plots<br>surveyed against freeze baseline|Structure check JSON +<br>freeze date|Surveyor|
|6|Encumbrance-free certification (no active<br>encroachments)|Encroachment active count =<br>0|System (machine-<br>verified)|
|7|Grievances on the selected plots resolved or<br>dismissed|Grievance count = 0|Area Land Officer|
|8|Possession team briefed and mobile device<br>registered|Officer attestation +<br>device_id|Area Land Officer|



###### **The checklist is CBA-only and gates dispatch** 

These eight items appear only for CBA proposals and must all be complete before the Dispatch button enables. DP and RFCTLARR do not have this checklist; their preconditions are machineverified by the unlock gate. Items 2 and 6 are machine-verified (they read system state directly and cannot be self-attested); the rest require an officer attestation or a document attachment. This mix of machine-verified and officer-attested items ensures statutory preconditions cannot be bypassed by a checkbox while keeping the officer-driven verification lightweight. 

XXXVI 

