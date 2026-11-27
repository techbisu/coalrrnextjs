CODEBASE  INTEGRITY  &  HYGIENE  AUDIT 

# **Critical Fallbacks & Deprecated Code — Full-Application Audit** 

Misleading fallback patterns · Dead & orphaned functionality · Stale documentation 13 CRITICAL · 26 HIGH · 17 MEDIUM · ~55 deprecated items · 2 stale docs 

Document Type:  Consolidated Engineering Audit Report Version:  1.0 Issue Date:  26 November 2026 Scope:  Full application codebase — src/application, src/modules, src/infrastructure, src/app/api, src/shared/components, src/core, prisma/schema.prisma, docs/ Methodology:  Three parallel deep-sweeps (core/domain, API/UI, deprecated-code) with file:line evidence and severity ratings Source Basis:  repo-clone — live source tree (Next.js 16 + Prisma + TypeScript) Audience:  ECL IT engineering leadership, Platform architects, Security review Classification:  Internal — Engineering Use 

Eastern Coalfields Limited  (ECL)                                                            Coal Land Acquisition & R&R Programme 

## **Table of Contents** 

|**1.  Executive Summary**<br>**............................................................................................................**<br>**1**|
|---|
|1.1  Finding Counts by Severity and Layer<br>..........................................................................<br>2|
|1.2  The Cross-Cutting Themes<br>............................................................................................<br>2|
|**2.  Methodology & Severity Rubric**<br>**........................................................................................**<br>**3**|
|2.1  How the Audit Was Conducted<br>.....................................................................................<br>3|
|2.2  Severity Rubric<br>..............................................................................................................<br>3|
|2.3  Confidence Rating for Deprecated-Code Findings<br>.......................................................<br>4|
|**3.  CRITICAL Fallbacks That Mislead Business Logic**<br>**.......................................................**<br>**5**|
|C1.  Fabricated PAN Hash Written to master.land_owner from Claim ID<br>..........................<br>5|
|Core-C1·ApproveClaimUseCase.ts:139-145·Identity integrity<br>.............................<br>5|
|C2.  db-as-any Direct Write + Catch-and-Continue on Share-Register Link<br>......................<br>6|
|Core-C2·SubmitClaimUseCase.ts:705-720·Transactional integrity<br>......................<br>6|
|C3.  Transaction Failure Retried Outside Any Transaction<br>.................................................<br>6|
|Core-C3·PrismaClaimRepository.ts:468-473·Atomicity<br>.......................................<br>6|
|C4.  Statutory 21-Day Publication/Freeze INSERTs Swallowed as Non-Blocking<br>............<br>7|
|Core-C4·PrismaClaimRepository.ts:815-835·Statutory compliance<br>.....................<br>7|
|C5.  Synthetic VIRTUAL share_reg_id + Fabricated Acres Passed Downstream<br>..............<br>7|
|Core-C5·PrismaClaimRepository.ts:1137-1173·Register integrity<br>.......................<br>7|
|C6.  Fabricated Official Claim Code on DB Allocation Failure<br>..........................................<br>8|
|Core-C6·PrismaClaimRepository.ts:1192-1215·Statutory identifier<br>.....................<br>8|
|C7.  Materialize Hardcodes MATCH + 1.0000 Score Without Running|
|ShareMatchService<br>...............................................................................................................<br>9|
|Core-C7·MaterializeClaimUseCase.ts:226-239·Tally-engine bypass<br>...................<br>9|
|C8.  ApproveClaim Always Returns APPROVED + bank_account_created: true<br>.............<br>9|
|Core-C8·ApproveClaimUseCase.ts:421-429·Response integrity<br>..........................<br>9|
|C9.  EventBus Publish Failures Swallowed—Payroll Never Triggers<br>............................<br>10|
|Core-C9·ApproveClaimUseCase.ts:417-419 + MaterializeClaimUseCase.ts:276-<br>278·Workflow spine<br>.................................................................................................<br>10|



I 

|C10.  Claims Workflow Guards Pass-by-Default Unless Meta Flag Explicitly Set<br>..........<br>10|
|---|
|Core-C10·claims.guards.ts:11-25·Gate integrity<br>.................................................<br>10|
|C11.  Citizen-Context Auth Bypass Grants ANY claim.*/ document.*Permission<br>........<br>12|
|API/UI-C1·authorize.ts:57-90·Privilege escalation<br>.............................................<br>12|
|C12.  Failed PAN/KYC Lookup Swallowed and Shown as Successful Identity Lock<br>......<br>12|
|API/UI-C2·LandLoserKycStep.tsx:79-104·Identity verification<br>........................<br>12|
|C13.  OTP/Identity Verification State Defaults to true<br>......................................................<br>13|
|API/UI-C3·FormIWizardForm.tsx:87·Verification default<br>.................................<br>13|
|3.1  CRITICAL Findings Summary<br>...................................................................................<br>13|
|**4.  HIGH-Severity Fallbacks**<br>**.................................................................................................**<br>**15**|
|4.1  Fabricated Financial & Disbursement Fields<br>..............................................................<br>15|
|4.2  Fabricated Identity, Geographic & Statutory Fields<br>...................................................<br>15|
|4.3  Hardcoded Demo Defaults on Production Forms<br>.......................................................<br>17|
|4.4  Silent Catches & Dead Feature Surface (API/UI)<br>.......................................................<br>17|
|**5.  MEDIUM-Severity Fallbacks**<br>**...........................................................................................**<br>**19**|
|5.1  Fabricated Display Fields & Workflow-State Defaults<br>..............................................<br>19|
|5.2  Dead Feature Surface, Truncation & Skipped Lookups<br>..............................................<br>20|
|**6.  Deprecated, Unused & Dead Functionality**<br>**....................................................................**<br>**22**|
|6.1  Orphaned Use-Case Classes (zero importers, not wired in DI)<br>..................................<br>22|
|6.2  DI-Wired Singletons That Are Never Invoked<br>...........................................................<br>23|
|6.3  Dead API Routes (zero callers anywhere in src/)<br>........................................................<br>23|
|6.4  Dead Repositories, Services & Barrels<br>.......................................................................<br>24|
|6.5  Prisma @@ignore Model & Unreferenced Models<br>....................................................<br>24|
|6.6  Unused Dependencies & Orphaned Migration SQL<br>...................................................<br>25|
|6.7  Dev/Admin Tooling Exposed Without Env Guard<br>.....................................................<br>25|
|6.8  Deprecated Page & Commented-Out Blocks<br>..............................................................<br>26|
|**7.  Stale Documentation That Misleads Planning**<br>**................................................................**<br>**27**|
|7.1  docs/m3-gap.md—Claims Three Gaps Are Missing When They Are Remediated<br>..<br>27|



II 

|7.2  docs/workflow-simplification-report.md—Claims COMPLETE|When Deletions|
|---|---|
|Were Never Executed<br>.............................................................................|............................<br>27|
|7.3  Other Stale-by-Design Documentation<br>............................................|...........................<br>28|
|**8.  Cross-Cutting Themes & Structural Fixes**<br>**..........................................**|**...........................**<br>**29**|
|8.1  Theme 1—The Silent Catch-and-Return-Default<br>..........................|...........................<br>29|
|8.2  Theme 2—The Fabricated Foreign Key<br>........................................|............................<br>29|
|8.3  Theme 3—The Inverted Verification Default<br>................................|...........................<br>29|
|**9.  Prioritized Remediation Roadmap**<br>**.......................................................**|**...........................**<br>**31**|
|9.1  The Five Waves<br>................................................................................|...........................<br>31|
|9.2  What Must Not Be Done<br>..................................................................|...........................<br>32|
|9.3  Verification After Each Wave<br>..........................................................|...........................<br>32|
|**Appendix A.  Complete Finding Index**<br>**......................................................**|**...........................**<br>**33**|



Right-click here and choose “Update Field” to generate the table of contents. 

_To populate page numbers: open in Microsoft Word or WPS, right-click the TOC above, and select “Update Field” → “Update entire table”._ 

III 

Critical Fallback & Deprecated-Code Audit 

### **1.  Executive Summary** 

This audit reviews the full CoalRR application codebase (the Eastern Coalfields landacquisition and rehabilitation-and-resettlement platform) for two distinct failure classes: (a) critical fallback patterns that mislead business logic — places where a try/catch swallows an error and returns a default value, where a hardcoded fallback fabricates data that looks real, or where a verification gate is effectively a no-op; and (b) deprecated, unused, or dead functionality — orphaned files, dead exports, unwired routes, stale documentation, and unused dependencies. The audit was conducted as three parallel deep-sweeps of the live source tree (src/application use cases, src/modules services, src/infrastructure repositories, src/app/api routes, src/shared/components UI, src/core authorization, prisma/schema.prisma, and docs/), each returning structured findings with file:line citations and severity ratings. This document consolidates those findings into a single prioritized report. 

The headline result is serious. The codebase contains 13 CRITICAL fallback patterns that fabricate statutory identifiers, defeat identity-verification gates, swallow statutory publication freezes, bypass the tally engine, and grant privilege-escalation paths to citizen sessions. A further 26 HIGH-severity patterns fabricate financial, geographic, and identity fields on records that reach officers, banks, and auditors. Alongside the fallback defects, approximately 55 deprecated or dead artifacts remain in the tree — including 13 orphaned use-case classes, 13 dead API route-groups, a broken barrel file, four orphaned migration SQL files, and two documentation files whose central claims are false. Two of those stale docs (docs/m3-gap.md and docs/workflow-simplification-report.md) actively mislead planning by claiming remediations are missing when they exist, and claiming deletions are complete when the deleted code is still present. 

**The five findings that demand immediate action** 

1. AUTH BYPASS (API/UI-C1, authorize.ts:57-90): a citizen session with a crafted Referer header passes the authorizeApi check for claim.approve, claim.certify, and claim.legal_scrutiny because the citizen-context branch grants any permission starting with 'claim.' or 'document.'. A citizen can self-approve their own land-compensation claim. 

2. FABRICATED PAN HASH (Core-C1, ApproveClaimUseCase.ts:139-145): when a claim has no verified PAN, the use case hashes the claim UUID and writes it to land_owner.pan_hash, share_register.pan_hash, and citizen.account.pan_hash — a fake identity that defeats the uniqueness dedup gate. 

3. STATUTORY FREEZE SWALLOWED (Core-C4, PrismaClaimRepository.ts:815-835): the Form-III 21-day public-objection freeze and notification-publication INSERTs are wrapped in bare catch {} blocks; if they fail, the claim advances with no freeze applied. 

I 

Critical Fallback & Deprecated-Code Audit 

4. NO-OP WORKFLOW GUARDS (Core-C10, claims.guards.ts:11-25): the tallyMatched and titleScrutinyCleared guards perform no query — they pass automatically unless the caller has already set a meta flag. A claim with an active court stay advances to disbursement. 

5. INVERTED VERIFICATION DEFAULT (API/UI-C3, FormIWizardForm.tsx:87): otpVerified initializes to true, and the KYC catch block (API/UI-C2) sets it true on failure — the statutory identity lock is decorative. 

#### **1.1  Finding Counts by Severity and Layer** 

|**Layer**|**CRITICAL**|**HIGH**|**MEDIUM**|**LOW**|**Total**|
|---|---|---|---|---|---|
|Core / domain / persistence|10|15|8|—|33|
|API / UI / infra / auth|3|11|9|3|26|
|Deprecated / unused (all layers)|—|~38 (high-<br>confidence)|~12|~5|~55|
|Stale documentation|—|2|—|—|2|
|TOTAL|13|26 + 38|17 + 12|3 + 5|116|



#### **1.2  The Cross-Cutting Themes** 

Three anti-patterns recur across the majority of findings and are worth naming explicitly because fixing the pattern, not just each instance, is the highest-leverage remediation. First, the silent catch-and-return-default: dozens of repository methods and API handlers wrap their body in try/catch and return an empty array, null, or a hardcoded fallback on any error, making a backend failure indistinguishable from a legitimate empty result. Second, the fabricated foreign key: when a required identifier (proposal_id, plot_id, pan_hash, share_reg_id, claim_code) is missing, the code synthesizes one from a UUID, a hash, or a hardcoded string and persists it as if it were a verified reference, defeating every downstream integrity check. Third, the inverted verification default: gates and flags (otpVerified, claim state, approval status) initialize to their 'passed' state rather than their 'unverified' state, so a skipped or failed check looks like a successful one. Section 8 expands each theme with the specific instances and the structural fix. 

II 

Critical Fallback & Deprecated-Code Audit 

### **2.  Methodology & Severity Rubric** 

#### **2.1  How the Audit Was Conducted** 

The audit was executed as three parallel deep-sweeps of the live source tree at /home/z/my-project/repo-clone, each scoped to a distinct dimension of the problem and each returning structured findings with file:line citations and severity ratings. The three sweeps were independent and ran concurrently; their findings are consolidated here without overlap. 

- Sweep 1 — Core/domain/persistence fallback patterns: read every use case in src/application/use-cases/ (land-acquisition, claims, disbursement, paf, possession, project, rnr-payrolls, employment), every service in src/modules/claims/services and src/modules/*/services, and every Prisma*Repository in src/infrastructure/persistence/repositories. Searched for try/catch-and-return-default, hardcoded fallback values, synthetic IDs passed as real, catch-and-continue that hides failed business steps, default status values that mask uncomputed results, as any casts on business data, and direct db-as-any access bypassing the typed repository. 

- Sweep 2 — API/UI/infra/auth fallback patterns: read every route.ts under src/app/api/ (claims, plots, proposals, master-data, document-engine, auth, citizen), the Form-I wizard and all coalrr claims components, src/proxy.ts (the Next.js 16 middleware), and src/core/authorization/. Searched for 200-with-empty-data on error, enabled-gated queries that hide missing data, orphaned state with no input, catch-and-show-success, default role/mode assumptions, N/A placeholders shown as real data, accepted-butignored API params, routes with no caller, and auth fallbacks that grant access. 

- Sweep 3 — Deprecated/unused functionality: mapped the full repo structure, then for every use case, service, repository, route, and exported symbol, grepped for importers across src/ to confirm zero references. Checked for .old/.bak/.deprecated suffixes, commented-out blocks, @@ignore Prisma models, stale docs, unused package.json dependencies, dead barrels, and orphaned migration SQL. Each finding carries a confidence rating based on the grep evidence. 

#### **2.2  Severity Rubric** 

Each fallback finding is rated on a four-point scale based on the business consequence, not the code complexity. The rubric is deliberately strict: a finding is CRITICAL only if it can change what a citizen, officer, bank, or auditor sees or decides on a statutory or financial path, or if it defeats a security or integrity gate. 

III 

Critical Fallback & Deprecated-Code Audit 

|**Severity**|**Definition**|**Examples in this audit**|
|---|---|---|
|CRITICA<br>L|Fabricates a statutory identifier, defeats a<br>security/integrity gate, swallows a statutory<br>obligation, or grants unauthorized access. Affects<br>money, identity, or legal compliance.|Fake PAN hash, citizen auth bypass,<br>swallowed 21-day freeze, no-op<br>workflow guards, fabricated claim<br>codes|
|HIGH|Fabricates a financial/identity/geographic field that<br>reaches an officer, bank, or audit trail, or masks a<br>backend failure as legitimate empty data on a core<br>path.|Plaintext bank-account fallback,<br>fabricated disbursement fields, zero-<br>acre plot, hardcoded bank/location<br>defaults|
|MEDIU<br>M|Fabricates a display field, defaults a workflow state<br>to a specific value, or truncates data without<br>indication. Misleading but not directly money- or<br>identity-bearing.|N/A shown as data, 'Citizen'/'Drafting'<br>defaults, 2000-row silent truncation,<br>orphaned notification filter|
|LOW|Cosmetic or narrow edge case; failure is mostly<br>surfaced; no data corruption or compliance impact.|/api/auth/me logs out on backend<br>error, UUID-prefix as proposal code<br>label|



#### **2.3  Confidence Rating for Deprecated-Code Findings** 

Deprecated-code findings use a separate three-point confidence scale because the question is not 'how bad' but 'how certain are we it is dead'. HIGH confidence means the grep evidence is unambiguous (zero importers anywhere in src/ outside the artifact's own definition). MEDIUM means the artifact is likely dead but a dynamic reference (DI container string key, runtime import) could not be fully ruled out. LOW means the artifact is suspicious and warrants a deeper check before deletion. 

|**Confidence**|**Evidence standard**|**Action**|
|---|---|---|
|HIGH|Grep across src/ (excluding the artifact's own file) returns<br>zero importers; for DI singletons, zero references outside<br>the DI module that defines them.|Safe to delete after a final CI<br>build verification|
|MEDIUM|Likely dead but a dynamic reference (string-keyed DI,<br>runtime import path) could not be fully ruled out by static<br>grep.|Confirm with a runtime trace<br>or feature-flag before<br>deletion|
|LOW|Suspicious — e.g. a dependency that may be used<br>implicitly by the framework.|Investigate before any action|



IV 

Critical Fallback & Deprecated-Code Audit 

### **3.  CRITICAL Fallbacks That Mislead Business Logic** 

This section details all 13 CRITICAL findings in priority order. Each finding carries the file:line citation, a quoted code snippet, the business consequence, and the prescribed fix. The first ten (C1–C10) come from the core/domain/persistence sweep; the last three (C11–C13) come from the API/UI/auth sweep. Findings C11–C13 are the most urgent to remediate because they are externally exploitable; C1–C10 are the most damaging internally because they corrupt the integrity of the claims engine itself. 

###### **Read these first — the externally exploitable criticals** 

Three of the thirteen CRITICAL findings are exploitable by a citizen session without any privileged access: C11 (citizen auth bypass on claim.approve/certify), C12 (failed KYC shown as verified), and C13 (otpVerified defaults to true). Together they mean a citizen can pass the identityverification gate without verifying, and then approve their own claim. These three should be the first remediation work, ahead of the core-engine criticals, because they are the entry point that makes the others reachable. 

#### **C1.  Fabricated PAN Hash Written to master.land_owner from Claim ID** 

##### **Core-C1  ·  ApproveClaimUseCase.ts:139-145  ·  Identity integrity** 

// src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts:139-145 if (!panHash) { 

panHash = IdentityCryptoService.hashPAN(claim.id)!   // hashes the CLAIM UUID } else if (panHash.length !== 64) { panHash = IdentityCryptoService.hashPAN(panHash)! 

} 

// then written to master.land_owner.pan_hash, claims.share_register.pan_hash, // citizen.account.pan_hash (lines 220-282) 

Consequence: When a claim has no verified PAN, the use case hashes the claim's UUID and writes that hash into the pan_hash column of master.land_owner, claims.share_register, and citizen.account. Every downstream dedup guard (the uq_land_owner_pan_hash unique constraint, the identity-conflict check at line 212) treats this fake hash as a real verified PAN. A second claim for the same person produces a different fake hash and sails past the fraud block. The DPDP Act 2023 / CIL BR-14 identity-architecture uniqueness gate is defeated. 

Fix: Do not fabricate a pan_hash. If the claim has no verified PAN, the approve path must fail with a clear error (or route to the assisted-intake fallback) rather than inventing an identifier. The pan_hash column must only ever hold the hash of a PAN that was actually verified through the KYC step. Add a repository-level invariant: land_owner.pan_hash is non-null only when a corresponding verified_kyc record exists. 

V 

Critical Fallback & Deprecated-Code Audit 

#### **C2.  db-as-any Direct Write + Catch-and-Continue on Share-Register Link** 

##### **Core-C2  ·  SubmitClaimUseCase.ts:705-720  ·  Transactional integrity** 

// src/application/use-cases/land-acquisition/claims/SubmitClaimUseCase.ts:705-720 if (typeof (db as any)?.share_register?.update === 'function') { try { await (db as any).share_register.update({ where: { share_reg_id: matchedShareId }, data: { share_status: 'CLAIMED', claim_id: claim.id, claim_source: 'CITIZEN', ... }, }) } catch (err: any) { console.warn('[SubmitClaimUseCase] Warning on direct db share_register update:', err?.message) } } 

Consequence: The typed claimRepository.linkShareToClaim call at line 699 already performs this update; this block re-does it directly on db with an as any cast, bypassing the typed repository contract. If the typed call failed silently, this duplicate write masks it; if this write fails, the claim is still returned as MATCH with share_reg_id set, but the register row is never actually flipped to CLAIMED. Downstream payroll sees an unclaimed share and the claim looks complete when it is partially materialized. 

Fix: Remove the entire db-as-any block. The linkShareToClaim repository method is the single source of truth for the share-register update; if it fails, the use case must fail (or retry within the transaction), not swallow the error. Audit every (db as any)?.model?.method call in SubmitClaimUseCase (there are 14 of them) and route each through its typed repository. 

#### **C3.  Transaction Failure Retried Outside Any Transaction** 

##### **Core-C3  ·  PrismaClaimRepository.ts:468-473  ·  Atomicity** 

// src/infrastructure/persistence/repositories/PrismaClaimRepository.ts:468-473 if (typeof db.$transaction === 'function') { try { 

createdClaim = await db.$transaction(async (tx) => runCreate(tx)); 

} catch { 

createdClaim = await runCreate(db);   // re-runs the WHOLE create with no tx } } 

Consequence: If the atomic claim-create transaction throws (a side-effect INSERT violated a constraint, a deadlock, a timeout), the catch re-runs the entire runCreate against the ambient db with no transaction. Any sub-step that already committed in the failed transaction is now duplicated or orphaned; the caller still gets back a createdClaim as if everything succeeded. The DEC-17 ambient-transaction atomicity guarantee for the core claim-submission path is defeated. 

VI 

Critical Fallback & Deprecated-Code Audit 

Fix: Remove the catch-and-retry-outside-transaction. If db.$transaction throws, the error must propagate to the use case, which returns a Fail. A partial transaction is rolled back by Prisma automatically; re-running outside the transaction creates the exact duplication the transaction was meant to prevent. 

#### **C4.  Statutory 21-Day Publication/Freeze INSERTs Swallowed as NonBlocking** 

##### **Core-C4  ·  PrismaClaimRepository.ts:815-835  ·  Statutory compliance** 

// src/infrastructure/persistence/repositories/PrismaClaimRepository.ts:815-835 await db.$executeRaw` INSERT INTO claims.workflow_freeze ... ` } catch { // Table may not be created in dev db; non-blocking fallback } ... await db.$executeRaw` INSERT INTO claims.notification_publication ... ON CONFLICT DO NOTHING ` } catch { // Non-blocking fallback } 

Consequence: The Form-III 21-day statutory public-objection freeze and the notification-publication-window row are inserted with a bare catch {}. If the table is missing, the constraint is violated, or the DB errors, the claim is still created and advances with no freeze applied. The statutory 21-day window that gates disbursement is silently absent. A claim can skip the objection window and proceed to compensation, which is a direct violation of RFCTLARR Act Section 19 and CBA Act statutory procedure. 

Fix: The freeze and publication INSERTs are statutory obligations, not telemetry. They must succeed or the claim creation must fail. Remove the bare catch blocks; if the table is genuinely optional in dev, gate the INSERT on an explicit env flag (env.NODE_ENV !== 'production') rather than swallowing the error. In production, a failed freeze INSERT must abort the transaction. 

#### **C5.  Synthetic VIRTUAL share_reg_id + Fabricated Acres Passed Downstream** 

##### **Core-C5  ·  PrismaClaimRepository.ts:1137-1173  ·  Register integrity** 

// src/infrastructure/persistence/repositories/PrismaClaimRepository.ts:1137-1173 rows.push({ 

> share_reg_id: `VIRTUAL-${ks.share_id}`,          // synthetic ID schedule_id: BigInt(params.scheduleId), khatian_no: kp.khatian?.khatian_no || '', 

share_acres: ks.share_acres ?? sched.available_area ?? sched.to_be_acquired_area, owner_name: ks.land_owner?.full_name || '', share_status: 'UNCLAIMED', khatian_share: ks, }) 

VII 

Critical Fallback & Deprecated-Code Audit 

} catch { // Safe fallback } 

Consequence: Three compounding defects. (a) The VIRTUAL-${share_id} string is returned to the caller as a usable share_reg_id; SubmitClaimUseCase line 697 calls linkShareToClaim('VIRTUAL-...') which does db.share_register.update({ where: { share_reg_id: 'VIRTUAL-...' } }) and silently updates zero rows. (b) share_acres falls back to the schedule-level available_area or to_be_acquired_area (the plot's gross area) when the khatian_share's own acres are null — the acreage that drives compensation is fabricated from unrelated schedule numbers. (c) The catch returns an empty rows array indistinguishable from 'no shares exist'. 

Fix: A synthetic candidate must never carry a share_reg_id that looks like a real FK. Return a separate flag (isVirtual: true) with a null share_reg_id, and have SubmitClaimUseCase treat virtual candidates as 'match against master data but do not link a register row' — the register row is created only by MaterializeClaimUseCase on officer approval. Never fall back to schedule-level area for a share's acres; if the khatian_share.acres is null, the candidate is incomplete and must not be returned. 

#### **C6.  Fabricated Official Claim Code on DB Allocation Failure** 

##### **Core-C6  ·  PrismaClaimRepository.ts:1192-1215  ·  Statutory identifier** 

// src/infrastructure/persistence/repositories/PrismaClaimRepository.ts:1192-1215 try { if (typeof (db as any).$queryRawUnsafe === 'function') { const rows = await (db as any).$queryRawUnsafe( `SELECT claims.allocate_claim_code($1) AS code`, year) if (rows?.[0]?.code) return rows[0].code } } catch {} try { if (typeof db.form_i_claim?.count === 'function') { const count = await db.form_i_claim.count({ where: { claim_code: { startsWith: `FORM1-$ {year}-` } } }) return `FORM1-${year}-${String((count || 0) + 1).padStart(5, '0')}` } } catch {} return `FORM1-${year}-00001`   // final hardcoded fallback 

Consequence: Claim codes must be sequentially allocated by the claims.allocate_claim_code() SQL function (which is atomic and collision-proof). On any failure (or in a mock/test), the code falls through to FORM1-{year}-00001 — a reallooking code that collides with the first real claim of the year — or to a count()+1 value that races under concurrent submissions. The fabricated code is persisted to form_i_claim.claim_code and shown to citizens as their official receipt number. 

Fix: Claim-code allocation is a statutory identifier; it must not have a fabricated fallback. If allocate_claim_code() fails, the claim creation must fail and the citizen must be 

VIII 

Critical Fallback & Deprecated-Code Audit 

asked to retry. The count()+1 path is a race condition and must be removed entirely. The final FORM1-{year}-00001 fallback must be removed; it guarantees a collision. 

#### **C7.  Materialize Hardcodes MATCH + 1.0000 Score Without Running ShareMatchService** 

##### **Core-C7  ·  MaterializeClaimUseCase.ts:226-239  ·  Tally-engine bypass** 

// src/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase.ts:226-239 await tx.form_i_claim.update({ where: { id: claim.id }, data: { share_reg_id: primaryShareRegId, owner_id: primaryOwnerId, state: 'TitleCleared', match_status: 'MATCH', match_score: 1.0000, ecl_approval_status: 'CLEAR', ... }, }) 

Consequence: Family-B (Direct Purchase) materialization never invokes ShareMatchService.match. It writes a perfect MATCH score and TitleCleared state directly. The tally/discrepancy audit trail that Gate 4 and the claims guards rely on is fabricated. The m3-gap doc claims MaterializeClaimUseCase is missing; it exists and is doing this — it was implemented without the tally discipline the gap doc Gap 1 was about. 

Fix: MaterializeClaimUseCase must call ShareMatchService.match with the citizen's declared deed data against the materialized master khatian_share, and persist the real tally_status and match_score. A claim that does not match must be routed to PENDING_REVIEW, not auto-cleared. The hardcoded MATCH/1.0000 must be removed. 

#### **C8.  ApproveClaim Always Returns APPROVED + bank_account_created: true** 

##### **Core-C8  ·  ApproveClaimUseCase.ts:421-429  ·  Response integrity** 

// src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts:421-429 return Ok({ success: true, claim_id: claim.id, claim_code: claim.claim_code, owner_id: execResult.owner_id, ecl_approval_status: 'APPROVED', 

bank_account_created: true,    // returned even when no bank_account was created land_owner_created: true,       // returned even when only an updateMany ran }) 

Consequence: The bank_account upsert (line 335-379) only runs if (rawAccNo && claim.bank_ifsc). If the claim has no bank details, no bank_account row is created — yet the response says bank_account_created: true. The else if (panHash) branch (line 295) only does an account.updateMany, never creating a land_owner, but the response still says 

IX 

Critical Fallback & Deprecated-Code Audit 

land_owner_created: true. API consumers and dashboards report a fully-approved claim with bank and owner when neither exists. 

Fix: The response DTO must reflect what actually happened. Track booleans (bankAccountCreated, landOwnerCreated) as the use case executes each branch and return the real values. If a side-effect was skipped because its precondition was missing, the response must say created: false with a reason, not fabricated true. 

#### **C9.  EventBus Publish Failures Swallowed — Payroll Never Triggers** 

##### **Core-C9  ·  ApproveClaimUseCase.ts:417-419 + MaterializeClaimUseCase.ts:276-278  · Workflow spine** 

// src/application/use-cases/land-acquisition/claims/ApproveClaimUseCase.ts:417-419 

} catch (err) { 

console.warn('[ApproveClaimUseCase] EventBus publish warning:', err) } 

// same pattern at MaterializeClaimUseCase.ts:276-278 

Consequence: CLAIM_APPROVED and SHARE_REGISTER_MATERIALIZED are the triggers for payroll-line creation and the BR-2 XOR burn. A publish failure is logged and the use case returns Ok. The workflow spine sees the claim as approved/materialized, but the payroll module never receives the event — the landloser's compensation is silently never computed. This is the multi-step-workflow-reports-successwhile-a-downstream-step-never-fired anti-pattern at its most damaging. 

Fix: EventBus publish failures on statutory events must not be swallowed. Either (a) the publish is part of the same transaction as the claim update (outbox pattern) so it cannot fail independently, or (b) a publish failure returns a Fail with a retryable error. The console.warn-and-continue pattern is acceptable only for non-statutory telemetry events, never for CLAIM_APPROVED or SHARE_REGISTER_MATERIALIZED. 

#### **C10.  Claims Workflow Guards Pass-by-Default Unless Meta Flag Explicitly Set** 

##### **Core-C10  ·  claims.guards.ts:11-25  ·  Gate integrity** 

> // src/modules/claims/workflow/claims.guards.ts:11-25 tallyMatched: async (ctx) => { 

> if (ctx.meta?.tallyDiscrepancy === true) { 

> return { passed: false, reason: 'Claimed acreage exceeds verified share allocation...' } } 

> return { passed: true }   // passes if caller forgot to set the flag 

> }, 

> titleScrutinyCleared: async (ctx) => { 

> if (ctx.meta?.titleDisputed === true) { 

> return { passed: false, reason: 'Claim is flagged with an active title dispute...' } } return { passed: true } }, 

X 

Critical Fallback & Deprecated-Code Audit 

Consequence: Despite the docblock claiming these guards 'verify share register acreage matching' and 'verify legal heirship, title deeds, and no pending court injunctions', they perform no query. They only fail when a caller has already set ctx.meta.tallyDiscrepancy === true or titleDisputed === true. Any caller that forgets to set the flag (or doesn't know to) gets an automatic pass — a claim with an active court stay or an acreage mismatch advances to disbursement. 

Fix: A guard must query the source of truth, not read a meta flag the caller set. tallyMatched must re-run ShareMatchService.match (or read the persisted match_status) and fail on MISMATCH. titleScrutinyCleared must query for active title disputes / court stays on the claim's plots. The meta flag is an optimization (cache), not the primary check; the guard must verify independently. 

XI 

Critical Fallback & Deprecated-Code Audit 

#### **C11.  Citizen-Context Auth Bypass Grants ANY claim.* / document.* Permission** 

##### **API/UI-C1  ·  authorize.ts:57-90  ·  Privilege escalation** 

// src/core/authorization/middleware/authorize.ts:57-90 if (citizen && isCitizenContext) {   // isCitizenContext = Referer contains '/citizen' (spoofable) const perms = Array.isArray(permission) ? permission : [permission] const hasAccess = perms.every( (p) => citizenAllowedPerms.includes(p) || p.startsWith('claim.') ||     // grants claim.approve, claim.certify, claim.legal_scrutiny p.startsWith('document.') || p === '*' ) if (hasAccess) { return { success: true, user: { ... roles: ['citizen'], scope: { all: true, ... }, is_citizen: true } as any } } } 

Consequence: The explicit CITIZEN_CAPABILITIES list (claim.view/create/submit/edit, document.view/generate/save) is bypassed by the p.startsWith('claim.') clause, so a citizen session satisfies claim.approve, claim.certify, and claim.legal_scrutiny. isCitizenContext is true whenever the Referer header contains /citizen — trivially spoofable. The synthetic user also gets scope: { all: true }. A citizen (or anyone with a citizen session cookie and a crafted Referer) passes authorizeApi for /api/claims/[id]/approve-claim (requires claim.approve) and /api/claims/[id]/certify-plot (requires claim.certify). The handler then runs approveClaimUseCase.execute({ claim_id, approved_by: citizen.id }) with no ownership check — a citizen can approve or certify claims, including their own. 

Fix: Remove the p.startsWith('claim.') and p.startsWith('document.') citizen-bypass clauses entirely. Citizen access must be gated strictly against the CITIZEN_CAPABILITIES allowlist. Staff-only permissions (claim.approve, claim.certify, claim.legal_scrutiny, claim.materialize) must never be satisfiable by a citizen session. Additionally, isCitizenContext must not be derived from a spoofable Referer header; derive it from the session token's audience claim, not the request header. 

#### **C12.  Failed PAN/KYC Lookup Swallowed and Shown as Successful Identity Lock** 

##### **API/UI-C2  ·  LandLoserKycStep.tsx:79-104  ·  Identity verification** 

> // src/shared/components/coalrr/claims/LandLoserKycStep.tsx:79-104 try { 

> const res = await fetch(`/api/claims/land-loser/lookup?authType=pan&identifier=...`) const data = await res.json().catch(() => ({})) if (data && data.exists && data.profile) { ... } 

XII 

Critical Fallback & Deprecated-Code Audit 

setOtpVerified(true)   // set BEFORE checking res.ok toast.success('PAN Validated & Identity Locked', { description: '... verified. Claim form unlocked below.' }) } catch { setOtpVerified(true)   // marks identity VERIFIED on failure onProfileDetected({ panNumber: validation.cleanValue }) toast.success('PAN Validated & Identity Locked', { description: 'PAN (...) accepted. Claim form unlocked below.' }) } 

Consequence: Any network error, 500, or non-JSON body from the KYC lookup is treated as a successful verification. The 'HMAC-SHA256 Verified' / 'PAN Verified' badge renders, otpVerified becomes true, and the statutory claim form is unlocked. The happypath branch also calls setOtpVerified(true) before checking res.ok, so a 4xx/5xx with a parseable JSON body still locks identity. A citizen whose PAN genuinely fails verification can still submit a Form-I land-loser claim with a green 'Verified' badge. This defeats the DPDP Act 2023 / CIL BR-14 identity invariant cited in the same component. 

Fix: setOtpVerified(true) must only run inside the if (data && data.exists && data.profile && res.ok) branch. The catch block must setOtpVerified(false) and toast.error('PAN verification failed: ...'). Identity verification is a statutory gate; a failed lookup must not unlock the form. Add a test that a 500 response leaves otpVerified false. 

#### **C13.  OTP/Identity Verification State Defaults to true** 

##### **API/UI-C3  ·  FormIWizardForm.tsx:87  ·  Verification default** 

// src/shared/components/coalrr/claims/FormIWizardForm.tsx:87 const [otpVerified, setOtpVerified] = React.useState(true);   // starts 'verified' // plus setOtpVerified(true) at line 387 in the edit-claim effect 

Consequence: The wizard mounts with identity already considered verified. Combined with C12 (which only ever sets otpVerified true, never false) and the setOtpVerified(true) at line 387 in the edit-claim effect, the verification gate is effectively decorative. Even before the citizen clicks 'Validate PAN', the form treats identity as locked-verified; the LandLoserKycStep badge (hmacVerified && otpVerified) can render a verified state with no verification having occurred. 

Fix: const [otpVerified, setOtpVerified] = React.useState(false). Verification is earned, not assumed. The edit-claim effect at line 387 must set otpVerified based on the loaded claim's actual verification state (claim.kyc_verified_at is not null), not unconditionally true. 

#### **3.1  CRITICAL Findings Summary** 

|**ID**|**Title**|**File : line**|**Theme**|
|---|---|---|---|
|C1|Fabricated PAN hash from claim ID|ApproveClaimUseCase.ts:139-145|Fabricated FK /<br>identity|



XIII 

Critical Fallback & Deprecated-Code Audit 

|**ID**|**Title**|**File : line**|**Theme**|
|---|---|---|---|
|C2|db-as-any direct write + catch-and-<br>continue|SubmitClaimUseCase.ts:705-720|Silent catch +<br>bypass|
|C3|Transaction retried outside transaction|PrismaClaimRepository.ts:468-473|Atomicity<br>defeated|
|C4|Statutory 21-day freeze INSERTs<br>swallowed|PrismaClaimRepository.ts:815-835|Silent catch<br>(statutory)|
|C5|Synthetic VIRTUAL share_reg_id +<br>fabricated acres|PrismaClaimRepository.ts:1137-<br>1173|Fabricated FK +<br>data|
|C6|Fabricated claim code on allocation<br>failure|PrismaClaimRepository.ts:1192-<br>1215|Fabricated<br>statutory ID|
|C7|Materialize hardcodes MATCH +<br>1.0000 score|MaterializeClaimUseCase.ts:226-<br>239|Tally-engine<br>bypass|
|C8|ApproveClaim fabricates<br>APPROVED + created:true|ApproveClaimUseCase.ts:421-429|Fabricated<br>response DTO|
|C9|EventBus failures swallowed —<br>payroll never triggers|ApproveClaimUseCase.ts:417-419|Silent catch<br>(workflow)|
|C1<br>0|Workflow guards pass-by-default (no<br>query)|claims.guards.ts:11-25|Inverted gate|
|C1<br>1|Citizen auth bypass on<br>claim.approve/certify|authorize.ts:57-90|Auth fallback|
|C1<br>2|Failed KYC shown as successful<br>identity lock|LandLoserKycStep.tsx:79-104|Catch-and-show-<br>success|
|C1<br>3|otpVerified defaults to true|FormIWizardForm.tsx:87|Inverted<br>verification<br>default|



XIV 

Critical Fallback & Deprecated-Code Audit 

### **4.  HIGH-Severity Fallbacks** 

The 26 HIGH findings fabricate financial, identity, or geographic fields that reach officers, banks, and audit trails, or mask backend failures as legitimate empty data on core paths. They are grouped by theme. Each carries the file:line citation, the fallback value, and the business consequence. Unlike the CRITICALs, these do not directly defeat a security or statutory gate, but they corrupt the data that downstream decisions and disbursements depend on. 

#### **4.1  Fabricated Financial & Disbursement Fields** 

|**ID**|**File : line**|**Fabricated value**|**Consequence**|
|---|---|---|---|
|H1|PrismaLandOwnerReposit<br>ory.ts:173|Plaintext bank account stored<br>under _enc field when encryption<br>fails|Raw account number persisted<br>into account_number_enc;<br>defeats at-rest encryption<br>(DPDP / RBI). Same pattern at<br>ApproveClaimUseCase.ts:339|
|H2|AdvanceDisbursementUse<br>Case.ts:147-155|beneficiary_name: 'Beneficiary',<br>account_number: '0000000000'|Bank-batch CSV sent to RTGS<br>with a zero account number;<br>bank rejects or mis-credits|
|H3|PrismaPayrollsRepository.t<br>s:57|multiplication_factor ?? '1.0000',<br>total_award || '0.00'|Statutory solatium multiplier<br>defaulted to 1.0; landlosers<br>underpaid by the 1.0–2.0×<br>multiplier with no error|
|H4|PrismaRnrPayrollRepositor<br>y.ts:528|amount ?? '0.00', payee_name ||<br>'N/A'|R&R payroll line inserted with<br>amount 0.00 and payee 'N/A';<br>inflates line counts and reaches<br>the bank batch|
|H5|PrismaRnrPayrollRepositor<br>y.ts:1004-1010|DELETE catch {} +<br>final .catch(() => {})|A 'deleted' payroll can survive<br>and be picked up by the next<br>disbursement sweep — double-<br>payment risk|



#### **4.2  Fabricated Identity, Geographic & Statutory Fields** 

|**ID**|**File : line**|**Fabricated value**|**Consequence**|
|---|---|---|---|
|H6|PrismaPafFamilyRepositor|proj_cd ?? '204999M9990001'|PAF families attached to a|
||y.ts:145-149||phantom project code; catch|
||||also masks DB errors as 'no<br>project'|



XV 

Critical Fallback & Deprecated-Code Audit 

|**ID**|**File : line**|**Fabricated value**|**Consequence**|
|---|---|---|---|
|H7|PrismaPlotRepository.ts:13<br>3-136|findAllPlots returns [] on DB<br>error|Plot-picker UI and register<br>population see 'no plots' on a<br>DB error; citizens can't file,<br>surveyors see empty schedule|
|H8|PrismaPlotRepository.ts:16<br>0-170|countByProposalId<br>cascade .catch(() => 0)|Readiness check / 'plots<br>remaining' metric reports zero<br>for an active proposal; can<br>advance workflow past the<br>plot-scheduling gate|
|H9|PrismaPlotRepository.ts:20<br>-25|findById returns area_acres: '0'<br>for every plot|BR-9 closure invariant<br>(sum(shares) ≤ total_ror_area)<br>trivially passes because<br>denominator is zero-fed|
|H1<br>0|MaterializeClaimUseCase.t<br>s:191, 196|acq_mode_id ?? BigInt(6) (Direct<br>Purchase); proposal_id ||<br>randomUUID()|Unknown mode silently<br>becomes DP (skips khatian<br>linkage); synthetic proposal_id<br>written as FK to share_register|
|H1<br>1|MaterializeClaimUseCase.t<br>s:116|land_plot.total_ror_area =<br>deedArea (the claim's<br>own_share_acres)|Over-closure can never fire —<br>a 0.5-acre claim creates a 0.5-<br>acre plot and the closure check<br>always passes|
|H1<br>2|PopulateShareRegisterUse<br>Case.ts:84, 139|avail = 1.0; plotId =<br>BigInt(sched.schedule_id)|Schedule with no area treated<br>as 1.0 acre; schedule_id<br>masquerading as plot_id written<br>to share_register.plot_id|
|H1<br>3|PopulateShareRegisterUse<br>Case.ts:253-277|Default UNCLAIMED row with<br>no khatian/share/owner|Gate 3 lock check sees a<br>'locked' register for a schedule<br>with no actual shares; citizens<br>file against a phantom slice|
|H1<br>4|PrismaAcqProposalReposit<br>ory.ts:413-420|employment_system ??<br>'PACKAGE_DEAL',<br>overall_status ?? 'Drafting'|Statutory employment-design<br>choice and workflow state<br>fabricated when caller omits<br>them|
|H1<br>5|SubmitClaimUseCase.ts:36<br>9|pan_last4 from hash tail or '0000'|Last-4 of SHA-256 hash or<br>literal '0000' written to<br>land_owner.pan_last4; surfaces<br>in audit + bank batch|



XVI 

Critical Fallback & Deprecated-Code Audit 

#### **4.3  Hardcoded Demo Defaults on Production Forms** 

|**ID**|**File : line**|**Fabricated value**|**Consequence**|
|---|---|---|---|
|H1|FormIWizardForm.tsx:258|bank_name: 'State Bank of India',|Compensation routed to a|
|6|-259, 367-368|bank_branch: 'ECL Main Branch'|fabricated branch descriptor if<br>citizen doesn't change it|
|H1<br>7|FormIWizardForm.tsx:247<br>-251|religion: 'Hindu', gender: 'Male',<br>occupation: 'Agriculture',<br>nationality: 'Indian'|Discriminatory/religious<br>defaults on a statutory<br>entitlement form; bias R&R<br>eligibility scoring|
|H1<br>8|FormIWizardForm.tsx:344<br>-351|WB / Paschim Bardhaman /<br>Jamuria / pincode 713363|Editing a claim with null<br>location silently relocates the<br>landowner; re-saving persists<br>fabricated LGD codes|
|H1|PrismaPlotRepository.ts:12|notification_no:|Fabricated gazette reference on|
|9|2 + FormIResolver.ts:366<br>+|'ECL/LA/2026/NOT-01',<br>CBANoticeNo:|printed Form-I statutory<br>documents; undermines legal|
||FormIStatutoryDocumentV<br>iew.tsx:342|'ECL/LA/NOTICE'|traceability|



#### **4.4  Silent Catches & Dead Feature Surface (API/UI)** 

|**ID**|**File : line**|**Pattern**|**Consequence**|
|---|---|---|---|
|H2|FormIWizardForm.tsx:192|useQuery enabled:|Citizen drills|
|0|-214|isSearchActive (never fires on<br>mouza-select)|State→District→Block→Mouz<br>a, sees empty list; believes their<br>plot isn't in the acquisition|
|H2<br>1|/api/claims/plot-search/<br>route.ts (whole file)|Route exists but zero callers|The richer Mode-Aware Plot &<br>Deed Candidate Lookup never<br>ships; wizard uses the cruder<br>/api/plots instead|
|H2<br>2|/api/claims/plot-search/<br>route.ts:165|mode_id ?? 1 (defaults to CBA)|Unknown mode reported as<br>CBA; UI renders CBA<br>workflow (gazette S9/S11) for<br>a plot that may be RFCTLARR<br>or DP|
|H2<br>3|/api/claims/plot-search/<br>route.ts:139-141|khatianType ?? 'TENANCY',<br>khatianNo || ''|Plot with no slice reported as<br>TENANCY khatian with empty<br>number; officer sees a khatian<br>that doesn't exist in RoR|
|H2<br>4|/api/claims/route.ts:19-20 +<br>5 other routes|getCurrentCitizen().catch(() =><br>null), getCurrentUser().catch(()<br>=> null)|Auth-backend outage<br>misreported as 'no data / not<br>logged in'; staff sees empty<br>claim list, UI logs out|



XVII 

Critical Fallback & Deprecated-Code Audit 

|**ID**|**File : line**|**Pattern**|**Consequence**|
|---|---|---|---|
|H2<br>5|/api/claims/route.ts:36-68<br>(catch {} at :68)|Claim-enrichment + PII-masking<br>block swallowed|Claims returned without<br>bank/photo/owner fields;<br>citizen-filter runs against<br>missing citizen_id; PII<br>unmasked|
|H2<br>6|/api/claims/share-register/<br>route.ts:22 →|search param accepted but<br>ignored|Share-register UI search box<br>does nothing; users believe the|
||PrismaShareRegisterRepos||feature is broken or no owners|
||itory.ts:190-228||exist|



XVIII 

Critical Fallback & Deprecated-Code Audit 

### **5.  MEDIUM-Severity Fallbacks** 

The 17 MEDIUM findings fabricate display fields, default workflow states to specific values, or truncate data without indication. They are misleading but not directly money- or identity-bearing. They are grouped by theme. These are lower priority than the CRITICAL and HIGH findings but should be batched into a hygiene sprint because several of them compound the higher-severity findings (for example, the 'N/A' placeholders on the officer certify screen make a missing bank-account field look intentional, which masks the H25 enrichment failure). 

#### **5.1  Fabricated Display Fields & Workflow-State Defaults** 

|**ID**|**File : line**|**Fabricated value**|**Consequence**|
|---|---|---|---|
|M1|PrismaPlotRepository.ts:12<br>2-123|notification_no ||<br>'ECL/LA/2026/NOT-01',<br>land_type || 'Agricultural'|Fake statutory notification<br>number + land type on plot<br>cards and claim forms|
|M2|GetClaimsUseCase.ts:137,<br>241, 271-272|project_name 'Kenda Coal<br>Mine...', pincode '713363', state<br>'Drafting', ecl_approval_status<br>'PENDING'|Citizen-facing claim view<br>shows specific fake<br>project/geography + unknown<br>state as 'Drafting pending'|
|M3|PrismaPlotRepository.ts:10<br>6|share_acres ?? (s as<br>any).share_acres ?? 0|Plot DTO slice shows 0-acre<br>for a real ownership record;<br>closure sums under-count|
|M4|PrismaShareRegisterRepos<br>itory.ts:103, 108|(data as any).shareId || null;<br>share_status || 'UNCLAIMED'|Type-bypassed field access +<br>status default on a financial<br>record|
|M5|PrismaDashboardRepositor<br>y.ts:164, 174|form_ix_balance_acres ?? '0';<br>state ?? 'unknown'|Dashboard shows uncomputed<br>balance as real zero; 'unknown'<br>bucket auditors can't interpret|
|M6|PrismaNomineePoolReposi<br>tory.ts:1154, 1304|poss_status ??<br>'NOT_INITIATED';<br>family_head_name ?? 'Land<br>Owner'|Specific workflow state +<br>identity fabricated on nominee-<br>pool records|
|M7|ClaimReviewCertifyView.t<br>sx:162-382 +<br>FormIIReviewAndSignDia<br>log.tsx|claimant_name || 'N/A',<br>bank_account_number || 'N/A',<br>etc.|Missing data indistinguishable<br>from real 'N/A' on officer<br>certification screen; officer can<br>certify a claim whose bank<br>details silently failed to load|
|M8|/api/citizen/claims/<br>route.ts:82 +<br>FormIWizardForm.tsx:112<br>6|claimant_name || 'Citizen', state ||<br>'Drafting', land_type<br>'AGRICULTURAL'|Citizen sees 'Citizen' / 'Drafting'<br>/ 'AGRICULTURAL' on their<br>claim summary regardless of<br>reality|



XIX 

Critical Fallback & Deprecated-Code Audit 

|**ID**|**File : line**|**Fabricated value**|**Consequence**|
|---|---|---|---|
|M9|PossessionWorkspaceView|status |||Officer sees an active|
||.tsx:115-117|'AWAITING_DISPATCH',|possession flow that doesn't|
|||proposalCode || UUID-prefix|exist; may dispatch notices for<br>a non-record|



#### **5.2  Dead Feature Surface, Truncation & Skipped Lookups** 

|**ID**|**File : line**|**Pattern**|**Consequence**|
|---|---|---|---|
|M1<br>0|FormIWizardForm.tsx:175,<br>1195, 2117|plotFilterNotification state + filter<br>exist, no <Input> renders it|'Filter by notification number'<br>wired into logic + Clear button,<br>but citizen can never type it;<br>looks implemented, is<br>unreachable|
|M1<br>1|/api/master-data/lookup/<br>[table]/route.ts:151-175|take up to 2000, no total/hasMore<br>in response|Dropdown shows first 2000 of<br>5000 landowners<br>alphabetically; officer<br>concludes a missing landowner<br>'is not in the system'|
|M1<br>2|/api/master-data/lookup/<br>[table]/route.ts:59-68|Mouza lookup returns {options:<br>[]} with HTTP 200 when no<br>cascade filters|MouzaSelect shows 'No<br>options' instead of 'Type to<br>search'; citizen thinks no<br>mouzas exist for the block|
|M1<br>3|/api/proposals/route.ts:71|Any use-case failure returns<br>HTTP 409|Validation errors, missing refs,<br>DB failures all reported as<br>'Conflict'; UI shows wrong<br>messaging, real 500s never<br>surface|
|M1<br>4|PrismaLandOwnerReposit<br>ory.ts:255-258|EPIC auth: landOwner = null<br>(lookup skipped)|For authType 'epic', no<br>land_owner lookup performed;<br>'no profile' returned even when<br>a real land_owner exists|
|M1<br>5|CreateDisbursementOrder<br>UseCase.ts:28-30 (+ 5<br>siblings)|transactionManager =<br>{ runInTransaction: (fn) =><br>fn(undefined as unknown as<br>TxClient) }|If DI fails to inject a real<br>TxManager, use case runs full<br>body with tx=undefined; repos<br>do tx ?? db and run non-<br>transactionally|
|M1<br>6|FormIWizardForm.tsx:420<br>-452|plot_no || 'LR 12', mouza || 'N/A',<br>total_ror_area copied from<br>own_share_acres|Editing a claim with missing<br>plot data fabricates 'LR 12' +<br>bypasses area validation (share-<br>vs-ROR check always passes)|
|M1<br>7|authorize.ts:79, 82|aadhaar_hash = citizen.pan_hash;<br>scope.all = true|PAN hash reused as Aadhaar<br>hash — false-positive identity<br>matches; citizen scope.all<br>returns unscoped results|



XX 

Critical Fallback & Deprecated-Code Audit 

XXI 

Critical Fallback & Deprecated-Code Audit 

### **6.  Deprecated, Unused & Dead Functionality** 

This section inventories the deprecated, unused, and dead functionality found across the codebase. Each item was verified by grepping for importers across src/ (excluding the artifact's own definition file); DI-wired singletons were checked for references outside the DI module that defines them. Items are grouped by category and carry a confidence rating (HIGH = zero importers confirmed, MEDIUM = likely dead but a dynamic reference could not be fully ruled out, LOW = suspicious). The largest concentrations are the Advance*WorkflowUseCase family (7 orphaned files), three whole dead API route-groups (11 route files), and a broken barrel file that would fail to compile if anyone imported it. 

#### **6.1  Orphaned Use-Case Classes (zero importers, not wired in DI)** 

Thirteen use-case classes have no importer anywhere in src/ outside their own definition. They appear to be pre-spine workflow advancers superseded by the TransitionClaimStateUseCase / workflow-spine use cases, plus a handful of project/proposal helpers that were never wired. Each is dead weight that should be deleted after a final CI build verification. 

|**File**|**What it is**|**Superseded by**|
|---|---|---|
|AdvanceClaimWorkflowUseCase<br>.ts|Old claim-advancement use case|TransitionClaimStateUseCas<br>e (wired in land.di.ts:26)|
|AdvanceLandAcquisitionWorkflo<br>wUseCase.ts|375-line land-acq workflow<br>advancer|Workflow-spine use cases|
|AdvancePafCensusWorkflowUse<br>Case.ts|PAF census workflow advancer|Workflow-spine use cases|
|AdvancePossessionWorkflowUse<br>Case.ts|Possession workflow advancer|Workflow-spine use cases|
|AdvanceProjectWorkflowUseCas<br>e.ts|Project workflow advancer|Workflow-spine use cases|
|AdvanceRnrAllotmentUseCase.ts|RnR allotment workflow advancer|Workflow-spine use cases|
|AdvanceDisbursementUseCase.ts|Disbursement workflow advancer|CreateDisbursementOrderUs<br>eCase|
|AddAreaToProjectUseCase.ts|Add-area use case|— (zero importers)|
|AddMouzaToProjectUseCase.ts|Add-mouza use case|— (zero importers)|
|GenerateFormIvCertificateUseCa<br>se.ts|Form-IV cert generator|— (not wired, not called)|
|GetChecklistUseCase.ts<br>(proposal/)|Proposal checklist fetcher|core/checklist/usecases/<br>GetChecklistStatusUseCase.t<br>s|
|IssuePossessionNoticeUseCase.ts|Issue possession notice|— (zero importers)|



XXII 

Critical Fallback & Deprecated-Code Audit 

|**File**|**What it is**|**Superseded by**|
|---|---|---|
|ForwardToHqUseCase.ts|Forward-to-HQ use case|— (not in any DI module)|



#### **6.2  DI-Wired Singletons That Are Never Invoked** 

Four singletons are registered in a DI module but have zero references outside that module. They are wired but never called by any route or other use case — effectively dead, though the DI registration makes them look live. 

|**Singleton**|**Wired at**|**Evidence**|
|---|---|---|
|capturePossessionUseCase|possession.di.ts:24|0 refs outside possession.di.ts|
|createDisbursementBatchUse|disbursement.di.ts:73|0 refs; batch flow uses|
|Case||CreateDisbursementOrderUseCase instead|
|importRorScheduleUseCase|land.di.ts|0 refs; no /api/.../import-ror route exists|
|internalNominateUseCase|core.di.ts:134|0 refs; not re-exported from Container.ts|



#### **6.3  Dead API Routes (zero callers anywhere in src/)** 

Thirteen route files across six route-groups have no client caller. The most significant is /api/claims/plot-search, which has richer semantics than the /api/plots route the wizard actually uses — it is dead code that masks a missing feature. Three whole route-groups (/api/paf-census, /api/nominees, /api/schedules = 11 files) are entirely dead, superseded by /api/paf, /api/nominee-pools, and /api/proposals/[id]/plots respectively. 

|**Route / group**|**Files**|**Note**|
|---|---|---|
|/api/claims/plot-search|1 file|Richer than /api/plots; wizard uses /api/plots<br>instead (H21)|
|/api/paf-census (group)|route.ts +<br>[id]/route.ts|Superseded by /api/paf/...|
|/api/nominees (group)|route.ts + [id] +<br>[id]/verify|Superseded by /api/nominee-pools +<br>/api/nominate|
|/api/schedules (group)|route.ts + 5 sub-<br>routes|Superseded by /api/proposals/[id]/plots/...|
|/api/edx/exchanges|1 file|0 callers|
|/api/authorization/matrix|1 file|0 callers|
|/api/workflow/repair|1 file|Dev/admin 'state healing' utility, no env<br>guard (see 6.7)|
|/api/checklists/clear-cache|1 file|Cache-clear utility, no env guard (see 6.7)|



XXIII 

Critical Fallback & Deprecated-Code Audit 

|**Route / group**|**Files**|**Note**|
|---|---|---|
|/api/census/intake|1 file|Invokes intakePAFUseCase, nothing calls<br>the route; no env guard|
|/api/workflow/spine/process|1 file|Makes getProcessUseCase transitively dead<br>(sibling spine/claim IS live)|
|/api/disbursement/batches/[id]/<br>release|1 file|Use case is live via another route; only this<br>route is dead|
|/api/claims/nomination-form-a/|1 file|Backward-compat shim re-exporting sibling|
|download-form-a||route|
|/api/claims/nomination-form-d/|1 file|Backward-compat shim re-exporting sibling|
|download-form-a||route|



#### **6.4  Dead Repositories, Services & Barrels** 

|**Artifact**|**Type**|**Evidence**|
|---|---|---|
|InMemoryColonyPlotRepository.<br>ts|Dead repository|Only its own export class line; test stub<br>never referenced|
|PrismaProjectApprovalRepositor<br>y.ts|Dead repository|Only its own export class line; sibling<br>Location repo IS used|
|SatelliteFreezeDiffService.ts|Dead service|Only own file; live sibling<br>SatelliteFreezeService.ts is used|
|src/lib/engines/docx/index.ts|Dead barrel + stub|Self-described 'minimal stub'; 0 importers;<br>real docx gen is DocxGeneratorEngine|
|src/application/use-cases/index.ts|Dead AND broken<br>barrel|0 importers AND re-exports from non-<br>existent root paths (would fail to compile if<br>imported)|
|7 dead type/component barrels|Dead barrels|project-master/types, file-management/types,<br>core/audit/types+components,<br>core/authorization/policies, core/master-<br>lookup/types, infrastructure/security/stages<br>— all 0 importers|



#### **6.5  Prisma @@ignore Model & Unreferenced Models** 

The schema has exactly one @@ignore model: notification_publication (schema.prisma:2608-2627), which is the Form-III 21-day publication/gazette feature that was switched off but left in place. Notably, the workflow_freeze and notification_publication INSERTs at PrismaClaimRepository.ts:815-835 (finding C4) target this @@ignored model — which is why those INSERTs are wrapped in catch {} 

XXIV 

Critical Fallback & Deprecated-Code Audit 

(the table may not exist). This is a direct link between a deprecated model and a CRITICAL statutory-compliance defect. 

|**Model**|**Schema line**|**Status**|**Note**|
|---|---|---|---|
|notification_publicat<br>ion|schema.prisma:2608<br>-2627|@@ignore|Form-III publication/gazette feature<br>switched off; C4 freeze INSERTs target<br>this table|
|session|schema.prisma:2558|0<br>prisma.sessio<br>n refs|next-auth Session adapter leftover; no<br>DB session strategy configured|
|account|schema.prisma:2518|0<br>prisma.accoun<br>t refs|next-auth adapter leftover|
|proposal_snapshot|schema.prisma:2829|0 refs in src/|Exists only in demo cleanup notes; no<br>repository reads/writes it|



#### **6.6  Unused Dependencies & Orphaned Migration SQL** 

|**Artifact**|**Type**|**Evidence**|
|---|---|---|
|ts-morph|Unused dep|0 imports in src/scripts|
|@mdxeditor/editor|Unused dep|0 imports|
|@reactuses/core|Unused dep|0 imports|
|react-syntax-highlighter|Unused dep|0 imports|
|@dnd-kit/core, /sortable, /utilities|Unused deps (3)|0 imports; entire drag-and-drop kit unused|
|M88_paf_idempotency_migration<br>.sql|Orphaned migration|Loose .sql in prisma/migrations/ (not in<br>timestamped subdir); Prisma journal doesn't<br>track it|
|M89_outbox_tenant_column_mig<br>ration.sql|Orphaned migration|Same — manually applied, drifts from<br>journal|
|M90_anti_duplication_tally_integ<br>rity.sql|Orphaned migration|Same|
|M97_align_employment_statutor<br>y_checklist_rules.sql|Orphaned migration|No 'Applied' date; likely not applied;<br>drops/recreates constraints|



#### **6.7  Dev/Admin Tooling Exposed Without Env Guard** 

Three routes expose dev/admin utilities in production paths with no NODE_ENV guard. They are guarded only by authorizeApi('*'), which (per finding C11) a citizen session with a crafted Referer can satisfy. This means a citizen can reach a cache-clear endpoint, a PAF census intake endpoint, and a workflow-state-repair endpoint. For 

XXV 

Critical Fallback & Deprecated-Code Audit 

contrast, /api/dev/edx/mock/route.ts:33 IS properly guarded with if (env.NODE_ENV === 'production' && !env.ENABLE_DEV_ENDPOINTS). 

|**Route**|**What it does**|**Risk**|
|---|---|---|
|/api/checklists/clear-cache|Admin cache-clear|Citizen can clear checklist caches;<br>availability impact|
|/api/census/intake|Invokes intakePAFUseCase|Citizen can trigger PAF census<br>intake; data integrity impact|
|/api/workflow/repair|Workflow state healing|Citizen can mutate workflow state;<br>most dangerous of the three|



#### **6.8  Deprecated Page & Commented-Out Blocks** 

One page is explicitly deprecated: src/app/(dashboard)/employment-wizard/page.tsx carries a @deprecated DEC-3 header and its entire body is redirect('/employment') — a dead route kept only for URL compatibility. Several commented-out @deprecated blocks remain in config: three RECONCILED state entries in workflow-states.config.ts (DEC-41 decommissioned but retained), the DEPRECATED free-form recipient-picking in /api/workflow/transition/route.ts (rejected unless override mode), and consolidation/removal notes in land.di.ts and core.di.ts marking where GetPlotsUseCase and PrismaWorkflowStateRepository were removed. 

XXVI 

Critical Fallback & Deprecated-Code Audit 

### **7.  Stale Documentation That Misleads Planning** 

Two documentation files actively mislead engineering planning by claiming a state of the codebase that is false. These are not merely out-of-date; they prescribe work that is already done (wasting effort) or claim deletions are complete when the deleted code is still present (masking debt). Both should be corrected or archived before they drive further misinformed decisions. 

#### **7.1  docs/m3-gap.md — Claims Three Gaps Are Missing When They Are Remediated** 

###### **Stale: docs/m3-gap.md** 

The M3 gap audit scores citizen-portal M3 maturity at 31% and lists six gaps as NOT YET IMPLEMENTED. Three are stale — they have already been remediated in the current repo, and the gap doc's line numbers no longer correspond to the code: 

• Gap 1 (ShareMatchService missing, 0% maturity) — DONE. src/modules/claims/services/ShareMatchService.ts exists (514 lines, 3-tier 

MATCH/PENDING_REVIEW/MISMATCH triage) and is wired into SubmitClaimUseCase.ts:10, invoked at :600. 

• Gap 2 (eager share-register fabrication in SubmitClaimUseCase at lines 338-354) — DONE at the cited location. SubmitClaimUseCase.ts:695-722 now explicitly refuses to fabricate. NOTE: the eager-fabrication pattern migrated to PopulateShareRegisterUseCase.ts:253-277 (finding H13) — the doc points at the wrong file. 

• Gap 3 (MaterializeClaimUseCase missing) — DONE (file exists, wired in land.di.ts:39, invoked by ApproveClaimUseCase:73-92). BUT see C7 — it is implemented incorrectly (hardcodes MATCH without running ShareMatchService). 

Additional stale claims in the same doc: 'lacks dedicated IShareRegisterRepository' (it exists, 751 lines); 'Phase 1: Create ShareMatchService' / 'Phase 2: Implement MaterializeClaimUseCase' in the roadmap (both done). The doc's one remaining true claim — 'swallow errors with silent catch {} blocks' — is understated: there are 12+ silent catch blocks in PrismaClaimRepository.ts alone, several on statutory paths (C3, C4, C5, C6). 

#### **7.2  docs/workflow-simplification-report.md — Claims COMPLETE When Deletions Were Never Executed** 

###### **Stale: docs/workflow-simplification-report.md** 

The report header reads 'Status: COMPLETE & RATIFIED (All 8 Phases Executed; 100% CI Guard Compliance)', dated 2026-10-17. It claims four deletions were executed via migrations M72/M73/M74: current_stage_cd (Dropped via M72), plots_locked (Dropped via M73), 

XXVII 

Critical Fallback & Deprecated-Code Audit 

DRAFTING_PHASES (Dropped via M74), workflow_review_task (Dropped in M72). Reality check by grep: 

- current_stage_cd — still in 7 files across src/ + schema.prisma. 

- plots_locked — still in 9 files. 

- DRAFTING_PHASES — still in 2 files. 

- isDraftingState (companion heuristic) — still in 13 files. 

- workflow_review_task model — genuinely gone (the one claim that holds). 

- Migrations M72/M73/M74 — do NOT exist in prisma/migrations/ (ls | grep -iE 'M72|M73|M74' returns empty). 

Conclusion: the report's 'COMPLETE' status is false. The deletion was either reverted or never executed for 3 of 4 targets. The companion docs/workflow-deletion-inventory.md (Phase 0 artifact) lists these as targets with 272/57/39 call-sites — consistent with them still being present. This is the more dangerous of the two stale docs because it claims work is DONE that is NOT done, so the debt is invisible to anyone who trusts the report. 

#### **7.3  Other Stale-by-Design Documentation** 

docs/archive/ (22 files) is explicitly stale-by-design — its README states documents there are deprecated and historical and should never be used as active references. This is correct segregation and needs no action beyond ensuring no one references them actively. db/cleanup_v2_notes.md references legacy 'twin' tables (form_i_claim and grievance exist in both claims schema and public schema; nominee_pool in both employment and public) — these public-schema twins are stale duplicates of the canonical schema-scoped tables and should be dropped in a future migration. 

XXVIII 

Critical Fallback & Deprecated-Code Audit 

### **8.  Cross-Cutting Themes & Structural Fixes** 

Three anti-patterns recur across the majority of findings. Fixing the pattern structurally — not just each instance — is the highest-leverage remediation, because the individual findings are symptoms of the same three root causes. This section names each theme, lists the findings it explains, and prescribes the structural fix. 

#### **8.1  Theme 1 — The Silent Catch-and-Return-Default** 

Dozens of repository methods and API handlers wrap their body in try/catch and return an empty array, null, or a hardcoded fallback on any error. This makes a backend failure indistinguishable from a legitimate empty result, so citizens see 'no plots', officers see 'no claims', and surveyors see 'empty schedule' when the real condition is 'the database is down'. Findings explained by this theme: C2, C3, C4, C5, C9, H5, H7, H8, H25, M14. The structural fix is a repository-and-route convention: a thrown error propagates as a 500 with a structured error envelope; a legitimate empty result is returned as 200 with an explicit empty array. No catch block in a repository or route may return a fabricated default — it must either re-throw, return a typed failure result, or (only for genuinely optional telemetry) be explicitly annotated as non-statutory. A lint rule or codemod can enforce 'no bare catch {} in src/infrastructure and src/app/api'. 

#### **8.2  Theme 2 — The Fabricated Foreign Key** 

When a required identifier (proposal_id, plot_id, pan_hash, share_reg_id, claim_code, khatian_id) is missing, the code synthesizes one from a UUID, a hash, or a hardcoded string and persists it as if it were a verified reference. This defeats every downstream integrity check because the FK looks valid. Findings explained by this theme: C1 (PAN hash from claim ID), C5 (VIRTUAL share_reg_id), C6 (claim code), H6 (project code), H10 (proposal_id from randomUUID), H12 (plot_id from schedule_id), H15 (pan_last4 from hash tail), M17 (aadhaar_hash = pan_hash). The structural fix is a repository-level invariant: a required FK column is non-null only when the corresponding parent record has been verified to exist. Any code path that would write a null FK must fail (or route to assisted intake), not fabricate a value. The 'VIRTUAL-' prefix pattern for synthetic candidates must be replaced with an explicit isVirtual flag and a null FK. 

#### **8.3  Theme 3 — The Inverted Verification Default** 

Gates, flags, and verification states initialize to their 'passed' or 'verified' state rather than their 'unverified' state, so a skipped or failed check looks like a successful one. Findings explained by this theme: C10 (guards pass-by-default), C13 (otpVerified defaults true), C12 (KYC catch sets verified true), C8 (response DTO reports created:true 

XXIX 

Critical Fallback & Deprecated-Code Audit 

regardless), H22 (mode defaults to CBA), M2/M8 (claim state defaults to 'Drafting'). The structural fix is a codebase convention: every boolean flag representing a verification or gate starts false; every workflow state starts at its 'not yet evaluated' value (not a specific state like 'Drafting' or 'PENDING'); every response DTO field is computed from what actually happened, not assumed. A gate that has not yet evaluated must return 'pending', not 'passed'. 

XXX 

Critical Fallback & Deprecated-Code Audit 

### **9.  Prioritized Remediation Roadmap** 

The remediation is sequenced into five waves, each independently shippable. The first two waves address the externally exploitable and integrity-critical findings; the third wave addresses the fabricated-FK and silent-catch structural themes; the fourth wave is the deprecated-code cleanup; the fifth wave is the documentation correction. Total estimated effort is roughly 18 engineering days for a two-engineer pair, with waves 1 and 2 shippable within the first week. 

#### **9.1  The Five Waves** 

|**Wave**|**Scope**|**Findings**<br>**addressed**|**Effort**|**Ships**|
|---|---|---|---|---|
|W1 — Auth &<br>verification<br>hardening|Remove citizen auth bypass;<br>invert otpVerified default; fix<br>KYC catch; env-guard dev<br>routes|C11, C12, C13,<br>6.7|~2 days|First — externally<br>exploitable|
|W2 — Statutory<br>& integrity<br>criticals|Fix fabricated PAN hash;<br>unswallow statutory freeze;<br>fix no-op guards; fix claim-<br>code fabrication; remove tx-<br>retry-outside-tx|C1, C3, C4, C6,<br>C10|~4 days|Second — engine<br>integrity|
|W3 — Fabricated-<br>FK & silent-catch<br>themes|Remove db-as-any bypass;<br>fix VIRTUAL share_reg_id +<br>fabricated acres; fix<br>Materialize hardcoded<br>MATCH; fix ApproveClaim<br>DTO; fix EventBus swallow;<br>structural catch/FK<br>convention + lint rule|C2, C5, C7, C8,<br>C9 + themes 1,2|~5 days|Third — structural|
|W4 —<br>HIGH/MEDIUM<br>fallbacks +<br>deprecated<br>cleanup|Fix fabricated<br>financial/geo/identity fields;<br>remove hardcoded demo<br>defaults; delete 13 orphaned<br>use cases + 13 dead routes +<br>dead barrels/repos/services;<br>drop unused deps; archive<br>orphaned migrations|H1–H26, M1–<br>M17, §6|~5 days|Fourth — hygiene|
|W5 —<br>Documentation<br>correction|Correct or archive docs/m3-<br>gap.md; correct<br>docs/workflow-<br>simplification-report.md<br>COMPLETE claim; verify<br>archive/ segregation; plan<br>public-schema twin drop|§7|~2 days|Last — planning<br>hygiene|



XXXI 

Critical Fallback & Deprecated-Code Audit 

#### **9.2  What Must Not Be Done** 

Two remediation anti-patterns to avoid. First, do not 'fix' the silent catches by removing them and letting errors throw without also adding the structured error envelope and the citizen-facing error UX — a raw 500 to the citizen is as bad as a silent default. The catch removal must be paired with a typed failure result and an improved error message (the assisted-intake fallback from the Form-I Wizard design analysis is the model). Second, do not delete the deprecated use cases and routes without first verifying the DI container does not resolve them by string key at runtime — a static grep is HIGH confidence but not absolute. Run a full CI build and a smoke test of every route after each deletion batch. 

#### **9.3  Verification After Each Wave** 

Each wave ships with its own test pass. W1: a test that a citizen session with a crafted Referer cannot reach /api/claims/[id]/approve-claim; a test that a 500 from the KYC lookup leaves otpVerified false. W2: a test that a claim with no verified PAN fails the approve path rather than fabricating a hash; a test that a failed freeze INSERT aborts the claim transaction; a test that tallyMatched guard queries the match_status rather than a meta flag. W3: a test that a synthetic candidate carries isVirtual:true with null share_reg_id; a test that MaterializeClaimUseCase invokes ShareMatchService and persists the real score; a test that ApproveClaim's response DTO reflects actual side-effect outcomes. W4: a full CI build after each deletion batch; a smoke test of every remaining route. W5: a doc review sign-off from engineering leadership. 

XXXII 

Critical Fallback & Deprecated-Code Audit 

### **Appendix A.  Complete Finding Index** 

Every finding in this audit, with its ID, title, file:line citation, and severity, for quick reference. Use this index to track remediation progress. 

|**ID**<br>C1|**Title**<br>Fabricated PAN hash from claim ID|**File : line**<br>ApproveClaimUseCase.ts:139-145|**Sev**<br>CRIT|
|---|---|---|---|
|C2|db-as-any direct write + catch-and-<br>continue|SubmitClaimUseCase.ts:705-720|CRIT|
|C3|Transaction retried outside transaction|PrismaClaimRepository.ts:468-473|CRIT|
|C4|Statutory 21-day freeze INSERTs<br>swallowed|PrismaClaimRepository.ts:815-835|CRIT|
|C5|Synthetic VIRTUAL share_reg_id +<br>fabricated acres|PrismaClaimRepository.ts:1137-1173|CRIT|
|C6|Fabricated claim code on allocation<br>failure|PrismaClaimRepository.ts:1192-1215|CRIT|
|C7|Materialize hardcodes MATCH +<br>1.0000 score|MaterializeClaimUseCase.ts:226-239|CRIT|
|C8|ApproveClaim fabricates<br>APPROVED + created:true|ApproveClaimUseCase.ts:421-429|CRIT|
|C9|EventBus failures swallowed —<br>payroll never triggers|ApproveClaimUseCase.ts:417-419|CRIT|
|C1<br>0|Workflow guards pass-by-default (no<br>query)|claims.guards.ts:11-25|CRIT|
|C1<br>1|Citizen auth bypass on<br>claim.approve/certify|authorize.ts:57-90|CRIT|
|C1<br>2|Failed KYC shown as successful<br>identity lock|LandLoserKycStep.tsx:79-104|CRIT|
|C1<br>3|otpVerified defaults to true|FormIWizardForm.tsx:87|CRIT|
|H1|Plaintext bank account under _enc<br>field|PrismaLandOwnerRepository.ts:173|HIGH|
|H2|Disbursement batch fabricated<br>beneficiary + account|AdvanceDisbursementUseCase.ts:147-<br>155|HIGH|
|H3|Payroll multiplication_factor defaults<br>1.0000|PrismaPayrollsRepository.ts:57|HIGH|
|H4|R&R payroll amount 0.00 + payee<br>'N/A'|PrismaRnrPayrollRepository.ts:528|HIGH|
|H5|R&R payroll delete swallows all<br>errors|PrismaRnrPayrollRepository.ts:1004-<br>1010|HIGH|
|H6|Fabricated project code<br>'204999M9990001'|PrismaPafFamilyRepository.ts:145-149|HIGH|



XXXIII 

Critical Fallback & Deprecated-Code Audit 

|**ID**<br>H7|**Title**<br>findAllPlots returns [] on DB error|**File : line**<br>PrismaPlotRepository.ts:133-136|**Sev**<br>HIGH|
|---|---|---|---|
|H8|countByProposalId cascade .catch(()<br>=> 0)|PrismaPlotRepository.ts:160-170|HIGH|
|H9|findById fabricates area_acres: '0'|PrismaPlotRepository.ts:20-25|HIGH|
|H1<br>0|Materialize fabricates proposal_id +<br>defaults DP mode|MaterializeClaimUseCase.ts:191, 196|HIGH|
|H1<br>1|Materialize uses share area as plot's<br>total_ror_area|MaterializeClaimUseCase.ts:116|HIGH|
|H1<br>2|PopulateShareRegister fabricates<br>plotId + area 1.0|PopulateShareRegisterUseCase.ts:84,<br>139|HIGH|
|H1<br>3|PopulateShareRegister creates default<br>UNCLAIMED phantom row|PopulateShareRegisterUseCase.ts:253-<br>277|HIGH|
|H1<br>4|Acq proposal defaults<br>PACKAGE_DEAL + Drafting|PrismaAcqProposalRepository.ts:413-<br>420|HIGH|
|H1<br>5|SubmitClaim fabricates pan_last4<br>from hash tail|SubmitClaimUseCase.ts:369|HIGH|
|H1<br>6|Hardcoded bank defaults on claim<br>form|FormIWizardForm.tsx:258-259, 367-<br>368|HIGH|
|H1<br>7|Hardcoded religion/caste/gender<br>defaults|FormIWizardForm.tsx:247-251|HIGH|
|H1<br>8|Hardcoded WB/Paschim<br>Bardhaman/Jamuria location|FormIWizardForm.tsx:344-351|HIGH|
|H1<br>9|Fabricated notification number on<br>statutory docs|PrismaPlotRepository.ts:122 + 2 more|HIGH|
|H2<br>0|Plot query never fires on mouza-select|FormIWizardForm.tsx:192-214|HIGH|
|H2<br>1|/api/claims/plot-search route never<br>called|/api/claims/plot-search/route.ts|HIGH|
|H2<br>2|Acquisition mode defaults to CBA|/api/claims/plot-search/route.ts:165|HIGH|
|H2<br>3|Khatian type fabricated as TENANCY|/api/claims/plot-search/route.ts:139-141|HIGH|
|H2<br>4|Auth resolution .catch(() => null)<br>swallows failures|/api/claims/route.ts:19-20 + 5 more|HIGH|
|H2<br>5|Claim-enrichment + PII-masking<br>catch {} swallowed|/api/claims/route.ts:36-68|HIGH|
|H2<br>6|share-register search param accepted<br>but ignored|/api/claims/share-register/route.ts:22|HIGH|



XXXIV 

Critical Fallback & Deprecated-Code Audit 

|**ID**|**Title**|**File : line**|**Sev**|
|---|---|---|---|
|M1<br>|17 MEDIUM findings (see Section 5)|various|MED|
|–<br>M1<br>7||||
|—|13 orphaned use-case classes|src/application/use-cases/ (various)|DEAD|
|—|13 dead API routes (6 groups)|src/app/api/ (various)|DEAD|
|—|Dead + broken barrel|src/application/use-cases/index.ts|DEAD|
|—|@@ignore model + 3 unreferenced<br>models|prisma/schema.prisma:2608 + 3|DEAD|
|—|6 unused dependencies|package.json|DEAD|
|—|4 orphaned migration SQL files|prisma/migrations/M88-M97|DEAD|
|—|3 dev routes without env guard|src/app/api/ (3 routes)|DEAD/RISK|
|—|docs/m3-gap.md stale (3 gaps<br>remediated)|docs/m3-gap.md|STALE|
|—|docs/workflow-simplification-<br>report.md false COMPLETE|docs/workflow-simplification-report.md|STALE|



XXXV 

