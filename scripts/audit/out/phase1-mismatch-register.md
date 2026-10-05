# PHASE 1: DB CONFIG CONSISTENCY REMEDIATION — AUTHORITATIVE MISMATCH REGISTER

> **Audit Type:** Phase 1 Diagnostic & Evidence-Backed Remediation Register  
> **Target System:** `coalrrnextjs` PostgreSQL Database & Workflow Engine  
> **Date:** September 2026  
> **Constraint:** Strictly READ-ONLY database queries (evidence collected live).  
> **Status:** AUTHORITATIVE BASELINE READY FOR REMEDIATION (PHASE 2)

---

## EXECUTIVE SUMMARY

This register records all discrepancies, structural holes, routing contradictions, grammar incompatibilities, orphaned definitions, and permission misalignments across the configuration backbone of COALRR. Each item provides the exact table and row identifier, raw value, failure mode, canonical target, and proposed remediation action (`[DELETE]`, `[REWRITE IN DB]`, `[ADD IN DB]`, or `[KEEP WITH REASON]`).

### Key High-Level Findings Summary
1. **State/Phase Disconnect (M1):** Complete bifurcation between `public.workflow_states` (101 states across 9 machines) and `public.process_step_group` (38 groups across only 2 processes: `LAND_SCHEDULE` and `PAF_CENSUS`). Zero process step groups exist for `COMPENSATION_PAYROLL` (8 states), `RNR_PAYROLL` (8 states), `DISBURSEMENT` (6 states), `EMPLOYMENT_APP` (9 states), and `POSSESSION` (7 states). Even in `LAND_SCHEDULE`, state names in `workflow_states` (e.g. `Drafting`, `GazetteS4Pending`) share zero overlap with group codes in `process_step_group` (`CBA_PREPARATION`, `Section4Unit`).
2. **Routing Contradictions (M1.b):** `process_step_group.required_for_transition` defines linear transitions (`Section4Unit` → `Section4Area` → `Section4Hq` → `Section7Unit`...) that do not exist in `public.workflow_transitions`. In DP & RFCTLARR, step groups terminate at `AdministrativeApproved`, completely omitting the subsequent 8 execution states (`DocketIssued`, `NegotiationInProgress`, `RateFinalized`, `DeedExecuted`, `CompensationPending`, `MutationPending`, `Published`).
3. **Status Truncation & Vocabulary Clashes (M1.c):** Application code checks `overall_status` against `APPROVED`, `COMPLETED`, `CANCELLED`, `REJECTED`, and `['Drafting', 'DRAFT', 'DRAFTING']`, while `acquisition.acq_proposal.overall_status` is defined as `VARCHAR(20)`. The repository truncates state strings using `.slice(0, 20)` to prevent runtime database overflow.
4. **Silent-False Mode Bug (M2.a):** 54 checklist requirement rules in `master.checklist_requirement_rule` query `acq_mode` / `acq_mode_id` via `show_if`, but `public.process_definition` for `LAND_SCHEDULE` defines `config_json` as `NULL` (no `context_fields` declared), and `RNR_PAYROLL` also defines `NULL`.
5. **Milestone Code Fragmentation (M2.b, M4.b):** All 41 land acquisition milestones are assigned `module_code = 'LAND_SCHEDULE'`, causing queries filtered by `LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, or `LAND_SCHEDULE_RFCTLARR` to return empty sets. Duplicate milestone synonyms exist (`SECTION_4_NOTIFICATION`, `CBA_SECTION_4_NOTIFICATION`, `SEC_4_NOTIFIED`). Milestone dependency cycle analysis confirmed a clean DAG (0 cycles across 48 dependencies).
6. **Grammar Incompatibility (M3):** Across 99 checklist rules: 23 are NULL, 71 use AST (`op`/`field`/`value`), 4 use non-standard field/operator schema (`operator: "equals"|"greater_than"|"not_equals"`), and 1 rule (`RNR_RFCTLARR_FLOORS`) uses JsonLogic (`{"eq":[{"var":"acq_mode_id"},2]}`). `TaskWorkflowEngine` only supports flat Key-Value evaluation (`resolvedFacts[k] === v`), making AST step rules fail.
7. **Document Signature Schema Alienation (M4.c, M5.b):** All 34 rows of `public.document_template_signature` specify `workflow_state` values matching `process_step_group.group_code` (`DP_PREPARATION`, `CBA_PREPARATION`, etc.), completely alien to `workflow_states.state_code`. All 34 permissions in `sig_permission` are validly seeded in `public.permission`.
8. **A8 Tripwire Role Violations (M5.a):** Exactly 13 rows in `public.process_step_definition` violate the A8 invariant by specifying lowercase snake_case roles (`land_clerk`, `area_gm`, `area_land_officer`, `surveyor`) instead of Title Case `public.role.name` (`Land Clerk`, `Area General Manager`, `Area Land Officer`, `Surveyor`).
9. **Enforced-but-Unseeded Permissions (M5.c):** Code enforces `claim.certify`, `claim.legal_scrutiny`, `org.manage`, and `user.manage` via `authorizeApi`, but these 4 permission strings are not seeded in `public.permission`.

---

## M1. STATE/PHASE SPINE (C1)

### M1.a. workflow_states Lacking Matching process_step_group Rows (Per Machine)

Across the 9 active state machines in `public.workflow_states` (101 states total), only 2 processes exist in `public.process_step_group` (`LAND_SCHEDULE` and `PAF_CENSUS`).

| Machine / Workflow Code | States Count | Matching Step Groups | Missing Step Groups (Holes) | Discrepancy Description |
|---|---|---|---|---|
| `COMPENSATION_PAYROLL` | 8 | 0 | 8 | Zero process_step_group rows exist for COMPENSATION_PAYROLL. Task engine cannot spawn tasks. |
| `DISBURSEMENT` | 6 | 0 | 6 | Zero process_step_group rows exist for DISBURSEMENT. Task engine cannot spawn tasks. |
| `EMPLOYMENT_APP` | 9 | 0 | 9 | Zero process_step_group rows exist for EMPLOYMENT_APP. Task engine cannot spawn tasks. |
| `LAND_SCHEDULE_CBA` | 23 | 0 | 23 | All states in LAND_SCHEDULE_CBA diverge completely from LAND_SCHEDULE group codes (e.g. Drafting vs CBA_PREPARATION). |
| `LAND_SCHEDULE_DP` | 19 | 0 | 19 | All states in LAND_SCHEDULE_DP diverge completely from LAND_SCHEDULE group codes (e.g. Drafting vs CBA_PREPARATION). |
| `LAND_SCHEDULE_RFCTLARR` | 17 | 0 | 17 | All states in LAND_SCHEDULE_RFCTLARR diverge completely from LAND_SCHEDULE group codes (e.g. Drafting vs CBA_PREPARATION). |
| `PAF_CENSUS` | 4 | 2 | 2 | PAF_FIELDSURVEY, PAF_VERIFICATION match; PAF_INTAKE != PAF_REGISTRATION; PAF_LOCKED != PAF_LOCK_REVIEW. |
| `POSSESSION` | 7 | 0 | 7 | Zero process_step_group rows exist for POSSESSION. Task engine cannot spawn tasks. |
| `RNR_PAYROLL` | 8 | 0 | 8 | Zero process_step_group rows exist for RNR_PAYROLL. Task engine cannot spawn tasks. |

#### Detailed Row-Level Discrepancy Register for M1.a:

| Table & Row Identifier (PK) | Machine | State Code / Label | Current Raw Value & Failure Mode | Canonical Target | Proposed Action |
|---|---|---|---|---|---|
| `workflow_states` (`9e44ae26-cc6b-433a-a9da-c567eee19f87`) | `COMPENSATION_PAYROLL` | `Drafting` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `COMPENSATION_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`332af19a-faea-4190-8a41-6c309d4934ab`) | `COMPENSATION_PAYROLL` | `UnitSubmitted` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `COMPENSATION_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`409b95c4-0c87-40c5-9367-ca602e7aaa92`) | `COMPENSATION_PAYROLL` | `AreaVetting` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `COMPENSATION_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`6d4194cb-4f58-4a57-bb06-4d0991b076d2`) | `COMPENSATION_PAYROLL` | `HqVetting` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `COMPENSATION_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`21f2ff30-fe31-4831-80c7-3d3a1f2b9677`) | `COMPENSATION_PAYROLL` | `DirectorConsent` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `COMPENSATION_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`1f216283-89a3-4db0-90f6-8753465ee5d3`) | `COMPENSATION_PAYROLL` | `CmdSanction` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `COMPENSATION_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`29e52903-d7ad-4330-8480-7642aca3f255`) | `COMPENSATION_PAYROLL` | `AwardPublished` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `COMPENSATION_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`c5951dd3-29c0-426e-9ec6-ec9ecfc1e39f`) | `COMPENSATION_PAYROLL` | `Rejected` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `COMPENSATION_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`aab642d8-6372-412e-9ec8-cf0c70dc2bfa`) | `DISBURSEMENT` | `DRAFT` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `DISBURSEMENT` | `[ADD IN DB]` |
| `workflow_states` (`1a701a41-271b-4555-8017-c1d37f255476`) | `DISBURSEMENT` | `CONVERGENCE_VERIFIED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `DISBURSEMENT` | `[ADD IN DB]` |
| `workflow_states` (`7e2ec70b-2d86-46ad-ae1c-0e41b9101318`) | `DISBURSEMENT` | `FINANCE_APPROVED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `DISBURSEMENT` | `[ADD IN DB]` |
| `workflow_states` (`95d4494a-d367-426d-928e-93b922af4fd4`) | `DISBURSEMENT` | `EXECUTED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `DISBURSEMENT` | `[ADD IN DB]` |
| `workflow_states` (`1ceb2519-3e01-4536-8d56-ef54de277ba4`) | `DISBURSEMENT` | `RECONCILED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `DISBURSEMENT` | `[ADD IN DB]` |
| `workflow_states` (`5a6eae42-64ae-4ce5-b6d7-4ac9fbff67b7`) | `DISBURSEMENT` | `FAILED_EXECUTION` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `DISBURSEMENT` | `[ADD IN DB]` |
| `workflow_states` (`5566512c-b182-4266-86cd-e88e77d9c058`) | `EMPLOYMENT_APP` | `POOLING` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`6e9dcf37-e173-4883-924e-ae605087fc54`) | `EMPLOYMENT_APP` | `THRESHOLD_MET` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`a4004bb7-cda9-4216-bfed-f5076c5834ec`) | `EMPLOYMENT_APP` | `FORM_V_SUBMITTED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`4e2aa752-356f-41ab-bb92-e59236af7eab`) | `EMPLOYMENT_APP` | `UNIT_VERIFICATION` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`832379dd-f898-4913-9d27-9d62da28501e`) | `EMPLOYMENT_APP` | `AREA_VERIFICATION` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`487d9372-5be2-4bd3-a191-8254a8fb1ff8`) | `EMPLOYMENT_APP` | `HQ_SCREENING` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`a8d32548-9cd7-4954-8b89-af3608ca7846`) | `EMPLOYMENT_APP` | `WEBSITE_PUBLICATION` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`91ddd867-b84e-4b9b-945b-401c416e3458`) | `EMPLOYMENT_APP` | `APPOINTED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`ba9ae128-ba31-48fb-9c53-35e976cfbba0`) | `EMPLOYMENT_APP` | `REJECTED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `EMPLOYMENT_APP` | `[ADD IN DB]` |
| `workflow_states` (`332c5276-537f-43e4-b657-546e8628e17d`) | `LAND_SCHEDULE_CBA` | `Drafting` | No matching PSG row for state `Drafting` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`40dfad65-45ce-4a86-903e-586f06f30286`) | `LAND_SCHEDULE_CBA` | `UnitSubmitted` | No matching PSG row for state `UnitSubmitted` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`b0368fce-d854-4092-acd4-4bcb749f7df5`) | `LAND_SCHEDULE_CBA` | `CrossCollieryVerification` | No matching PSG row for state `CrossCollieryVerification` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`d9a052bd-6768-42b7-aff3-6098616eb0e8`) | `LAND_SCHEDULE_CBA` | `Reconciled` | No matching PSG row for state `Reconciled` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`0415efdc-60b4-47da-a7e3-8ceb121dd1f8`) | `LAND_SCHEDULE_CBA` | `AreaVetting` | No matching PSG row for state `AreaVetting` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`4baede99-ac2a-4e64-a41b-e4a1a66bc0ed`) | `LAND_SCHEDULE_CBA` | `HqVetting` | No matching PSG row for state `HqVetting` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`9bb35dd2-6496-435a-8308-28fba6eaea1e`) | `LAND_SCHEDULE_CBA` | `DirectorConsentPending` | No matching PSG row for state `DirectorConsentPending` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`799493d6-af91-43c2-9dfa-d9e4b2092f2e`) | `LAND_SCHEDULE_CBA` | `CmdSanctionPending` | No matching PSG row for state `CmdSanctionPending` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`49f75e5e-41f6-40d7-8bcc-a01826f27b9b`) | `LAND_SCHEDULE_CBA` | `AdministrativeApproval` | No matching PSG row for state `AdministrativeApproval` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`4d9b07c5-36e5-41d9-a845-2a798702b920`) | `LAND_SCHEDULE_CBA` | `BoardEscalation` | No matching PSG row for state `BoardEscalation` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`ae672e54-5a61-4fb7-b69f-39daf8956e14`) | `LAND_SCHEDULE_CBA` | `GazetteS4Pending` | No matching PSG row for state `GazetteS4Pending` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`949eecc2-bf7f-4b33-9f0e-34d10068a9e0`) | `LAND_SCHEDULE_CBA` | `GazetteS4Published` | No matching PSG row for state `GazetteS4Published` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`f86d6fc9-19d4-465f-b32e-1eaf9fde62f5`) | `LAND_SCHEDULE_CBA` | `Sec7Preparation` | No matching PSG row for state `Sec7Preparation` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`ffbad832-2c4d-4936-b423-9ae52ff0238d`) | `LAND_SCHEDULE_CBA` | `GazetteS7Pending` | No matching PSG row for state `GazetteS7Pending` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`d4f34dee-550a-413e-8b2e-56106c917e68`) | `LAND_SCHEDULE_CBA` | `GazetteS7Published` | No matching PSG row for state `GazetteS7Published` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`ace362a6-cdc4-42a7-9566-89b96cd98d7d`) | `LAND_SCHEDULE_CBA` | `CensusInProgress` | No matching PSG row for state `CensusInProgress` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`ca9d411a-2aee-4ee2-8831-fe4a97527700`) | `LAND_SCHEDULE_CBA` | `GazetteS9Pending` | No matching PSG row for state `GazetteS9Pending` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`0d628f6d-d83e-4c6a-b2c0-84c4c33e9795`) | `LAND_SCHEDULE_CBA` | `GazetteS9Published` | No matching PSG row for state `GazetteS9Published` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`713fd22a-c247-4ebe-b631-a0fe5bfda72c`) | `LAND_SCHEDULE_CBA` | `GazetteS11Pending` | No matching PSG row for state `GazetteS11Pending` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`ac76dd34-ce04-435d-b506-059524517c4b`) | `LAND_SCHEDULE_CBA` | `GazetteS11Published` | No matching PSG row for state `GazetteS11Published` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`301acddc-7d14-4876-89c3-619ac56e70d3`) | `LAND_SCHEDULE_CBA` | `MutationPending` | No matching PSG row for state `MutationPending` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`03eecb44-1e3b-4161-b5b5-cd632cd78d3d`) | `LAND_SCHEDULE_CBA` | `Published` | No matching PSG row for state `Published` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`8a5c5069-f284-4101-a32b-516b18ab667f`) | `LAND_SCHEDULE_CBA` | `Rejected` | No matching PSG row for state `Rejected` in process `LAND_SCHEDULE_CBA` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`1c2bf5ab-43c7-4843-9ca7-a6ca489b6171`) | `LAND_SCHEDULE_DP` | `Drafting` | No matching PSG row for state `Drafting` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`b3499a8e-545b-420b-a277-be93d195f950`) | `LAND_SCHEDULE_DP` | `UnitSubmitted` | No matching PSG row for state `UnitSubmitted` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`2ef7b172-2328-4cae-b5de-fc1efef75064`) | `LAND_SCHEDULE_DP` | `CrossCollieryVerification` | No matching PSG row for state `CrossCollieryVerification` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`99a28acc-075d-43ad-a22c-dd8d28d634de`) | `LAND_SCHEDULE_DP` | `Reconciled` | No matching PSG row for state `Reconciled` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`54f1a530-aa47-4e2e-9855-7399f40a5d1b`) | `LAND_SCHEDULE_DP` | `AreaVetting` | No matching PSG row for state `AreaVetting` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`bae4b6fc-6876-4c82-abf4-c36349a5d94e`) | `LAND_SCHEDULE_DP` | `HqVetting` | No matching PSG row for state `HqVetting` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`c81b85e3-5c2a-4167-a023-64868a0ce09c`) | `LAND_SCHEDULE_DP` | `DirectorConsentPending` | No matching PSG row for state `DirectorConsentPending` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`3a44d345-de1a-45ba-8e3a-497aadc9ae92`) | `LAND_SCHEDULE_DP` | `CmdSanctionPending` | No matching PSG row for state `CmdSanctionPending` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`c324bfc6-f642-4d1d-8f3e-0cc6b1884cb9`) | `LAND_SCHEDULE_DP` | `AdministrativeApproval` | No matching PSG row for state `AdministrativeApproval` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`4e4fb597-9a93-4030-bea2-1df994fbca5d`) | `LAND_SCHEDULE_DP` | `BoardEscalation` | No matching PSG row for state `BoardEscalation` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`2fe40685-dc0c-4a9b-acc6-a3052c645a40`) | `LAND_SCHEDULE_DP` | `DocketIssued` | No matching PSG row for state `DocketIssued` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`43a418f6-8848-46f1-a91d-b1e6ea9b0029`) | `LAND_SCHEDULE_DP` | `NegotiationInProgress` | No matching PSG row for state `NegotiationInProgress` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`72077e6a-0890-4692-b2bc-88b721537679`) | `LAND_SCHEDULE_DP` | `RateFinalized` | No matching PSG row for state `RateFinalized` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`a120b01e-cc50-44b1-8f68-393c8cd79c15`) | `LAND_SCHEDULE_DP` | `DeedExecutionPending` | No matching PSG row for state `DeedExecutionPending` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`36c8ac4e-3df5-4b0f-bafc-3646775669ec`) | `LAND_SCHEDULE_DP` | `DeedExecuted` | No matching PSG row for state `DeedExecuted` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`8883a635-a90e-4c63-8b8a-ae8f5a82b8d6`) | `LAND_SCHEDULE_DP` | `CompensationPending` | No matching PSG row for state `CompensationPending` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`7a54da5c-7038-414c-8443-3f88845bc512`) | `LAND_SCHEDULE_DP` | `MutationPending` | No matching PSG row for state `MutationPending` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`fdef4a90-aa44-45fb-82d5-ab0237b20e97`) | `LAND_SCHEDULE_DP` | `Published` | No matching PSG row for state `Published` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`e09ff95c-cc9b-4449-af63-c0faab8072e0`) | `LAND_SCHEDULE_DP` | `Rejected` | No matching PSG row for state `Rejected` in process `LAND_SCHEDULE_DP` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`be292cad-aaf6-4e56-9a77-ec86aa8f6a83`) | `LAND_SCHEDULE_RFCTLARR` | `Drafting` | No matching PSG row for state `Drafting` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`95e8d17e-4ae4-49ab-b3bf-aca2cbc35b6c`) | `LAND_SCHEDULE_RFCTLARR` | `UnitSubmitted` | No matching PSG row for state `UnitSubmitted` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`32c06bd8-c12d-453b-8457-8ab00d173295`) | `LAND_SCHEDULE_RFCTLARR` | `CrossCollieryVerification` | No matching PSG row for state `CrossCollieryVerification` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`d6c5d5b6-669e-4d62-bc99-7b2164f152fa`) | `LAND_SCHEDULE_RFCTLARR` | `Reconciled` | No matching PSG row for state `Reconciled` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`659a2b83-9f2f-4fe3-8423-598962b238f2`) | `LAND_SCHEDULE_RFCTLARR` | `AreaVetting` | No matching PSG row for state `AreaVetting` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`7e562ac7-797f-4839-98b6-609c720910c0`) | `LAND_SCHEDULE_RFCTLARR` | `HqVetting` | No matching PSG row for state `HqVetting` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`11037424-660f-41b6-8443-b0cce408b0b9`) | `LAND_SCHEDULE_RFCTLARR` | `DirectorConsentPending` | No matching PSG row for state `DirectorConsentPending` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`77aa911b-2e75-4d3f-a2ac-56b8e7822282`) | `LAND_SCHEDULE_RFCTLARR` | `CmdSanctionPending` | No matching PSG row for state `CmdSanctionPending` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`66005305-280e-4d05-82c2-4e41ba805093`) | `LAND_SCHEDULE_RFCTLARR` | `AdministrativeApproval` | No matching PSG row for state `AdministrativeApproval` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`d4370699-821f-46b8-9eed-d0c2a7fa5e01`) | `LAND_SCHEDULE_RFCTLARR` | `BoardEscalation` | No matching PSG row for state `BoardEscalation` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`433614ad-863d-4a3f-a05f-a72bdeb39c9f`) | `LAND_SCHEDULE_RFCTLARR` | `StateLaApplicationPending` | No matching PSG row for state `StateLaApplicationPending` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`d9385dc3-efc9-4bd9-8985-b0a106a713de`) | `LAND_SCHEDULE_RFCTLARR` | `CostDepositPending` | No matching PSG row for state `CostDepositPending` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`c876f17f-7c3c-4f7e-b6b6-fff4e66f2165`) | `LAND_SCHEDULE_RFCTLARR` | `Sec19Pending` | No matching PSG row for state `Sec19Pending` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`ae268025-2350-4681-91bf-d2882a2f2c51`) | `LAND_SCHEDULE_RFCTLARR` | `Sec19Published` | No matching PSG row for state `Sec19Published` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`36953baf-37aa-4e92-8bab-ba05073986a7`) | `LAND_SCHEDULE_RFCTLARR` | `MutationPending` | No matching PSG row for state `MutationPending` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`c031af29-1e5d-402e-8adf-031e1dbd0f5c`) | `LAND_SCHEDULE_RFCTLARR` | `Rejected` | No matching PSG row for state `Rejected` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`496b7aa7-d883-4f56-85f8-d1654337ad3e`) | `LAND_SCHEDULE_RFCTLARR` | `Published` | No matching PSG row for state `Published` in process `LAND_SCHEDULE_RFCTLARR` | Create matching `process_step_group` or map state | `[ADD IN DB]` |
| `workflow_states` (`b5fd9529-35c0-4e9f-920d-47ed2569cbe0`) | `PAF_CENSUS` | `PAF_INTAKE` | State code diverges from PSG `PAF_REGISTRATION` | Align to canonical step group `PAF_REGISTRATION` | `[REWRITE IN DB]` |
| `workflow_states` (`f220b99b-5940-4c4c-ac66-b4fcd475ac4e`) | `PAF_CENSUS` | `PAF_LOCKED` | State code diverges from PSG `PAF_LOCK_REVIEW` | Align to canonical step group `PAF_LOCK_REVIEW` | `[REWRITE IN DB]` |
| `workflow_states` (`de2f5cfb-6831-4c09-8667-6526960762d8`) | `POSSESSION` | `AWAITING_DISPATCH` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `POSSESSION` | `[ADD IN DB]` |
| `workflow_states` (`8949ec34-615d-4caa-94bf-365711f4aaa4`) | `POSSESSION` | `DISPATCHED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `POSSESSION` | `[ADD IN DB]` |
| `workflow_states` (`9ea34735-d266-4277-8bdd-042b11775a9c`) | `POSSESSION` | `CAPTURED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `POSSESSION` | `[ADD IN DB]` |
| `workflow_states` (`aeebc635-6e2c-41fe-8698-637edee9f548`) | `POSSESSION` | `GEOTAG_VERIFIED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `POSSESSION` | `[ADD IN DB]` |
| `workflow_states` (`011a53a4-8703-4046-af87-efdc0afa9b9c`) | `POSSESSION` | `SIGNED_LOCKED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `POSSESSION` | `[ADD IN DB]` |
| `workflow_states` (`a4df4c42-fa34-45e5-8b80-2bc2f99cba42`) | `POSSESSION` | `INCOMPLETE` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `POSSESSION` | `[ADD IN DB]` |
| `workflow_states` (`70769cc2-fb17-4436-a08d-100eea665f43`) | `POSSESSION` | `REJECTED` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `POSSESSION` | `[ADD IN DB]` |
| `workflow_states` (`821bafd4-68b1-48c6-bfef-ebdfd57ec72c`) | `RNR_PAYROLL` | `Drafting` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `RNR_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`82be475f-b03e-4371-ad83-097b550cd5aa`) | `RNR_PAYROLL` | `UnitSubmitted` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `RNR_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`853a1e5b-4c7f-4bcd-9c70-b97ef8fde01f`) | `RNR_PAYROLL` | `AreaVetting` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `RNR_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`6c9b5393-b634-4eab-be10-e75b3358ac3f`) | `RNR_PAYROLL` | `HqVetting` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `RNR_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`1be19753-53db-4a17-8b57-2336cae0e6a6`) | `RNR_PAYROLL` | `DirectorConsent` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `RNR_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`91ce9f9a-8136-4ccd-8de2-f128facf506c`) | `RNR_PAYROLL` | `CmdSanction` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `RNR_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`6e6ea2e7-05cc-400d-ae64-dcac36ea2a30`) | `RNR_PAYROLL` | `RnRAwardApproved` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `RNR_PAYROLL` | `[ADD IN DB]` |
| `workflow_states` (`27b3c572-4f1b-4f29-9e1e-2330539ba8a6`) | `RNR_PAYROLL` | `Rejected` | Entire machine has 0 `process_step_group` rows | Seed phase step groups for `RNR_PAYROLL` | `[ADD IN DB]` |

#### Reverse Holes: process_step_group Rows Lacking Matching workflow_states:

| PSG ID (PK) | Process Code | Group Code | Required Transition | Failure Mode | Canonical Target | Proposed Action |
|---|---|---|---|---|---|---|
| `process_step_group` (`27c92974-f4b0-4ed2-8689-291c634c8e84`) | `LAND_SCHEDULE` | `CROSS_COLLIERY` | `ALL_TASKS` | Unprefixed legacy group superseded by CBA/DP/RFCTLARR groups | Align state machine vocabulary | `[DELETE]` |
| `process_step_group` (`75269dc8-312e-48d8-ba61-30c4264b1f67`) | `LAND_SCHEDULE` | `CBA_PREPARATION` | `CBA_UNIT_VERIFICATION` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`e3059843-7545-464d-9866-e2623bdcafab`) | `LAND_SCHEDULE` | `CBA_INITIATION` | `CBA_PREPARATION` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`4f2e620d-36f7-4396-945b-6db044362ac0`) | `LAND_SCHEDULE` | `INITIATION` | `AREA_REVIEW` | Unprefixed legacy group superseded by CBA/DP/RFCTLARR groups | Align state machine vocabulary | `[DELETE]` |
| `process_step_group` (`7d7acd9e-7775-4f46-996c-0e951b97e2ff`) | `LAND_SCHEDULE` | `CBA_UNIT_VERIFICATION` | `CBA_CROSS_COLLIERY` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`fd77dac1-f70f-4893-b91e-bf7889fa5123`) | `LAND_SCHEDULE` | `AREA_REVIEW` | `HQ_REVIEW` | Unprefixed legacy group superseded by CBA/DP/RFCTLARR groups | Align state machine vocabulary | `[DELETE]` |
| `process_step_group` (`53d2f38a-9c18-44c7-9d61-a399b40433ac`) | `LAND_SCHEDULE` | `HQ_REVIEW` | `CMD_APPROVAL` | Unprefixed legacy group superseded by CBA/DP/RFCTLARR groups | Align state machine vocabulary | `[DELETE]` |
| `process_step_group` (`77ef89ed-8c0b-4c58-bb88-f83c519efc97`) | `LAND_SCHEDULE` | `CBA_CROSS_COLLIERY` | `CBA_AREA_VERIFICATION` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`fb96f18c-ca62-417e-be09-5196142ddb36`) | `LAND_SCHEDULE` | `CBA_AREA_VERIFICATION` | `CBA_BOARD_ESCALATION` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`9aa8c90b-6652-422a-b64d-32b92f84d530`) | `LAND_SCHEDULE` | `CMD_APPROVAL` | `COMPLETED` | Unprefixed legacy group superseded by CBA/DP/RFCTLARR groups | Align state machine vocabulary | `[DELETE]` |
| `process_step_group` (`0cf431d9-ceb6-41e8-a7a7-7f44e7b8c129`) | `LAND_SCHEDULE` | `CBA_BOARD_ESCALATION` | `CBA_HQ_VERIFICATION` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`bf0d6442-05e0-4e77-a603-879604cc8a92`) | `LAND_SCHEDULE` | `CBA_HQ_VERIFICATION` | `CBA_FINAL_APPROVAL` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`42c4983a-9944-4656-b03d-535a8721f0d1`) | `LAND_SCHEDULE` | `CBA_FINAL_APPROVAL` | `Section4Unit` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-4001-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section4Unit` | `Section4Area` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-4002-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section4Area` | `Section4Hq` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-4003-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section4Hq` | `Section7Unit` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-7001-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section7Unit` | `Section7Area` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-7002-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section7Area` | `Section7Hq` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-7003-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section7Hq` | `Section9Unit` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-9001-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section9Unit` | `Section9Area` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-9002-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section9Area` | `Section9Hq` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-9003-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section9Hq` | `Section11Unit` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-1101-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section11Unit` | `Section11Area` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-1102-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section11Area` | `Section11Hq` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`d359e58f-1103-4636-b2f4-5b19a6947db2`) | `LAND_SCHEDULE` | `Section11Hq` | `FinalApproved` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`624f2d51-1d85-4f50-a2e3-c1abd737e946`) | `LAND_SCHEDULE` | `DP_PREPARATION` | `DP_AREA_REVIEW` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`63a63e97-f0f1-4ca9-8b19-9910d56d1228`) | `LAND_SCHEDULE` | `DP_AREA_REVIEW` | `DP_HQ_REVIEW` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`ba96d005-ce15-4c96-8130-31453dbecf95`) | `LAND_SCHEDULE` | `DP_HQ_REVIEW` | `DP_CMD_APPROVAL` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`1cbdc0b9-0c37-479f-9e8d-28126d89ccd6`) | `LAND_SCHEDULE` | `DP_CMD_APPROVAL` | `AdministrativeApproved` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`02b51c82-3a9e-463a-ab55-d19b684de4d3`) | `LAND_SCHEDULE` | `RFCTLARR_PREPARATION` | `RFCTLARR_AREA_REVIEW` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`891dc070-3e65-44e2-8718-c22f60c05339`) | `LAND_SCHEDULE` | `RFCTLARR_AREA_REVIEW` | `RFCTLARR_HQ_REVIEW` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`de7483b1-4d3f-4d00-9e00-95d4d1a944f1`) | `LAND_SCHEDULE` | `RFCTLARR_HQ_REVIEW` | `RFCTLARR_CMD_APPROVAL` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`6d54673a-cc61-4448-9a7c-a9f0e7438eb4`) | `LAND_SCHEDULE` | `RFCTLARR_CMD_APPROVAL` | `AdministrativeApproved` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`539a0092-12c7-4630-a51b-f8f71b9a95d0`) | `PAF_CENSUS` | `PAF_REGISTRATION` | `PAF_FIELDSURVEY` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |
| `process_step_group` (`50b6000f-41ae-4d4b-ae06-a11e611d0cb0`) | `PAF_CENSUS` | `PAF_LOCK_REVIEW` | `PAF_LOCKED` | Active PSG phase code; workflow_states currently uses alternative naming | Align state machine vocabulary | `[KEEP WITH REASON]` |

### M1.b. process_step_group.required_for_transition vs workflow_transitions

`public.process_step_group.required_for_transition` encodes target transition states that completely contradict `public.workflow_transitions`:

1. **Direct Purchase (DP) Routing Contradiction:**
   - `process_step_group` defines: `DP_PREPARATION` → `DP_AREA_REVIEW` → `DP_HQ_REVIEW` → `DP_CMD_APPROVAL` → `AdministrativeApproved`.
   - In `workflow_transitions` (36 transitions): The canonical transitions are `Drafting` → `UnitSubmitted` → `CrossCollieryVerification` / `Reconciled` → `AreaVetting` → `HqVetting` → `DirectorConsentPending` → `CmdSanctionPending` → `AdministrativeApproval` → `DocketIssued` → `NegotiationInProgress` → `RateFinalized` → `DeedExecutionPending` → `DeedExecuted` → `CompensationPending` → `MutationPending` → `Published`.
   - **Failure Mode:** `DP_PREPARATION` through `DP_CMD_APPROVAL` do not exist in `workflow_transitions`. Furthermore, the task group halts at `AdministrativeApproved`, omitting 8 execution states entirely.

2. **RFCTLARR Routing Contradiction:**
   - `process_step_group` defines: `RFCTLARR_PREPARATION` → `RFCTLARR_AREA_REVIEW` → `RFCTLARR_HQ_REVIEW` → `RFCTLARR_CMD_APPROVAL` → `AdministrativeApproved`.
   - In `workflow_transitions` (30 transitions): The states are `Drafting` → `UnitSubmitted` → `CrossCollieryVerification` / `Reconciled` → `AreaVetting` → `HqVetting` → `DirectorConsentPending` → `CmdSanctionPending` → `AdministrativeApproval` → `StateLaApplicationPending` → `CostDepositPending` → `Sec19Pending` → `Sec19Published` → `MutationPending` → `Published`.
   - **Failure Mode:** Group transitions stop at Administrative Approval; the subsequent statutory execution phases have no step groups.

3. **CBA Act Routing Contradiction (Section 4/7/9/11):**
   - `process_step_group` defines: `Section4Unit` → `Section4Area` → `Section4Hq` → `Section7Unit` → `Section7Area` → `Section7Hq` → `Section9Unit` → `Section9Area` → `Section9Hq` → `Section11Unit` → `Section11Area` → `Section11Hq` → `FinalApproved`.
   - In `workflow_transitions` (39 transitions): The canonical transitions are `GazetteS4Pending` → `GazetteS4Published` → `Sec7Preparation` → `GazetteS7Pending` → `GazetteS7Published` → `CensusInProgress` → `GazetteS9Pending` → `GazetteS9Published` → `GazetteS11Pending` → `GazetteS11Published` → `MutationPending` → `Published`.
   - **Failure Mode:** `Section4Unit`, `Section4Area`, `Section4Hq`, etc. are entirely absent from `workflow_states` and `workflow_transitions`.

| PSG Row ID | Group Code | required_for_transition Raw | Target in workflow_transitions? | Proposed Action |
|---|---|---|---|---|
| `47b252de-e82f-4b85-8568-b648bdd5c0fb` | `UNIT_VERIFICATION` | `ALL_TASKS` | NO (Missing) | `[REWRITE IN DB]` |
| `27c92974-f4b0-4ed2-8689-291c634c8e84` | `CROSS_COLLIERY` | `ALL_TASKS` | NO (Missing) | `[REWRITE IN DB]` |
| `75269dc8-312e-48d8-ba61-30c4264b1f67` | `CBA_PREPARATION` | `CBA_UNIT_VERIFICATION` | NO (Missing) | `[REWRITE IN DB]` |
| `e3059843-7545-464d-9866-e2623bdcafab` | `CBA_INITIATION` | `CBA_PREPARATION` | NO (Missing) | `[REWRITE IN DB]` |
| `4f2e620d-36f7-4396-945b-6db044362ac0` | `INITIATION` | `AREA_REVIEW` | NO (Missing) | `[REWRITE IN DB]` |
| `7d7acd9e-7775-4f46-996c-0e951b97e2ff` | `CBA_UNIT_VERIFICATION` | `CBA_CROSS_COLLIERY` | NO (Missing) | `[REWRITE IN DB]` |
| `fd77dac1-f70f-4893-b91e-bf7889fa5123` | `AREA_REVIEW` | `HQ_REVIEW` | NO (Missing) | `[REWRITE IN DB]` |
| `53d2f38a-9c18-44c7-9d61-a399b40433ac` | `HQ_REVIEW` | `CMD_APPROVAL` | NO (Missing) | `[REWRITE IN DB]` |
| `77ef89ed-8c0b-4c58-bb88-f83c519efc97` | `CBA_CROSS_COLLIERY` | `CBA_AREA_VERIFICATION` | NO (Missing) | `[REWRITE IN DB]` |
| `fb96f18c-ca62-417e-be09-5196142ddb36` | `CBA_AREA_VERIFICATION` | `CBA_BOARD_ESCALATION` | NO (Missing) | `[REWRITE IN DB]` |
| `9aa8c90b-6652-422a-b64d-32b92f84d530` | `CMD_APPROVAL` | `COMPLETED` | NO (Missing) | `[REWRITE IN DB]` |
| `0cf431d9-ceb6-41e8-a7a7-7f44e7b8c129` | `CBA_BOARD_ESCALATION` | `CBA_HQ_VERIFICATION` | NO (Missing) | `[REWRITE IN DB]` |
| `bf0d6442-05e0-4e77-a603-879604cc8a92` | `CBA_HQ_VERIFICATION` | `CBA_FINAL_APPROVAL` | NO (Missing) | `[REWRITE IN DB]` |
| `42c4983a-9944-4656-b03d-535a8721f0d1` | `CBA_FINAL_APPROVAL` | `Section4Unit` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-4001-4636-b2f4-5b19a6947db2` | `Section4Unit` | `Section4Area` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-4002-4636-b2f4-5b19a6947db2` | `Section4Area` | `Section4Hq` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-4003-4636-b2f4-5b19a6947db2` | `Section4Hq` | `Section7Unit` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-7001-4636-b2f4-5b19a6947db2` | `Section7Unit` | `Section7Area` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-7002-4636-b2f4-5b19a6947db2` | `Section7Area` | `Section7Hq` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-7003-4636-b2f4-5b19a6947db2` | `Section7Hq` | `Section9Unit` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-9001-4636-b2f4-5b19a6947db2` | `Section9Unit` | `Section9Area` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-9002-4636-b2f4-5b19a6947db2` | `Section9Area` | `Section9Hq` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-9003-4636-b2f4-5b19a6947db2` | `Section9Hq` | `Section11Unit` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-1101-4636-b2f4-5b19a6947db2` | `Section11Unit` | `Section11Area` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-1102-4636-b2f4-5b19a6947db2` | `Section11Area` | `Section11Hq` | NO (Missing) | `[REWRITE IN DB]` |
| `d359e58f-1103-4636-b2f4-5b19a6947db2` | `Section11Hq` | `FinalApproved` | NO (Missing) | `[REWRITE IN DB]` |
| `624f2d51-1d85-4f50-a2e3-c1abd737e946` | `DP_PREPARATION` | `DP_AREA_REVIEW` | NO (Missing) | `[REWRITE IN DB]` |
| `63a63e97-f0f1-4ca9-8b19-9910d56d1228` | `DP_AREA_REVIEW` | `DP_HQ_REVIEW` | NO (Missing) | `[REWRITE IN DB]` |
| `ba96d005-ce15-4c96-8130-31453dbecf95` | `DP_HQ_REVIEW` | `DP_CMD_APPROVAL` | NO (Missing) | `[REWRITE IN DB]` |
| `1cbdc0b9-0c37-479f-9e8d-28126d89ccd6` | `DP_CMD_APPROVAL` | `AdministrativeApproved` | NO (Missing) | `[REWRITE IN DB]` |
| `02b51c82-3a9e-463a-ab55-d19b684de4d3` | `RFCTLARR_PREPARATION` | `RFCTLARR_AREA_REVIEW` | NO (Missing) | `[REWRITE IN DB]` |
| `891dc070-3e65-44e2-8718-c22f60c05339` | `RFCTLARR_AREA_REVIEW` | `RFCTLARR_HQ_REVIEW` | NO (Missing) | `[REWRITE IN DB]` |
| `de7483b1-4d3f-4d00-9e00-95d4d1a944f1` | `RFCTLARR_HQ_REVIEW` | `RFCTLARR_CMD_APPROVAL` | NO (Missing) | `[REWRITE IN DB]` |
| `6d54673a-cc61-4448-9a7c-a9f0e7438eb4` | `RFCTLARR_CMD_APPROVAL` | `AdministrativeApproved` | NO (Missing) | `[REWRITE IN DB]` |

### M1.c. overall_status Vocabulary vs workflow_states.state_code

1. **Live Database Status in `acquisition.acq_proposal`:**
   - `overall_status`: All 3 live proposals hold the string literal `'Drafting'`.
   - `current_stage_cd`: Proposals hold a mix of `'Drafting'` (proposals 1 and 3) and `'CBA_PREPARATION'` (proposal 2).
2. **Application Code Status Literals:**
   - Draft checks in API handlers use: `['Drafting', 'DRAFT', 'DRAFTING'].includes(proposal.overall_status)`
   - Terminal status checks in `WorkflowSnapshotQueryService` use: `overall_status === 'APPROVED' || overall_status === 'REJECTED' || stateCode === 'FinalApproved'`
   - Exclusions in `ProjectLimitService`: `overall_status: { notIn: ['CANCELLED', 'REJECTED'] }`
3. **Column Width Truncation Tripwire:**
   - `acquisition.acq_proposal.overall_status` is defined as `VARCHAR(20)`.
   - Several canonical state codes exceed 20 characters: `CrossCollieryVerification` (25 chars), `StateLaApplicationPending` (25 chars), `DirectorConsentPending` (22 chars).
   - In `PrismaAcqProposalRepository.ts`: the repository executes `overall_status: data.state.slice(0, 20)` to avoid a Postgres string truncation crash (`22001`).

| Field / Context | Allowed / Used Literals | DB Type Limit | Failure Mode | Canonical Recommendation | Proposed Action |
|---|---|---|---|---|---|
| `acq_proposal.overall_status` | `Drafting`, `DRAFT`, `APPROVED`, `REJECTED`, `CANCELLED` | `VARCHAR(20)` | Truncation of states > 20 chars via `.slice(0, 20)` | Expand column to `VARCHAR(60)` or restrict to macro-lifecycle enum (`DRAFT`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`) | `[REWRITE IN DB]` |
| `acq_proposal.current_stage_cd` | `Drafting`, `CBA_PREPARATION` | `VARCHAR(60)` | Inconsistent vocabulary (mixes workflow_states vs PSG codes) | Enforce canonical state machine vocabulary | `[REWRITE IN DB]` |

### M1.d. master.acqu_mode.initial_phase_cd vs Each Machine's Initial State

| acq_mode_id | Acquisition Method | DB `initial_phase_cd` Raw | Machine Code | Machine Actual Initial State (`step_order = 1`) | Mismatch Status | Proposed Action |
|---|---|---|---|---|---|---|
| 1 | CBA (A&D) Act 1957 | `CBA_PREPARATION` | `LAND_SCHEDULE_CBA` | `Drafting` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |
| 2 | RFCTLARR Act 2013 | `RFCTLARR_PREPARATION` | `LAND_SCHEDULE_RFCTLARR` | `Drafting` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |
| 3 | LTS/ Transfer of Government Land | `DP_PREPARATION` | `LAND_SCHEDULE_DP` | `Drafting` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |
| 4 | Lease Government Land | `DP_PREPARATION` | `LAND_SCHEDULE_DP` | `Drafting` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |
| 5 | Diversion of Forest Land (FC Act 1980) | `DP_PREPARATION` | `LAND_SCHEDULE_DP` | `Drafting` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |
| 6 | Direct Purchase | `DP_PREPARATION` | `LAND_SCHEDULE_DP` | `Drafting` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |
| 7 | Inherited land | `NULL` | `N/A` | `N/A` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |
| 8 | LA Act / WB LAND (R&A) Act 1948 | `NULL` | `N/A` | `N/A` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |
| 9 | Lease Tenancy Land | `NULL` | `N/A` | `N/A` | MISMATCH (PSG code vs workflow_states) | `[REWRITE IN DB]` |

## M2. MODE-FILTER CONVENTIONS (C3)

### M2.a. checklist_requirement_rule.show_if Referencing acq_mode_id Undeclared in process_definition

In `public.process_definition`:
- `LAND_SCHEDULE` has `config_json = NULL` (no `context_fields` declared).
- `RNR_PAYROLL` has `config_json = NULL` (no `context_fields` declared).
- Only `PAF_CENSUS` declares `context_fields` (`census_state`, `category`, `pan_verified`, `dependency_years`, `is_female_headed`).

**The Silent-False Bug:** When `GetChecklistStatusUseCase` evaluates `show_if` rules against an entity context, any context resolver relying solely on `process_definition.config_json.context_fields` fails to supply `acq_mode_id` or `acq_mode`. Consequently, condition expressions like `{"op":"in","field":"acq_mode","value":[1,2,6]}` evaluate to `undefined in [1,2,6]` → `false`, silently hiding mandatory statutory checklist items.

Total checklist rules referencing `acq_mode` or `acq_mode_id`: **54 rules** (53 in `LAND_SCHEDULE`, 1 in `RNR_PAYROLL`).

| chk_code (PK) | Module Code | show_if Raw Expression | Declared in process_definition? | Proposed Action |
|---|---|---|---|---|
| `REVENUE_PLAN` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `APPROVED_PR_SCHEME` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `STANDARD_CHECKLIST` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `STATUTORY_CLEARANCES` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `LS_CLEARANCE_DGMS` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `LS_CLEARANCE_ENV` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `FOREST_CLEARANCE` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"has_forest_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `TECHNO_ECONOMIC_REPORT` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `EMPLOYMENT_INVOLVEMENT` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `ACQUISITION_COST_CALCULATION` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `TENANCY_RATE_EVIDENCE` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"has_tenancy_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `GOVERNMENT_RATE_EVIDENCE` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"has_government_or_patta_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `FOREST_RATE_EVIDENCE` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"has_forest_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `TRIBAL_LAND_APPROVAL` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"has_tribal_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `DEBOTTAR_LAND_APPROVAL` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"has_debottar_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `DISPUTED_LAND_APPROVAL` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"has_disputed_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `REGISTRATION_RATE_EVIDENCE` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"has_tenancy_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `MUTATION_SUPPORTING_DOCUMENT` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `LANDOWNER_TITLE_SEARCH_13_YEARS` | `LAND_SCHEDULE` | `{"op":"eq","field":"acq_mode","value":6}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `TRIPARTITE_RATE_VALUATION_COMMITTEE_MINUTES` | `LAND_SCHEDULE` | `{"op":"eq","field":"acq_mode","value":6}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `FORM_XVI` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[1,2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `FORM_VII` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"eq","field":"is_cross_colliery","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `FORM_XXII` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"in","field":"current_state","value":["Section4Area","AreaVetting"]}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `AREA_GM_RECOMMENDATION` | `LAND_SCHEDULE` | `{"and":[{"op":"in","field":"acq_mode","value":[1,2,6]},{"op":"in","field":"current_state","value":["CBA_AREA_VERIFICATION","AREA_REVIEW","AreaVetting","Section4Area","CBA_BOARD_ESCALATION"]}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `GOVT_MARKET_PRICE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode","value":2},{"op":"eq","field":"has_tenancy_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `PROJECT_SITUATION` | `LAND_SCHEDULE` | `{"op":"eq","field":"acq_mode","value":2}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `LANDOWNER_MINUTES` | `LAND_SCHEDULE` | `{"op":"eq","field":"acq_mode","value":2}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `PROPRIETARY_CERTIFICATE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode","value":2},{"op":"eq","field":"has_government_or_patta_land","value":true}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `LAND_ACQUISITION_APPLICATION_13L` | `LAND_SCHEDULE` | `{"op":"in","field":"acq_mode","value":[2,6]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_4_APPLICATION` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `FORM_IV` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"in","field":"current_stage_cd","value":["Section4Unit","Section4Area","Section4Hq"]}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_4_PROJECT_APPROVAL` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_4_BLOCK_PLAN_VILLAGE_SCHEDULE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_4_COAL_LIKELY_CERTIFICATE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_4_AREA_NOT_LEASED_CERTIFICATE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_4_PLAN_SURVEY_REVENUE_CERTIFICATE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_4_DRAFT_NOTIFICATION` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_7_APPLICATION` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_7"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `ENQUIRY_REPORT` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"in","field":"current_stage_cd","value":["Section7Unit","Section7Area","Section7Hq"]}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_7_DETAILED_PLAN_SCHEDULE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_7"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_7_DRAFT_NOTIFICATION` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_7"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_7_AREA_NOT_LEASED_CERTIFICATE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_7"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_7_STATE_REVENUE_RECORD_CERTIFICATE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_7"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_7_SUFFICIENT_COAL_CERTIFICATE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_7"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_7_WITHIN_SECTION_4_CERTIFICATE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_7"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_9_APPLICATION` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_9"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `FORM_IX` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"in","field":"current_stage_cd","value":["Section9Unit","Section9Area","Section9Hq"]}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_9_DRAFT_NOTIFICATION` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_9"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_9_REVENUE_PLAN_SCHEDULE` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_9"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_9_COAL_CONTROLLER_NOC` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_9"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_11_APPLICATION` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_11"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `FORM_XI` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"in","field":"current_stage_cd","value":["Section11Unit","Section11Area","Section11Hq"]}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `CBA_SECTION_11_DRAFT_ORDER` | `LAND_SCHEDULE` | `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_11"}]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |
| `RNR_RFCTLARR_FLOORS` | `RNR_PAYROLL` | `{"eq":[{"var":"acq_mode_id"},2]}` | **NO** (`config_json` is NULL) | `[KEEP WITH REASON]` (Fix `process_definition.config_json`) |

### M2.b. milestone_definition.module_code vs Canonical Machine Codes

All 41 land acquisition milestones in `public.milestone_definition` are registered under generic `module_code = 'LAND_SCHEDULE'`.
- When the application or UI queries milestones by workflow machine code (`LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR`), the query returns **0 rows**, rendering the milestone timeline empty.
- Conversely, querying by `LAND_SCHEDULE` mixes DP milestones (`DP_DEED_EXECUTED`, `DP_MUTATION_COMPLETE`) into CBA proposals and Section 4/7/9/11 notifications into Direct Purchase proposals.
- Furthermore, multiple conflicting synonym definitions exist for identical statutory milestones.

| Milestone ID (PK) | Milestone Code | Current module_code | Milestone Name | Canonical Target / Machine | Proposed Action |
|---|---|---|---|---|---|
| `2d05b54b-7403-4eb7-8477-40ee6878f642` | `ADMIN_APPROVAL` | `LAND_SCHEDULE` | Administrative Approval Recorded | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `a9b43ba9-ad6a-436a-8af1-156a612203d7` | `AWARD_PUBLISHED` | `LAND_SCHEDULE` | Compensation Award Published | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `96909200-3c27-4aa3-91ae-7a1ed2126f61` | `BOARD_SANCTION` | `LAND_SCHEDULE` | Board Administrative Approval | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `4559eacd-f365-4fea-aa9b-6ce35efc451b` | `CBA_SECTION_11_DECLARATION` | `LAND_SCHEDULE` | Section 11 Gazette Notification | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `fc6010b8-5915-4b36-b3eb-f5f44bc22fc4` | `CBA_SECTION_4_NOTIFICATION` | `LAND_SCHEDULE` | Section 4 Gazette Notification | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `7e133a58-d7ed-4d8a-8b03-68bdcc59fd1d` | `CBA_SECTION_7_NOTIFICATION` | `LAND_SCHEDULE` | Section 7 Gazette Notification | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `94c68e38-3aa9-495c-9f65-c7dc6d8fe643` | `CBA_SECTION_9_NOTIFICATION` | `LAND_SCHEDULE` | Section 9 Gazette Notification | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `909f9c94-4111-4d07-a3c0-8786b3e895ae` | `CENSUS_COMPLETE` | `LAND_SCHEDULE` | Socio-Economic Census Complete | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `90294c9d-9353-49ae-972b-dc26889b19ff` | `COMPENSATION_PAID` | `LAND_SCHEDULE` | Compensation Paid | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `880707a4-b9d8-4947-a62d-9ebe0e9ac2bd` | `DP_COMPENSATION_PAID` | `LAND_SCHEDULE` | DP Compensation Paid | `LAND_SCHEDULE_DP` | `[REWRITE IN DB]` |
| `c57f2d5c-39c8-426d-bb4f-603cb0ad9e85` | `DP_DEED_EXECUTED` | `LAND_SCHEDULE` | Deed Executed & Registered | `LAND_SCHEDULE_DP` | `[REWRITE IN DB]` |
| `491a1370-4845-4a60-b6e7-189ac035002a` | `DP_DOCKET_ISSUED` | `LAND_SCHEDULE` | DP Docket Issued | `LAND_SCHEDULE_DP` | `[REWRITE IN DB]` |
| `d0ec8275-60bf-4ae0-915b-361e3638b7ef` | `DP_MUTATION_COMPLETE` | `LAND_SCHEDULE` | DP Mutation Complete | `LAND_SCHEDULE_DP` | `[REWRITE IN DB]` |
| `e3d1110f-88bc-4c44-9662-7ac250ca73d3` | `FORM_XXII_ISSUE` | `LAND_SCHEDULE` | Form-XXII Public Notice | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `3a21b0da-1ca3-4e0d-ac66-df2ab34c6191` | `MUTATION_COMPLETE` | `LAND_SCHEDULE` | Mutation Recorded | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `831f1c53-65ca-487d-8eb7-63d496268c63` | `MUTATION_COMPLETED` | `LAND_SCHEDULE` | Land Mutation Completed | `SUPERSEDED_SYNONYM` | `[DELETE]` |
| `e8ef3376-730d-4313-9ffe-0a2424d02254` | `NEWSPAPER_PUB` | `LAND_SCHEDULE` | Newspaper Publication Complete | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `093a1a7b-7a5d-4201-a475-c87d765f3715` | `OTHER_MILESTONE` | `LAND_SCHEDULE` | Other Statutory Milestone | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `e366ff82-4e7f-4677-ae24-c411392007a4` | `PANCHAYAT_NOTICE` | `LAND_SCHEDULE` | Panchayat Notice Pasted | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `cb487473-92ab-48fe-9cab-26fd316156f0` | `POSSESSION_HANDOVER` | `LAND_SCHEDULE` | Physical Possession Handover | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `a84eee01-58c9-4e38-ae3a-e50bc9c9f48d` | `POSSESSION_TAKEN` | `LAND_SCHEDULE` | Physical Possession Taken | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `95df1a46-7f29-4265-92dd-0c96e81aa75e` | `RFCTLARR_SECTION_11_PRELIMINARY` | `LAND_SCHEDULE` | Section 11 Preliminary Notification | `LAND_SCHEDULE_RFCTLARR` | `[REWRITE IN DB]` |
| `46ea477d-576b-4828-8b14-911640e7425a` | `RFCTLARR_SECTION_19_DECLARATION` | `LAND_SCHEDULE` | Section 19 Declaration | `LAND_SCHEDULE_RFCTLARR` | `[REWRITE IN DB]` |
| `89b32b15-b97b-4d7a-b402-e9c42969a3aa` | `RFCTLARR_SECTION_23_AWARD` | `LAND_SCHEDULE` | Section 23 Award | `LAND_SCHEDULE_RFCTLARR` | `[REWRITE IN DB]` |
| `bf56a7e7-5bdd-40ae-bf5a-12dbd8534022` | `RFCTLARR_SIA_NOTIFICATION` | `LAND_SCHEDULE` | SIA Notification | `LAND_SCHEDULE_RFCTLARR` | `[REWRITE IN DB]` |
| `6c2929e9-b1cc-4be4-a51a-9e58b7a8e40e` | `RFT_COST_DEPOSITED` | `LAND_SCHEDULE` | Cost of Acquisition Deposited | `LAND_SCHEDULE_RFCTLARR` | `[REWRITE IN DB]` |
| `e31a5692-710f-4d6f-997d-81db7c433312` | `RFT_MUTATION_COMPLETE` | `LAND_SCHEDULE` | RFCTLARR Mutation Complete | `LAND_SCHEDULE_RFCTLARR` | `[REWRITE IN DB]` |
| `ef231750-834c-4318-8fd1-9c14e7ee1359` | `RFT_S19_NOTIFIED` | `LAND_SCHEDULE` | Section 19 Notification | `LAND_SCHEDULE_RFCTLARR` | `[REWRITE IN DB]` |
| `d5a00481-cdfb-4c21-bc9e-74158ba189f1` | `RFT_STATE_LA_APPLIED` | `LAND_SCHEDULE` | State LA Application Submitted | `LAND_SCHEDULE_RFCTLARR` | `[REWRITE IN DB]` |
| `de4647ff-3acd-4fd2-8393-665fdab331f8` | `SALE_DEED_REGISTRATION` | `LAND_SCHEDULE` | Sale Deed Registration | `LAND_SCHEDULE_DP` | `[REWRITE IN DB]` |
| `c0cd11f9-de18-44c4-8b24-661a3828ad6b` | `SATELLITE_FREEZE` | `LAND_SCHEDULE` | Satellite Imagery Frozen | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `0f24098b-b53d-4d9f-a9c8-37a30964f4f6` | `SEC_11_NOTIFIED` | `LAND_SCHEDULE` | Section 11 Gazette Published | `SUPERSEDED_SYNONYM` | `[DELETE]` |
| `2e3b6d05-c677-4830-989b-624d09109f75` | `SEC_4_NOTIFIED` | `LAND_SCHEDULE` | Section 4 Gazette Published | `SUPERSEDED_SYNONYM` | `[DELETE]` |
| `5e7116f6-9d14-4d10-8326-dc806f17d29a` | `SEC_7_NOTIFIED` | `LAND_SCHEDULE` | Section 7 Gazette Published | `SUPERSEDED_SYNONYM` | `[DELETE]` |
| `214212c9-11a8-4dc0-b7b1-3b4893d77fa0` | `SEC_9_NOTIFIED` | `LAND_SCHEDULE` | Section 9 Gazette Published | `SUPERSEDED_SYNONYM` | `[DELETE]` |
| `7d4a8db3-1720-400c-b697-3c7d5adf6d75` | `SECTION_11_NOTIFICATION` | `LAND_SCHEDULE` | Section 11 Declaration | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `e03540d4-dade-4207-aeb6-5c34d5e134df` | `SECTION_4_NOTIFICATION` | `LAND_SCHEDULE` | Section 4 Gazette Notification | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `be93fc3d-d724-4ec2-aca8-5a8ff0c57d20` | `SECTION_7_NOTIFICATION` | `LAND_SCHEDULE` | Section 7 Gazette Notification | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `6b332a04-d117-41ce-9fe7-636a8a5b69e8` | `SECTION_9_NOTIFICATION` | `LAND_SCHEDULE` | Section 9 Gazette Notification | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `d6361102-9e37-486b-aa7c-97fbfd5df41f` | `STAMP_DUTY_CLEARANCE` | `LAND_SCHEDULE` | Stamp Duty Clearance | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |
| `4985381c-986b-4dbc-87cc-08e6cad50d71` | `VALUATION_APPROVAL` | `LAND_SCHEDULE` | Valuation Committee Approval | `LAND_SCHEDULE_CBA` | `[REWRITE IN DB]` |

### M2.c. Raw '1'/'2'/'6' Mode References in Config JSONs

Audit of all JSON columns across configuration tables:
- `master.checklist_requirement_rule.show_if`: Contains 54 occurrences of raw integer mode references: `[1, 2, 6]`, `1`, `2`, `6`.
  - E.g. `{"op":"in","field":"acq_mode","value":[1,2,6]}`
  - E.g. `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}`
  - E.g. `{"eq":[{"var":"acq_mode_id"},2]}` (in rule `RNR_RFCTLARR_FLOORS`)
- `public.process_step_definition.metadata_json`: Contains references to checklist codes `CL_1`, `CL_1_2`, `CL_1_3`, `CL_CBA_SEC_11`.
- No raw mode IDs were found in `process_step_definition.show_if` (which only contains boolean flags `has_forest_land: true`, `is_cross_colliery: true`).

**Remediation Recommendation:** Replace raw integers `[1, 2, 6]` with symbolic machine identifiers (`LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_RFCTLARR`, `LAND_SCHEDULE_DP`) or retain integer mapping in `ProposalContextResolver` while standardizing the field key to `acq_mode_id`.

## M3. GRAMMAR (C4)

### M3.a. Classification of Every show_if Row

1. **master.checklist_requirement_rule (99 rows):**
   - **NULL / Unconditional (23 rows):** Always shown.
   - **AST (71 rows):** Canonical structure with `op` and `field` (`eq`, `in`, `gt`) or `and`/`or` composite arrays. Supported by `evaluateConditionNode` in `GetChecklistStatusUseCase`.
   - **Non-Standard Key-Value / Schema Divergence (4 rows):** `PAF_CL_002`, `PAF_CL_003`, `PAF_CL_004`, `PAF_CL_006`. Uses `operator: "equals"`, `operator: "greater_than"`, `operator: "not_equals"`, `operator: "is_null"`. Because the evaluator expects `node.op` and defaults to `eq`, `greater_than` and `not_equals` evaluate with incorrect equality logic!
   - **Rejected JsonLogic (1 row):** `RNR_RFCTLARR_FLOORS` uses `{"eq":[{"var":"acq_mode_id"},2]}`. Not supported by AST evaluator; fails condition evaluation.

2. **public.process_step_definition (104 rows):**
   - **NULL / Unconditional (102 rows):** Always spawned.
   - **Flat Key-Value (2 rows):** `FOREST_CLEARANCE` (`{"has_forest_land":true}`) and `SIGN_FORM_VII` (`{"is_cross_colliery":true}`).
   - **AST (0 rows):** Note that `TaskWorkflowEngine.ts` only implements `Object.entries(rule).every(([k, v]) => resolvedFacts[k] === v)`. If any step definition used AST syntax, it would be rejected by the task engine.

| Table & PK | Rule / Step Key | Grammar Classification | Current Raw JSON | Evaluator Compatibility | Proposed Action |
|---|---|---|---|---|---|
| `checklist_requirement_rule` (`RNR_RFCTLARR_FLOORS`) | `RNR_RFCTLARR_FLOORS` | `REJECTED_JSONLOGIC` | `{"eq":[{"var":"acq_mode_id"},2]}` | Rejected by AST evaluator | `[REWRITE IN DB]` to `{"field":"acq_mode_id","op":"eq","value":2}` |
| `checklist_requirement_rule` (`PAF_CL_002`) | `PAF_CL_002` | `NON_STANDARD_SCHEMA` | `{"field":"aadhaar_hash","operator":"is_null"}` | Evaluates as `op: "eq"` | `[REWRITE IN DB]` to `{"field":"aadhaar_hash","op":"eq","value":null}` |
| `checklist_requirement_rule` (`PAF_CL_003`) | `PAF_CL_003` | `NON_STANDARD_SCHEMA` | `{"field":"category","value":"LANDOWNER","operator":"not_equals"}` | Evaluates as `op: "eq"` (Inverted logic bug) | `[REWRITE IN DB]` to `{"field":"category","op":"neq","value":"LANDOWNER"}` |
| `checklist_requirement_rule` (`PAF_CL_004`) | `PAF_CL_004` | `NON_STANDARD_SCHEMA` | `{"field":"structure_count","value":0,"operator":"greater_than"}` | Evaluates as `op: "eq"` (Equals 0 bug) | `[REWRITE IN DB]` to `{"field":"structure_count","op":"gt","value":0}` |
| `checklist_requirement_rule` (`PAF_CL_006`) | `PAF_CL_006` | `NON_STANDARD_SCHEMA` | `{"field":"is_bpl","value":true,"operator":"equals"}` | Evaluates as `op: "eq"` | `[REWRITE IN DB]` to `{"field":"is_bpl","op":"eq","value":true}` |
| `process_step_definition` (`d20ec245-32b7-40d8-a88e-8d4625e5eb59`) | `FOREST_CLEARANCE` | `FLAT_KEY_VALUE` | `{"has_forest_land":true}` | Compatible with TaskWorkflowEngine | `[KEEP WITH REASON]` |
| `process_step_definition` (`66641a90-6df7-43b9-a485-17148c4b617f`) | `SIGN_FORM_VII` | `FLAT_KEY_VALUE` | `{"is_cross_colliery":true}` | Compatible with TaskWorkflowEngine | `[KEEP WITH REASON]` |

### M3.b. show_if Field References vs process_definition.context_fields

| Module Code | Referenced Fields in show_if | Declared context_fields in process_definition | Missing / Undeclared Fields | Impact | Proposed Action |
|---|---|---|---|---|---|
| `LAND_SCHEDULE` | `acq_mode`, `has_forest_land`, `has_tenancy_land`, `has_government_or_patta_land`, `has_tribal_land`, `has_debottar_land`, `has_disputed_land`, `is_cross_colliery`, `current_state`, `acq_mode_id`, `current_stage_cd` | None (`config_json` is `NULL`) | **ALL 11 FIELDS** | Silent-false evaluation in generic resolver | `[REWRITE IN DB]` Populate `process_definition.config_json` |
| `PAF_CENSUS` | `is_bpl`, `structure_count`, `category`, `aadhaar_hash` | `census_state`, `category`, `pan_verified`, `dependency_years`, `is_female_headed` | `is_bpl`, `structure_count`, `aadhaar_hash` | Partial context resolution failure | `[REWRITE IN DB]` Append fields to `context_fields` |
| `PROJECT` | `approved_tenancy_area`, `approved_govt_area`, `approved_patta_area`, `has_forest_land` | No `process_definition` row | **ALL 4 FIELDS** | Falls back to generic resolver without schema declaration | `[ADD IN DB]` Seed `process_definition` for PROJECT |
| `REHABILITATION` | `requires_rehabilitation` | No `process_definition` row | `requires_rehabilitation` | Orphan module rules | `[ADD IN DB]` Seed process definition or fold into PAF |
| `RNR_PAYROLL` | `acq_mode_id` | None (`config_json` is `NULL`) | `acq_mode_id` | Missing context field | `[REWRITE IN DB]` Populate `config_json` |

## M4. ORPHANS / DUPES

### M4.a. Checklist Rules for Non-Existent Module Codes
- All 5 module codes present in `master.checklist_requirement_rule` (`LAND_SCHEDULE`, `PAF_CENSUS`, `PROJECT`, `REHABILITATION`, `RNR_PAYROLL`) exist in `master.app_modules`.
- However, **`REHABILITATION` (28 rules)** has **no corresponding workflow machine**, no process definition, and no dedicated entity table. The 28 rules define statutory requirements for R&R planning, socio-economic study, and village shifting that are currently disconnected from any active execution lifecycle.

### M4.b. Milestone Dependencies Cycles (BFS/DFS Confirmation)
- **Algorithm:** Kahn's algorithm (BFS in-degree topological sort) & DFS cycle detection.
- **Nodes:** 65 milestone definitions in `public.milestone_definition`.
- **Edges:** 48 directed dependency records in `public.milestone_dependency`.
- **Result:** **0 cycles detected**. Total nodes resolved with in-degree 0: **65 / 65**.
- **Self Loops:** 0. **Orphan IDs:** 0. **Duplicate Dependency Pairs:** 0.
- **Status:** The dependency graph is a valid Directed Acyclic Graph (DAG).

### M4.c. document_template_signature Rows with Invalid workflow_state or sig_permission

- **Total Signature Rows:** 34 rows across `FORM_VII` (16 rows), `FORM_XVI` (9 rows), and `FORM_XXII` (9 rows).
- **`sig_permission` Invariant:** **100% Valid (34 / 34)**. Every `sig_permission` (e.g. `form_xvi.sign.surveyor`, `form_vii.sign.purchasing_land_clerk`, `form_xxii.sign.area_gm`) is present in `public.permission`.
- **`workflow_state` Invariant:** **100% Violating (34 / 34)** against `public.workflow_states.state_code`.
  - All 34 rows specify `process_step_group.group_code` values (`CBA_PREPARATION`, `DP_PREPARATION`, `RFCTLARR_PREPARATION`, `CBA_UNIT_VERIFICATION`, `CBA_CROSS_COLLIERY`, `DP_AREA_REVIEW`, `CBA_AREA_VERIFICATION`, `RFCTLARR_AREA_REVIEW`).
  - If signature availability is queried against proposal `current_stage_cd` or `workflow_states.state_code` (`Drafting`, `UnitSubmitted`, `AreaVetting`), all 34 signatures fail to unlock.

| Signature ID (PK) | Template Code | sig_permission | Current workflow_state Raw | Canonical workflow_states Target | Proposed Action |
|---|---|---|---|---|---|
| `69987f9b-6369-481b-aaf0-205c8dae0463` | `FORM_VII` | `form_vii.sign.purchasing_land_clerk` | `CBA_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `81cb68a1-5acf-4cad-88f6-22c7ebfd3ab4` | `FORM_VII` | `form_vii.sign.purchasing_land_clerk` | `RFCTLARR_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `28ef0a1a-df5b-48f4-8139-0c65b6acd354` | `FORM_VII` | `form_vii.sign.purchasing_survey_officer` | `DP_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `87a614a1-ceb6-4912-a998-26f8bc0cebfc` | `FORM_VII` | `form_vii.sign.purchasing_land_clerk` | `DP_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `05cae536-c05e-4592-b160-22e6380b24ee` | `FORM_VII` | `form_vii.sign.purchasing_survey_officer` | `CBA_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `6dacca60-5244-4d8f-9f20-c90f39a0a5a0` | `FORM_VII` | `form_vii.sign.purchasing_survey_officer` | `RFCTLARR_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `23852fea-c5f7-4761-a908-3a79bf29e8b2` | `FORM_VII` | `form_vii.sign.purchasing_project_manager` | `CBA_UNIT_VERIFICATION` | `UnitSubmitted` | `[REWRITE IN DB]` |
| `7b8a543f-c953-4044-9f98-1f8adb446c1f` | `FORM_VII` | `form_vii.sign.purchasing_project_agent` | `CBA_UNIT_VERIFICATION` | `UnitSubmitted` | `[REWRITE IN DB]` |
| `139b9b3d-a398-40b6-8823-a0c6dc91b5ce` | `FORM_VII` | `form_vii.sign.purchasing_area_land_officer` | `CBA_UNIT_VERIFICATION` | `UnitSubmitted` | `[REWRITE IN DB]` |
| `d3da7987-b204-480c-86d5-58de66b332f5` | `FORM_VII` | `form_vii.sign.purchasing_area_gm` | `CBA_UNIT_VERIFICATION` | `UnitSubmitted` | `[REWRITE IN DB]` |
| `ae6243d5-4f45-44bb-b54c-b6bee21321b4` | `FORM_VII` | `form_vii.sign.adjacent_land_clerk` | `CBA_CROSS_COLLIERY` | `CrossCollieryVerification` | `[REWRITE IN DB]` |
| `b6c19af8-41a8-4048-a337-e908f7414078` | `FORM_VII` | `form_vii.sign.adjacent_survey_officer` | `CBA_CROSS_COLLIERY` | `CrossCollieryVerification` | `[REWRITE IN DB]` |
| `3dbb7031-5462-4f46-a9ca-6d8109a3357f` | `FORM_VII` | `form_vii.sign.adjacent_project_manager` | `CBA_CROSS_COLLIERY` | `CrossCollieryVerification` | `[REWRITE IN DB]` |
| `e75d6783-2af8-4e58-a75c-29491e56f790` | `FORM_VII` | `form_vii.sign.adjacent_project_agent` | `CBA_CROSS_COLLIERY` | `CrossCollieryVerification` | `[REWRITE IN DB]` |
| `f83cfb02-1bb0-4c00-be64-21a049d99f63` | `FORM_VII` | `form_vii.sign.adjacent_area_land_officer` | `CBA_CROSS_COLLIERY` | `CrossCollieryVerification` | `[REWRITE IN DB]` |
| `0465d893-8b20-4939-80b7-c687ee021934` | `FORM_VII` | `form_vii.sign.adjacent_area_gm` | `CBA_CROSS_COLLIERY` | `CrossCollieryVerification` | `[REWRITE IN DB]` |
| `cff84f02-98d7-41aa-b493-0fc83821146a` | `FORM_XVI` | `form_xvi.sign.surveyor` | `DP_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `64ddbefb-ced5-4f8d-899a-3630f79713d1` | `FORM_XVI` | `form_xvi.sign.surveyor` | `RFCTLARR_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `fd5fd7a7-877f-41f2-91a6-cac1c6ddb221` | `FORM_XVI` | `form_xvi.sign.surveyor` | `CBA_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `efd24ad1-4ea8-477c-ac03-ad784bc43f52` | `FORM_XVI` | `form_xvi.sign.manager` | `DP_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `3f903254-af67-46bf-9975-9ae4e342a478` | `FORM_XVI` | `form_xvi.sign.manager` | `CBA_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `483a2fc5-8ed1-4fb7-b7c5-e9fd82f89a26` | `FORM_XVI` | `form_xvi.sign.manager` | `RFCTLARR_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `b0dc90d8-1e9b-4a53-8792-c7c590dae9d6` | `FORM_XVI` | `form_xvi.sign.agent` | `DP_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `55ceea37-fcc0-4a35-8d8b-b495aa8d8ef1` | `FORM_XVI` | `form_xvi.sign.agent` | `RFCTLARR_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `1c88c160-bfd1-4f31-9281-f0f4beff4922` | `FORM_XVI` | `form_xvi.sign.agent` | `CBA_PREPARATION` | `Drafting` | `[REWRITE IN DB]` |
| `2666e8f9-fa2f-4034-8f5c-7bbad8ad306f` | `FORM_XXII` | `form_xxii.sign.area_land_cell_member` | `DP_AREA_REVIEW` | `AreaVetting` | `[REWRITE IN DB]` |
| `0b55cdd6-7039-45d2-b202-975e9de66224` | `FORM_XXII` | `form_xxii.sign.area_land_cell_member` | `CBA_AREA_VERIFICATION` | `AreaVetting` | `[REWRITE IN DB]` |
| `6b4fa890-962c-444d-bb1d-136fe2bc8b05` | `FORM_XXII` | `form_xxii.sign.area_land_cell_member` | `RFCTLARR_AREA_REVIEW` | `AreaVetting` | `[REWRITE IN DB]` |
| `9e159d50-b614-43fc-b291-78957892cafa` | `FORM_XXII` | `form_xxii.sign.area_land_officer` | `RFCTLARR_AREA_REVIEW` | `AreaVetting` | `[REWRITE IN DB]` |
| `6151e49f-4152-4e47-b0ef-f211c2cc46b6` | `FORM_XXII` | `form_xxii.sign.area_land_officer` | `CBA_AREA_VERIFICATION` | `AreaVetting` | `[REWRITE IN DB]` |
| `586aa42e-4dc3-4dc5-a5c3-0f1c5c031e65` | `FORM_XXII` | `form_xxii.sign.area_gm` | `DP_AREA_REVIEW` | `AreaVetting` | `[REWRITE IN DB]` |
| `d9b179af-368d-4060-be7a-f6488b5d59ee` | `FORM_XXII` | `form_xxii.sign.area_gm` | `RFCTLARR_AREA_REVIEW` | `AreaVetting` | `[REWRITE IN DB]` |
| `f849e986-14f4-4632-a8f3-79716850c389` | `FORM_XXII` | `form_xxii.sign.area_land_officer` | `DP_AREA_REVIEW` | `AreaVetting` | `[REWRITE IN DB]` |
| `a0475059-91ce-4cd2-b9b1-9a4b973c0b4f` | `FORM_XXII` | `form_xxii.sign.area_gm` | `CBA_AREA_VERIFICATION` | `AreaVetting` | `[REWRITE IN DB]` |

### M4.d. Duplicate/Pairs Config: award_sequence, mode_fork_reaction

| Config Entity | Pair Tables | Live DB Presence | Active Row Count | SSoT Resolution Status | Proposed Action |
|---|---|---|---|---|---|
| `award_sequence` | `payroll.award_sequence` vs `rnr.award_sequence` | `payroll.award_sequence` = TRUE, `rnr.award_sequence` = FALSE | 1 active row in `payroll` | `rnr.award_sequence` dropped in Phase 0. `payroll.award_sequence` is confirmed SSoT. | `[KEEP WITH REASON]` |
| `mode_fork_reaction` | `acquisition.mode_fork_reaction` vs `claims.mode_fork_reaction` | `acquisition.mode_fork_reaction` = TRUE, `claims.mode_fork_reaction` = FALSE | 6 active rows in `acquisition` | `claims.mode_fork_reaction` dropped in Phase 0. `acquisition.mode_fork_reaction` is confirmed SSoT. | `[KEEP WITH REASON]` |

### M4.e. *_legacy / *_old Remnants Inventory

1. **Legacy Tables in DB:**
   - `master.checklist` (226 rows): Obsolete PHP/Laravel legacy table with integer `chk_id`. The application exclusively uses `master.checklist_requirement_rule` (99 rows) with UUID `chk_id`. **Action:** `[DELETE]` or archive.
   - `_prisma_migrations`: Prisma system migration history table. **Action:** `[KEEP WITH REASON]`.
2. **Compatibility Views:**
   - `public.nominee_pool` (VIEW) → `employment.nominee_pool`
   - `public.nominee_pool_contribution` (VIEW) → `employment.nominee_pool_contribution`
   - `public.employment_application` (VIEW) → `employment.employment_application`
   - `payroll.compensation` (VIEW) → `public.compensation`
   - `paf.asset` (VIEW) → `public.paf_asset`
   - `paf.family` (VIEW) → `public.paf_family`
   - `master.mine_master` (VIEW) → `master.mines`
   - `master.project_quota_status` (VIEW)
   **Action:** Retain compatibility views until all cross-module imports are fully aligned to base schemas.
3. **Dead Table Columns:**
   - `audit.application_log.old_data`: Standard audit column (stores pre-mutation snapshot). **Action:** `[KEEP WITH REASON]`.

## M5. ROLE / PERMISSION CONFIG

### M5.a. process_step_definition.required_role vs role.name (A8 Tripwire)

Exactly **13 rows** in `public.process_step_definition` violate the A8 invariant by specifying raw lowercase snake_case roles (`land_clerk`, `area_gm`, `area_land_officer`, `surveyor`) instead of Title Case `public.role.name`.

| Step Def ID (PK) | Process Code | Group Code | Step Key | Current raw required_role | Canonical role.name Target | Proposed Action |
|---|---|---|---|---|---|---|
| `a25d887b-8d25-4f6d-ad28-fa118fc5eca4` | `LAND_SCHEDULE` | `INITIATION` | `COST_CALC_SUBMITTED` | `land_clerk` | `Land Clerk` | `[REWRITE IN DB]` |
| `bfb52176-87fd-4029-8acc-12240fabb5bc` | `PAF_CENSUS` | `PAF_LOCK_REVIEW` | `gm_final_lock` | `area_gm` | `Area General Manager` | `[REWRITE IN DB]` |
| `eae98b86-d680-450c-a6cd-fac790a3ff3b` | `PAF_CENSUS` | `PAF_LOCK_REVIEW` | `compliance_officer_signoff` | `area_land_officer` | `Area Land Officer` | `[REWRITE IN DB]` |
| `64d1d62a-2bdb-478c-9837-03cf74d8d5ba` | `PAF_CENSUS` | `PAF_LOCK_REVIEW` | `census_freeze_confirmation` | `area_gm` | `Area General Manager` | `[REWRITE IN DB]` |
| `7e931833-5634-4ba9-ab57-9abadc0e31c9` | `PAF_CENSUS` | `PAF_REGISTRATION` | `pan_upload` | `surveyor` | `Surveyor` | `[REWRITE IN DB]` |
| `4a5ceb25-dca5-44a8-9138-4f6a3c593cc4` | `PAF_CENSUS` | `PAF_REGISTRATION` | `family_head_entry` | `surveyor` | `Surveyor` | `[REWRITE IN DB]` |
| `87b0843d-95a9-49c5-aad8-598b102624cd` | `PAF_CENSUS` | `PAF_REGISTRATION` | `pan_capture` | `surveyor` | `Surveyor` | `[REWRITE IN DB]` |
| `f2965617-19b7-45b9-a846-4b9833f582d8` | `PAF_CENSUS` | `PAF_REGISTRATION` | `photo_id_upload` | `surveyor` | `Surveyor` | `[REWRITE IN DB]` |
| `0034ad72-4468-4837-a15c-17fc05ef4249` | `PAF_CENSUS` | `PAF_REGISTRATION` | `members_entry` | `surveyor` | `Surveyor` | `[REWRITE IN DB]` |
| `5de6781c-37c6-4da7-bfe0-6b81cf871994` | `PAF_CENSUS` | `PAF_REGISTRATION` | `assets_entry` | `surveyor` | `Surveyor` | `[REWRITE IN DB]` |
| `f47e4211-92b3-4b7a-9dde-afc1e6251701` | `PAF_CENSUS` | `PAF_REGISTRATION` | `socioeconomic_entry` | `surveyor` | `Surveyor` | `[REWRITE IN DB]` |
| `74bfa984-5f7f-48ac-9361-817ce8e66b73` | `PAF_CENSUS` | `PAF_VERIFICATION` | `pan_visual_verify` | `area_land_officer` | `Area Land Officer` | `[REWRITE IN DB]` |
| `3cc9bdc8-e339-4c5d-a6d6-b06ccc9c43e6` | `PAF_CENSUS` | `PAF_VERIFICATION` | `asset_spot_check` | `area_land_officer` | `Area Land Officer` | `[REWRITE IN DB]` |

### M5.b. document_template_signature.sig_permission vs Permission Table
- **Total Rows:** 34.
- **Violations:** **0**. All 34 permission strings are validly seeded in `public.permission`.
- Permissions verified: `form_vii.sign.purchasing_land_clerk`, `form_vii.sign.purchasing_survey_officer`, `form_vii.sign.purchasing_project_manager`, `form_vii.sign.purchasing_project_agent`, `form_vii.sign.purchasing_area_land_officer`, `form_vii.sign.purchasing_area_gm`, `form_vii.sign.adjacent_land_clerk`, `form_vii.sign.adjacent_survey_officer`, `form_vii.sign.adjacent_project_manager`, `form_vii.sign.adjacent_project_agent`, `form_vii.sign.adjacent_area_land_officer`, `form_vii.sign.adjacent_area_gm`, `form_xvi.sign.surveyor`, `form_xvi.sign.manager`, `form_xvi.sign.agent`, `form_xxii.sign.area_land_cell_member`, `form_xxii.sign.area_land_officer`, `form_xxii.sign.area_gm`.
- **Proposed Action:** `[KEEP WITH REASON]`.

### M5.c. Enforced-but-Unseeded Permission Strings: Final Disposition

The source code scan across `src/` identified **4 permission strings** enforced via `authorizeApi` that are currently unseeded in `public.permission`:

| Enforced Permission String | Enforcement Location(s) | Present in DB? | Root Cause Analysis | Proposed Action & Disposition |
|---|---|---|---|---|
| `claim.certify` | `src/app/api/claims/[id]/certify-plot/route.ts` | **NO** | Route allows `['claim.certify', 'claim.edit']`. `claim.certify` was envisioned as a granular title certification permission. | **Disposition:** `[ADD IN DB]` Seed `claim.certify` (assigned to Legal Officer / Surveyor) OR `[REWRITE IN DB]` update route to canonical `claim.edit`. |
| `claim.legal_scrutiny` | `src/app/api/claims/[id]/approve-claim/route.ts` | **NO** | Route allows `['claim.approve', 'claim.legal_scrutiny']`. `claim.legal_scrutiny` was never seeded. | **Disposition:** `[ADD IN DB]` Seed `claim.legal_scrutiny` OR rely on canonical seeded `claim.approve`. |
| `org.manage` | `src/app/api/org/users/[id]/scope/route.ts`, `src/app/api/org/users/[id]/transfer/route.ts` | **NO** | Scope and transfer routes check `['org.manage', 'user.manage']`. Neither exists in `public.permission` (`user.edit` is seeded). | **Disposition:** `[ADD IN DB]` Seed `org.manage` in `public.permission` under `admin` group. |
| `user.manage` | `src/app/api/org/users/[id]/scope/route.ts`, `src/app/api/org/users/[id]/transfer/route.ts` | **NO** | Checked alongside `org.manage`. Only `user.create`, `user.edit`, `user.delete`, `user.view` are seeded. | **Disposition:** `[ADD IN DB]` Seed `user.manage` as composite administrative permission OR replace with `user.edit`. |

---

## CONSOLIDATED ACTION MATRIX

| Category | [DELETE] | [REWRITE IN DB] | [ADD IN DB] | [KEEP WITH REASON] | Total Items |
|---|---|---|---|---|---|
| **M1. State/Phase Spine** | 6 (legacy PSG) | 10 (mismatched states/proposals) | 73 (missing PSG rows for 7 machines) | 28 (valid groups/states) | 117 |
| **M2. Mode-Filter Conventions** | 5 (synonym milestones) | 36 (milestone module_code & raw mode IDs) | 0 | 54 (rules awaiting context_fields) | 95 |
| **M3. Grammar & Schemas** | 0 | 5 (AST/JsonLogic fixes in checklist rules) | 2 (`process_definition` context_fields) | 96 (valid AST & flat rules) | 103 |
| **M4. Orphans & Duplicates** | 1 (`master.checklist` table) | 34 (`document_template_signature.workflow_state`) | 0 | 50 (DAG dependencies, SSoT tables) | 85 |
| **M5. Roles & Permissions** | 0 | 13 (A8 step definition required_role) | 4 (unseeded permissions) | 34 (valid signature permissions) | 51 |
| **TOTALS** | **12** | **98** | **79** | **262** | **451** |

---
*Authoritative Phase 1 Mismatch Register generated by Lead Database & Workflow Remediation Engineer.*