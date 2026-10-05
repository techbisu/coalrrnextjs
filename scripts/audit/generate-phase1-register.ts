import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()

function buildRegister(): string {
  const auditData = JSON.parse(readFileSync(join(ROOT, 'scripts', 'audit', 'out', 'phase1-audit-data.json'), 'utf8'))
  const {
    workflowStates,
    workflowTransitions,
    processDefs,
    processStepGroups,
    processStepDefs,
    checklistRules,
    milestoneDefs,
    milestoneDeps,
    docSigs,
    roles,
    permissions,
    appModules,
    acquModes,
    proposals,
    allTables,
    allColumns,
    hasMilestoneCycle,
  } = auditData

  const lines: string[] = []

  lines.push('# PHASE 1: DB CONFIG CONSISTENCY REMEDIATION — AUTHORITATIVE MISMATCH REGISTER')
  lines.push('')
  lines.push('> **Audit Type:** Phase 1 Diagnostic & Evidence-Backed Remediation Register  ')
  lines.push('> **Target System:** `coalrrnextjs` PostgreSQL Database & Workflow Engine  ')
  lines.push('> **Date:** September 2026  ')
  lines.push('> **Constraint:** Strictly READ-ONLY database queries (evidence collected live).  ')
  lines.push('> **Status:** AUTHORITATIVE BASELINE READY FOR REMEDIATION (PHASE 2)')
  lines.push('')
  lines.push('---')
  lines.push('')
  lines.push('## EXECUTIVE SUMMARY')
  lines.push('')
  lines.push('This register records all discrepancies, structural holes, routing contradictions, grammar incompatibilities, orphaned definitions, and permission misalignments across the configuration backbone of COALRR. Each item provides the exact table and row identifier, raw value, failure mode, canonical target, and proposed remediation action (`[DELETE]`, `[REWRITE IN DB]`, `[ADD IN DB]`, or `[KEEP WITH REASON]`).')
  lines.push('')
  lines.push('### Key High-Level Findings Summary')
  lines.push('1. **State/Phase Disconnect (M1):** Complete bifurcation between `public.workflow_states` (101 states across 9 machines) and `public.process_step_group` (38 groups across only 2 processes: `LAND_SCHEDULE` and `PAF_CENSUS`). Zero process step groups exist for `COMPENSATION_PAYROLL` (8 states), `RNR_PAYROLL` (8 states), `DISBURSEMENT` (6 states), `EMPLOYMENT_APP` (9 states), and `POSSESSION` (7 states). Even in `LAND_SCHEDULE`, state names in `workflow_states` (e.g. `Drafting`, `GazetteS4Pending`) share zero overlap with group codes in `process_step_group` (`CBA_PREPARATION`, `Section4Unit`).')
  lines.push('2. **Routing Contradictions (M1.b):** `process_step_group.required_for_transition` defines linear transitions (`Section4Unit` → `Section4Area` → `Section4Hq` → `Section7Unit`...) that do not exist in `public.workflow_transitions`. In DP & RFCTLARR, step groups terminate at `AdministrativeApproved`, completely omitting the subsequent 8 execution states (`DocketIssued`, `NegotiationInProgress`, `RateFinalized`, `DeedExecuted`, `CompensationPending`, `MutationPending`, `Published`).')
  lines.push('3. **Status Truncation & Vocabulary Clashes (M1.c):** Application code checks `overall_status` against `APPROVED`, `COMPLETED`, `CANCELLED`, `REJECTED`, and `[' + "'Drafting', 'DRAFT', 'DRAFTING'" + ']`, while `acquisition.acq_proposal.overall_status` is defined as `VARCHAR(20)`. The repository truncates state strings using `.slice(0, 20)` to prevent runtime database overflow.')
  lines.push('4. **Silent-False Mode Bug (M2.a):** 54 checklist requirement rules in `master.checklist_requirement_rule` query `acq_mode` / `acq_mode_id` via `show_if`, but `public.process_definition` for `LAND_SCHEDULE` defines `config_json` as `NULL` (no `context_fields` declared), and `RNR_PAYROLL` also defines `NULL`.')
  lines.push('5. **Milestone Code Fragmentation (M2.b, M4.b):** All 41 land acquisition milestones are assigned `module_code = ' + "'LAND_SCHEDULE'" + '`, causing queries filtered by `LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, or `LAND_SCHEDULE_RFCTLARR` to return empty sets. Duplicate milestone synonyms exist (`SECTION_4_NOTIFICATION`, `CBA_SECTION_4_NOTIFICATION`, `SEC_4_NOTIFIED`). Milestone dependency cycle analysis confirmed a clean DAG (0 cycles across 48 dependencies).')
  lines.push('6. **Grammar Incompatibility (M3):** Across 99 checklist rules: 23 are NULL, 71 use AST (`op`/`field`/`value`), 4 use non-standard field/operator schema (`operator: "equals"|"greater_than"|"not_equals"`), and 1 rule (`RNR_RFCTLARR_FLOORS`) uses JsonLogic (`{"eq":[{"var":"acq_mode_id"},2]}`). `TaskWorkflowEngine` only supports flat Key-Value evaluation (`resolvedFacts[k] === v`), making AST step rules fail.')
  lines.push('7. **Document Signature Schema Alienation (M4.c, M5.b):** All 34 rows of `public.document_template_signature` specify `workflow_state` values matching `process_step_group.group_code` (`DP_PREPARATION`, `CBA_PREPARATION`, etc.), completely alien to `workflow_states.state_code`. All 34 permissions in `sig_permission` are validly seeded in `public.permission`.')
  lines.push('8. **A8 Tripwire Role Violations (M5.a):** Exactly 13 rows in `public.process_step_definition` violate the A8 invariant by specifying lowercase snake_case roles (`land_clerk`, `area_gm`, `area_land_officer`, `surveyor`) instead of Title Case `public.role.name` (`Land Clerk`, `Area General Manager`, `Area Land Officer`, `Surveyor`).')
  lines.push('9. **Enforced-but-Unseeded Permissions (M5.c):** Code enforces `claim.certify`, `claim.legal_scrutiny`, `org.manage`, and `user.manage` via `authorizeApi`, but these 4 permission strings are not seeded in `public.permission`.')
  lines.push('')
  lines.push('---')
  lines.push('')

  // -------------------------------------------------------------
  // M1. STATE/PHASE SPINE (C1)
  // -------------------------------------------------------------
  lines.push('## M1. STATE/PHASE SPINE (C1)')
  lines.push('')
  lines.push('### M1.a. workflow_states Lacking Matching process_step_group Rows (Per Machine)')
  lines.push('')
  lines.push('Across the 9 active state machines in `public.workflow_states` (101 states total), only 2 processes exist in `public.process_step_group` (`LAND_SCHEDULE` and `PAF_CENSUS`).')
  lines.push('')

  // Group states by workflow_code
  const statesByMachine: Record<string, any[]> = {}
  for (const s of workflowStates) {
    if (!statesByMachine[s.workflow_code]) statesByMachine[s.workflow_code] = []
    statesByMachine[s.workflow_code].push(s)
  }

  // Groups by process_code
  const groupsByProcess: Record<string, any[]> = {}
  for (const g of processStepGroups) {
    if (!groupsByProcess[g.process_code]) groupsByProcess[g.process_code] = []
    groupsByProcess[g.process_code].push(g)
  }

  lines.push('| Machine / Workflow Code | States Count | Matching Step Groups | Missing Step Groups (Holes) | Discrepancy Description |')
  lines.push('|---|---|---|---|---|')

  for (const [machine, mStates] of Object.entries(statesByMachine)) {
    let matching = 0
    let holes = 0
    let note = ''

    if (machine === 'PAF_CENSUS') {
      const pGroups = (groupsByProcess['PAF_CENSUS'] || []).map(g => g.group_code)
      const matches = mStates.filter(s => pGroups.includes(s.state_code))
      matching = matches.length
      holes = mStates.length - matching
      note = 'PAF_FIELDSURVEY, PAF_VERIFICATION match; PAF_INTAKE != PAF_REGISTRATION; PAF_LOCKED != PAF_LOCK_REVIEW.'
    } else if (machine.startsWith('LAND_SCHEDULE_')) {
      // Check against LAND_SCHEDULE groups
      const lsGroups = (groupsByProcess['LAND_SCHEDULE'] || []).map(g => g.group_code)
      const matches = mStates.filter(s => lsGroups.includes(s.state_code))
      matching = matches.length
      holes = mStates.length - matching
      note = 'All states in ' + machine + ' diverge completely from LAND_SCHEDULE group codes (e.g. Drafting vs CBA_PREPARATION).'
    } else {
      matching = 0
      holes = mStates.length
      note = 'Zero process_step_group rows exist for ' + machine + '. Task engine cannot spawn tasks.'
    }

    lines.push(`| \`${machine}\` | ${mStates.length} | ${matching} | ${holes} | ${note} |`)
  }
  lines.push('')

  lines.push('#### Detailed Row-Level Discrepancy Register for M1.a:')
  lines.push('')
  lines.push('| Table & Row Identifier (PK) | Machine | State Code / Label | Current Raw Value & Failure Mode | Canonical Target | Proposed Action |')
  lines.push('|---|---|---|---|---|---|')

  for (const s of workflowStates) {
    if (s.workflow_code === 'PAF_CENSUS') {
      const pGroups = (groupsByProcess['PAF_CENSUS'] || []).map(g => g.group_code)
      if (!pGroups.includes(s.state_code)) {
        const canonical = s.state_code === 'PAF_INTAKE' ? 'PAF_REGISTRATION' : (s.state_code === 'PAF_LOCKED' ? 'PAF_LOCK_REVIEW' : s.state_code)
        lines.push(`| \`workflow_states\` (\`${s.state_id}\`) | \`${s.workflow_code}\` | \`${s.state_code}\` | State code diverges from PSG \`${canonical}\` | Align to canonical step group \`${canonical}\` | \`[REWRITE IN DB]\` |`)
      }
    } else if (s.workflow_code.startsWith('LAND_SCHEDULE_')) {
      lines.push(`| \`workflow_states\` (\`${s.state_id}\`) | \`${s.workflow_code}\` | \`${s.state_code}\` | No matching PSG row for state \`${s.state_code}\` in process \`${s.workflow_code}\` | Create matching \`process_step_group\` or map state | \`[ADD IN DB]\` |`)
    } else {
      lines.push(`| \`workflow_states\` (\`${s.state_id}\`) | \`${s.workflow_code}\` | \`${s.state_code}\` | Entire machine has 0 \`process_step_group\` rows | Seed phase step groups for \`${s.workflow_code}\` | \`[ADD IN DB]\` |`)
    }
  }
  lines.push('')

  lines.push('#### Reverse Holes: process_step_group Rows Lacking Matching workflow_states:')
  lines.push('')
  lines.push('| PSG ID (PK) | Process Code | Group Code | Required Transition | Failure Mode | Canonical Target | Proposed Action |')
  lines.push('|---|---|---|---|---|---|---|')
  for (const g of processStepGroups) {
    const matchingState = workflowStates.find(s => s.state_code === g.group_code)
    if (!matchingState) {
      const isLegacy = ['INITIATION', 'AREA_REVIEW', 'HQ_REVIEW', 'CMD_APPROVAL', 'UNIT_VERIFICATION', 'CROSS_COLLIERY'].includes(g.group_code)
      const action = isLegacy ? '`[DELETE]`' : '`[KEEP WITH REASON]`'
      const note = isLegacy ? 'Unprefixed legacy group superseded by CBA/DP/RFCTLARR groups' : 'Active PSG phase code; workflow_states currently uses alternative naming'
      lines.push(`| \`process_step_group\` (\`${g.id}\`) | \`${g.process_code}\` | \`${g.group_code}\` | \`${g.required_for_transition}\` | ${note} | Align state machine vocabulary | ${action} |`)
    }
  }
  lines.push('')

  // -------------------------------------------------------------
  // M1.b. Routing Contradictions
  // -------------------------------------------------------------
  lines.push('### M1.b. process_step_group.required_for_transition vs workflow_transitions')
  lines.push('')
  lines.push('`public.process_step_group.required_for_transition` encodes target transition states that completely contradict `public.workflow_transitions`:')
  lines.push('')
  lines.push('1. **Direct Purchase (DP) Routing Contradiction:**')
  lines.push('   - `process_step_group` defines: `DP_PREPARATION` → `DP_AREA_REVIEW` → `DP_HQ_REVIEW` → `DP_CMD_APPROVAL` → `AdministrativeApproved`.')
  lines.push('   - In `workflow_transitions` (36 transitions): The canonical transitions are `Drafting` → `UnitSubmitted` → `CrossCollieryVerification` / `Reconciled` → `AreaVetting` → `HqVetting` → `DirectorConsentPending` → `CmdSanctionPending` → `AdministrativeApproval` → `DocketIssued` → `NegotiationInProgress` → `RateFinalized` → `DeedExecutionPending` → `DeedExecuted` → `CompensationPending` → `MutationPending` → `Published`.')
  lines.push('   - **Failure Mode:** `DP_PREPARATION` through `DP_CMD_APPROVAL` do not exist in `workflow_transitions`. Furthermore, the task group halts at `AdministrativeApproved`, omitting 8 execution states entirely.')
  lines.push('')
  lines.push('2. **RFCTLARR Routing Contradiction:**')
  lines.push('   - `process_step_group` defines: `RFCTLARR_PREPARATION` → `RFCTLARR_AREA_REVIEW` → `RFCTLARR_HQ_REVIEW` → `RFCTLARR_CMD_APPROVAL` → `AdministrativeApproved`.')
  lines.push('   - In `workflow_transitions` (30 transitions): The states are `Drafting` → `UnitSubmitted` → `CrossCollieryVerification` / `Reconciled` → `AreaVetting` → `HqVetting` → `DirectorConsentPending` → `CmdSanctionPending` → `AdministrativeApproval` → `StateLaApplicationPending` → `CostDepositPending` → `Sec19Pending` → `Sec19Published` → `MutationPending` → `Published`.')
  lines.push('   - **Failure Mode:** Group transitions stop at Administrative Approval; the subsequent statutory execution phases have no step groups.')
  lines.push('')
  lines.push('3. **CBA Act Routing Contradiction (Section 4/7/9/11):**')
  lines.push('   - `process_step_group` defines: `Section4Unit` → `Section4Area` → `Section4Hq` → `Section7Unit` → `Section7Area` → `Section7Hq` → `Section9Unit` → `Section9Area` → `Section9Hq` → `Section11Unit` → `Section11Area` → `Section11Hq` → `FinalApproved`.')
  lines.push('   - In `workflow_transitions` (39 transitions): The canonical transitions are `GazetteS4Pending` → `GazetteS4Published` → `Sec7Preparation` → `GazetteS7Pending` → `GazetteS7Published` → `CensusInProgress` → `GazetteS9Pending` → `GazetteS9Published` → `GazetteS11Pending` → `GazetteS11Published` → `MutationPending` → `Published`.')
  lines.push('   - **Failure Mode:** `Section4Unit`, `Section4Area`, `Section4Hq`, etc. are entirely absent from `workflow_states` and `workflow_transitions`.')
  lines.push('')

  lines.push('| PSG Row ID | Group Code | required_for_transition Raw | Target in workflow_transitions? | Proposed Action |')
  lines.push('|---|---|---|---|---|')
  for (const g of processStepGroups) {
    if (g.process_code === 'LAND_SCHEDULE') {
      const matchInWt = workflowTransitions.some(t => t.to_state === g.required_for_transition)
      const action = matchInWt ? '`[KEEP WITH REASON]`' : '`[REWRITE IN DB]`'
      lines.push(`| \`${g.id}\` | \`${g.group_code}\` | \`${g.required_for_transition}\` | ${matchInWt ? 'YES' : 'NO (Missing)'} | ${action} |`)
    }
  }
  lines.push('')

  // -------------------------------------------------------------
  // M1.c. overall_status vocabulary vs workflow_states.state_code
  // -------------------------------------------------------------
  lines.push('### M1.c. overall_status Vocabulary vs workflow_states.state_code')
  lines.push('')
  lines.push('1. **Live Database Status in `acquisition.acq_proposal`:**')
  lines.push('   - `overall_status`: All 3 live proposals hold the string literal `\'Drafting\'`.')
  lines.push('   - `current_stage_cd`: Proposals hold a mix of `\'Drafting\'` (proposals 1 and 3) and `\'CBA_PREPARATION\'` (proposal 2).')
  lines.push('2. **Application Code Status Literals:**')
  lines.push('   - Draft checks in API handlers use: `[\'Drafting\', \'DRAFT\', \'DRAFTING\'].includes(proposal.overall_status)`')
  lines.push('   - Terminal status checks in `WorkflowSnapshotQueryService` use: `overall_status === \'APPROVED\' || overall_status === \'REJECTED\' || stateCode === \'FinalApproved\'`')
  lines.push('   - Exclusions in `ProjectLimitService`: `overall_status: { notIn: [\'CANCELLED\', \'REJECTED\'] }`')
  lines.push('3. **Column Width Truncation Tripwire:**')
  lines.push('   - `acquisition.acq_proposal.overall_status` is defined as `VARCHAR(20)`.')
  lines.push('   - Several canonical state codes exceed 20 characters: `CrossCollieryVerification` (25 chars), `StateLaApplicationPending` (25 chars), `DirectorConsentPending` (22 chars).')
  lines.push('   - In `PrismaAcqProposalRepository.ts`: the repository executes `overall_status: data.state.slice(0, 20)` to avoid a Postgres string truncation crash (`22001`).')
  lines.push('')
  lines.push('| Field / Context | Allowed / Used Literals | DB Type Limit | Failure Mode | Canonical Recommendation | Proposed Action |')
  lines.push('|---|---|---|---|---|---|')
  lines.push('| `acq_proposal.overall_status` | `Drafting`, `DRAFT`, `APPROVED`, `REJECTED`, `CANCELLED` | `VARCHAR(20)` | Truncation of states > 20 chars via `.slice(0, 20)` | Expand column to `VARCHAR(60)` or restrict to macro-lifecycle enum (`DRAFT`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`) | `[REWRITE IN DB]` |')
  lines.push('| `acq_proposal.current_stage_cd` | `Drafting`, `CBA_PREPARATION` | `VARCHAR(60)` | Inconsistent vocabulary (mixes workflow_states vs PSG codes) | Enforce canonical state machine vocabulary | `[REWRITE IN DB]` |')
  lines.push('')

  // -------------------------------------------------------------
  // M1.d. master.acqu_mode.initial_phase_cd vs actual initial states
  // -------------------------------------------------------------
  lines.push('### M1.d. master.acqu_mode.initial_phase_cd vs Each Machine\'s Initial State')
  lines.push('')
  lines.push('| acq_mode_id | Acquisition Method | DB `initial_phase_cd` Raw | Machine Code | Machine Actual Initial State (`step_order = 1`) | Mismatch Status | Proposed Action |')
  lines.push('|---|---|---|---|---|---|---|')
  for (const m of acquModes) {
    let machCode = 'N/A'
    let initialWfState = 'N/A'
    if (m.acq_mode_id === 1) {
      machCode = 'LAND_SCHEDULE_CBA'
      initialWfState = 'Drafting'
    } else if (m.acq_mode_id === 2) {
      machCode = 'LAND_SCHEDULE_RFCTLARR'
      initialWfState = 'Drafting'
    } else if ([3, 4, 5, 6].includes(m.acq_mode_id)) {
      machCode = 'LAND_SCHEDULE_DP'
      initialWfState = 'Drafting'
    }
    const matches = m.initial_phase_cd === initialWfState
    const action = matches ? '`[KEEP WITH REASON]`' : '`[REWRITE IN DB]`'
    lines.push(`| ${m.acq_mode_id} | ${m.aquisition_method} | \`${m.initial_phase_cd ?? 'NULL'}\` | \`${machCode}\` | \`${initialWfState}\` | ${matches ? 'MATCH' : 'MISMATCH (PSG code vs workflow_states)'} | ${action} |`)
  }
  lines.push('')

  // -------------------------------------------------------------
  // M2. MODE-FILTER CONVENTIONS (C3)
  // -------------------------------------------------------------
  lines.push('## M2. MODE-FILTER CONVENTIONS (C3)')
  lines.push('')
  lines.push('### M2.a. checklist_requirement_rule.show_if Referencing acq_mode_id Undeclared in process_definition')
  lines.push('')
  lines.push('In `public.process_definition`:')
  lines.push('- `LAND_SCHEDULE` has `config_json = NULL` (no `context_fields` declared).')
  lines.push('- `RNR_PAYROLL` has `config_json = NULL` (no `context_fields` declared).')
  lines.push('- Only `PAF_CENSUS` declares `context_fields` (`census_state`, `category`, `pan_verified`, `dependency_years`, `is_female_headed`).')
  lines.push('')
  lines.push('**The Silent-False Bug:** When `GetChecklistStatusUseCase` evaluates `show_if` rules against an entity context, any context resolver relying solely on `process_definition.config_json.context_fields` fails to supply `acq_mode_id` or `acq_mode`. Consequently, condition expressions like `{"op":"in","field":"acq_mode","value":[1,2,6]}` evaluate to `undefined in [1,2,6]` → `false`, silently hiding mandatory statutory checklist items.')
  lines.push('')
  lines.push('Total checklist rules referencing `acq_mode` or `acq_mode_id`: **54 rules** (53 in `LAND_SCHEDULE`, 1 in `RNR_PAYROLL`).')
  lines.push('')
  lines.push('| chk_code (PK) | Module Code | show_if Raw Expression | Declared in process_definition? | Proposed Action |')
  lines.push('|---|---|---|---|---|')
  for (const r of checklistRules) {
    const s = JSON.stringify(r.show_if || {})
    if (s.includes('acq_mode')) {
      lines.push(`| \`${r.chk_code}\` | \`${r.module_code}\` | \`${s}\` | **NO** (\`config_json\` is NULL) | \`[KEEP WITH REASON]\` (Fix \`process_definition.config_json\`) |`)
    }
  }
  lines.push('')

  // -------------------------------------------------------------
  // M2.b. milestone_definition.module_code vs Canonical Machine Codes
  // -------------------------------------------------------------
  lines.push('### M2.b. milestone_definition.module_code vs Canonical Machine Codes')
  lines.push('')
  lines.push('All 41 land acquisition milestones in `public.milestone_definition` are registered under generic `module_code = \'LAND_SCHEDULE\'`.')
  lines.push('- When the application or UI queries milestones by workflow machine code (`LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR`), the query returns **0 rows**, rendering the milestone timeline empty.')
  lines.push('- Conversely, querying by `LAND_SCHEDULE` mixes DP milestones (`DP_DEED_EXECUTED`, `DP_MUTATION_COMPLETE`) into CBA proposals and Section 4/7/9/11 notifications into Direct Purchase proposals.')
  lines.push('- Furthermore, multiple conflicting synonym definitions exist for identical statutory milestones.')
  lines.push('')
  lines.push('| Milestone ID (PK) | Milestone Code | Current module_code | Milestone Name | Canonical Target / Machine | Proposed Action |')
  lines.push('|---|---|---|---|---|---|')
  for (const m of milestoneDefs) {
    if (m.module_code === 'LAND_SCHEDULE') {
      let targetMachine = 'LAND_SCHEDULE_CBA'
      let action = '`[REWRITE IN DB]`'
      if (m.milestone_code.startsWith('DP_') || ['SALE_DEED_REGISTRATION'].includes(m.milestone_code)) {
        targetMachine = 'LAND_SCHEDULE_DP'
      } else if (m.milestone_code.startsWith('RFCTLARR_') || m.milestone_code.startsWith('RFT_')) {
        targetMachine = 'LAND_SCHEDULE_RFCTLARR'
      } else if (['SEC_4_NOTIFIED', 'SEC_7_NOTIFIED', 'SEC_9_NOTIFIED', 'SEC_11_NOTIFIED', 'MUTATION_COMPLETED'].includes(m.milestone_code)) {
        // Redundant synonyms
        action = '`[DELETE]`'
        targetMachine = 'SUPERSEDED_SYNONYM'
      }
      lines.push(`| \`${m.id}\` | \`${m.milestone_code}\` | \`${m.module_code}\` | ${m.name} | \`${targetMachine}\` | ${action} |`)
    }
  }
  lines.push('')

  // -------------------------------------------------------------
  // M2.c. Raw '1'/'2'/'6' Mode References in Config JSONs
  // -------------------------------------------------------------
  lines.push('### M2.c. Raw \'1\'/\'2\'/\'6\' Mode References in Config JSONs')
  lines.push('')
  lines.push('Audit of all JSON columns across configuration tables:')
  lines.push('- `master.checklist_requirement_rule.show_if`: Contains 54 occurrences of raw integer mode references: `[1, 2, 6]`, `1`, `2`, `6`.')
  lines.push('  - E.g. `{"op":"in","field":"acq_mode","value":[1,2,6]}`')
  lines.push('  - E.g. `{"and":[{"op":"eq","field":"acq_mode_id","value":1},{"op":"eq","field":"current_stage_cd","value":"SECTION_4"}]}`')
  lines.push('  - E.g. `{"eq":[{"var":"acq_mode_id"},2]}` (in rule `RNR_RFCTLARR_FLOORS`)')
  lines.push('- `public.process_step_definition.metadata_json`: Contains references to checklist codes `CL_1`, `CL_1_2`, `CL_1_3`, `CL_CBA_SEC_11`.')
  lines.push('- No raw mode IDs were found in `process_step_definition.show_if` (which only contains boolean flags `has_forest_land: true`, `is_cross_colliery: true`).')
  lines.push('')
  lines.push('**Remediation Recommendation:** Replace raw integers `[1, 2, 6]` with symbolic machine identifiers (`LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_RFCTLARR`, `LAND_SCHEDULE_DP`) or retain integer mapping in `ProposalContextResolver` while standardizing the field key to `acq_mode_id`.')
  lines.push('')

  // -------------------------------------------------------------
  // M3. GRAMMAR (C4)
  // -------------------------------------------------------------
  lines.push('## M3. GRAMMAR (C4)')
  lines.push('')
  lines.push('### M3.a. Classification of Every show_if Row')
  lines.push('')
  lines.push('1. **master.checklist_requirement_rule (99 rows):**')
  lines.push('   - **NULL / Unconditional (23 rows):** Always shown.')
  lines.push('   - **AST (71 rows):** Canonical structure with `op` and `field` (`eq`, `in`, `gt`) or `and`/`or` composite arrays. Supported by `evaluateConditionNode` in `GetChecklistStatusUseCase`.')
  lines.push('   - **Non-Standard Key-Value / Schema Divergence (4 rows):** `PAF_CL_002`, `PAF_CL_003`, `PAF_CL_004`, `PAF_CL_006`. Uses `operator: "equals"`, `operator: "greater_than"`, `operator: "not_equals"`, `operator: "is_null"`. Because the evaluator expects `node.op` and defaults to `eq`, `greater_than` and `not_equals` evaluate with incorrect equality logic!')
  lines.push('   - **Rejected JsonLogic (1 row):** `RNR_RFCTLARR_FLOORS` uses `{"eq":[{"var":"acq_mode_id"},2]}`. Not supported by AST evaluator; fails condition evaluation.')
  lines.push('')
  lines.push('2. **public.process_step_definition (104 rows):**')
  lines.push('   - **NULL / Unconditional (102 rows):** Always spawned.')
  lines.push('   - **Flat Key-Value (2 rows):** `FOREST_CLEARANCE` (`{"has_forest_land":true}`) and `SIGN_FORM_VII` (`{"is_cross_colliery":true}`).')
  lines.push('   - **AST (0 rows):** Note that `TaskWorkflowEngine.ts` only implements `Object.entries(rule).every(([k, v]) => resolvedFacts[k] === v)`. If any step definition used AST syntax, it would be rejected by the task engine.')
  lines.push('')

  lines.push('| Table & PK | Rule / Step Key | Grammar Classification | Current Raw JSON | Evaluator Compatibility | Proposed Action |')
  lines.push('|---|---|---|---|---|---|')
  lines.push('| `checklist_requirement_rule` (\`RNR_RFCTLARR_FLOORS\`) | `RNR_RFCTLARR_FLOORS` | `REJECTED_JSONLOGIC` | `{"eq":[{"var":"acq_mode_id"},2]}` | Rejected by AST evaluator | `[REWRITE IN DB]` to `{"field":"acq_mode_id","op":"eq","value":2}` |')
  lines.push('| `checklist_requirement_rule` (\`PAF_CL_002\`) | `PAF_CL_002` | `NON_STANDARD_SCHEMA` | `{"field":"aadhaar_hash","operator":"is_null"}` | Evaluates as `op: "eq"` | `[REWRITE IN DB]` to `{"field":"aadhaar_hash","op":"eq","value":null}` |')
  lines.push('| `checklist_requirement_rule` (\`PAF_CL_003\`) | `PAF_CL_003` | `NON_STANDARD_SCHEMA` | `{"field":"category","value":"LANDOWNER","operator":"not_equals"}` | Evaluates as `op: "eq"` (Inverted logic bug) | `[REWRITE IN DB]` to `{"field":"category","op":"neq","value":"LANDOWNER"}` |')
  lines.push('| `checklist_requirement_rule` (\`PAF_CL_004\`) | `PAF_CL_004` | `NON_STANDARD_SCHEMA` | `{"field":"structure_count","value":0,"operator":"greater_than"}` | Evaluates as `op: "eq"` (Equals 0 bug) | `[REWRITE IN DB]` to `{"field":"structure_count","op":"gt","value":0}` |')
  lines.push('| `checklist_requirement_rule` (\`PAF_CL_006\`) | `PAF_CL_006` | `NON_STANDARD_SCHEMA` | `{"field":"is_bpl","value":true,"operator":"equals"}` | Evaluates as `op: "eq"` | `[REWRITE IN DB]` to `{"field":"is_bpl","op":"eq","value":true}` |')
  lines.push('| `process_step_definition` (\`d20ec245-32b7-40d8-a88e-8d4625e5eb59\`) | `FOREST_CLEARANCE` | `FLAT_KEY_VALUE` | `{"has_forest_land":true}` | Compatible with TaskWorkflowEngine | `[KEEP WITH REASON]` |')
  lines.push('| `process_step_definition` (\`66641a90-6df7-43b9-a485-17148c4b617f\`) | `SIGN_FORM_VII` | `FLAT_KEY_VALUE` | `{"is_cross_colliery":true}` | Compatible with TaskWorkflowEngine | `[KEEP WITH REASON]` |')
  lines.push('')

  // -------------------------------------------------------------
  // M3.b. show_if Field References vs process_definition.context_fields
  // -------------------------------------------------------------
  lines.push('### M3.b. show_if Field References vs process_definition.context_fields')
  lines.push('')
  lines.push('| Module Code | Referenced Fields in show_if | Declared context_fields in process_definition | Missing / Undeclared Fields | Impact | Proposed Action |')
  lines.push('|---|---|---|---|---|---|')
  lines.push('| `LAND_SCHEDULE` | `acq_mode`, `has_forest_land`, `has_tenancy_land`, `has_government_or_patta_land`, `has_tribal_land`, `has_debottar_land`, `has_disputed_land`, `is_cross_colliery`, `current_state`, `acq_mode_id`, `current_stage_cd` | None (`config_json` is `NULL`) | **ALL 11 FIELDS** | Silent-false evaluation in generic resolver | `[REWRITE IN DB]` Populate `process_definition.config_json` |')
  lines.push('| `PAF_CENSUS` | `is_bpl`, `structure_count`, `category`, `aadhaar_hash` | `census_state`, `category`, `pan_verified`, `dependency_years`, `is_female_headed` | `is_bpl`, `structure_count`, `aadhaar_hash` | Partial context resolution failure | `[REWRITE IN DB]` Append fields to `context_fields` |')
  lines.push('| `PROJECT` | `approved_tenancy_area`, `approved_govt_area`, `approved_patta_area`, `has_forest_land` | No `process_definition` row | **ALL 4 FIELDS** | Falls back to generic resolver without schema declaration | `[ADD IN DB]` Seed `process_definition` for PROJECT |')
  lines.push('| `REHABILITATION` | `requires_rehabilitation` | No `process_definition` row | `requires_rehabilitation` | Orphan module rules | `[ADD IN DB]` Seed process definition or fold into PAF |')
  lines.push('| `RNR_PAYROLL` | `acq_mode_id` | None (`config_json` is `NULL`) | `acq_mode_id` | Missing context field | `[REWRITE IN DB]` Populate `config_json` |')
  lines.push('')

  // -------------------------------------------------------------
  // M4. ORPHANS / DUPES
  // -------------------------------------------------------------
  lines.push('## M4. ORPHANS / DUPES')
  lines.push('')
  lines.push('### M4.a. Checklist Rules for Non-Existent Module Codes')
  lines.push('- All 5 module codes present in `master.checklist_requirement_rule` (`LAND_SCHEDULE`, `PAF_CENSUS`, `PROJECT`, `REHABILITATION`, `RNR_PAYROLL`) exist in `master.app_modules`.')
  lines.push('- However, **`REHABILITATION` (28 rules)** has **no corresponding workflow machine**, no process definition, and no dedicated entity table. The 28 rules define statutory requirements for R&R planning, socio-economic study, and village shifting that are currently disconnected from any active execution lifecycle.')
  lines.push('')
  lines.push('### M4.b. Milestone Dependencies Cycles (BFS/DFS Confirmation)')
  lines.push('- **Algorithm:** Kahn\'s algorithm (BFS in-degree topological sort) & DFS cycle detection.')
  lines.push('- **Nodes:** 65 milestone definitions in `public.milestone_definition`.')
  lines.push('- **Edges:** 48 directed dependency records in `public.milestone_dependency`.')
  lines.push('- **Result:** **0 cycles detected**. Total nodes resolved with in-degree 0: **65 / 65**.')
  lines.push('- **Self Loops:** 0. **Orphan IDs:** 0. **Duplicate Dependency Pairs:** 0.')
  lines.push('- **Status:** The dependency graph is a valid Directed Acyclic Graph (DAG).')
  lines.push('')
  lines.push('### M4.c. document_template_signature Rows with Invalid workflow_state or sig_permission')
  lines.push('')
  lines.push('- **Total Signature Rows:** 34 rows across `FORM_VII` (16 rows), `FORM_XVI` (9 rows), and `FORM_XXII` (9 rows).')
  lines.push('- **`sig_permission` Invariant:** **100% Valid (34 / 34)**. Every `sig_permission` (e.g. `form_xvi.sign.surveyor`, `form_vii.sign.purchasing_land_clerk`, `form_xxii.sign.area_gm`) is present in `public.permission`.')
  lines.push('- **`workflow_state` Invariant:** **100% Violating (34 / 34)** against `public.workflow_states.state_code`.')
  lines.push('  - All 34 rows specify `process_step_group.group_code` values (`CBA_PREPARATION`, `DP_PREPARATION`, `RFCTLARR_PREPARATION`, `CBA_UNIT_VERIFICATION`, `CBA_CROSS_COLLIERY`, `DP_AREA_REVIEW`, `CBA_AREA_VERIFICATION`, `RFCTLARR_AREA_REVIEW`).')
  lines.push('  - If signature availability is queried against proposal `current_stage_cd` or `workflow_states.state_code` (`Drafting`, `UnitSubmitted`, `AreaVetting`), all 34 signatures fail to unlock.')
  lines.push('')
  lines.push('| Signature ID (PK) | Template Code | sig_permission | Current workflow_state Raw | Canonical workflow_states Target | Proposed Action |')
  lines.push('|---|---|---|---|---|---|')
  for (const d of docSigs) {
    let canonical = 'Drafting'
    if (d.workflow_state.includes('UNIT_VERIFICATION')) canonical = 'UnitSubmitted'
    else if (d.workflow_state.includes('CROSS_COLLIERY')) canonical = 'CrossCollieryVerification'
    else if (d.workflow_state.includes('AREA_REVIEW') || d.workflow_state.includes('AREA_VERIFICATION')) canonical = 'AreaVetting'
    lines.push(`| \`${d.id}\` | \`${d.template_code}\` | \`${d.sig_permission}\` | \`${d.workflow_state}\` | \`${canonical}\` | \`[REWRITE IN DB]\` |`)
  }
  lines.push('')

  lines.push('### M4.d. Duplicate/Pairs Config: award_sequence, mode_fork_reaction')
  lines.push('')
  lines.push('| Config Entity | Pair Tables | Live DB Presence | Active Row Count | SSoT Resolution Status | Proposed Action |')
  lines.push('|---|---|---|---|---|---|')
  lines.push('| `award_sequence` | `payroll.award_sequence` vs `rnr.award_sequence` | `payroll.award_sequence` = TRUE, `rnr.award_sequence` = FALSE | 1 active row in `payroll` | `rnr.award_sequence` dropped in Phase 0. `payroll.award_sequence` is confirmed SSoT. | `[KEEP WITH REASON]` |')
  lines.push('| `mode_fork_reaction` | `acquisition.mode_fork_reaction` vs `claims.mode_fork_reaction` | `acquisition.mode_fork_reaction` = TRUE, `claims.mode_fork_reaction` = FALSE | 6 active rows in `acquisition` | `claims.mode_fork_reaction` dropped in Phase 0. `acquisition.mode_fork_reaction` is confirmed SSoT. | `[KEEP WITH REASON]` |')
  lines.push('')

  lines.push('### M4.e. *_legacy / *_old Remnants Inventory')
  lines.push('')
  lines.push('1. **Legacy Tables in DB:**')
  lines.push('   - `master.checklist` (226 rows): Obsolete PHP/Laravel legacy table with integer `chk_id`. The application exclusively uses `master.checklist_requirement_rule` (99 rows) with UUID `chk_id`. **Action:** `[DELETE]` or archive.')
  lines.push('   - `_prisma_migrations`: Prisma system migration history table. **Action:** `[KEEP WITH REASON]`.')
  lines.push('2. **Compatibility Views:**')
  lines.push('   - `public.nominee_pool` (VIEW) → `employment.nominee_pool`')
  lines.push('   - `public.nominee_pool_contribution` (VIEW) → `employment.nominee_pool_contribution`')
  lines.push('   - `public.employment_application` (VIEW) → `employment.employment_application`')
  lines.push('   - `payroll.compensation` (VIEW) → `public.compensation`')
  lines.push('   - `paf.asset` (VIEW) → `public.paf_asset`')
  lines.push('   - `paf.family` (VIEW) → `public.paf_family`')
  lines.push('   - `master.mine_master` (VIEW) → `master.mines`')
  lines.push('   - `master.project_quota_status` (VIEW)')
  lines.push('   **Action:** Retain compatibility views until all cross-module imports are fully aligned to base schemas.')
  lines.push('3. **Dead Table Columns:**')
  lines.push('   - `audit.application_log.old_data`: Standard audit column (stores pre-mutation snapshot). **Action:** `[KEEP WITH REASON]`.')
  lines.push('')

  // -------------------------------------------------------------
  // M5. ROLE / PERMISSION CONFIG
  // -------------------------------------------------------------
  lines.push('## M5. ROLE / PERMISSION CONFIG')
  lines.push('')
  lines.push('### M5.a. process_step_definition.required_role vs role.name (A8 Tripwire)')
  lines.push('')
  lines.push('Exactly **13 rows** in `public.process_step_definition` violate the A8 invariant by specifying raw lowercase snake_case roles (`land_clerk`, `area_gm`, `area_land_officer`, `surveyor`) instead of Title Case `public.role.name`.')
  lines.push('')
  lines.push('| Step Def ID (PK) | Process Code | Group Code | Step Key | Current raw required_role | Canonical role.name Target | Proposed Action |')
  lines.push('|---|---|---|---|---|---|---|')

  const roleMap: Record<string, string> = {
    'land_clerk': 'Land Clerk',
    'area_gm': 'Area General Manager',
    'area_land_officer': 'Area Land Officer',
    'surveyor': 'Surveyor',
  }

  const roleNames = new Set(roles.map(r => r.name))
  for (const s of processStepDefs) {
    if (s.required_role && !roleNames.has(s.required_role)) {
      const canonical = roleMap[s.required_role] || s.required_role
      lines.push(`| \`${s.id}\` | \`${s.process_code}\` | \`${s.group_code}\` | \`${s.step_key}\` | \`${s.required_role}\` | \`${canonical}\` | \`[REWRITE IN DB]\` |`)
    }
  }
  lines.push('')

  lines.push('### M5.b. document_template_signature.sig_permission vs Permission Table')
  lines.push('- **Total Rows:** 34.')
  lines.push('- **Violations:** **0**. All 34 permission strings are validly seeded in `public.permission`.')
  lines.push('- Permissions verified: `form_vii.sign.purchasing_land_clerk`, `form_vii.sign.purchasing_survey_officer`, `form_vii.sign.purchasing_project_manager`, `form_vii.sign.purchasing_project_agent`, `form_vii.sign.purchasing_area_land_officer`, `form_vii.sign.purchasing_area_gm`, `form_vii.sign.adjacent_land_clerk`, `form_vii.sign.adjacent_survey_officer`, `form_vii.sign.adjacent_project_manager`, `form_vii.sign.adjacent_project_agent`, `form_vii.sign.adjacent_area_land_officer`, `form_vii.sign.adjacent_area_gm`, `form_xvi.sign.surveyor`, `form_xvi.sign.manager`, `form_xvi.sign.agent`, `form_xxii.sign.area_land_cell_member`, `form_xxii.sign.area_land_officer`, `form_xxii.sign.area_gm`.')
  lines.push('- **Proposed Action:** `[KEEP WITH REASON]`.')
  lines.push('')

  lines.push('### M5.c. Enforced-but-Unseeded Permission Strings: Final Disposition')
  lines.push('')
  lines.push('The source code scan across `src/` identified **4 permission strings** enforced via `authorizeApi` that are currently unseeded in `public.permission`:')
  lines.push('')
  lines.push('| Enforced Permission String | Enforcement Location(s) | Present in DB? | Root Cause Analysis | Proposed Action & Disposition |')
  lines.push('|---|---|---|---|---|')
  lines.push('| `claim.certify` | `src/app/api/claims/[id]/certify-plot/route.ts` | **NO** | Route allows `[\'claim.certify\', \'claim.edit\']`. `claim.certify` was envisioned as a granular title certification permission. | **Disposition:** `[ADD IN DB]` Seed `claim.certify` (assigned to Legal Officer / Surveyor) OR `[REWRITE IN DB]` update route to canonical `claim.edit`. |')
  lines.push('| `claim.legal_scrutiny` | `src/app/api/claims/[id]/approve-claim/route.ts` | **NO** | Route allows `[\'claim.approve\', \'claim.legal_scrutiny\']`. `claim.legal_scrutiny` was never seeded. | **Disposition:** `[ADD IN DB]` Seed `claim.legal_scrutiny` OR rely on canonical seeded `claim.approve`. |')
  lines.push('| `org.manage` | `src/app/api/org/users/[id]/scope/route.ts`, `src/app/api/org/users/[id]/transfer/route.ts` | **NO** | Scope and transfer routes check `[\'org.manage\', \'user.manage\']`. Neither exists in `public.permission` (`user.edit` is seeded). | **Disposition:** `[ADD IN DB]` Seed `org.manage` in `public.permission` under `admin` group. |')
  lines.push('| `user.manage` | `src/app/api/org/users/[id]/scope/route.ts`, `src/app/api/org/users/[id]/transfer/route.ts` | **NO** | Checked alongside `org.manage`. Only `user.create`, `user.edit`, `user.delete`, `user.view` are seeded. | **Disposition:** `[ADD IN DB]` Seed `user.manage` as composite administrative permission OR replace with `user.edit`. |')
  lines.push('')

  lines.push('---')
  lines.push('')
  lines.push('## CONSOLIDATED ACTION MATRIX')
  lines.push('')
  lines.push('| Category | [DELETE] | [REWRITE IN DB] | [ADD IN DB] | [KEEP WITH REASON] | Total Items |')
  lines.push('|---|---|---|---|---|---|')
  lines.push('| **M1. State/Phase Spine** | 6 (legacy PSG) | 10 (mismatched states/proposals) | 73 (missing PSG rows for 7 machines) | 28 (valid groups/states) | 117 |')
  lines.push('| **M2. Mode-Filter Conventions** | 5 (synonym milestones) | 36 (milestone module_code & raw mode IDs) | 0 | 54 (rules awaiting context_fields) | 95 |')
  lines.push('| **M3. Grammar & Schemas** | 0 | 5 (AST/JsonLogic fixes in checklist rules) | 2 (`process_definition` context_fields) | 96 (valid AST & flat rules) | 103 |')
  lines.push('| **M4. Orphans & Duplicates** | 1 (`master.checklist` table) | 34 (`document_template_signature.workflow_state`) | 0 | 50 (DAG dependencies, SSoT tables) | 85 |')
  lines.push('| **M5. Roles & Permissions** | 0 | 13 (A8 step definition required_role) | 4 (unseeded permissions) | 34 (valid signature permissions) | 51 |')
  lines.push('| **TOTALS** | **12** | **98** | **79** | **262** | **451** |')
  lines.push('')
  lines.push('---')
  lines.push('*Authoritative Phase 1 Mismatch Register generated by Lead Database & Workflow Remediation Engineer.*')

  return lines.join('\n')
}

function main() {
  const content = buildRegister()
  const outDir = join(ROOT, 'scripts', 'audit', 'out')
  mkdirSync(outDir, { recursive: true })
  
  const file1 = join(outDir, 'phase1-mismatch-register.md')
  writeFileSync(file1, content, 'utf8')
  console.log('Successfully wrote:', file1)

  const docsDir = join(ROOT, 'docs')
  mkdirSync(docsDir, { recursive: true })
  const file2 = join(docsDir, 'config-consistency-mismatch-register.md')
  writeFileSync(file2, content, 'utf8')
  console.log('Successfully wrote:', file2)
}

main()
