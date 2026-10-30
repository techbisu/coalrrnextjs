

## R     E     B     U     I     L     D           P     L     A     N
## Workflow
## Spine Rebuild
COALRR Implementation Plan - Minimal Engine, Module-wise Integration, Clean Cutover
Scope: 9 workflow machines - 101 states - full module integration
Approach: Clean cutover (pre-production, development data only)
Effort: 35-45 dev-days - two developers - six weeks plus buffer
Version: Draft for review, v1.0
## Date: 30 October 2026
COALRR Engineering                                        October 2026

Table of Contents
- Executive Summary...............................................................................................................1
- Current State and Problem Analysis......................................................................................2
2.1 What exists today...........................................................................................................2
2.2 The remaining root cause: DEC-4..................................................................................2
2.3 Complexity inventory.....................................................................................................2
2.4 Why the timing is now...................................................................................................3
- Goals, Scope and Success Criteria.........................................................................................3
3.1 Goals...............................................................................................................................3
3.2 Scope..............................................................................................................................3
3.3 Success metrics...............................................................................................................4
- Target Architecture.................................................................................................................4
4.1 The model in one paragraph...........................................................................................4
4.2 The one-owner table, revised.........................................................................................4
4.3 Runtime walkthrough.....................................................................................................4
4.4 What is deliberately not a workflow..............................................................................5
- Reference Design...................................................................................................................5
5.1 Runtime schema (two tables).........................................................................................5
5.2 Flow file contract............................................................................................................9
5.3 Worked example: resettlement plot allotment (the hard case).....................................13
5.4 The engine....................................................................................................................17
5.5 Guard contract and service adapters.............................................................................23
5.6 Flow-file generator (Phase 3 tool)................................................................................25
5.7 API surface...................................................................................................................27
5.8 Derived surfaces: inbox and readiness.........................................................................27
- Implementation Roadmap and Phase Plan...........................................................................30

6.1 Cutover order and rationale..........................................................................................30
6.2 What is intentionally absent from this plan..................................................................31
- Module-wise Integration Plan..............................................................................................31
- Per-Machine Cutover Procedure..........................................................................................31
- Invariant Preservation and Testing Strategy........................................................................33
9.1 Invariant map................................................................................................................33
9.2 CI suite disposition.......................................................................................................33
9.3 Golden-walk regression scripts....................................................................................34
- Risk Analysis and Mitigation.............................................................................................34
- Schedule, Resources and Effort..........................................................................................34
- Expected Benefits and Exit Criteria...................................................................................35
12.1 Expected benefits.......................................................................................................35
12.2 Exit criteria (the rebuild is complete when all hold)..................................................35
12.3 Immediate follow-ons.................................................................................................36
Appendix A: Known Traps Register........................................................................................36
Appendix B: Generator Discovery Checklist and Command Reference.................................37
B.1 Discovery checklist (run before writing the generator)...............................................37
B.2 Command reference.....................................................................................................38
Note: This Table of Contents is generated via field codes. To ensure page number accuracy after editing, please right-
click the TOC and select Update Field.

COALRR Workflow Spine Rebuild - Implementation Plan
## 1
## 1. Executive Summary
This plan specifies how to replace the existing database-driven workflow platform of the
COALRR application with a minimal, code-defined workflow spine, and how to reintegrate
all nine module state machines on top of it. The application is currently in development; all
data and seed content are test data. This fact permits a clean one-time cutover instead of a
long-running parallel migration, which reduces the programme from roughly one quarter of
incremental strangler work to an estimated 35 to 45 development days (four to six calendar
weeks for two developers).
The replacement design consists of two runtime tables (a process state pointer and an
append-only routing ledger), one typed flow-definition file per module machine, a roughly
60-line engine function, a guard contract that lets the existing checklist, document and
milestone services plug in without modification, and a derived inbox and readiness
projection that replaces spawned task rows entirely. The nine existing machines, with 101
states across the three acquisition regimes, the payrolls, census, possession, employment and
disbursement modules, are not redesigned: their state topology is exported mechanically
from the current database seeds into typed flow files, then frozen as the single source of truth.
Every statutory invariant in force today survives the rebuild: justification of at least 20 non-
whitespace characters on every routing action (BR-29), single-writer state authority
(BR-31), fail-closed guarding with named failures, review-only consultation without state
advancement (BR-33), scope-based assignee resolution (BR-23), and immutable audit
lineage. Approximately one third of the current 55 CI guard tests are re-ported against the
new spine; the remainder guard anti-patterns that cannot exist in the new design and are
retired. The three golden-walk scenarios (CBA Act 1957, Direct Purchase, RFCTLARR
2013) become standing end-to-end regression scripts.
The plan proceeds in eight phases with hard exit gates: freeze and decision-log amendment,
engine core, guard library, flow-file generation, derived surfaces, nine per-machine cutovers,
legacy deletion, and final regression with load sanity. The recommended verdict is to
proceed: the current engine already passed a simplification pass (M72 to M75) that removed
its duplicate state spines, but it retained the root decision (DEC-4, database-driven state
machines)   that   forces   the   remaining   complexity:   AST   rule   evaluation,   multi-tier
configuration caching, task spawning machinery, and a TypeScript-to-database drift guard
that exists only to hold two representations of the same topology together.
- Current State and Problem Analysis

COALRR Workflow Spine Rebuild - Implementation Plan
## 2
2.1 What exists today
The current platform coordinates nine module state machines: LAND_SCHEDULE_CBA,
LAND_SCHEDULE_DP   and   LAND_SCHEDULE_RFCTLARR   (the   three   land-
acquisition     regimes),     COMPENSATION_PAYROLL,     RNR_PAYROLL,
EMPLOYMENT_APP, PAF_CENSUS, POSSESSION and DISBURSEMENT. Together
they carry 101 states. State machines are seeded into PostgreSQL (workflow_states,
workflow_transitions), steps and checklists into further configuration tables, and a
TypeScript mirror (workflow-states.config.ts, MODULE_CODES) is enforced against the
database   by   a   dedicated   CI   drift   test.   Runtime   coordination   runs   through
TaskWorkflowEngine (the sole writer of process_instance.current_phase after M72),
RoutingActionService   with   its   append-only   workflow_routing_action   ledger,
SectionRegistry derived evaluators, and an AST-based checklist evaluator driven by show_if
condition trees. Fifty-five CI guard tests in the simplification suite defend the architecture,
and all pass today.
This is a functioning, disciplined system. The M72-to-M75 simplification pass eliminated
the dual state spines (current_stage_cd), ad-hoc lock flags (plots_locked), static drafting-
phase sets and the legacy review-task table, and established the single-writer spine. The
present plan should be read as the logical completion of that effort rather than a contradiction
of it.
2.2 The remaining root cause: DEC-4
The architecture decision that survives from the earlier system is DEC-4: state machines live
in the database so that behavior can be changed without deployment. Every other surviving
complexity is a consequence of that choice. Because the machine topology lives in the
database, every transition resolves through configuration reads, which in turn require a three-
tier cache (process memory, Redis, database) to keep latency acceptable. Because checklist
rules are database rows, they are evaluated through an interpreted AST (ConditionEvaluator,
FactResolver, ConditionContextBuilder), a mechanism whose failure mode is a silent false
when a rule references a context field that the owning process definition forgot to declare.
Because the database and the TypeScript constants are two representations of one truth, a
drift-guard CI suite must police them forever, and the documentation already shows the
strain: two internal documents describe the same 101-state catalogue with different machine
groupings, and one document records two different transition counts for itself.
Statutory approval chains are among the slowest-changing configurations in an enterprise:
they change when the governing law changes, and when they do change, a code review and a
tested deployment are exactly what the change deserves. Paying permanent runtime

COALRR Workflow Spine Rebuild - Implementation Plan
## 3
complexity for a configurability that the domain exercises perhaps once every few years is a
poor trade, and it is the trade this plan reverses.
2.3 Complexity inventory
Table 1: Where the remaining complexity lives, and what causes it
DimensionCurrent costRoot cause
Configuration tablesworkflow_states, workflow_transitions,
process_definition, process_step_definition, step
groups, workflow_task, milestone_dependency
DEC-4: topology and rules
stored as data
Rule evaluationAST show_if trees, FactResolver,
ConditionContextBuilder; silent-false failure
class
Checklist rules as database
rows
Performance plumbingThree-tier ConfigCacheService (memory, Redis,
database)
Config read on every transition
Task machineryspawnPhaseTasks, assignment pinning,
RE_EXECUTE supersede and cancel protocol
Tasks as stored rows rather
than projections
Consistency policingworkflow-state-drift CI test binding TS constants
to seeds
Two representations of one
topology
Audit + status syncRouting ledger, SectionRegistry, milestone
dependency graph
Partially irreducible; partially
AST-coupled
2.4 Why the timing is now
Every week the application remains in development without real data is a week in which this
cutover stays cheap. The moment production claimant records, khatiyans or compensation
figures enter the database, the ledger becomes evidence that must be preserved, in-flight
statutory proposals appear (an acquisition file can sit between gazette stages for months), and
the migration reverts to the strangler pattern at roughly three times the cost. A hard rule
accompanies this plan: no real-world data may enter the system until the cutover is complete,
because development databases that begin accepting real-looking data silently convert
temporary schemas into permanent ones.
- Goals, Scope and Success Criteria
## 3.1 Goals
G1. Single-writer authority is preserved: exactly one code path (the engine) writes process
state and syncs parent status. G2. Task spawning is eliminated: inbox and readiness are live
projections of state, desk roles and guard results, and can never go stale, orphan or blank. G3.

COALRR Workflow Spine Rebuild - Implementation Plan
## 4
Adding the next machine (for example, resettlement plot allotment) requires one typed flow
file plus guards, and zero engine changes. G4. The full topology of every machine is
compile-time checked, versioned in git, and used to generate documentation, ending the two-
representation drift class. G5. Every statutory invariant listed in Chapter 9 is preserved and
proven by a named test. G6. The existing checklist, document, milestone and RBAC services
are wrapped, not rewritten.
## 3.2 Scope
In scope: the workflow engine and its configuration tables, the nine machines listed above,
the unified inbox and readiness surfaces, timeline projection, routing-action API, CI guard
suite, seed and documentation regeneration, and the decision-log amendment. Out of scope:
any   change   to   business   logic   inside   modules,   the   RBAC   model   (20   roles,
AuthorizationService, UserScopeService remain untouched), the Docx generation engine,
file management, and the design of new business modules. The upcoming colony inventory
and ECL land-bank registry are affected only in one respect: they will be born on the new
spine or as plain registries, per the no-desk-handoff rule in Chapter 4.4.
3.3 Success metrics
Table 2: Measurable exit metrics for the rebuild
MetricTarget
Configuration and runtime tables removed7 or more (workflow_states, workflow_transitions,
process_definition, process_step_definition with step groups,
workflow_task, milestone_dependency, plus process_instance
replaced by process)
Net lines of code removed from the
workflow layer
1,500 or more
CI guard suiteAll 55 tests dispositioned one by one: 32 re-ported, 10 replaced
by roughly 6 guard unit tests, 13 retired with recorded rationale;
zero silently dropped
New machine onboarding effortOne flow file and guards; one developer-day or less
Inbox latencyUnder 200 ms at 10,000 process rows on the dev database
Golden-walk regressionAll three regimes green as continuous end-to-end tests
Legacy write pathsZero, proven by revoked table grants
## 4. Target Architecture
4.1 The model in one paragraph

COALRR Workflow Spine Rebuild - Implementation Plan
## 5
Every lifecycle that is a desk hand-off game (a record that sits somewhere, waiting for a
scoped human to judge it) is modeled by three artifacts: a process row holding the current
state, an append-only ledger recording every hop with its justification and recommendation,
and a typed flow file declaring, for each state, its desk role, edit capability, outgoing edges,
and each edge's action type, permission key, and guards. The engine is a single transactional
function: authenticate, authorize, scope-join, look up the edge, evaluate guards, advance
state, append the ledger, emit an outbox event. Everything else in the workflow domain
becomes either a projection (inbox, readiness, timeline) or a service-owned guard (checklist,
documents, milestones, sections).
4.2 The one-owner table, revised
Table 3: Every operational question has exactly one owner in the new spine
QuestionSingle ownerMechanism
Where is this entity?process.stateEngine-only writes; parent overall_status
synced at declared milestones
Can I edit it?State capability in the flow
file
editable flag per state, resolved in code,
compile-checked
What can happen next?Flow file edgesroute() fails closed with 409 when no edge
matches
Who acts next?Edge desk role joined with
entity scope
UserScopeService.scopeToWhere,
unchanged
Is the requirement satisfied?Guard registryService-owned guard functions return named
failures
What is pending on my desk?Derived inbox queryState, desk role, scope and pending_review,
never stored
What is left to do on this
record?
Readiness projectionEdge guards evaluated in preview mode
Did this action happen, and
why?
workflow_action ledgerAppend-only; justification of 20 or more
characters enforced by schema constraint
What did people recommend?Ledger recommendation
column
Threaded via in_reply_to lineage
4.3 Runtime walkthrough
A reaction or a use case creates the process (engine.create) and the record appears in the
derived inbox of every officer whose desk role and organizational scope match its first state.
The officer prepares the record; the readiness endpoint runs the outgoing edges' guards in
preview mode and shows each named requirement as satisfied or failed with detail. When
satisfied, the officer routes: one API call with an action code and a justification. The engine

COALRR Workflow Spine Rebuild - Implementation Plan
## 6
re-validates everything server-side, advances the state in a transaction, appends the ledger
row, and emits a route-changed event through the transactional outbox, which drives SSE,
the timeline projection and the next desk's inbox. A return is the same call on an edge whose
guard list is empty; a consultation is an edge flagged consult, which writes a pending_review
marker instead of advancing state, appears in the consulted desk's inbox, and closes with a
ledger reply that clears the marker. Completion is reaching a terminal state, at which the
engine stamps the parent record's overall status per the flow file's status map.
4.4 What is deliberately not a workflow
Plain registries without a desk hand-off stay out of the engine: colony plot inventory, land-
bank parcel records, users, files. These remain ordinary tables with status fields and service-
layer constraints (unique keys, in-transaction status flips). Forcing them through a state
machine would recreate the over-engineering this plan removes. The working rule: if the
question of which desk must act next is not meaningful for the entity, the engine does not
own it. Cross-module orchestration (for example, an acquisition fork creating claim
verification, which later triggers census) remains event-driven through the existing reaction
layer; the spine governs movement within a lifecycle, the event bus governs spawning
between lifecycles.
## 5. Reference Design
This chapter is the executable core of the plan: schema, type contracts, engine, guard
contract, generator contract, API surface and derived queries. File paths are given relative to
the application root and follow the existing structure (src/core, src/app/api).
5.1 Runtime schema (two tables)
-- Migration M80_workflow_spine.sql (new tables; legacy drops happen in Phase 6)
CREATE TABLE public.process (
id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
entity_type      TEXT NOT NULL,          -- e.g. 'acq_land_schedule', 'paf_family'
entity_id        BIGINT NOT NULL,        -- polymorphic parent id
flow_code        TEXT NOT NULL,          -- e.g. 'LAND_SCHEDULE_CBA'
state            TEXT NOT NULL,          -- state name from the flow file
claimed_by       BIGINT REFERENCES public."user"(id),
pending_review   JSONB,                 -- { desk, requested_by, request_id } when
out for consult
state_entered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
UNIQUE (entity_type, entity_id, flow_code)
## );
CREATE INDEX idx_process_inbox ON public.process (flow_code, state);


COALRR Workflow Spine Rebuild - Implementation Plan
## 7
CREATE TABLE public.workflow_action (
id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
process_id     BIGINT NOT NULL REFERENCES public.process(id),
action         TEXT NOT NULL,            -- FORWARD | RETURN | ESCALATE |
## REVIEW_REQUEST | REVIEW_RESPONSE | RE_EXECUTE
from_state     TEXT NOT NULL,
to_state       TEXT,                     -- null for consult actions
actor_id       BIGINT NOT NULL REFERENCES public."user"(id),
justification  TEXT NOT NULL CHECK (length(btrim(justification)) >= 20),   -- BR-29
at schema level
recommendation TEXT,                     -- RECOMMEND_APPROVE | RECOMMEND_RETURN |
RECOMMEND_ESCALATE | null
in_reply_to    BIGINT REFERENCES public.workflow_action(id),
meta           JSONB,
created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
## );
CREATE INDEX idx_action_process ON public.workflow_action (process_id, created_at);
The justification constraint makes BR-29 a property of the schema, not only of the API layer:
even a future bug cannot write an unjustified hop. BigInt identifiers are sanitized to JSON
numbers at the API boundary exactly as RoutingActionService does today, preserving the
existing wire contract.
5.2 Flow file contract
// src/core/workflow/spine/types.ts
export type GuardName = string;  // resolved in the guard registry at boot; unknown
name fails startup

export interface EdgeDef {
on: 'FORWARD' | 'RETURN' | 'ESCALATE' | 'REVIEW_REQUEST' | 'REVIEW_RESPONSE' |
## 'RE_EXECUTE';
to: string | null;              // null = consult edge, no state change
perm: string;                   // permission key, checked by AuthorizationService
guards?: GuardName[];           // evaluated in order; empty list for RETURN
remediation paths
desk: string;                   // role key of the receiving desk for this edge
## }

export interface StateDef {
label: string;
desk: string;                   // role whose inbox shows records parked here
editable: boolean;              // capability flag (replaces
workflow_states.allows_edit)
terminal?: boolean;
edges?: EdgeDef[];
statusSync?: string;            // parent overall_status value to stamp on entry
## }

export interface FlowDef {

COALRR Workflow Spine Rebuild - Implementation Plan
## 8
code: string;                   // e.g. 'LAND_SCHEDULE_CBA'
entityType: string;
initial: string;
states: Record<string, StateDef>;
## }

export function flow(code: string, def: Omit<FlowDef, 'code'>): FlowDef { return
{ code, ...def }; }
Guard references are names, not function imports, so flow files stay pure data: the generator
can emit them, tests can load them without importing every service, and a typo fails the
engine at boot rather than a hop at runtime. The guard-asymmetry of the current system
(return edges skip blocking guards) becomes per-edge data: a return edge simply lists no
guards.
5.3 Worked example: resettlement plot allotment (the hard case)
The machine below is the planned per-PAF allotment flow. It demonstrates every pattern the
spine must express in one small machine: per-family parallel instances, a data-entry ritual
expressed as guards, a supply constraint, a choice fork, and the convergence guard that the
parent award machine uses to block approval until every child resolves.
// src/core/workflow/flows/rnr-allotment.flow.ts
import { flow } from '../spine/types';

export const RNR_ALLOTMENT = flow('RNR_ALLOTMENT', {
entityType: 'paf_family',
initial: 'PendingAllotment',
states: {
PendingAllotment: { label: 'Pending Allotment', desk: 'area_land_officer',
editable: true, edges: [
{ on: 'FORWARD', to: 'AllotmentReview', perm: 'rnr.allot', desk:
## 'area_land_officer',
guards: ['plotChosen', 'sizeClassMatches', 'supplyAvailable'] },
{ on: 'RETURN', to: 'PlotOptedOut', perm: 'rnr.allot', desk:
'area_land_officer', guards: [] },
## ] },
AllotmentReview: { label: 'Allotment Review', desk: 'gm_lre', editable: false,
edges: [
{ on: 'FORWARD', to: 'Allotted', perm: 'rnr.approve', desk: 'gm_lre',
guards: ['onePlotPerPaf'] },
{ on: 'RETURN', to: 'PendingAllotment', perm: 'rnr.approve', desk:
'area_land_officer', guards: [] },
## ] },
PlotOptedOut: { label: 'Opted Cash in Lieu', desk: 'area_land_officer', editable:
false, terminal: true,
statusSync: 'CASH_IN_LIEU' },
Allotted: { label: 'Plot Allotted', desk: 'area_land_officer', editable: false,
terminal: true,

COALRR Workflow Spine Rebuild - Implementation Plan
## 9
statusSync: 'PLOT_ALLOTTED' },
## },
## });
// Parent award machine blocks on: guards: ['allChildrenIn(RNR_ALLOTMENT, [Allotted,
PlotOptedOut])']
5.4 The engine
// src/core/workflow/spine/engine.ts  (single writer; the only code that writes
process.state)
export async function route(prm: {
processId: bigint; action: ActionCode; justification: string;
recommendation?: string; inReplyTo?: bigint; note?: Record<string, unknown>;
}, actor: Session): Promise<RouteResult> {
return db.$transaction(async (tx) => {
const p = await tx.process.findUniqueOrThrow({ where: { id: prm.processId } });
const flowDef = FLOWS[p.flow_code];                    // in-memory typed
constant, zero config reads
const stateDef = flowDef.states[p.state];
const edge = stateDef.edges?.find((e) => e.on === prm.action);
if (!edge) throw httpError(409, { code: 'NO_EDGE', from: p.state, action:
prm.action });
await assertPerm(actor, edge.perm);                    // 403
(AuthorizationService, BR-22)
await assertScope(actor, p);                           // 403  (UserScopeService,
## BR-23)
const jt = prm.justification?.trim() ?? '';             // 400 below (schema CHECK
backs this up, BR-29)
if (jt.length < 20) throw httpError(400, { code: 'JUSTIFICATION_TOO_SHORT' });
const failed: GuardFailure[] = [];
for (const g of edge.guards ?? []) {                   // empty for RETURN edges,
by data
const res = await GUARDS[g]({ flow: p.flow_code, entityId: p.entity_id,
processId: p.id });
if (!res.ok) failed.push({ code: res.code, detail: res.detail, section:
res.section });
## }
if (failed.length) throw httpError(409, { code: 'GUARDS_FAILED', failed });
if (edge.on === 'REVIEW_REQUEST') {
await tx.process.update({ where: { id: p.id }, data: {
pending_review: { desk: edge.desk, requested_by: actor.userId, request_id:
null } } });
} else if (edge.on !== 'REVIEW_RESPONSE') {
const to = edge.to!;
const target = flowDef.states[to];
await tx.process.update({ where: { id: p.id }, data: { state: to,
state_entered_at: new Date(),
pending_review: null,
claimed_by: null } });
if (target.statusSync) await syncParentStatus(tx, p, target.statusSync);
} else {
await tx.process.update({ where: { id: p.id }, data: { pending_review:
null } });

COALRR Workflow Spine Rebuild - Implementation Plan
## 10
## }
const row = await tx.workflow_action.create({ data: {
process_id: p.id, action: edge.on, from_state: p.state, to_state: edge.to,
actor_id: actor.userId, justification: jt, recommendation: prm.recommendation ??
null,
in_reply_to: prm.inReplyTo ?? null, meta: prm.note ?? null } });
tx.outbox.emit('WORKFLOW_ROUTE_CHANGED', { processId: p.id, action:
edge.on });  // IN_TX_NOTIFY_ONLY
return ok({ process: p.id, state: edge.to ?? p.state, actionId: row.id });
## });
## }
The engine holds the asymmetry of the action matrix as data rather than branches:
FORWARD   and   ESCALATE   edges   carry   guards,   RETURN   edges   carry   none,
REVIEW_REQUEST and REVIEW_RESPONSE touch only the pending_review marker,
and RE_EXECUTE validates its preconditions (no completed action into the target state
since the last hop, no submission after, caller is the original actioner or a supervisor) inside
the same transaction, then appends a superseding action linked by in_reply_to. Assignment
pinning is relaxed by decision from pin-to-user to pin-to-desk with an optional claim: any
officer holding the edge's desk role within the entity's scope may route, claimed_by records
the working owner, and the claim is released on every hop. This is recorded as a decision-log
amendment, not a silent relaxation.
5.5 Guard contract and service adapters
// src/core/workflow/spine/guards.ts
export interface GuardContext { flow: string; entityId: bigint; processId: bigint; }
export type GuardResult =
| { ok: true }
| { ok: false; code: string; detail: string; section?: string };
export type Guard = (ctx: GuardContext) => Promise<GuardResult>;

export const GUARDS: Record<string, Guard> = {
// checklist service plugs in unchanged: it owns its tables and its logic
checklistDone:  (c) => checklistService.satisfied(c.flow, c.entityId),
docsVerified:   (c) => docService.verified(c.entityId, ['FORM_VII', 'FORM_XXII']),
gazetteRecorded:(c) => milestoneService.recorded(c.entityId,
## 'SECTION_9_NOTIFICATION'),
plotsValid:     (c) => plotCountAtLeast(c.entityId, 1)           // ex-
SectionRegistry evaluators,
ratesComplete:  (c) => ratesSetForAllLandTypes(c.entityId),       // ported as typed
functions
// ... registered here; unknown guard name in a flow file fails engine startup
## (fail-loud)
## };

COALRR Workflow Spine Rebuild - Implementation Plan
## 11
Guards read, never write: each owning service keeps its data and validation logic, and the
engine only asks whether a requirement is satisfied. The three services that gate transitions
today (checklist, documents, milestones) therefore require wrapper functions only, no
rewrites.   The   milestone   dependency   graph   is   absorbed:   sequencing   that
milestone_dependency encoded as rows becomes gazetteRecorded guards on the edges
leaving gazette-pending states, so the flow topology itself carries the order.
5.6 Flow-file generator (Phase 3 tool)
The nine machines are exported mechanically from the current seeds rather than hand-ported.
The generator reads the existing tables, maps each row to the flow-file structures of 5.2, emits
one TypeScript file per machine into src/core/workflow/flows/, and prints a reconciliation
report (states and edges per machine; the report must total 101 states to match the current
catalogue). Exact column names vary by seed history, so the generator phase begins with the
discovery checklist in Appendix B; the queries below give the contract shape.
-- export_flows.sql  (contract shape; confirm column names per Appendix B before
running)
SELECT workflow_code, state_code, label, allows_edit
FROM public.workflow_states ORDER BY workflow_code, state_order;

SELECT workflow_code, from_state, action_code, to_state, required_permission
FROM public.workflow_transitions ORDER BY workflow_code, from_state;

-- desk roles: resolve from process_step_definition.required_role per phase;
-- where ambiguous, emit desk 'UNRESOLVED' and fix by hand in the emitted file.
-- checklist gating: map mandatory rules per transition to guard names via the
-- generator mapping table; milestone_dependency REQUIRED edges -> gazetteRecorded
guards.
After the nine files compile and the reconciliation report matches, a single freeze commit
makes the flow files the source of truth. The old drift test is deleted at the same moment: its
reason for existence disappears when the second representation disappears.
5.7 API surface
Table 4: Routing API contracts (all authorized server-side; client checks are UX only)
Method and pathPermissionSemantics and failure codes
POST /api/processper flowCreate or return the instance for (entity_type, entity_id, flow_code);
idempotent; initial state from flow file
POST /api/process/:id/routeedge permExecute one hop. 401 unauthenticated; 403 no permission, out of
scope, or non-scoped officer; 400 justification under 20 chars; 409 no
such edge, or guards failed with named failures

COALRR Workflow Spine Rebuild - Implementation Plan
## 12
Method and pathPermissionSemantics and failure codes
## GET
## /api/process/:id/readiness
flow viewPreview mode: current state, desk, editable, per-edge eligibility, per-
guard status with named failures; never writes
GET /api/inboxnone
## (scoped)
Derived desk queue for the session user: state-to-desk mapping,
scope join, plus pending_review consults; paged
POST /api/process/:id/claimdesk roleSet claimed_by to the session user; 409 if another officer holds the
claim
## GET
## /api/process/:id/history
flow viewLedger projection for the timeline: actions, actors, justifications,
recommendations, in_reply_to threads, supersede tags
5.8 Derived surfaces: inbox and readiness
-- Inbox (conceptual; assembled by the inbox service from in-memory FLOWS + one
indexed query)
SELECT p.* FROM public.process p
WHERE p.state = ANY(:statesForMyDeskRoles)            -- resolved from flow files in
memory
OR (p.pending_review ->> 'desk') = ANY(:myDeskRoles)
AND <scopeToWhere(session)>                          -- UserScopeService, unchanged
ORDER BY p.state_entered_at DESC LIMIT :limit OFFSET :offset;

// Readiness response shape (GET /api/process/:id/readiness)
## // {
//   state: 'AreaVetting', desk: 'gm_lre', editable: false,
//   edges: [
//     { on: 'FORWARD', to: 'HqVetting', eligible: false, failed: [
//         { section: 'RATES', detail: 'per-acre rate missing for forest land' },
//         { section: 'DOCUMENTS', detail: 'Form-XXII draft not generated' } ] },
//     { on: 'RETURN', to: 'Drafting', eligible: true, failed: [] } ],
//   checklist: [ { key: 'PLOT_SCHEDULE', satisfied: true }, ... ]
## // }
The readiness projection is the single source for the existing UI components: the progress
banner, the section status cards and the routing dialog read it, so the pending-task experience
of the current system is preserved pixel-for-pixel in behavior while becoming incapable of
staleness. The timeline feed keeps its three current sources, with the routing ledger renamed
and milestone and event sources unchanged.
- Implementation Roadmap and Phase Plan
Eight phases, each with a hard definition of done. Estimates assume two developers working
in parallel where phases allow; per-machine cutover is the only phase that expands with
scope, and its order is fixed by risk, cheapest machine first.

COALRR Workflow Spine Rebuild - Implementation Plan
## 13
Table 5: Phase plan overview (durations in development days)
## Phas
e
WorkDurati
on
Depends onDefinition of done
P0Freeze and decision log0.5-1-DEC-4 amended (code-defined state
machines, rationale recorded); freeze
rule merged: no new legacy tables or
columns
P1Runtime schema and engine core3-4P0M80 migration applied; engine unit
tests green: happy path, 400, 403, 409
semantics, consult non-advancement,
RE_EXECUTE preconditions, single-
writer grep rule
P2Guard library and service
adapters
2-3P1Checklist, document, milestone and
section guards registered with unit tests;
unknown-guard-name startup failure
proven
P3Generator and nine flow files3-4P1 (parallel
with P2)
Nine files emitted and compiling;
reconciliation report totals 101 states;
UNRESOLVED desks resolved; freeze
commit merged
P4Derived surfaces3P2, P3Inbox, readiness, claim and history
endpoints live; SSE wired to route
events; UI components consume
readiness
P5Per-machine cutover x92-3 eachP4Procedure of Chapter 8 executed per
machine in the fixed order; machine
end-to-end green before the next starts
P6Legacy deletion2-3P5Legacy code paths deleted; legacy
tables dropped; seeds regenerated; docs
regenerated from flow files; drift test
deleted
P7Regression, load, hardening2-3P6Golden walks x3 green; 10k-row inbox
under 200 ms; concurrent-route and
double-claim race tests; security pass on
route validation
6.1 Cutover order and rationale
POSSESSION pilots the pattern because it is the smallest machine (a handful of edges).
DISBURSEMENT and EMPLOYMENT_APP follow as small, low-coupling machines.
PAF_CENSUS comes next because it is the population-level machine whose reactions
spawn the payroll machines, and the two payrolls follow it. The three LAND_SCHEDULE
machines go last because they are the largest and most statute-coupled; by the time they cut

COALRR Workflow Spine Rebuild - Implementation Plan
## 14
over, the spine has been proven on six machines and the only remaining risk is the machines'
own guard coverage, not the engine.
6.2 What is intentionally absent from this plan
There is no parallel-run registry, no dual inbox union, no in-flight instance migration and no
routing adapter layer. Each of those exists to protect production data continuity, which does
not apply here. Their absence is the payoff of the development-stage timing and should be
defended in review: any proposal to reintroduce a dual-write step during the rebuild should
be rejected unless real data has already entered the system, in which case the plan must revert
to the strangler variant with roughly triple cost.
## 7. Module-wise Integration Plan
Every machine gets the same integration treatment: its generated flow file, its registered
guards, and three touchpoints swapped behind stable interfaces (instance creation, routing
surface, timeline source). The table below is the work order's content. Estimated durations
are development days for one developer and are included in the P5 budget of Chapter 6.
Table 6: Per-machine integration work order
MachineShapeGuards to registerIntegration
touchpoints
## Est.
POSSESSIONShort linear chain (notice,
signed, locked)
possessionNoticeIssued,
possessionSigned
Possession reactions create
processes; possession
panel routes; timeline
source
## 2
## DISBURSEMEN
## T
Preparation, finance
approval, RTGS reconcile
bankDetailsVerified,
scrollReconciled,
fundsAvailable
Disbursement order
screens; finance approval
routes; annuity hooks
unchanged
## 2
## EMPLOYMENT
## _APP
Application, scrutiny,
sanction, appointment
applicationDocsComplete,
eligibilityVerified
Citizen portal submission;
employment module
screens
## 2-3
PAF_CENSUSFive-step family census to
## LOCKED
assetsRecorded,
membersVerified,
bankDetailsVerified
Per-family processes
created by promotion
reaction; census lock
reaction
## 3
## COMPENSATIO
## N_PAYROLL
Per-line eligibility to
award approval
tallyMatched, fundsAvailable;
award edge: allChildrenIn
Payroll build reactions;
award approval screen
## 3
RNR_PAYROLLPer-line entitlement to
award approval
entitlementCalculated; award
edge: allChildrenIn
Census-locked reaction
spawns lines; award
screen; plot allotment flow
(5.3) rides along
## 3

COALRR Workflow Spine Rebuild - Implementation Plan
## 15
MachineShapeGuards to registerIntegration
touchpoints
## Est.
## LAND_SCHEDU
## LE_DP
Negotiation and deed chainchecklistDone, docsVerified,
deedRegistered
Proposal screens; dossier
seal reaction kept as
service hook
## 3
## LAND_SCHEDU
## LE_RFCTLARR
State requisition, cost
deposit, Section 19
costDeposited(80pct),
sec19Published,
mutationComplete
Proposal screens; SLAO
handover step; possession
trigger reaction
## 3
## LAND_SCHEDU
## LE_CBA
Twenty-state gazette chain
with board escalation fork
gazetteRecorded family (S4,
## S7, S9, S11),
boardEscalationRequired,
censusConducted
Proposal screens; board
fork edges; satellite freeze
reaction on S9
## 3
Two modules join later as greenfield citizens of the spine. The resettlement plot allotment
flow (5.3) is authored directly as a flow file, one developer-day including guards, which is
exactly the onboarding cost the success metrics promise. The colony inventory and the ECL
land-bank registry are plain registries by the no-desk-handoff rule: ordinary tables, status
fields, service-layer constraints, with one in-transaction status flip when colony plots are
imported (the parcel commitment rule). Neither touches the engine, and neither should be
forced into it.
Cross-machine orchestration is unchanged and deliberately not absorbed into the engine: the
acquisition fork at gazette publication still spawns claim verification through the existing
reaction layer; PaymentEligible still promotes census; CENSUS_LOCKED still populates R
and R payroll lines. The spine governs movement inside each lifecycle; the event bus
governs spawning between lifecycles. Each reaction's only change is one line: engine.create
replaces processInstanceService.getOrCreateInstance with identical arguments.
- Per-Machine Cutover Procedure
The same ten steps are executed for each machine, in the order fixed by Chapter 6.1. A
machine is DONE only when every step is checked; the machine end-to-end test must be
green before the next machine starts, so failures stay isolated to one machine at a time.
1.Verify the machine's flow file from the Phase 3 freeze commit: every state has a
desk role, every edge has a permission key, and the reconciliation report matches the
machine's seed counts.
2.Register the machine's guards in the guard registry; run the boot validation that fails
startup on any guard name not present in the registry.
3.Swap instance creation for this machine: every reaction and use case that creates its
instances now calls engine.create with the same entityType, entityId and flow code.

COALRR Workflow Spine Rebuild - Implementation Plan
## 16
4.Point the machine's routing UI at the new endpoints: the routing dialog posts to
route, the section cards and progress banner read readiness, and the inbox rows for
this machine come from the derived query.
5.Switch the machine's timeline rows to the new ledger projection; the milestone and
event sources stay as they are.
6.Run the machine end-to-end script: a forward with all guards satisfied, a forward
with one guard deliberately failed (expect 409 naming the guard), a return, a
consultation cycle (state unchanged, inbox visibility verified for the consulted desk),
a RE_EXECUTE correction, and a justification-under-20 rejection (expect 400).
7.Re-seed the machine's test data through the normal seed path; confirm the derived
inbox shows expected desks for the seeded scope set (the twelve standard test
accounts).
8.Assert zero legacy writes: keep a temporary log trigger on the legacy tables for this
machine's soak period; any write fails the step.
9.Merge after review, with the review checklist item: no new task rows, no direct state
writes outside the engine, no guard with side effects.
10.Record machine-specific regressions in the tracking table, for example the CBA
board escalation fork (edges guarded by boardEscalationRequired versus
withinBoardLimits) and the Direct Purchase deed bypass of the possession
precondition.
- Invariant Preservation and Testing Strategy
9.1 Invariant map
Table 7: Every live invariant maps to a new mechanism and a named proof test
InvariantNew mechanismProof
BR-21 fail-loud routingEngine 409 NO_EDGE; unknown guard name
fails startup
Engine unit tests; boot validation
test
BR-22 no inline rolesEdge permission keys resolved by
AuthorizationService
Route authorization tests; lint rule
BR-23 scope joinassertScope on every route; inbox scope filterRe-ported route-determinism test
BR-29 justification, 20
chars
Schema CHECK with btrim, plus engine 400Re-ported routing-action test
BR-30 assignment pinningPin-to-desk with claimed_by; claim released on
hop (recorded relaxation)
Claim tests: double-claim 409,
release on hop

COALRR Workflow Spine Rebuild - Implementation Plan
## 17
InvariantNew mechanismProof
BR-31 single writerEngine is the only writer of process.state and
statusSync
Re-ported single-writer test; grep
rule in CI
BR-32 ledger immutabilityAppend-only table; no UPDATE grant to the
application role
Grant assertion test
BR-33 review-only non-
advancement
Consult edges touch pending_review onlyRe-ported review-only test; consult
inbox E2E
BR-34 derived sectionsGuards as typed functions; readiness projectionGuard unit tests with named
failures
A2 wildcard separationRBAC layer untouched (Super Administrator
sole wildcard)
Existing user-management tests,
unchanged
Milestone sequencinggazetteRecorded guards replace
milestone_dependency rows
Golden-walk assertions on gazette
gates
Transactional event
discipline
Outbox IN_TX_NOTIFY_ONLY wiring keptRe-ported event-bus discipline test
9.2 CI suite disposition
Each of the 55 existing guard tests receives an explicit disposition; nothing is silently
dropped. The drift-guard suite itself is deleted only in the same commit that freezes the flow
files, because its purpose ends exactly when the second representation ends.
Table 8: Disposition of the 55 simplification CI tests
Suite (count)DispositionRationale
single-writer (3)Re-portInvariant survives; aim at the engine
assignee-only-completion (3)Re-portScope and desk semantics survive
route-determinism (3)Re-portDesk-role-joined-with-scope survives
routing-action (9)Re-portJustification, lineage, timeline narrative survive
review-only-non-advancement
## (2)
Re-portBR-33 consult semantics survive
event-bus-discipline (10)Re-portOutbox and SSE wiring unchanged
orphan-event-zero (2)Re-portReaction wiring still must have zero orphans
section-resolution (10)ReplaceBecomes guard unit tests with named failures (roughly six
tests)
zero-literals (4)RetireFlow files ARE the constants; there is nothing to leak
formula-truth-table (5)RetireThe two-line formula and its dual spines no longer exist
phase3-engine-wiring (4)RetireAuto-advancement and step exhaustion no longer exist;
golden walks cover progression

COALRR Workflow Spine Rebuild - Implementation Plan
## 18
9.3 Golden-walk regression scripts
The three statutory walks become standing end-to-end scripts in tests/e2e/golden-walks.
Walk 1 (CBA Act 1957) drives the full twenty-hop chain from Drafting through the four
gazette publications to Published, asserting state sequence, ledger row per hop, the board
escalation fork behavior at the apex gate, the dossier seal service hook, the satellite freeze
reaction on Section 9 publication, and that plot mutability flips exactly when the drafting
edge is crossed. Walk 2 (Direct Purchase) drives the negotiation chain including a legal
consultation (state must not move), rate finalization, and the deed-executed bypass of the
possession precondition, asserting the convergence check still releases compensation. Walk
3 (RFCTLARR) drives state requisition, the 80 percent cost deposit guard (forward blocked
with named failure before the deposit is recorded), Section 19 declaration and mutation
closure. Each walk also asserts inbox visibility per desk and named 409 payloads when
guards are deliberately failed.
- Risk Analysis and Mitigation
Table 9: Risk register for the rebuild
RiskImpactLikelihoo
d
Mitigation and trigger
Seed schema differs from the
generator's assumed columns
## Generator
rework
MediumDiscovery checklist (Appendix B) runs before
code; generator is throwaway tooling; hand fix-up
permitted; trigger: reconciliation report mismatch
Guard coverage regression: a gate
the AST enforced is missed
Statutory hop
slips through
MediumEvery transition in the current seeds must map to
at least one guard or carry an explicit none
rationale; golden walks assert named 409s on
every guarded edge
Readiness latency at scale (guards
run live per request)
Slow detail
pages
MediumGuards are read-only and index-backed; per-
request batching; load test at 10k processes in
Phase 7 before sign-off
Consults invisible in inbox
(pending_review clause lost)
Reviewer never
sees request
LowRe-ported review-only test plus an inbox E2E case
that fails if the OR clause is dropped
Team reverts to old patterns (task
rows, config tables)
## Complexity
regrows
MediumFreeze rule, revoked grants, decision-log entries,
regenerated docs; cutover review checklist bans
new task rows
Scope creep during the rebuild
window
Schedule slipMediumModule APIs and the route contract freeze in
Phase 4; feature work continues against those
stable contracts
Real data enters during the
window
## Cutover
becomes
migration
LowHard no-real-data rule; if violated, stop and re-
plan with the strangler variant

COALRR Workflow Spine Rebuild - Implementation Plan
## 19
- Schedule, Resources and Effort
The plan assumes two developers with working knowledge of the current codebase, plus the
usual review channel. Estimates are development days including tests and review fixes. Total
effort is 35 to 45 development days, which two developers complete in approximately six
calendar weeks with a one-week buffer.
Table 10: Six-week schedule for two developers
WeekDeveloper ADeveloper B
1P0 freeze and decision log; P1 schema and
migration
P1 engine core and unit tests; P3 discovery
checklist
2P2 guard library and service adaptersP3 generator, nine flow files, reconciliation,
freeze commit
3P4 inbox, readiness, claim, history endpointsP4 UI surfaces (dialog, cards, inbox) and SSE
wiring
4P5 machine 1: POSSESSION; machine 2:
## DISBURSEMENT
P5 machine 3: EMPLOYMENT_APP; test data
re-seed harness
5P5 machine 4: PAF_CENSUS; machine 5:
## COMPENSATION_PAYROLL
P5 machine 6: RNR_PAYROLL with allotment
flow file
6P5 machines 7 and 8: DP and RFCTLARRP5 machine 9: CBA; P6 legacy deletion begins
BufferP6 completion: seeds, docs regeneration, drift test
deletion
P7 regression, golden walks, load, hardening
The critical path runs through P1, P3, P4 and the LAND_SCHEDULE cutovers; the guard
library and the first three machines carry float. If only one developer is available, the same
sequence applies with the schedule extended to roughly ten weeks; the order must not
change, because it is risk-driven, not convenience-driven.
- Expected Benefits and Exit Criteria
12.1 Expected benefits
The workflow layer loses at least seven tables and an estimated 1,500 net lines of code, and
with them an entire class of maintenance work: no configuration cache tiers, no AST rule
trees, no task spawn and cancel protocols, no dual-representation drift tests. Adding a
machine becomes a one-day, code-reviewed, compile-checked change instead of a
coordinated edit across seeds, TypeScript mirrors and CI. Documentation and state diagrams
are generated from the flow files, so the drift the current documentation already exhibits
becomes structurally impossible. Statutory audit grows stronger rather than weaker: the
justification rule becomes a schema constraint, the ledger keeps its append-only lineage with

COALRR Workflow Spine Rebuild - Implementation Plan
## 20
recommendations threaded, and the readiness projection makes every gate visible and named
at the moment an officer acts.
12.2 Exit criteria (the rebuild is complete when all hold)
1.All nine machines run on the spine; the legacy machine registry is empty and legacy
code paths are deleted.
2.Zero writes to dropped tables, proven by revoked grants and a soak period with a log
trigger.
3.The three golden-walk regression scripts are green in CI and run on every pull
request.
4.All 55 CI tests are dispositioned: re-ported suites green, retired suites deleted with
recorded rationale.
5.Documentation and state diagrams are regenerated from the flow files; the pre-
simplification baseline snapshot is archived as superseded.
6.DEC-4 is amended and the BR-30 pin-to-desk relaxation is recorded in the business-
rules memory.
7.Load sanity holds: derived inbox under 200 ms and readiness under 100 ms at
10,000 process rows.
8.The no-real-data rule held for the entire window, or the plan was formally stopped
and re-planned.
12.3 Immediate follow-ons
Three follow-on work items are unlocked, in order of value. First, author the resettlement
allotment flow (5.3) and the census-to-award convergence guards as the first new machine,
which simultaneously resolves the open design questions on colony inventory ownership,
ECL parcel commitment and plot assignment timing recorded in the current review. Second,
fold the four gap-register items from the routing-scope review (return permission matrix,
server-side assignee re-validation, RE_EXECUTE atomicity, SUGGEST-mode validation)
into the guard and engine tests, where they become one-day fixes instead of open findings.
Third, regenerate all module documentation from the flow files and archive the superseded
baseline, closing the documentation-drift finding permanently.
## Appendix A: Known Traps Register

COALRR Workflow Spine Rebuild - Implementation Plan
## 21
Each trap below is a failure mode already observed in this codebase or its family of systems.
The prevention column is a build-time rule, a test, or an engine behavior; each is included in
the phase definitions above.
Table 11: Traps and their preventions
TrapWhere it bitesPrevention
BigInt ids serialized to JSONEvery API response crashes
serialization
Sanitize at the API boundary, as
RoutingActionService does today; serializer
test
Whitespace-padded justificationBR-29 bypassed with spacesSchema CHECK uses btrim; engine trims
before length check
Unknown guard name in a flow
file
Silent skip, gate vanishesEngine boot validates the registry; startup fails
on unknown name
pending_review never clearedGhost consults pollute inboxes
forever
Engine clears the marker on every non-consult
hop, unconditionally
state_entered_at not reset on hopSLA and aging views wrongEngine stamps it on every state change
RE_EXECUTE preconditions
checked outside the transaction
Race allows illegal correctionPrecondition query runs inside the same
transaction as the write
Inbox query loses the consult
clause
Reviewers never see requestsOR pending_review clause; inbox E2E fails
without it
Guard with side effectsReadiness preview mutates dataGuards are read-only by contract; review
checklist item; double-run test
Flow files edited while DB seeds
still exist
Two representations againDrift test lives until the freeze commit, then
deleted in the same commit
statusSync typo flips parent status
wrongly
Reporting corruptionStatus maps are typed constants; golden-walk
assertions on milestones
Claim survives a hopStale claimed_by blocks nobody,
but lies
Engine nulls claimed_by on every hop
Real-looking data enters during
development
Temporary schema becomes
permanent
Hard rule until exit criteria hold; violating entry
stops the plan
Appendix B: Generator Discovery Checklist and Command
## Reference
B.1 Discovery checklist (run before writing the generator)
1.Confirm the actual column names of workflow_states and workflow_transitions in
the current seeds (state code, label, order, edit capability; from-state, action code, to-
state, permission).
2.Confirm how a state's acting desk is derived today: which step definition row or
router rule maps a state to its required_role, and where the mapping is ambiguous.

COALRR Workflow Spine Rebuild - Implementation Plan
## 22
3.Confirm the permission key vocabulary per transition from the existing API routes
and AuthorizationService keys.
4.Extract the parent status synchronization rules (which milestones stamp which
overall_status value) for the statusSync maps.
5.Extract the milestone_dependency REQUIRED edges per machine to convert them
into gazetteRecorded guards.
6.Extract the mandatory checklist rules per transition to map them to named guards;
every transition must end with at least one guard or a recorded none rationale.
7.Confirm the twelve standard test accounts and their scopes for the inbox visibility
tests.
B.2 Command reference
The generator and the migration are ordinary repository artifacts; commands follow the
repository's existing conventions. The sequence below is the canonical loop a developer runs
for each phase, expressed with generic command forms to be adapted to the repository's
package scripts.
# Phase 3 - export, generate, freeze
psql $DATABASE_URL -f scripts/export_flows.sql > flows-raw.json
npm run gen:flows           # emits src/core/workflow/flows/*.flow.ts + reconciliation
report
npx tsc --noEmit            # nine files must compile
# Reconciliation report must match seed counts (total 101 states) before the freeze
commit.

# Per-machine cutover (Phase 5) and regression
npm test -- --grep spine     # engine, guard, and re-ported invariant tests
npm run test:e2e -- golden-walks

# Phase 6 - deletion and regeneration
npm run db:migrate          # includes the legacy drop migration
npm run db:seed             # re-seed test data
npm run gen:docs            # state diagrams and tables from flow files