CITIZEN  PORTAL  —  /citizen 

# **Citizen Portal Gap Analysis & 100%-Ready Remediation Plan** 

Deep analysis of static surfaces, missing APIs, edge cases & the path to production 

Live core · Static/stubbed inventory · Missing features · Edge cases · Roadmap 

Document Type:  Gap Analysis & Production Remediation Plan Version:  1.0 Issue Date:  26 November 2026 Scope:  Citizen Portal at /citizen — all journeys, APIs, UI surfaces, edge cases Source Basis:  docs/citizen-manual (6 guides), docs/prd.md, docs/m3-gap.md, docs/audit/forensic-ui-ux, src/app/citizen, src/app/api/citizen, .agent-memory, .gsd/ Audience:  ECL IT engineering, Product, Citizen-services desk, Compliance Classification:  Internal Use Only 

Eastern Coalfields Limited  (ECL)                                                            Coal Land Acquisition & R&R Programme 

## **Table of Contents** 

|**1.  Executive Summary**<br>**............................................................................................................**<br>**1**|
|---|
|1.1  The Three-Part Gap<br>.......................................................................................................<br>1|
|1.2  What 100%-Ready Means for the Citizen Portal<br>..........................................................<br>2|
|**2.  What Is Live— The Transactional Core**<br>**..........................................................................**<br>**3**|
|2.1  Live Pages<br>.....................................................................................................................<br>3|
|2.2  Live API Routes<br>............................................................................................................<br>3|
|2.3  Live Auth Realm<br>...........................................................................................................<br>4|
|**3.  Static & Stubbed Surfaces— The Fake-Data Inventory**<br>**................................................**<br>**6**|
|3.1  The Nine Static or Stubbed Surfaces<br>.............................................................................<br>6|
|3.2  The Notification Delivery Stub—The Most Impactful Fake<br>......................................<br>7|
|**4.  Missing Entirely— No Page, No API**<br>**................................................................................**<br>**8**|
|4.1  The Nine Missing Features<br>............................................................................................<br>8|
|4.2  The Grievance Gap in Detail<br>.........................................................................................<br>9|
|4.3  The Document Download Gap<br>......................................................................................<br>9|
|**5.  Backend Maturity Gaps— The M3 Audit (31%)**<br>**..........................................................**<br>**10**|
|5.1  The Six M3 Gaps<br>.........................................................................................................<br>10|
|**6.  Per-Journey Gap Analysis**<br>**................................................................................................**<br>**13**|
|6.1  Journey Completeness Matrix<br>.....................................................................................<br>13|
|6.2  The Latent Form-III 403 Bug<br>......................................................................................<br>14|
|**7.  UI/UX Gaps**<br>**........................................................................................................................**<br>**15**|
|7.1  The Four UI/UX Defects<br>.............................................................................................<br>15|
|7.2  Accessibility and Mobile Readiness<br>............................................................................<br>15|
|**8.  Edge Case Analysis— The Unhandled Cases**<br>**................................................................**<br>**17**|
|8.1  Authentication & KYC Edge Cases<br>............................................................................<br>17|
|8.2  Form-I Claim Filing Edge Cases<br>.................................................................................<br>18|
|8.3  Compensation & Payment Edge Cases<br>.......................................................................<br>19|
|8.4  Grievance Edge Cases (entirely missing—M1)<br>........................................................<br>19|



I 

|8.5  Possession Status Edge Cases (missing—M3)<br>..........................................................<br>20|
|---|
|8.6  Notification Edge Cases (stubbed—S7)<br>....................................................................<br>21|
|8.7  PAF Census & CR-80 Card Edge Cases<br>.....................................................................<br>21|
|8.8  Employment Nomination Edge Cases<br>.........................................................................<br>22|
|8.9  Public Claim Tracking Edge Cases (missing—M2)<br>.................................................<br>23|
|**9.  Remediation Plan— Prioritized Bands**<br>**..........................................................................**<br>**25**|
|9.1  P0—Backend Integrity & Statutory Floor (ship first)<br>...............................................<br>25|
|9.2  P1—Missing Citizen Services (ship next)<br>.................................................................<br>25|
|9.3  P2—Real Notification Gateway & Backend Completeness<br>.....................................<br>26|
|9.4  P3—UI/UX Polish & Static-Surface Cleanup<br>...........................................................<br>26|
|9.5  Effort and Sequencing<br>.................................................................................................<br>27|
|**10.  The 100%-Ready Target State**<br>**.......................................................................................**<br>**28**|
|10.1  The Target Feature Matrix<br>........................................................................................<br>28|
|10.2  The Target Page Inventory<br>........................................................................................<br>29|
|10.3  The Target API Inventory<br>.........................................................................................<br>29|
|**11.  Acceptance Gates— Definition of Done**<br>**.......................................................................**<br>**30**|
|11.1  The Four Gates<br>..........................................................................................................<br>30|
|11.2  The Final Test Pass<br>....................................................................................................<br>30|
|**Appendix A.  Static & Stubbed Surfaces— Quick Reference**<br>**...........................................**<br>**31**|
|**Appendix B.  Missing Features— Quick Reference**<br>**...........................................................**<br>**32**|
|**Appendix C.  Edge Case Master List— 47 Cases**<br>**...............................................................**<br>**33**|
|**Appendix D.  Source Basis & References**<br>**.............................................................................**<br>**34**|
|Right-click here and choose “Update Field” to generate the table of contents.|
|_To populate page numbers: open in Microsoft Word or WPS, right-click the TOC above, and select “Update_<br>_Field” → “Update entire table”._|



II 

Citizen Portal — Gap Analysis & Remediation Plan 

###### **PART I** 

##### **Current State Assessment** 

### **1.  Executive Summary** 

This document is a deep gap analysis of the Citizen Portal at /citizen, the publicfacing surface for displaced land losers, claimants, PAF families, and employment nominees. The analysis is grounded in the six citizen-manual guides (docs/citizenmanual/01–06), the PRD role and realm-boundary definitions (docs/prd.md §3.1, §7, DEC-38), the candid M3 audit (docs/m3-gap.md, which scores citizen-portal M3 maturity at 31%), the forensic UI/UX audit, and a full read of the source under src/app/citizen, src/app/api/citizen, and the supporting lib, config, and notification modules. It catalogs what is live, what is static or stubbed, what is missing entirely, and the edge cases that remain unhandled, and it prescribes a prioritized path to 100 percent production-ready. 

The single most important finding is that the citizen portal's transactional core is genuinely live and database-backed. Authentication, Form-I claim filing and tracking, compensation and disbursement tracking, the PAF family census with the CR-80 digital card, and the Form-A nomination plus Form-V employment application flow all read and write real data through real API routes with ownership enforcement. None of these screens return mock arrays, fake names, or placeholder data. The gap is not in the core intake engine; it is in the surrounding citizen-services surface — the statutory features that the documentation promises but the code does not yet deliver. 

###### **The headline: a live transactional core wrapped by a missing services layer** 

The citizen portal can today authenticate a landowner, let them file a Form-I claim, track its payment, manage their PAF family, and apply for employment nomination — all against real data. But it cannot let them file a grievance, track a claim publicly without logging in, view their plot's possession status, see their notification history, edit their KYC after registration, download FormII/III/IV/award/payment receipts, view the 21-day public notice, or receive a real 

SMS/WhatsApp/email. Nine surfaces are static or stubbed; nine features are entirely absent; and all outbound notification delivery is wired to console/mock providers that log to the terminal instead of reaching a citizen. 

#### **1.1  The Three-Part Gap** 

The analysis partitions the gap into three categories, each documented in its own section. Static or stubbed surfaces (Section 3) are pages, components, or API routes that exist but render dead links, hardcoded strings, or console-only behavior rather than live data. Missing entirely (Section 4) are documented or statutory features that have no page 

I 

Citizen Portal — Gap Analysis & Remediation Plan 

and no API route at all. Backend maturity gaps (Section 5) are the six defects the M3 audit names, which break the integrity of the live core itself (the claim tally engine, the eager share-register, the missing materializer, and the statutory background sweeps). 

|**Category**|**Coun**|**What it means**|**Section**|
|---|---|---|---|
||**t**|||
|Static / stubbed surfaces|9|Page/component/API exists but shows dead links,<br>hardcoded strings, or console-only behavior|§3|
|Missing entirely (no page, no<br>API)|9|Documented or statutory citizen feature with no<br>implementation at all|§4|
|Backend maturity gaps (M3<br>audit)|6|Defects in the live intake engine that break data<br>integrity|§5|
|UI/UX gaps|4|WCAG violations, dead root route, latent 403 bug,<br>hardcoded entity string|§7|
|Unhandled edge cases|47|Cases across 9 journeys that the current code does<br>not handle|§8|



#### **1.2  What 100%-Ready Means for the Citizen Portal** 

The citizen portal is 100 percent ready when every journey documented in the six citizen-manual guides is end-to-end live against real data with its edge cases handled, when every statutory citizen right (grievance filing, public notice inspection, document download) is available in-portal, when outbound notifications reach the citizen through a real gateway with preference and DND compliance, and when the backend integrity gaps (the claim tally engine, the materializer, the background sweeps) are closed so that the data the citizen sees is correct and reconciled. The remediation plan in Part III sequences this work into four priority bands totalling roughly twenty-two engineering days, with the statutory and integrity gaps first, the missing citizen-services features next, the real notification gateway third, and the UI/UX polish last. 

II 

Citizen Portal — Gap Analysis & Remediation Plan 

### **2.  What Is Live — The Transactional Core** 

This section documents the citizen-portal functionality that is genuinely implemented end-to-end against the database, so that the gaps in the following sections are understood as additions to a working core rather than a rebuild. Seven pages and eleven API routes are live; every one returns real data with ownership enforcement, and none return mock arrays or placeholder strings. 

#### **2.1  Live Pages** 

|**Route**|**Component**|**What it does**|**Data source**|
|---|---|---|---|
|/citizen|CitizenDashboard|Persona-aware dashboard (DUAL /<br>PURE_NOMINEE / PURE_LANDOWNER<br>/ PAF_MEMBER / UNLINKED); claims<br>table, payment modal, KYC badge|Server-prefetched<br>claims + client<br>useQuery<br>against<br>/api/citizen/capabi<br>lities +<br>/api/citizen/payme<br>nt-status|
|/citizen/<br>family|CitizenFamilyView|PAF family roster, dependents, joint baseline<br>survey, R&R package, CR-80 digital card|pafFamilyReposit<br>ory.findByCitizen(<br>pan_hash,<br>owner_id)|
|/citizen/<br>nomination|CitizenNominationV<br>iew|Form-A plot pooling with running acreage,<br>nominee particulars, Form-A deed uploads,<br>Form-VI undertaking|pafRepository.find<br>ByCitizen +<br>useMutation<br>against<br>/api/claims/nomin<br>ation-form-a|
|/citizen/<br>manual|CitizenManual hub|Hub of 6 statutory guides (Form-I, Form-A,<br>Form-V, compensation, PAF, notices)|Authored<br>markdown from<br>src/content/citizen<br>-manual (real<br>content, not mock)|
|/citizen/<br>manual/|DocMarkdownView<br>er|Individual guide viewer with TOC and<br>pagination|Markdown via<br>getCitizenManual|
|[slug]|||DocBySlug|



#### **2.2  Live API Routes** 

|**Route**<br>/api/citizen/auth/login|**Meth**<br>**od**<br>POST|**What it does**<br>Mobile + mode → OTP dispatch (respects|**Verdict**<br>Real|
|---|---|---|---|
|||global_otp_enabled toggle)||



III 

Citizen Portal — Gap Analysis & Remediation Plan 

|**Route**|**Meth**<br>**od**|**What it does**|**Verdict**|
|---|---|---|---|
|/api/citizen/auth/verify|POST|OTP verify → bindCitizenAccount<br>(PAN+mobile+DOB KYC, DPDP consent) →<br>session token|Real|
|/api/citizen/auth/kyc-lookup|POST|PAN lookup against account + land_owner;<br>manual-entry fallback|Real but<br>PAN API<br>not wired<br>(§3.6)|
|/api/citizen/auth/me|GET|getCurrentCitizen() session resolve|Real|
|/api/citizen/auth/logout|POST|destroyCitizenSession()|Real|
|/api/citizen/capabilities|GET|Joins claims + share-register + PAF + nominee<br>pools + employment; computes persona|Real,<br>comprehe<br>nsive|
|/api/citizen/claims|GET|form_i_claim.findMany filtered by citizen PAN<br>hash / owner_id; PII-masked|Real,<br>ownershi<br>p-<br>enforced|
|/api/citizen/claims/[id]/<br>payment-status|GET|Joins order_line + order +<br>compensation_payroll_line; ownership-checked|Real|
|/api/citizen/payment-status|GET|Multi-claim payment status|Real|
|/api/citizen/employment/<br>apply|GET/<br>POST|GET prefills Form-V/VI from pool+PAF+claims;<br>POST delegates to applyEmploymentUseCase|Real|
|/api/claims/[id]/<br>acknowledgment|GET|Form-I acknowledgment PDF with QR (dual-auth:<br>claim.view OR citizen ownership)|Real|
|/api/claims/[id]/download|GET|Form-I docx/pdf via DocxGeneratorEngine;<br>ownership-checked|Real|



#### **2.3  Live Auth Realm** 

The citizen authentication realm is correctly isolated from the staff dashboard per DEC-3. Citizens authenticate with a PAN plus mobile-OTP plus DOB KYC plus DPDP consent flow, receiving a coalrr_citizen_session cookie backed by an isolated citizen.session table with a 24-hour TTL. PAN is HMAC-SHA256 hashed and mobile is AES-256-GCM encrypted at bind time. A pre-auth takeover guard prevents account hijacking during the bind step. The realm boundary is enforced at the layout level: unauthenticated visitors are redirected to / except on the public /citizen/manual routes. This is a sound, production-grade auth foundation; the gaps are in what the citizen can do after authenticating, not in whether they can authenticate. 

**The core is live — the gaps are additive, not foundational** 

IV 

Citizen Portal — Gap Analysis & Remediation Plan 

Every remediation in Part III is an addition to or hardening of the existing live core. No part of the plan requires rebuilding the auth realm, the Form-I intake engine, the payment-tracking pipeline, the PAF census, or the employment application flow. The work is to add the missing citizenservices surface (grievances, public tracking, possession, notifications, profile, document downloads), close the backend integrity gaps (the tally engine, the materializer, the sweeps), wire a real notification gateway, and fix the UI/UX defects. 

V 

Citizen Portal — Gap Analysis & Remediation Plan 

### **3.  Static & Stubbed Surfaces — The Fake-Data Inventory** 

This section catalogs every citizen-facing surface that exists in the codebase but renders dead links, hardcoded strings, console-only behavior, or a manual fallback rather than live data. These are the surfaces that look like they work but do not. The inventory is concrete: each row names the file, the line, and what is fake, so the engineering team can fix each one in isolation. 

#### **3.1  The Nine Static or Stubbed Surfaces** 

|**#**|**Surface**|**File : line**|**What is fake**|**Fix**|
|---|---|---|---|---|
|S<br>1|/citizen/portal page|src/app/citizen/<br>portal/page.tsx:3|Pure redirect to /citizen; no<br>content of its own|Remove or<br>alias; ensure<br>/citizen/portal<br>resolves to the<br>dashboard|
|S<br>2|Footer legal links<br>(Privacy/Terms/Charter)|CitizenFooter.tsx:28<br>9,293,297|Rendered as non-clickable<br><span>s; config targets<br>/citizen/privacy etc. but no<br>pages exist|Create the 3<br>legal pages;<br>convert spans<br>to <Link>|
|S<br>3|Config-declared<br>/citizen/grievance route|citizen.config.ts:99|Route declared in config; no<br>src/app/citizen/grievance/<br>directory|Build<br>grievance<br>filing +<br>tracking page +<br>API (§4.1)|
|S<br>4|"Citizen Login" link<br>target|CitizenHeader.tsx:1<br>41; login/page.tsx:4|href="/" but no<br>src/app/page.tsx exists →<br>404|Create root<br>landing page or<br>redirect to<br>/citizen auth|
|S<br>5|"Complete KYC Now"<br>CTA|CitizenDashboard.ts<br>x:764|onClick redirects to<br>window.location.href='/' — a<br>dead redirect to a non-<br>existent root page|Build<br>/citizen/profile<br>KYC page<br>(§4.5)|
|S<br>6|PAN KYC external<br>verification|api/citizen/auth/kyc-<br>lookup/route.ts:111-<br>125|Returns<br>source:'MANUAL_ENTRY',<br>is_service_verified:false<br>when PAN not in<br>account/land_owner;<br>comment admits live PAN<br>API not integrated|Integrate<br>NSDL/UTIITS<br>L PAN<br>verification<br>API|
|S<br>7|All citizen notification<br>channels|CitizenProviderRegi<br>stry.ts:14-18|SMS→ConsoleSmsProvider,<br>WhatsApp→MockWhatsApp<br>Provider,<br>Email→ConsoleEmailProvid<br>er; all console.warn/log, no<br>real gateway|Wire real SMS<br>gateway (e.g.<br>MSG91),<br>WhatsApp<br>Business API,<br>SMTP (§4.4)|



VI 

Citizen Portal — Gap Analysis & Remediation Plan 

|**#**|**Surface**|**File : line**|**What is fake**|**Fix**|
|---|---|---|---|---|
|S<br>8|Citizen manual hub<br>metadata|manual/page.tsx:24-<br>75|GUIDE_METADATA<br>hardcoded<br>(icons/badges/descriptions)|Intentional<br>authored copy<br>— low<br>priority;<br>optionally<br>externalize to<br>CMS|
|S<br>9|/api/citizen/nomination/<br>kyc-lookup|nomination/kyc-<br>lookup/route.ts:1|1-line re-export of auth/kyc-<br>lookup; not its own logic|Acceptable<br>pass-through;<br>document it|



#### **3.2  The Notification Delivery Stub — The Most Impactful Fake** 

Of the nine static surfaces, the notification delivery stub (S7) is the most impactful because it silently breaks every citizen-facing notification, not just one screen. The citizen notification templates are real and well-designed: seven lifecycle events (CLAIM_SUBMITTED, CLAIM_TITLE_CLEARED, COMPENSATION_AWARD_PUBLISHED, DISBURSEMENT_RELEASED, DISBURSEMENT_SETTLED, NOMINATION_SUBMITTED, NOMINEE_APPOINTED) with bilingual EN+HI copy across SMS, WhatsApp, and Email. But the CitizenProviderRegistry registers ConsoleSmsProvider, MockWhatsAppProvider, and ConsoleEmailProvider for all three channels. These providers call console.warn or console.log and return a success status without sending anything. A citizen who files a claim, whose award is published, or whose disbursement is released never receives the SMS, WhatsApp, or email the template was designed to send — the notification exists only in the server log. This is the single largest gap between documented behavior and actual behavior in the portal. 

###### **S7 fix — wire three real gateways behind the existing provider interface** 

The provider interface is already correct (SmsProvider, WhatsAppProvider, EmailProvider). The fix is to register three real providers — an SMS gateway (MSG91, Karix, or the government SMS gateway), the WhatsApp Business Cloud API, and an SMTP relay — selected by environment variable, with the console providers retained only for dev/test. Add delivery-retry, bounce handling, DND-registry compliance, and a citizen preference center (channel opt-in/opt-out, language EN/HI/Bn). The templates need no change. 

VII 

Citizen Portal — Gap Analysis & Remediation Plan 

### **4.  Missing Entirely — No Page, No API** 

This section catalogs the citizen features that are documented in the citizen-manual guides or declared in the portal config but have no page under src/app/citizen and no API route under src/app/api/citizen or src/app/api. These are the statutory citizen rights that the portal does not yet provide at all. Each is a full build: a page, an API route, a use case, and the edge-case handling prescribed in Section 8. 

#### **4.1  The Nine Missing Features** 

|**#**|**Feature**|**Documented in**|**What's missing**|**Severity**|
|---|---|---|---|---|
|M<br>1|Grievance filing + tracking<br>+ 4-level escalation|Manual 06;<br>citizen.config.ts:99;<br>footer|No /citizen/grievance page; no<br>/api/citizen/grievance route; no<br>escalation logic|Critical<br>(statutory<br>)|
|M<br>2|Public claim tracking by<br>claim-id/phone (no login)|Manual 06 implies;<br>no public track page|No /citizen/track page; no<br>/api/citizen/claims/track; only<br>staff-only /api/claims/land-<br>loser/lookup exists|High|
|M<br>3|Possession status of<br>citizen's plot|M5 module;<br>nomination view<br>mentions it|No citizen page card; no GET<br>endpoint;<br>/api/claims/[id]/possession-<br>notice is employee POST-only|High|
|M<br>4|In-app notification center<br>for citizens|7 notification<br>templates exist|No /citizen/notifications page;<br>/api/notifications is employee-<br>only (getCurrentUser) →<br>citizens get 401|High|
|M<br>5|Profile / KYC management<br>(post-registration edit)|Manual 01 KYC;<br>dashboard CTA|No /citizen/profile page;<br>/api/profile is employee-scoped;<br>KYC upgrade impossible in-<br>portal|High|
|M<br>6|Form-II, Form-III, Form-<br>IV, award, payment-receipt<br>downloads|Manuals 01/03/04|Only Form-I + acknowledgment<br>have download endpoints; no<br>citizen routes for<br>II/III/IV/award/receipt|High|
|M<br>7|21-day public notice /<br>Form-III viewer for<br>citizens|Manual 06 “inspect<br>published 21-day<br>notices”|No citizen page;<br>/api/claims/publish-form-iii GET<br>is staff-only → citizen cannot<br>view the live notice|Medium|
|M|Privacy Policy / Terms /|citizen.config.ts:96-|Config declares routes; no|Medium|
|8|Citizen Charter pages|98; footer|src/app/citizen/{privacy,terms,ch<br>arter}/page.tsx exists|(complian<br>ce)|
|M|Real SMS / Email /|citizen-|See S7 — console/mock|Critical|
|9|WhatsApp gateway<br>integration|notification.template<br>s.ts (7 events)|providers only; no production<br>delivery channel|(statutory<br>)|



VIII 

Citizen Portal — Gap Analysis & Remediation Plan 

#### **4.2  The Grievance Gap in Detail** 

The grievance gap (M1) deserves a dedicated explanation because it is a statutory citizen right under the RFCTLARR Act and the ECL citizen charter, and it is the mostreferenced missing feature in the documentation. Manual 06 documents a four-level grievance escalation: the online portal, the toll-free helpline (1800-345-6500), the weekly Citizen Darbar, and CPGRAMS. The portal config declares the grievance route (/citizen/grievance) and the CPGRAMS URL, and the footer references the grievance helpline. But there is no /citizen/grievance page, no /api/citizen/grievance route, no grievance entity, and no escalation logic. A citizen who has a grievance today can only call the helpline or go to CPGRAMS externally; they cannot file or track it in-portal. The build (prescribed in Part III) requires a grievance entity (grievance_type, description, claim_id optional, attachments, status, escalation_level, assigned_to, sla_due_at), a filing page with the four Section 8 objection grounds (A/B/C/D) where applicable, a tracking page, and an escalation job that auto-escalates unresolved grievances to the next level on SLA breach. 

#### **4.3  The Document Download Gap** 

The document download gap (M6) means a citizen can download only their Form-I claim and its acknowledgment receipt. They cannot download their Form-II (the claim form after scrutiny), the Form-III 21-day public notice, the Form-IV possession certificate, the compensation award, or the payment receipt with the UTR. These are all statutory documents the citizen is entitled to, and several have generation engines already built for the staff side (the DocxGeneratorEngine, the Form-IV resolver, the award PDF). The build requires five new citizen-facing GET routes (/api/claims/[id]/form-ii, /form-iii, /api/claims/[id]/possession/form-iv, /api/claims/[id]/award, /api/claims/[id]/paymentreceipt), each ownership-checked via getCurrentCitizen, and a documents card on the citizen dashboard that lists every available document with a download button. The generation logic largely exists; the work is the citizen-facing route + ownership guard + UI card. 

IX 

Citizen Portal — Gap Analysis & Remediation Plan 

### **5.  Backend Maturity Gaps — The M3 Audit (31%)** 

This section summarizes the six backend gaps that the M3 audit (docs/m3-gap.md) names, scoring citizen-portal M3 maturity at 31 percent. These are not missing UI surfaces; they are defects in the live intake engine itself that break the integrity of the data the citizen sees. They must be closed before the portal can be called correct, regardless of how many features are added on top. 

#### **5.1  The Six M3 Gaps** 

|**#**|**Gap**|**Impact on citizen**|**Fix**|
|---|---|---|---|
|B|Claim Tally Engine|Citizen-submitted claim is not|Build|
|1|(ShareMatchService) missing — no<br>hard-key matching (khatian_no +<br>acreage ±0.0001), no transliteration<br>normalization, no 3-Tier triage<br>(MATCH/PENDING_REVIEW/MIS<br>MATCH)|matched against the master share<br>register; duplicates and mismatches go<br>undetected; the citizen sees an<br>unverified claim status|ShareMatchServi<br>ce with hard-key<br>match + name<br>normalization +<br>triage; gate claim<br>status transitions<br>on the match<br>result|
|B<br>2|Eager share-register creation in<br>SubmitClaimUseCase — fabricates<br>unverified register rows from citizen<br>input|The share register (the SSoT for<br>ownership shares) is polluted with<br>unverified citizen-entered data;<br>downstream scrutiny and payment<br>work against fabricated rows|Strip eager<br>creation; share-<br>register rows are<br>created only after<br>title scrutiny<br>certifies the<br>claim|
|B<br>3|MaterializeClaimUseCase for Direct<br>Purchase (Family B atomic<br>materializer) missing|DP claims cannot be atomically<br>materialized into the plot schedule;<br>DP possession and payment are<br>blocked or inconsistent|Build the Family<br>B materializer<br>that atomically<br>creates<br>plot_schedule +<br>claim linkage for<br>DP mode|
|B<br>4|PanBackfillUseCase (Phase 7 PAN<br>backfill to master tables) missing|PAN is captured at citizen registration<br>but not backfilled to<br>master.land_owner / share_register;<br>downstream joins miss the citizen's<br>PAN|Build<br>PanBackfillUseC<br>ase that<br>propagates the<br>citizen PAN hash<br>to master tables<br>after KYC bind|
|B<br>5|Clean Title Scrutiny Desk —<br>/api/claims/[id]/certify-plot runs raw<br>DB queries violating DEC-16|Title scrutiny (the gate to payment)<br>runs outside the repository layer; data<br>integrity and audit guarantees are<br>bypassed; a citizen's claim can be<br>certified through a non-compliant path|Refactor certify-<br>plot to use the<br>repository + use-<br>case layer;<br>remove raw SQL|



X 

Citizen Portal — Gap Analysis & Remediation Plan 

|**#**|**Gap**|**Impact on citizen**|**Fix**|
|---|---|---|---|
|B<br>6|Statutory background sweeps missing<br>— 21-day publication notice sweep +|The 21-day Form-III window does not<br>auto-expire; claims that should lapse|Wire<br>claimPublication|
||60-day unclaimed share sweep|remain open; unclaimed shares are not<br>swept to the tribunal deposit|WindowSweep.jo<br>b.ts +<br>unclaimedShareS<br>weep.job.ts into<br>the<br>JobDispatcherSer<br>vice on cron|



###### **Close B1 and B2 before adding any citizen feature that depends on the share register** 

The claim tally engine (B1) and the eager share-register strip (B2) are prerequisites for trustworthy citizen-facing claim status. If a citizen sees a claim as 'verified' or 'matched' but the share register holds fabricated unverified rows, the portal is actively misleading them. These two fixes are the floor of backend integrity; every other citizen feature (grievance, possession, document download) inherits their correctness. They ship first in the remediation plan. 

XI 

Citizen Portal — Gap Analysis & Remediation Plan 

XII 

Citizen Portal — Gap Analysis & Remediation Plan 

###### **PART II** 

**Deep Gap Analysis & Edge Cases** 

### **6.  Per-Journey Gap Analysis** 

This section walks each documented citizen journey and maps its steps to the API and database state, marking each step as complete, partial, or missing. The journeys are the six from the citizen-manual guides plus the cross-cutting profile and notification journeys. The matrix is the bridge between the feature inventory in Part I and the edge-case analysis in Section 8: it shows, for each journey, exactly where the live path breaks. 

#### **6.1  Journey Completeness Matrix** 

|**Journey**|**UI**|**API**|**Backend**|**Status**|
|---|---|---|---|---|
|Auth & KYC (PAN + mobile<br>OTP + DPDP)|Live|Live|PAN external verify<br>stubbed (S6);<br>PanBackfill missing (B4)|Partial|
|Form-I claim filing &<br>tracking|Live (wizard<br>+ dashboard)|Live|ShareMatchService<br>missing (B1); eager<br>share-register (B2); DP<br>materializer missing (B3)|Partial|
|Compensation award & DBT<br>tracking|Live (4-stage<br>tracker)|Live|Sweeps missing (B6)|Comple<br>te (with<br>sweep<br>caveat)|
|Document viewing (all<br>statutory forms)|Form-I + ack<br>only|Form-I + ack<br>only|Generators exist for<br>II/III/IV/award|Partial<br>(M6)|
|Grievance filing + tracking +<br>escalation|Missing|Missing|Missing|Missin<br>g (M1)|
|Possession status of plot|Missing|Missing (citizen<br>GET)|M5 module exists,<br>citizen-facing GET<br>absent|Missin<br>g (M3)|
|R&R / employment nominee<br>(Form-A + Form-V)|Live|Live|Complete|Comple<br>te|
|PAF census & CR-80 digital<br>card|Live|Live|Complete|Comple<br>te|
|Public notices & 21-day<br>Form-III viewer|Missing<br>(citizen)|Staff-only GET|Publish flow exists|Missin<br>g (M7)|
|Notifications (in-app +<br>SMS/WhatsApp/email)|Missing (in-<br>app)|Templates live;<br>providers<br>console/mock<br>(S7)|7 templates exist|Stubbe<br>d (S7,<br>M4)|



XIII 

Citizen Portal — Gap Analysis & Remediation Plan 

|**Journey**|**UI**|**API**|**Backend**|**Status**|
|---|---|---|---|---|
|Profile / KYC management|Missing|Employee-|KYC only at bind|Missin|
|(post-reg)||scoped<br>/api/profile||g (M5)|
|Public claim tracking (no|Missing|Missing (staff-|n/a|Missin|
|login)||only lookup<br>exists)||g (M2)|



#### **6.2  The Latent Form-III 403 Bug** 

A latent bug sits in the live Form-I filing journey that the source investigation surfaced. The FormIWizardView component, used by the citizen to file a Form-I claim, calls /api/claims/publish-form-iii to look up the Form-III batch (FormIWizardView.tsx lines 273 and 289). But the publish-form-iii route is staff-only — it is guarded by authorizeApi(['claim.view', ...]) at publish-form-iii/route.ts:15, which checks the employee session via getCurrentUser, not the citizen session. A citizen filing a Form-I claim will therefore receive a 403 on the Form-III batch lookup. This is not a static surface; it is a live path that breaks on a permission boundary mismatch. The fix is either to add a citizenaware GET branch to the publish-form-iii route (ownership-checked via getCurrentCitizen) or to route the citizen wizard to a separate /api/citizen/claims/form-iii-batch endpoint. This must ship with the document-download work (M6/M7) since both depend on citizen-facing Form-III access. 

XIV 

Citizen Portal — Gap Analysis & Remediation Plan 

### **7.  UI/UX Gaps** 

This section catalogs the UI/UX defects beyond the static surfaces and missing features. Four gaps remain after those are addressed: a WCAG accessibility violation, a dead root route, a hardcoded entity string, and the latent 403 bug from Section 6.2. 

#### **7.1  The Four UI/UX Defects** 

|**#**|**Defect**|**File : line**|**Impact**|**Fix**|
|---|---|---|---|---|
|U<br>1|CitizenDashboard.tsx +<br>FormIWizardView.tsx<br>missing <DialogTitle> (6<br>modals total)|forensic-ui-ux<br>audit L25|P0 WCAG 4.1.2 violation;<br>screen readers cannot<br>announce the modal;<br>accessibility non-compliance|Add<br><DialogTitle<br>> to every<br>citizen<br>modal; audit<br>the other 4<br>flagged<br>modals|
|U<br>2|"Citizen Login" link + /login<br>redirect target a non-existent<br>root page (/)|CitizenHeader.tsx:<br>141;<br>login/page.tsx:4|404 on the primary login<br>entry point; citizens cannot<br>find the login|Create<br>src/app/page.<br>tsx landing<br>page with<br>citizen +<br>staff login<br>paths; or<br>redirect /<br>→ /citizen|
|U<br>3|NomineeDocumentCenterMo<br>dal hardcodes<br>'employment_application'<br>string|NomineeDocumen<br>tCenterModal.tsx:<br>114|Bypasses the canonical<br>CHECKABLE_ENTITY_TY<br>PES.EMPLOYMENT_APPL<br>ICATION constant;<br>consistency + refactor risk|Replace with<br>the canonical<br>constant|
|U<br>4|FormIWizardView calls<br>staff-only<br>/api/claims/publish-form-iii|FormIWizardVie<br>w.tsx:273,289;<br>publish-form-iii/ro<br>ute.ts:15|Citizen Form-I filing 403s on<br>the Form-III batch lookup|Add citizen-<br>aware GET<br>branch or<br>new<br>/api/citizen/c<br>laims/form-<br>iii-batch<br>route (§6.2)|



#### **7.2  Accessibility and Mobile Readiness** 

The U1 defect (missing DialogTitle on six modals) is a P0 Web Content Accessibility Guidelines violation under WCAG 4.1.2 (Name, Role, Value). Screen readers cannot announce the modal's purpose when it opens, which excludes visually impaired citizens — a population over-represented among displaced landowners. The fix is mechanical: add a 

XV 

Citizen Portal — Gap Analysis & Remediation Plan 

<DialogTitle> as the first child of every Dialog, with an id that the Dialog's aria-labelledby points to. Beyond this specific violation, the portal's mobile readiness should be audited: the citizen manual is designed for a landowner who will most likely access the portal on a low-end Android phone over a weak rural connection. Every page must be responsive (the agent rules' HTML responsiveness requirements apply), every form must tolerate a dropped connection mid-submission (draft save), and the OTP flow must work when the SMS arrives on the same device the citizen is browsing on (the OTP should be auto-read where the browser supports it, or at minimum copyable). 

XVI 

Citizen Portal — Gap Analysis & Remediation Plan 

### **8.  Edge Case Analysis — The Unhandled Cases** 

This section is the core of the 100-percent-ready prescription. The user asked for all edge cases handled; this section lists, per journey, the concrete edge cases the current code does not handle, with the required resolution for each. Forty-seven edge cases are catalogued across nine journeys. Each is a real-world situation the citizen or the system will encounter, and each must have a defined, tested resolution before the portal can be called production-ready. 

#### **8.1  Authentication & KYC Edge Cases** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|PAN not in land_owner table<br>(new citizen)|Returns<br>source:'MANUAL_ENTRY',<br>is_service_verified:false; citizen<br>self-attests name/father/gender|Integrate NSDL/UTIITSL PAN<br>verification API; mark KYC<br>VERIFIED only on API<br>confirmation; manual entry<br>allowed but flagged<br>PENDING_VERIFICATION until<br>an officer confirms|
|Mobile number changed<br>(citizen lost SIM, got new<br>number)|No re-verification flow; citizen<br>locked out if old SIM is dead|Add a mobile-change flow: verify<br>new number via OTP + re-KYC<br>(PAN + DOB); audit-log the<br>change; notify old number if still<br>reachable|
|OTP delivery failure (SMS<br>gateway down or DND)|Currently console.log only; citizen<br>never receives OTP, retries<br>indefinitely|Wire real gateway (S7); show<br>'OTP not received? resend in 30s';<br>fallback to WhatsApp or email<br>OTP if SMS fails; rate-limit resend<br>to 3/hour|
|DPDP consent withdrawal|No flow; consent recorded at bind<br>but no withdrawal path|Add /citizen/privacy consent-<br>management page; on withdrawal,<br>mask PII, revoke marketing<br>notifications, retain statutory data<br>per RTI retention|
|Session expiry mid-wizard|Form-I draft lost on session<br>timeout|Auto-save wizard draft to<br>citizen.draft table every 30s; on re-<br>login, resume from last draft; show<br>'Your draft was restored' banner|
|Multiple citizens on same<br>PAN (fraud / family joint<br>PAN)|No detection; both can bind|Detect PAN collision at bind; if<br>PAN already bound to a different<br>mobile, require officer-assisted<br>verification; flag for fraud review|
|OTP brute force (guessing 6-<br>digit OTP)|No rate limit visible|Lock account after 5 failed OTP<br>attempts for 15 min; exponential<br>backoff; captcha after 3 failures|



XVII 

Citizen Portal — Gap Analysis & Remediation Plan 

#### **8.2  Form-I Claim Filing Edge Cases** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|Competing title suits on the<br>same plot|Documented in M03 manual; no<br>in-portal handling|Flag the plot as DISPUTED on<br>claim submission; route to tribunal<br>track; both claimants see 'Under<br>tribunal adjudication' status|
|Bank mortgage on the plot|Documented; no in-portal field|Add 'is_mortgaged' field +<br>mortgagee details; notify<br>mortgagee bank; lien cleared<br>before payment per SARFAESI|
|Power of Attorney holder<br>filing for principal|Documented (PoA fraud risk); no<br>PoA verification|Require PoA document upload +<br>officer verification of PoA<br>validity; flag PoA-filed claims for<br>scrutiny|
|Minor as claimant (guardian<br>files)|Documented; no minor-specific<br>field|Add 'is_minor' + guardian name +<br>relationship; guardian signs;<br>majority verification at payment;<br>court guardianship order upload|
|Death of claimant mid-<br>process|Documented; no succession flow|Succession/nominee update flow:<br>legal heir submits death cert +<br>succession/probate; officer<br>verifies; claim transferred to heir;<br>re-KYC|
|Recorded bargadar<br>(cultivating tenant) claim|Documented; test scenario TC-CIT<br>exists|Bata-plot claim path: bargadar files<br>with khatian + bargain record;<br>share split per Bargadar Act;<br>landowner notified|
|Share register mismatch<br>(claim vs master)|B1 — ShareMatchService missing;<br>mismatch undetected|Build ShareMatchService 3-Tier<br>triage: MATCH → auto-approve<br>share; PENDING_REVIEW →<br>officer scrutiny; MISMATCH →<br>citizen notified to correct|
|Partial co-sharer claim (one<br>of many owners)|Test scenario TC-CIT-04 exists;<br>handled|Confirm co-sharer path shows the<br>citizen's share fraction; other co-<br>sharers' claims tracked separately|
|Multi-plot claim across<br>mouzas|Partial; wizard supports multi-plot|Confirm cross-mouza plot<br>selection; each plot's share<br>determined independently; one<br>claim reference, multiple plot links|
|Draft save / resume across<br>sessions|No draft persistence|citizen.draft table; auto-save;<br>resume banner on re-entry|



XVIII 

Citizen Portal — Gap Analysis & Remediation Plan 

#### **8.3  Compensation & Payment Edge Cases** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|Payment returned (bank<br>account closed/invalid)|No re-credit flow visible|Mark payment RETURNED;<br>citizen notified to update bank<br>details; maker-checker bank<br>update (Manual 04); re-disburse<br>after update|
|UTR mismatch (bank UTR<br>vs system UTR)|No reconciliation visible|Bank reconciliation job; flag UTR<br>mismatch; officer manual<br>reconcile; payment stays<br>PENDING until reconciled|
|Form-16A (TDS) download|Manual 04 mentions; no citizen<br>endpoint|Add /api/claims/[id]/form-16a<br>citizen route; generate from<br>disbursement + tax exemption data|
|Income tax exemption claim<br>(Section 96 of IT Act)|Manual 04 mentions; no flow|Citizen uploads exemption<br>certificate; officer verifies;<br>disbursement marked tax-exempt;<br>Form-16A reflects exemption|
|Joint account holders<br>(payment to A or B)|No joint-account handling|Allow multiple bank accounts per<br>claim; citizen selects primary;<br>payment to primary; fall back to<br>secondary if primary fails|
|Deceased payee (nominee<br>update post-award)|No nominee-update flow|Succession flow: heir submits<br>death cert + nomination; officer<br>verifies; payee updated; payment<br>to heir|
|Partial payment (less than<br>award amount)|No partial-payment UI|Show paid vs pending amount;<br>reason for partial (TDS, lien,<br>dispute); citizen sees outstanding<br>balance + reason|



#### **8.4  Grievance Edge Cases (entirely missing — M1)** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|Anonymous grievance|No grievance flow at all|Allow anonymous grievance with<br>captcha; route to officer queue; no<br>citizen-side tracking (tracking<br>requires a reference)|
|Grievance on behalf of<br>another citizen|n/a|Allow authorized representative<br>(PoA) to file; link to principal<br>citizen; representative contact<br>recorded|



XIX 

Citizen Portal — Gap Analysis & Remediation Plan 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|Escalation timeout (no<br>response within SLA)|n/a|Escalation job: Level 1 (portal<br>officer) SLA 7 days → Level 2<br>(helpline) → Level 3 (Citizen<br>Darbar) → Level 4 (CPGRAMS);<br>auto-escalate on SLA breach;<br>notify citizen of escalation|
|Duplicate grievance detection|n/a|Hash grievance (claim_id + type +<br>description); warn on duplicate;<br>allow override with reason|
|Grievance on already-<br>resolved claim|n/a|Allow but flag as 'post-resolution';<br>officer reviews whether reopening<br>is warranted|
|Grievance attachment<br>(evidence)|n/a|Allow up to 5 file attachments<br>(photo, document); virus-scan;<br>store in citizen document store|
|Grievance withdrawal|n/a|Citizen can withdraw within 24h<br>of filing; after 24h, request<br>withdrawal; officer approves|



#### **8.5  Possession Status Edge Cases (missing — M3)** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|Plot partially possessed<br>(some plots TAKEN, some<br>PENDING)|No citizen possession view|Show per-plot poss_status; 'X of Y<br>plots possessed'; citizen sees their<br>plot's status + date|
|Plot under dispute (tribunal)|n/a|Show 'Under tribunal<br>adjudication'; link to tribunal<br>reference; hide possession date|
|Plot with active<br>encroachment|n/a|Show 'Encroachment under<br>resolution'; link to eviction status if<br>citizen is the encroacher|
|Supersession (boundary<br>corrected after lock)|n/a|Show current authoritative record<br>+ supersession history; 'Boundary<br>corrected on <date>'; link to<br>superseded record|
|Plot not yet dispatched for<br>possession|n/a|Show 'Awaiting possession<br>dispatch'; estimated dispatch<br>window from M5 gate|



XX 

Citizen Portal — Gap Analysis & Remediation Plan 

#### **8.6  Notification Edge Cases (stubbed — S7)** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|SMS delivery failure / retry|Console.log; no retry|3-attempt retry with exponential<br>backoff; mark FAILED after 3;<br>officer dashboard shows failed<br>notifications|
|WhatsApp opt-out (citizen<br>declined WhatsApp)|MockWhatsAppProvider always<br>'succeeds'|Respect citizen channel<br>preference; skip WhatsApp if<br>opted out; fall back to SMS|
|Email bounce (invalid email)|Console.log; no bounce handling|SMTP bounce webhook; mark<br>email INVALID; notify citizen in-<br>app to update email|
|DND (Do Not Disturb)<br>registry compliance|No DND check|Check TRAI DND registry for<br>promotional SMS; transactional<br>SMS (claim/award/payment)<br>exempt but still respectful of<br>citizen preference|
|Multi-language preference<br>(EN/HI/Bn)|Templates exist EN+HI; no citizen<br>language pref|Add citizen.preferred_language;<br>render template in chosen<br>language; default to HI for rural<br>citizens|
|Notification preference<br>center (channel opt-in)|No preference UI|Add<br>/citizen/notifications/preferences;<br>citizen toggles<br>SMS/WhatsApp/Email per event<br>type|
|In-app notification history<br>(M4)|No /citizen/notifications page|Build in-app notification center;<br>paginated history; mark-read;<br>deep-link to the related<br>claim/payment|



#### **8.7  PAF Census & CR-80 Card Edge Cases** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|Family member deceased|No death-update flow|Mark member DECEASED with|
|mid-census||date + death cert; remove from<br>dependent count; re-evaluate R&R<br>package|
|Dependent turns 18 (ages out<br>of child category)|No age-triggered re-eval|Birthday job: on dependent's 18th,<br>re-evaluate category; notify<br>family; employment eligibility<br>may open|



XXI 

Citizen Portal — Gap Analysis & Remediation Plan 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|Colony plot vs cash grant<br>selection change|No selection-change flow|Allow one selection change before<br>allotment; after allotment, lock;<br>officer-assisted change with reason|
|Duplicate family member<br>(added twice)|No dedup|Hash (name + DOB +<br>relationship); warn on duplicate;<br>require officer override to keep<br>both|
|CR-80 card QR tampering /<br>forgery|QR exists; no tamper-evidence<br>verification|Sign QR with ECL private key;<br>verifier (offline) checks signature;<br>tamper-evident design per CR-80<br>spec|



#### **8.8  Employment Nomination Edge Cases** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|BR-10 2.0000-acre quota<br>exceeded|Running acreage total shown;<br>overrun not blocked|Block Form-A submission if total<br>> 2.0000; show 'Quota exceeded<br>by X acres'; citizen must deselect<br>plots|
|BR-1 one job per PAN<br>(duplicate nominee)|XOR burn exists (BR-2)|Detect nominee PAN already<br>appointed; block duplicate<br>nomination; flag for officer review|
|BR-2 XOR burn (nominee<br>dies before appointment)|Burn logic exists|Confirm burn releases the quota;<br>re-nomination flow for the released<br>acreage|
|BR-56 multi-landowner<br>separate Form-A deeds|Manual 02 documents; downloads<br>exist|Confirm each contributing<br>landowner gets their own pre-filled<br>Form-A PDF; collective pool +<br>individual deeds|
|Nominee rejected at medical<br>board|8-Gate tracking exists|Show rejection gate; nominee +<br>landowner notified; re-nomination<br>window opens if eligible|
|PVR (police verification)<br>failure|8-Gate tracking exists|Show PVR failure gate; nominee<br>notified; appeal flow if applicable|
|Candidate withdrawal<br>(declines appointment)|No withdrawal flow visible|Candidate withdraws; quota<br>released; landowner re-nominates;<br>audit-log withdrawal reason|



XXII 

Citizen Portal — Gap Analysis & Remediation Plan 

#### **8.9  Public Claim Tracking Edge Cases (missing — M2)** 

|**Edge case**|**Current behavior**|**Required resolution**|
|---|---|---|
|Claim ID not found|No public track page|Show 'No claim found for this<br>reference'; suggest checking the<br>ID; do not reveal whether ID exists<br>(privacy)|
|Phone number mismatch|n/a|Require claim ID + registered<br>mobile OTP; if mobile mismatch,<br>refuse; do not reveal which field is<br>wrong|
|Claim of another citizen<br>(privacy)|n/a|Only show public-status-level info<br>(e.g., 'Under scrutiny', 'Awarded',<br>'Payment released'); never show<br>PII, amounts, or plot details<br>without login|
|Rate limiting (brute force on<br>claim IDs)|n/a|Captcha after 3 lookups/IP/hour;<br>lock IP after 10; throttle to prevent<br>claim-ID enumeration|
|Tracking without an account<br>(guest)|n/a|Allow guest track by claim ID +<br>registered mobile OTP; limited<br>info; full info requires login|



###### **47 edge cases across 9 journeys — each needs a test** 

The 100%-ready bar is not just that the feature exists, but that every edge case in this section has a defined resolution and an automated test. The remediation plan in Part III includes an edge-case test pass as the final gate before production: each of the 47 cases must have a passing test (unit or integration) that proves the resolution works. A feature ships to production only when its edge-case tests are green. 

XXIII 

Citizen Portal — Gap Analysis & Remediation Plan 

XXIV 

Citizen Portal — Gap Analysis & Remediation Plan 

###### **PART III** 

**The Path to 100% Ready** 

### **9.  Remediation Plan — Prioritized Bands** 

The remediation sequences the work into four priority bands, ordered by statutory-risk and data-integrity reduction first, then functional delivery, then the notification gateway, then UI/UX polish. Each band is independently shippable; within a band, items can land in any order. The bands total roughly twenty-two engineering days, after which every documented citizen journey is end-to-end live with its edge cases handled. 

#### **9.1  P0 — Backend Integrity & Statutory Floor (ship first)** 

The P0 band closes the backend integrity gaps that break the correctness of the data the citizen sees, plus the statutory features whose absence is a compliance violation. These must ship before any new citizen-facing feature is added on top, because every feature inherits the integrity of the claim and share-register data. 

- B1 — Build ShareMatchService (claim tally engine: hard-key match + name normalization + 3-Tier triage); gate claim status transitions on the match result 

- B2 — Strip eager share-register creation from SubmitClaimUseCase; register rows created only after title scrutiny 

- B5 — Refactor /api/claims/[id]/certify-plot to the repository + use-case layer; remove raw SQL (DEC-16 compliance) 

- B6 — Wire claimPublicationWindowSweep (21-day) + unclaimedShareSweep (60day) into JobDispatcherService on cron 

- M1 — Build grievance filing + tracking + 4-level escalation page, API, entity, and escalation job 

#### **9.2  P1 — Missing Citizen Services (ship next)** 

The P1 band builds the citizen-service features that are documented but absent. These are the statutory citizen rights (document downloads, possession status, public tracking, profile/KYC) and the in-app notification center. They build on the P0 integrity floor. 

- M6 — Five citizen document-download routes (Form-II, Form-III, Form-IV, award, payment receipt) + documents card on dashboard 

- M7 + U4 — Citizen-facing Form-III batch GET (fixes the latent 403 bug) + 21-day public-notice viewer page 

- M3 — Possession status viewer: citizen GET endpoint + dashboard card showing perplot poss_status 

XXV 

Citizen Portal — Gap Analysis & Remediation Plan 

- M2 — Public claim tracking page (/citizen/track) + /api/citizen/claims/track with OTP + rate limiting + privacy-safe status 

- M5 — Profile / KYC management page (/citizen/profile) + citizen-scoped API; mobile-change flow, KYC upgrade, DPDP consent withdrawal 

- M4 — In-app notification center page (/citizen/notifications) + citizen-scoped /api/citizen/notifications GET 

#### **9.3  P2 — Real Notification Gateway & Backend Completeness** 

The P2 band wires the real notification delivery and closes the remaining backend gaps (the DP materializer and the PAN backfill). This is when the seven citizen notification templates actually reach the citizen through a real gateway. 

- S7 — Wire real SMS gateway (MSG91/Karix/gov gateway), WhatsApp Business Cloud API, SMTP relay; replace console/mock providers in production (retain for dev/test) 

- Notification delivery infrastructure — retry with exponential backoff, bounce handling, DND compliance, delivery-receipt webhook, citizen preference center (/citizen/notifications/preferences) 

- B3 — Build MaterializeClaimUseCase for Direct Purchase (Family B atomic materializer) 

- B4 — Build PanBackfillUseCase (propagate citizen PAN hash to master.land_owner + share_register after KYC bind) 

- S6 — Integrate NSDL/UTIITSL PAN verification API; retire the MANUAL_ENTRY fallback for verified citizens 

#### **9.4  P3 — UI/UX Polish & Static-Surface Cleanup** 

The P3 band closes the UI/UX defects and the static surfaces that do not block correctness but block usability and compliance. This is the final polish before production. 

- U1 — Add <DialogTitle> to the 6 flagged modals (WCAG 4.1.2 P0 compliance); full accessibility audit 

- U2 — Create src/app/page.tsx root landing page with citizen + staff login paths; fix the 404 on the primary login entry 

- U3 — Replace hardcoded 'employment_application' with CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION 

- S2 + M8 — Create Privacy Policy, Terms of Service, Citizen Charter pages; convert footer spans to links 

- S1 — Resolve /citizen/portal alias (redirect or remove) 

- S5 — Wire 'Complete KYC Now' CTA to the new /citizen/profile page (built in P1) 

XXVI 

Citizen Portal — Gap Analysis & Remediation Plan 

- Mobile + low-connectivity audit — responsive check at 375px, draft auto-save, OTP auto-read/copy, offline tolerance 

#### **9.5  Effort and Sequencing** 

|**Band**|**Items**|**Effort**|**Ships**|
|---|---|---|---|
|P0|B1, B2, B5, B6, M1 (grievance)|~7 engineering days|First — backend integrity<br>+ statutory floor|
|P1|M6, M7+U4, M3, M2, M5, M4|~8 engineering days|Second — missing citizen<br>services|
|P2|S7 gateway, notif infra, B3, B4, S6|~5 engineering days|Third — real delivery +<br>backend complete|
|P3|U1, U2, U3, S2+M8, S1, S5, mobile<br>audit|~2 engineering days|Last — UI/UX polish|



###### **Total: ~22 engineering days to 100%-ready** 

The four bands total roughly twenty-two engineering days. P0 (seven days) delivers a correct, statutory-compliant backend with grievances. P1 (eight days) delivers every missing citizen service. P2 (five days) wires real notification delivery and closes the backend. P3 (two days) polishes the UI and fixes the static surfaces. The portal is 100%-ready when P3 ships and every edge case in Section 8 has a passing test. 

XXVII 

Citizen Portal — Gap Analysis & Remediation Plan 

### **10.  The 100%-Ready Target State** 

This section specifies what the citizen portal looks like when it is 100 percent ready — the target against which the remediation is measured. The target is a portal where every documented journey is end-to-end live, every statutory citizen right is available in-portal, every notification reaches the citizen through a real gateway, and every edge case in Section 8 has a tested resolution. 

#### **10.1  The Target Feature Matrix** 

|**Journey**|**Today**|**100%-Ready target**|
|---|---|---|
|Auth & KYC|Live (PAN external<br>verify stubbed)|PAN verified via NSDL API; mobile-change flow;<br>DPDP withdrawal; OTP retry + fallback; session<br>draft resume|
|Form-I claim|Live (B1/B2 gaps)|Share-matched on submission; no eager register;<br>draft resume; all 10 edge cases handled|
|Compensation & DBT|Live (sweeps missing)|21-day + 60-day sweeps live; returned-payment re-<br>credit; Form-16A download; tax exemption; joint<br>accounts; deceased-payee succession|
|Document viewing|Form-I + ack only|All 7 statutory documents downloadable in-portal;<br>documents card on dashboard|
|Grievance|Missing|Full filing + tracking + 4-level escalation + SLA<br>auto-escalation + attachments + withdrawal|
|Possession status|Missing|Per-plot poss_status card;<br>dispute/encroachment/supersession display|
|R&R / employment|Live|BR-10 quota block; duplicate nominee detection;<br>withdrawal flow; all 7 edge cases handled|
|PAF census & CR-80|Live|Death-update; age-out re-eval; duplicate dedup;<br>signed QR tamper-evidence|
|Public notices / Form-<br>III|Missing (citizen)|21-day notice viewer; citizen-aware Form-III GET<br>(no 403)|
|Notifications|Stubbed (console)|Real SMS + WhatsApp + Email; retry; bounce;<br>DND; preference center; in-app history; multi-<br>language|
|Profile / KYC|Missing|Full profile page; KYC upgrade; mobile change;<br>consent management|
|Public claim tracking|Missing|Guest track by claim ID + OTP; privacy-safe<br>status; rate-limited|



XXVIII 

Citizen Portal — Gap Analysis & Remediation Plan 

#### **10.2  The Target Page Inventory** 

When 100 percent ready, the citizen portal will have these pages under src/app/citizen: the dashboard (/citizen), the family/PAF census (/citizen/family), the nomination (/citizen/nomination), the manual hub and guide viewer (/citizen/manual, /citizen/manual/[slug]), plus the new grievance page (/citizen/grievance), the public track page (/citizen/track), the profile/KYC page (/citizen/profile), the notifications center (/citizen/notifications) and its preferences sub-page, the public-notice viewer (/citizen/notices), and the three legal pages (/citizen/privacy, /citizen/terms, /citizen/charter). A root landing page at src/app/page.tsx routes citizens to /citizen and staff to /login. Every page is responsive at 375px, every form auto-saves drafts, and every modal has an accessible DialogTitle. 

#### **10.3  The Target API Inventory** 

The target API surface adds these citizen-scoped routes to the existing eleven: /api/citizen/grievances (GET/POST) and /api/citizen/grievances/[id] (GET) for grievances; /api/citizen/claims/track (POST) for public tracking; /api/citizen/claims/[id]/form-ii, /form-iii, /api/citizen/claims/[id]/possession/form-iv, /api/citizen/claims/[id]/award, /api/citizen/claims/[id]/payment-receipt, /api/citizen/claims/[id]/form-16a for document downloads; /api/citizen/claims/[id]/possession (GET) for possession status; /api/citizen/claims/form-iiibatch (GET) for the Form-III batch (fixing U4); /api/citizen/notifications (GET) and /api/citizen/notifications/preferences (GET/PUT) for the notification center; /api/citizen/profile (GET/PUT) and /api/citizen/profile/mobile-change (POST) for profile/KYC; /api/citizen/notices (GET) for the public-notice viewer. Every route is ownership-checked via getCurrentCitizen and returns PII-masked data where appropriate. 

XXIX 

Citizen Portal — Gap Analysis & Remediation Plan 

### **11.  Acceptance Gates — Definition of Done** 

The portal is 100 percent ready only when all four acceptance gates pass. Each gate is a concrete, testable condition; a gate is not passed by assertion but by a demonstrated test or audit. 

#### **11.1  The Four Gates** 

|**Gate**|**Condition**|**How verified**|
|---|---|---|
|G1 — Journey<br>completeness|Every journey in §10.1 target column is live end-<br>to-end|Walkthrough test per<br>journey; the 6 citizen-manual<br>guides executed step-by-step<br>against the live portal|
|G2 — Edge-case<br>coverage|All 47 edge cases in §8 have a passing automated<br>test|Test suite run; 47 green tests<br>(unit or integration) covering<br>each edge case's resolution|
|G3 — Notification<br>delivery|A real SMS, WhatsApp, and email reaches a real<br>device for each of the 7 lifecycle events|Live send test to a test citizen<br>for each event; delivery<br>confirmed on device; retry +<br>bounce paths tested|
|G4 —<br>Accessibility &<br>compliance|WCAG 4.1.2 (DialogTitle on all modals); DPDP<br>consent + withdrawal; privacy-safe public tracking;<br>DND compliance|axe-core accessibility scan;<br>DPDP consent-flow test;<br>public-tracking privacy test<br>(no PII without login); DND-<br>registry check test|



#### **11.2  The Final Test Pass** 

The final test pass before production is a walk-through of the six citizen-manual guides using the four personas from the manual test guide (docs/usermanual/manual_test_citizen_portal_form_i.md): TC-CIT-01 (standard landowner), TC-CIT-02 (bata-plot bargadar), TC-CIT-03 (partial co-sharer), TC-CIT-04 (nominee candidate), plus a negative persona (validation guards). Each persona walks every journey they are eligible for, and every edge case in Section 8 that applies to that persona is triggered and verified. The portal ships to production only when all four personas complete all their journeys with all applicable edge cases resolved, the notification delivery is confirmed on a real device, and the accessibility scan is clean. This is the definition of 100 percent ready. 

XXX 

Citizen Portal — Gap Analysis & Remediation Plan 

### **Appendix A.  Static & Stubbed Surfaces — Quick Reference** 

The nine static or stubbed surfaces, consolidated for the engineering backlog. Each row is one ticket. 

|**#**<br>**Surface**|**File**|**Fix band**|
|---|---|---|
|S<br>1<br>/citizen/portal redirect stub|src/app/citizen/portal/page.tsx|P3|
|S<br>2<br>Footer legal links (dead spans)|src/app/citizen/components/<br>CitizenFooter.tsx|P3 (with M8)|
|S<br>3<br>/citizen/grievance route declared, no<br>page|src/core/config/citizen.config.ts:99|P0 (M1)|
|S<br>4<br>"Citizen Login" link → non-existent /|CitizenHeader.tsx:141; login/page.tsx:4|P3 (U2)|
|S<br>5<br>"Complete KYC Now" dead redirect|CitizenDashboard.tsx:764|P3 (with M5)|
|S<br>6<br>PAN KYC external verify manual stub|api/citizen/auth/kyc-lookup/route.ts:111-<br>125|P2|
|S<br>7<br>All notification channels console/mock|CitizenProviderRegistry.ts:14-18|P2|
|S<br>8<br>Manual hub metadata hardcoded|manual/page.tsx:24-75|Low —<br>intentional<br>copy|
|S<br>9<br>nomination/kyc-lookup 1-line re-export|nomination/kyc-lookup/route.ts:1|Low —<br>acceptable|



XXXI 

Citizen Portal — Gap Analysis & Remediation Plan 

### **Appendix B.  Missing Features — Quick Reference** 

The nine missing features, consolidated for the engineering backlog. Each row is one epic. 

|**#**|**Feature**|**Build (page + API + use case)**|**Fix band**|
|---|---|---|---|
|M<br>1|Grievance filing + tracking +<br>escalation|/citizen/grievance + /api/citizen/grievances +<br>grievance entity + escalation job|P0|
|M<br>2|Public claim tracking (no login)|/citizen/track + /api/citizen/claims/track (OTP +<br>rate-limit)|P1|
|M<br>3|Possession status viewer|dashboard card +<br>/api/citizen/claims/[id]/possession GET|P1|
|M<br>4|In-app notification center|/citizen/notifications + /api/citizen/notifications<br>GET|P1|
|M<br>5|Profile / KYC management|/citizen/profile + /api/citizen/profile + mobile-<br>change flow|P1|
|M<br>6|Document downloads<br>(II/III/IV/award/receipt)|5 routes + documents card|P1|
|M<br>7|21-day public-notice viewer|/citizen/notices + citizen-aware Form-III GET|P1 (with U4)|
|M<br>8|Privacy / Terms / Charter pages|3 static pages + footer links|P3|
|M<br>9|Real SMS/WhatsApp/Email<br>gateway|3 real providers + delivery infra|P2 (with S7)|



XXXII 

Citizen Portal — Gap Analysis & Remediation Plan 

### **Appendix C.  Edge Case Master List — 47 Cases** 

The complete edge-case inventory across nine journeys. Each row is one test that must pass before the portal is 100 percent ready. The cases are grouped by journey and numbered for traceability to the test suite. 

|**Journey**|**Edge cases**|**Count**|
|---|---|---|
|Auth & KYC|PAN not in land_owner; mobile changed; OTP delivery failure;<br>DPDP withdrawal; session expiry mid-wizard; PAN<br>collision/fraud; OTP brute force|7|
|Form-I claim|Competing title suits; bank mortgage; PoA holder; minor claimant;<br>death of claimant; recorded bargadar; share-register mismatch;<br>partial co-sharer; multi-plot cross-mouza; draft save/resume|10|
|Compensation &<br>payment|Payment returned; UTR mismatch; Form-16A download; tax<br>exemption; joint accounts; deceased payee; partial payment|7|
|Grievance|Anonymous; on behalf of another; escalation timeout; duplicate<br>detection; post-resolution; attachments; withdrawal|7|
|Possession status|Partial possession; under dispute; encroachment; supersession; not<br>yet dispatched|5|
|Notifications|SMS delivery failure; WhatsApp opt-out; email bounce; DND<br>compliance; multi-language; preference center; in-app history|7|
|PAF census &<br>CR-80|Member deceased; dependent ages out; selection change; duplicate<br>member; QR tampering|5|
|Employment<br>nomination|BR-10 quota exceeded; duplicate nominee (BR-1); XOR burn re-<br>nomination (BR-2); BR-56 multi-deed; medical rejection; PVR<br>failure; candidate withdrawal|7|
|Public claim<br>tracking|Claim ID not found; phone mismatch; another citizen's claim<br>privacy; rate limiting; guest tracking|5|
|TOTAL||47|



###### **47 tests = the definition of 'all edge cases handled'** 

The user's bar is 'all type of edge cases handle'. This appendix is that bar made concrete: 47 named cases, each with a resolution in Section 8, each requiring a passing test. A feature is not done when its happy path works; it is done when every edge case in its journey has a green test. The remediation is complete when all 47 are green and the four acceptance gates in Section 11 pass. 

XXXIII 

Citizen Portal — Gap Analysis & Remediation Plan 

### **Appendix D.  Source Basis & References** 

This analysis is grounded in the following documentation and source artifacts, all within /home/z/my-project/repo-clone. Each is the authoritative source for the findings cited. 

|**Source**|**Path**|**What it provided**|
|---|---|---|
|Citizen manual (6<br>guides)|docs/citizen-manual/01..06-*.md|The intended citizen journeys (Form-I,<br>Form-A, Form-V, compensation, PAF,<br>notices/grievance)|
|PRD|docs/prd.md §3.1, §7 (DEC-38)|Citizen role definition, realm-boundary<br>intent, permission matrix|
|M3 gap audit|docs/m3-gap.md|The 31% maturity score and the 6<br>named backend gaps (B1–B6)|
|Forensic UI/UX<br>audit|docs/audit/forensic-ui-ux-architecture-<br>audit.md|WCAG DialogTitle violation (U1),<br>hardcoded entity string (U3)|
|Form-I flow doc|docs/form-i-claim-flow.md|Realm boundary, authorization<br>hardening|
|Manual test guide|docs/usermanual/<br>manual_test_citizen_portal_form_i.md|The 4 test personas + 6 scenarios + sign-<br>off matrix|
|.gsd roadmap|.gsd/ROADMAP.md (Phases<br>9,10,12,13)|Phases marked complete; basis for 'what<br>is live'|
|Agent memory<br>SSoT|.agent-memory/business-rules.md,<br>decisions.md, schema-map.md|BR-* and DEC-* invariants (DEC-3<br>realm, BR-14 PAN, BR-13 tribunal)|
|Citizen pages<br>(source)|src/app/citizen/*.tsx|The 7 live pages + components|
|Citizen API<br>(source)|src/app/api/citizen/**/*.ts|The 11 live API routes|
|Citizen auth|src/lib/citizen-auth.ts|PAN+OTP+DPDP auth realm, session,<br>KYC bind|
|Citizen config|src/core/config/citizen.config.ts|Portal config, declared routes (incl.<br>missing /citizen/grievance)|
|Citizen<br>capabilities|src/core/authorization/config/citizen-<br>capabilities.config.ts|The 17 authorized citizen permissions|
|Notification<br>templates|src/core/notifications/templates/citizen-<br>notification.templates.ts|The 7 lifecycle events + bilingual copy|
|Notification<br>providers|src/core/notifications/providers/<br>citizen/CitizenProviderRegistry.ts|The console/mock provider stub (S7)|



XXXIV 

