# GSD Phase 18 Research: Generic Core Workflow Spine & Plugin SPI Refactoring

**Date:** 2026-12-15  
**Mode:** Read-Only Architectural Research (`18-RESEARCH.md`)  
**Tooling Note:** `codebase-memory-mcp` was unavailable in this session (and `rg` is not on Windows PATH); per `AGENTS.md` Tool Usage Transparency, all code discovery used `read_file` and PowerShell `Get-ChildItem ... | Select-String` against real files on disk under `d:\coalrrnextjs`.

---

## 1. Executive Summary & Architectural Mandate

Phase 18 eliminates all per-module and per-entityType hardcoding inside core workflow infrastructure (`src/core/workflow/**`, `src/core/checklist/**`, `src/application/use-cases/workflow/spine/**`, `src/app/api/workflow/**`, `src/shared/schemas/workflow-action.schema.ts`, and `src/shared/components/coalrr/workflow/**`) so that integrating or modifying a module requires **only**:
1. A flow configuration (`*.flow.ts`) and module plugin (`src/modules/<mod>/workflow/index.ts`) declaring states (`assignedRole`, `checklistStage`, `isInitial`, `isTerminal`, `phase_category`, `uiVariant`), transitions (`action`, `from`, `to`, `requiredRoles`/`requiredPermissions`, `guards`, `requiredMilestone`, `requiredSignatures`), and declarative/DI-injected plugin hooks (`viewPermissions`, `resolveScope`, `resolveState`, `resolveFlowCode`, `getSnapshotFallbackData`, `onMilestoneRecorded`, etc.).
2. Namespaced module guard functions (`*.guards.ts`) returning structured `{ passed, reason, pendingItems?, metadata?, blockers? }`.

### Key Findings Across Current Codebase
1. **24+ core/API/UI files contain explicit per-module or per-entityType `if/else`/`switch` branches**, static Prisma model queries, or module-specific permission arrays that block zero-touch onboarding of new modules.
2. **Namespaced plugin guards break across Snapshot, Readiness & Route Preview**: `WorkflowSpineEngine.registerModule` (`src/core/workflow/spine/engine.ts:168-174`) registers guards under `${plugin.flowCode}:${name}`, whereas `CheckReadinessUseCase.ts:192`, `GetAvailableRoutesUseCase.ts:174`, `WorkflowSnapshotQueryService.ts:133`, and `WorkflowFallbackSnapshotService.ts:116` read `GUARDS[guardName]` directly without checking the `${flowCode}:${guardName}` namespace or the engine's registry. Additionally, `CheckReadinessUseCase.ts:150` reads `FLOWS[proc.flowCode]` instead of `engine.getFlow(proc.flowCode)` and `GetInboxUseCase.ts:42,142` calls static `resolveFlow(proc.flow_code)`, causing runtime `FLOW_NOT_FOUND` for plugins registered solely via `engine.registerModule(...)`.
3. **Generic `REJECT` support is severed at Schema, API, and UI layers despite already being declared in 5 module flow configs** (`employment.flow.ts`, `landAcquisition.flow.ts`, `payroll.flow.ts`, `payrollDp.flow.ts`, `rnr.flow.ts` — 30 `action: 'REJECT'` edges total): `WORKFLOW_ACTION_TYPES` (`src/shared/schemas/workflow-action.schema.ts:10-17`) and `transition/route.ts:19` omit `'REJECT'`, `route-preview` only understands `forward | return`, and `GenericWorkflowHeroHeader.tsx`, `GenericWorkflowActionCenter.tsx`, and `UnifiedRoutingActionDialog.tsx` render only `FORWARD`, `RETURN`, and `REQUEST_REVIEW`.
4. **Correctness Bugs Found During Inspection**:
   - `WorkflowFallbackSnapshotService.ts:465,479`: Marks `COMPENSATION_PAYROLL` as `isTerminal` when `proc.state === WORKFLOW_STAGE.DRAFTING`!
   - `GetWorkflowHistoryUseCase.ts:362-363` & `WorkflowHeaderService.ts:252`: Uses `meta?.targetRole || meta?.actorRole || 'Officer'` — attributing the *receiving* desk's role to the *acting* user when `meta.actorRole` is absent.
   - `GetWorkflowHistoryUseCase.ts:250-280,372-454`: Queries fallback `checklist_submission` and `manual_milestone` rows by `entity_id` without scoping by `entity_type`.
   - `WorkflowHeaderService.ts:178-188`: Emits numbered Tailwind v3 color classes (`bg-warning-100`, `text-warning-800`, `bg-success-100`, `bg-destructive-100`, `bg-brand-100`), violating `DEC-62` (silently unstyled in Tailwind v4).
   - `WorkflowSnapshotQueryService.ts:169-174`: Uses inline `ur.toLowerCase() === r.toLowerCase()` instead of canonical `RoleHierarchyResolver` / `hasRole`, violating `AGENTS.md` RBAC rules.
   - `TransitionRouter.ts:409-420` (`loadLastForwardIntoActor`): Reads legacy `db.timeline_event` (`PHASE_TRANSITION`) instead of canonical `public.workflow_action` (`DEC-40` SSoT).

### Binding Rules & Invariants Verified
- **`DEC-2` (Clean Architecture):** Core SPI types (`src/core/workflow/spine/types.ts`) and core workflow services must contain **zero Prisma imports** or direct `db.<entityTable>` queries; entity scope/state queries belong in module-side repository adapters injected via `WorkflowModulePlugin` hooks wired in `src/infrastructure/di/`.
- **`DEC-40` & `DEC-63`:** `public.process` and `public.workflow_action` are the Single Source of Truth for process state and routing history; all transitions execute through `WorkflowSpineEngine` under single-writer advisory lock.
- **`DEC-56` & `AGENTS.md` Operational Scope Boundary:** Interactive login accounts exist strictly at `UNIT`, `AREA`, and `HQ` (L&RE Department Officers + GM L&RE only). CMD, Functional Directors, Corporate Board, and Ministry of Coal are strictly offline; their sanctions are recorded only via `manual_milestone`.
- **`DEC-60`:** All workflow states, phases, and stages strictly use `UPPER_SNAKE_CASE`.
- **`DEC-62`:** Status color badges must use semantic Tailwind v4 tokens (`bg-warning`, `bg-success`, `bg-destructive`, `bg-info`, etc.), never numbered shades like `-100`/`-800`.
- **`AGENTS.md` RBAC & Constants:** Use `hasRole`/`hasPermission`/`RoleHierarchyResolver.matches` (`server`) and `useRole`/`usePermission`/`<Can>` (`client`); use `MODULE_CODES` and `CHECKABLE_ENTITY_TYPES` from `src/core/config/module-codes.config.ts`.

---

## 2. Hardcoded Per-Module / Per-EntityType Branch Audit

### Summary Counts
| Layer | Files Audited w/ Hardcoding | Hardcoded Switches / Branches / Queries |
|---|---:|---:|
| Core Spine (`src/core/workflow/spine/`) | 4 | 9 major blocks (33+ guard wrappers, flow switches, entity alias ternary, `acq_proposal` query) |
| Core Workflow Services (`src/core/workflow/services/` + `sections/` + `guards/`) | 10 | 28+ module `if/else`/`switch` blocks & direct Prisma entity queries |
| Application Spine Use Cases (`src/application/use-cases/workflow/spine/`) | 4 | 5 blocks (hardcoded entity fallback queries, unnamespaced guard lookups, `FLOWS` lookup bypassing engine, hardcoded allowlists) |
| Core Checklist Subsystem (`src/core/checklist/` + `src/core/config/`) | 3 | 12+ module stage maps, regex heuristics, and M5/M3 special cases |
| Workflow API Routes (`src/app/api/workflow/`) | 8 | 15+ hardcoded permission arrays, entity whitelists, 290 lines of entity Prisma queries in `route-preview`, inline `FORM_VII` milestone insert |
| Shared Schemas & Workflow UI (`src/shared/`) | 6 | 12+ hardcoded module lists, `['REJECT']` omission, `isAcqProposal` sections fetch, M2 preflight badges, `POSSESSION` timeline branching |
| **Total** | **35 files** | **79+ hardcoded branches / coupling points** |

### Detailed Audit Table

| File | Exact Lines | What Is Hardcoded / Violated | Target Phase 18 Replacement |
|---|---|---|---|
| `src/core/workflow/spine/registry.ts` | `54-92`, `116-151` | Static imports of all module plugins; `resolveFlow()` hardcodes `COMPENSATION_PAYROLL` (`acqModeId === DIRECT_PURCHASE`) and `LAND_SCHEDULE` (`acqModeId` 1..6) flow selection. | Keep default registry bootstrap cleanly wired via DI/module index, delegate mode/context flow resolution to `plugin.resolveFlowCode(ctx)`. |
| `src/core/workflow/spine/engine.ts` | `168-174`, `1035-1056` | `registerModule()` also writes unnamespaced guard key; `getProcessByEntity()` has hardcoded `altType` ternary chain for 5 entity types (`EMPLOYMENT_APP`, `COMPENSATION_PAYROLL`, `RNR_*`). | Index `entityTypeAliases` declared on `FlowDefinition` / `WorkflowModulePlugin` inside registry so `getProcessByEntity` resolves any alias generically. |
| `src/core/workflow/spine/guards.ts` | `289-869`, `913-952` | `GUARDS` registry contains ~33 dynamic imports to module guard files; `antiDuplicationSigned` (`312-405`), `adjacentConcurrenceSigned` (`497-574`), `hasAdjacentCollieries` (`582-627` direct `client.acq_proposal.findUnique`), `evaluatePreForwardRequirements` (`854-869`); `buildKnownEdgeDomains` (`913-952`) couples core to `STEP_GROUPS_CONFIG` & `PHASE_EDX_REQUIREMENTS`. | Move module guards solely into each module's `plugin.guards` (resolved via `${flowCode}:${guardName}`). Keep only truly cross-cutting core guards (`checklistSatisfied`, `milestoneRecorded`, `signedDocumentUploaded`, `edxOutcomeSatisfied`) in `src/core/workflow/guards/`. |
| `src/core/workflow/services/TransitionRouter.ts` | `112-399`, `409-420`, `828-883`, `920-922`, `968-997`, `1171-1207`, `1210-1244` | `loadEntityScope` (288 lines) directly queries `compensation_payroll`, `payroll`, `paf_family`, `application`, `plot_allotment`, `colony`, `acq_proposal`; `loadLastForwardIntoActor` hardcodes `CHECKABLE_ENTITY_TYPES` & reads legacy `db.timeline_event`; `resolveRoute` special-cases `RNR_ALLOTMENT`, `RNR_COLONY` (`db.colony`), `COMPENSATION_PAYROLL`, `'CROSS_COLLIERY_VERIFICATION'`, `db.mine`; `validateConcurrenceReturnActor` is M2-only; `resolveDefaultMachineCode` is a 35-line `switch`. | Delegate scope loading to `plugin.resolveScope(entityId, entityType)`, multi-target config to `StateDefinition.multiTarget` + `plugin.resolveMultiTargetRecipients`, last-forward lookup to `public.workflow_action`, and machine code resolution to `resolveFlow(...)`. |
| `src/core/workflow/services/WorkflowHeaderService.ts` | `85-158`, `178-188`, `214`, `252` | Hardcoded fallback queries for `EMPLOYMENT_APPLICATION` (including silent `db.process.create` on GET!), `POSSESSION_RECORD`, `COMPENSATION_PAYROLL`; numbered Tailwind classes (`bg-warning-100`, etc.) violating `DEC-62`; default `'Surveyor'` role (`214`); `meta?.targetRole \|\| meta?.actorRole` bug (`252`). | Delegate missing/bootstrap entity state to `plugin.resolveState`; read `assignedRole`, `label`, `uiVariant` from `FlowDefinition.states[state]` with semantic `DEC-62` colors; fix `actorRole` precedence (`meta?.actorRole \|\| actorFromUser \|\| 'Officer'`). |
| `src/core/workflow/services/WorkflowRepairService.ts` | `49-117` | Hardcoded `if/else if` importing `LandAcqWorkflowService`, `PafWorkflowService`, and querying `db.application`; rejects all other modules. | Use `plugin.resolveState(entityId, entityType)` + `WorkflowSpineEngine.syncOrRepairProcess` generically for every registered module. |
| `src/core/workflow/services/WorkflowSnapshotQueryService.ts` | `133`, `150-153`, `169-174`, `185-201` | Evaluates `GUARDS[guardName]` without `${proc.flow_code}:${guardName}` namespace; drops `res.pendingItems`; inline `.toLowerCase() ===` role matching (`172-174`); `isMultiTargetState` assumes `areaCds` from `mine` codes. | Use `resolveGuard(proc.flow_code, guardName, engine)`; convert `res.pendingItems` into `WorkflowPendingAction[]`; use `RoleHierarchyResolver.matches` / `hasRole`; drive multi-target via `StateDefinition.multiTarget`. |
| `src/core/workflow/services/WorkflowFallbackSnapshotService.ts` | `116`, `143-148`, `254-566`, `533` | Unnamespaced `GUARDS[guardName]`; hardcodes `milestoneRecorded` & `antiDuplicationSigned` capability flags (`143-148`); 310-line entity `if/else if` block querying 7 module tables; imports `EMPLOYMENT_STATES`; **bug at `465,479`** (`isTerminal` true when `proc.state === 'DRAFTING'`). | Use `resolveGuard(...)`, `StateDefinition.isTerminal`, `plugin.resolveState()`, and `plugin.getSnapshotFallbackData()`. Derive capabilities from flow actions & edge metadata. |
| `src/core/workflow/services/ManualMilestoneService.ts` | `106-108`, `128-130`, `323-325`, `384-387`, `547-574`, `646-676`, `722-724` | Hardcodes `['acq_proposal', 'proposal']`; hardcodes 4 terminal states (`['PUBLISHED','REJECTED','CLOSED','ARCHIVED']`) missing `APPOINTED`, `AWARD_PUBLISHED`, `RNR_AWARD_APPROVED`, `SIGNED_LOCKED`, `PAF_LOCKED`; hardcodes `SEC_`/`DEED_`/`DP_DEED_` prefix and `LAND_SCHEDULE_*` union; directly calls `proposalMilestoneProgressionService`. | Derive terminal states from `FlowDefinition.states[s].isTerminal`; resolve entity aliases from plugin registry; emit milestone event to `plugin.onMilestoneRecorded(event, tx)`. |
| `src/core/workflow/services/ProposalMilestoneProgressionService.ts` | `17-18`, `78`, `169-199` | Imports `freezeAcquisitionBaselineUseCase` and `openClaimsWindowUseCase` from `src/modules/land-acquisition/` directly inside core (`DEC-2` violation); hardcodes `'proposal'\|'acq_proposal'` and M2 milestone codes (`SECTION_9_NOTIFIED`, etc.). | Move M2 progression logic into `landAcquisitionPlugin.onMilestoneRecorded` inside `src/modules/land-acquisition/workflow/`; retire or convert core class to generic event dispatcher. |
| `src/core/workflow/services/AssignmentService.ts` | `50-96` | Directly queries `acq_proposal.cross_colliery_cds`. | Delegate to `plugin.resolveScope()` / multi-target scope metadata. |
| `src/core/workflow/services/resolveCurrentState.ts` | `38-99`, `105-195` | `STEP_GROUP_TO_STATE_MAP` hardcodes step-group -> state mapping; defaults `entityType` to `ACQ_LAND_SCHEDULE`. | Remove default fallback; check `public.process` first, then `plugin.resolveState()`. |
| `src/core/workflow/services/WorkflowReturnInvalidationService.ts` | `54-61` | Regex heuristics (`includes('DIRECT')`, `includes('RFCTLARR')`) to pick flow definition. | Call `resolveFlow(flowCode)` / `engine.getFlow(flowCode)` directly. |
| `src/core/workflow/sections/SectionRegistry.ts` | `1-573` | Static initializer registers M2 proposal sections and `evaluateProposalGate` inside core. | Allow modules to register section providers via plugin/DI instead of static M2 imports in core. |
| `src/core/workflow/guards/EdxOutcomeGuard.ts` | `1-330` | Hardcodes `PHASE_EDX_REQUIREMENTS`, `RETURN_TARGETS_BY_PHASE`, `MICRO_TO_MACRO_MAPPING` for M2 land acquisition. | Move M2 EDX table to `land-acquisition` config/plugin or pass requirement table via flow/guard config. |
| `src/application/use-cases/workflow/spine/CheckReadinessUseCase.ts` | `86-126`, `150`, `192`, `209-215` | Hardcoded queries for `application`, `compensation_payroll`, `form_i_claim`; uses `FLOWS[proc.flowCode]` (misses dynamic engine flows); looks up `GUARDS[guardName]` without `${flowCode}:` namespace; drops `res.pendingItems`. | Use `engine.getFlow(proc.flowCode) ?? resolveFlow(...)`; use `plugin.resolveState()` for uninitialized entities; call `resolveGuard(proc.flowCode, guardName, engine)`; return `pendingItems` & `blockers`. |
| `src/application/use-cases/workflow/spine/GetAvailableRoutesUseCase.ts` | `174` | Looks up `GUARDS[guardName]` without `${proc.flowCode}:${guardName}` namespace (`106` already checks `this.engine.getFlow` fallback). | Use `resolveGuard(proc.flowCode, guardName, this.engine)`. |
| `src/application/use-cases/workflow/spine/GetInboxUseCase.ts` | `42`, `142` | Calls static `resolveFlow(proc.flow_code)` directly — misses custom flows registered solely on `WorkflowSpineEngine`. | Use `this.engine.getFlow(proc.flow_code) ?? resolveFlow(proc.flow_code)`. |
| `src/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase.ts` | `19-22`, `250-280`, `362-363`, `372-454` | Hardcodes `GENERIC_MODULE_CODES` (`LAND_SCHEDULE`, `COMPENSATION_PAYROLL`); fallback checklist/milestone queries omit `entity_type`; `actorRole` bug (`meta?.targetRole \|\| meta?.actorRole`). | Remove `GENERIC_MODULE_CODES` gate (use plugin registry); filter fallback queries by `{ entity_type, entity_id }`; fix `actorRole` fallback order (`meta?.actorRole`). |
| `src/core/checklist/usecases/GetChecklistStatusUseCase.ts` | `40-436`, `566-785` | Massive M2/M3/M5/M14 stage maps (`CBA_STAGE_MAP`, `EMPLOYMENT_STAGE_MAP`, etc.), regex heuristics, `INVOLVEMENT_EMPLOYMENT_COUNT`, `FORM_V`/`FORM_VI`, `FORM_VII` `adjacent_mine_cds` cloning inside core checklist engine. | Use `FlowDefinition.states[state].checklistStage` + `plugin.getChecklistStageMapping()` + module checklist context adapters. |
| `src/core/checklist/services/ChecklistVerificationService.ts` | `35-77`, `147-405` | Hardcodes `POSSESSION_CBA_CHK_02/05/06` & `PossessionFactAdapter` for M5. | Register machine-verification fact adapters via module plugin/checklist registry. |
| `src/app/api/workflow/route-preview/[moduleCode]/[entityType]/[entityId]/route.ts` | `33-41`, `45-61`, `66-276`, `295-385`, `326-333`, `432-513` | Hardcoded permission array (`33-41`); hardcoded 7-entry `allowedEntities` (`45-61`); 210 lines of entity Prisma queries (`66-276`); no `intent=reject` support (`295-385`); hardcoded return targets (`326-333`); 80 lines of fallback state queries (`432-513`). | Check `plugin.viewPermissions`; resolve scope/state via `plugin.resolveScope` & `plugin.resolveState`; handle `intent=reject` generically via flow `REJECT` edges + `toState.isTerminal`. |
| `src/app/api/workflow/transition/route.ts` | `19`, `111-115`, `172`, `213`, `232-264` | `action: z.enum(['FORWARD','RETURN','PEER_FORWARD'])` omits `'REJECT'`; inline `hasAnyRole(auth.user, ['director','cmd','board'])`; explicitly excludes `'REJECT'`; directly inserts `manual_milestone` `'FORM_VII_CONCURRENCE'` inside route handler! | Add `'REJECT'` to schema; move concurrence milestone emission to `landAcquisitionPlugin.onTransition`; honor `DEC-56` offline authority boundary via `RoleHierarchyResolver` / permissions. |
| `src/app/api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/route.ts` | `42-53` | Hardcodes `GM_LRE`, `LAND_OFFICER_LRE`, `AREA_OFFICE` precedence to pick `userRole`. | Resolve role via `RoleHierarchyResolver` against current `StateDefinition.assignedRole` / user roles. |
| `src/app/api/workflow/header-summary/route.ts`, `inbox/route.ts`, `states/route.ts`, `routing-action/[id]/route.ts`, `routing-history/route.ts`, `spine/route/route.ts` | top-level guards | Hardcoded static permission arrays (e.g., missing `disbursement.view`, future modules) and inline `['director','cmd','board']` in `spine/route/route.ts:74` & `routing-action/[id]/re-execute/route.ts:32`. | Derive allowed view/action permissions dynamically from `getAllRegisteredPluginViewPermissions()` in registry. |
| `src/shared/schemas/workflow-action.schema.ts` | `10-17` | `WORKFLOW_ACTION_TYPES` has `FORWARD`, `RETURN`, `CLAIM`, `UNCLAIM`, `REQUEST_REVIEW`, `ADVISORY_RESPONSE` — omits `'REJECT'`. | Add `'REJECT'` to `WORKFLOW_ACTION_TYPES`. |
| `src/shared/components/coalrr/workflow/GenericWorkflowHeroHeader.tsx` | `446-530` | Renders only Forward / Return / Request Review buttons; no Reject action. | Render `Reject` button when current state's available routes include an allowed `action === 'REJECT'` edge. |
| `src/shared/components/coalrr/workflow/GenericWorkflowActionCenter.tsx` | `321-351` | Only supports Forward / Return / Request Review actions. | Support flow-driven `REJECT` trigger alongside existing actions. |
| `src/shared/components/coalrr/workflow/UnifiedRoutingActionDialog.tsx` | `173-179`, `244-249`, `293-303`, `384`, `482-560`, `613`, `629`, `689-733` | Only 3 action pills (`FORWARD`, `RETURN`, `REQUEST_REVIEW`); `isRoutingPreviewSupported` hardcodes 5 entity types; `isAcqProposal` fetches `/api/proposals/${id}/sections` & renders M2 preflight badges (`BR-9 Balanced`, `Form-XVI`); hardcodes `['employment']` query invalidation & `'DRAFTING'` fallback target. | Derive available action pills (including `REJECT`) purely from `spineRoutes`; drive preflight/section check via generic snapshot/readiness `pendingItems`; hide recipient picker when `toState.isTerminal`; remove module-specific allowlists. |
| `src/shared/components/coalrr/workflow/StageProgressLine.tsx` & `UnifiedWorkflowTimeline.tsx` | `StageProgressLine:33-60,178-216`; `Timeline:347-415` | Both hardcode `WORKFLOW_STATES.POSSESSION` (`INCOMPLETE`, `REJECTED`, `CAPTURED`) for exception-branch stepper rendering. | Read `phase_category: 'EXCEPTION' \| 'MAIN' \| 'TERMINAL'` and `branchAnchorState` from flow state metadata. |
| `src/shared/components/coalrr/views/WorkflowInboxView.tsx` | `64-76` | Hardcodes `ALL_MODULES` static array instead of reading module metadata from workflow registry/config endpoint. | Fetch or derive module tabs from `/api/workflow/config` / `MODULE_CODES`. |

---

## 3. Existing `WorkflowModulePlugin` Registrations (9 Module Directories / 15 Plugins)

All existing implementations in `src/modules/*/workflow/index.ts` (registered in `src/core/workflow/spine/registry.ts:54-92` & `src/infrastructure/di/modules/workflow.di.ts:1-41`):

| Module Directory | Exported Plugin(s) | `moduleCode` | `flowCode`(s) | Current Hooks Used |
|---|---|---|---|---|
| `src/modules/land-acquisition/workflow/index.ts` | `landAcquisitionCbaPlugin`, `landAcquisitionDpPlugin`, `landAcquisitionRfctlarrPlugin` | `LAND_SCHEDULE` | `LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR` | `guards`, `onTransition` |
| `src/modules/employment/workflow/index.ts` | `employmentPlugin` | `EMPLOYMENT_APP` | `EMPLOYMENT_APP` | `guards`, `onTransition`, `onReturn` |
| `src/modules/payrolls/workflow/index.ts` | `payrollPlugin`, `payrollDpPlugin` | `COMPENSATION_PAYROLL` | `COMPENSATION_PAYROLL`, `COMPENSATION_PAYROLL_DP` | `guards`, `onTransition` |
| `src/modules/claims/workflow/index.ts` | `claimsPlugin` | `FORM_I_CLAIM` | `FORM_I_CLAIM` | `guards` (`{}`) |
| `src/modules/rnr-payrolls/workflow/index.ts` | `rnrPayrollPlugin`, `rnrAllotmentPlugin`, `rnrColonyPlugin` | `RNR_PAYROLL`, `RNR_ALLOTMENT`, `RNR_COLONY` | `RNR_PAYROLL`, `RNR_ALLOTMENT`, `RNR_COLONY` | `guards`, `onTransition` |
| `src/modules/possession/workflow/index.ts` | `possessionPlugin` | `POSSESSION` | `POSSESSION` | `guards` (`{}`), `onTransition` |
| `src/modules/paf/workflow/index.ts` | `pafFamilyPlugin`, `pafCensusPlugin` | `PAF_CENSUS` | `PAF_FAMILY`, `PAF_CENSUS` | `guards` (`{}`), `onTransition` |
| `src/modules/disbursement/workflow/index.ts` | `disbursementPlugin` | `DISBURSEMENT` | `DISBURSEMENT` | `guards` |
| `src/modules/project-master/workflow/index.ts` | `projectMasterPlugin` | `PROJECT_MASTER` | `PROJECT_MASTER` | `guards` (`{}`) |

*(Note: `document-engine` uses document/signature templates rather than a `WorkflowModulePlugin` entry in `MODULE_PLUGINS`.)*

---

## 4. Proposed Generic `WorkflowModulePlugin` & `FlowDefinition` SPI Contract (`DEC-2` Compliant)

All interfaces live in `src/core/workflow/spine/types.ts` with **zero Prisma imports**. Module plugins wire repository/DI adapters inside `src/modules/<mod>/workflow/`.

```ts
// ── Structured Guard Result (backward compatible) ──────────────────────────
export interface GuardPendingItem {
  code: string
  label: string
  category: 'DOCUMENT' | 'SIGNATURE' | 'CHECKLIST' | 'MILESTONE' | 'DATA' | 'PREREQUISITE'
  targetType?: string
  targetCode?: string
  requiredRole?: string
  actionHint?: string
  href?: string
}

export interface GuardResult {
  passed: boolean
  reason?: string
  metadata?: Record<string, unknown>
  blockers?: GuardBlocker[]
  pendingItems?: GuardPendingItem[]
}

// ── Scope & State SPI Contracts (Zero Prisma in Core) ──────────────────────
export interface EntityScopeContext {
  entityId: string
  entityType: string
  moduleCode: string
  areaCd?: string | null
  mineCd?: string | null
  projectId?: string | null
  acqModeId?: number | null
  crossCollieryCds?: string[]
  metadata?: Record<string, unknown>
}

export interface EntityStateResolution {
  state: string
  flowCode?: string
  acqModeId?: number | null
  isInitialized: boolean
  metadata?: Record<string, unknown>
}

export interface WorkflowHeaderEntityMeta {
  title?: string
  subtitle?: string
  referenceCode?: string
  metadata?: Record<string, unknown>
}

export interface MultiTargetConfig {
  kind: string                     // e.g. 'CROSS_COLLIERY'
  scopeArrayField?: string         // e.g. 'crossCollieryCds'
  milestoneType?: string           // e.g. 'FORM_VII_CONCURRENCE'
  completionRule?: 'ALL' | 'ANY'
}

// ── Flow State & Definition Extensions ─────────────────────────────────────
export interface StateDefinition {
  code: string
  label: string
  assignedRole?: string
  tier?: 'UNIT' | 'AREA' | 'HQ'
  checklistStage?: string
  stepOrder?: number
  stepGroup?: string
  isInitial?: boolean
  isTerminal?: boolean
  phase_category?: 'MAIN' | 'EXCEPTION' | 'TERMINAL'
  branchAnchorState?: string
  uiVariant?: 'default' | 'info' | 'warning' | 'success' | 'danger'
  multiTarget?: MultiTargetConfig
  allowedActions?: readonly WorkflowActionType[]
}

export interface FlowDefinition {
  code: string
  moduleCode: string
  entityType: string
  entityTypeAliases?: readonly string[]
  initialState: string
  defaultReturnTarget?: string
  terminalStates: readonly string[]
  states: Record<string, StateDefinition>
  transitions: readonly TransitionEdge[]
}

// ── Plugin SPI Contract ────────────────────────────────────────────────────
export interface WorkflowModulePlugin {
  moduleCode: string
  flowCode: string
  flow: FlowDefinition

  /** Canonical + legacy entity types owned by this plugin */
  entityTypes?: readonly string[]
  /** RBAC permissions granting read access to /api/workflow/* for this module */
  viewPermissions?: readonly string[]
  /** RBAC permissions granting transition/action access (optional override) */
  actionPermissions?: readonly string[]

  /** Namespaced module guards (registered as `${flowCode}:${name}`) */
  guards?: Record<string, GuardFn>

  /** Resolve flowCode dynamically when one module has multiple modes (e.g. CBA vs DP) */
  resolveFlowCode?(ctx: {
    entityId: string
    entityType?: string
    acqModeId?: number | null
    metadata?: Record<string, unknown>
  }): Promise<string> | string

  /** Resolve organizational scope (areaCd, mineCd, projectId, crossCollieryCds) */
  resolveScope?(entityId: string, entityType: string): Promise<EntityScopeContext | null>

  /** Resolve domain entity state when public.process row is absent or out-of-sync */
  resolveState?(entityId: string, entityType: string): Promise<EntityStateResolution | null>

  /** Resolve optional domain header metadata (title, subtitle, referenceCode) */
  resolveHeaderMetadata?(entityId: string, entityType: string): Promise<WorkflowHeaderEntityMeta | null>

  /** Provide domain-specific fallback fields for WorkflowFallbackSnapshotService */
  getSnapshotFallbackData?(entityId: string, entityType: string): Promise<Record<string, unknown> | null>

  /** Optional multi-target recipient override (replaces hardcoded mine/area queries) */
  resolveMultiTargetRecipients?(ctx: {
    entityId: string
    entityType: string
    targetState: string
    scope: EntityScopeContext
  }): Promise<Array<{ targetKey: string; areaCd?: string | null; mineCd?: string | null }>>

  /** Optional checklist stage mapping hook (replaces GetChecklistStatusUseCase static maps) */
  getChecklistStageMapping?(): Record<string, { stage: string; order: number; label?: string }>

  /** Optional summary sections provider (replaces hardcoded /api/proposals/:id/sections in UI) */
  getSectionsSummary?(entityId: string): Promise<Array<{ code: string; label: string; complete: boolean }>>

  getCustomTasks?(context: GuardContext): Promise<WorkflowTaskCompleted[]> | WorkflowTaskCompleted[]
  onTransition?(action: WorkflowActionDTO, tx: unknown): Promise<void>
  onReturn?(action: WorkflowActionDTO, tx: unknown): Promise<void>
  onMilestoneRecorded?(event: {
    entityType: string
    entityId: string
    milestoneType: string
    userId: number
    metadata?: Record<string, unknown>
  }, tx: unknown): Promise<void>
}
```

### Canonical Guard Resolution Order
Replace every raw `GUARDS[guardName]` lookup with a single shared helper `resolveGuardFn(flowCode, guardName, engine?)`:
1. `engine?.getGuard(`${flowCode}:${guardName}`)` or `GUARDS[`${flowCode}:${guardName}`]` (plugin-namespaced guard — primary SPI)
2. `engine?.getGuard(guardName)`
3. `GUARDS[guardName]` (global core/shared guards: `checklistSatisfied`, `milestoneRecorded`, `signedDocumentUploaded`, `edxOutcomeSatisfied`)

---

## 5. Generic Flow-Driven `REJECT` Restoration Architecture

Every flow that supports rejection already defines `action: 'REJECT'` transitions with `requiredRoles`, optional `guards`, `to: <TERMINAL_REJECTED_STATE>`, and `metadata: { label, variant: 'danger' }`. Restoring `REJECT` end-to-end requires coordinated, purely flow-driven updates:

1. **Schema (`src/shared/schemas/workflow-action.schema.ts:10-17`):**
   - Add `'REJECT'` to `WORKFLOW_ACTION_TYPES`.
2. **Legacy Transition API (`src/app/api/workflow/transition/route.ts:19,172,213`):**
   - Add `'REJECT'` to `WorkflowTransitionSchema.action`.
   - When `action === 'REJECT'`, find matching edge with `t.action === 'REJECT'` from current state, enforce `BR-29` justification (`>= 20` chars), authorize role/permission via `RoleHierarchyResolver` + `hasPermission`, and execute through `WorkflowSpineEngine.route(...)`.
3. **Spine Route & Availability (`src/core/workflow/spine/engine.ts`, `GetAvailableRoutesUseCase.ts`):**
   - Ensure `GetAvailableRoutesUseCase` evaluates `REJECT` edges for the current user (roles/permissions + edge guards) and tags `isTerminal: Boolean(flow.states[edge.to]?.isTerminal)`.
   - Ensure `WorkflowSpineEngine.executeRoute` (`368-406`) runs `onTransition` hook and releases claim on terminal `REJECT`.
4. **Route Preview API (`src/app/api/workflow/route-preview/[moduleCode]/[entityType]/[entityId]/route.ts:295-385`):**
   - Support `intent=reject`: locate the outgoing `REJECT` edge from `currentState`, verify target state `isTerminal`, and return `{ machineCode, targetState, isTerminal: true, targetGroups: [], desks: [], assignees: [], warnings: [], isAuto: true }` cleanly instead of rejecting with empty-assignee errors.
5. **UI Header, Action Center & Dialog (`GenericWorkflowHeroHeader.tsx`, `GenericWorkflowActionCenter.tsx`, `UnifiedRoutingActionDialog.tsx`):**
   - **Zero hardcoded state checks:** derive `rejectRoutes = availableRoutes.filter(r => r.action === 'REJECT' && r.canExecute)` (or `r.action === 'REJECT'` to show disabled reason).
   - Render destructive `Reject` button in Hero Header & Action Center ONLY when `rejectRoutes.length > 0`.
   - In `UnifiedRoutingActionDialog`:
     - Add `'REJECT'` pill to the Action Selector dynamically when `spineRoutes` includes `action === 'REJECT'`.
     - When `selectedAction === 'REJECT'` and `targetStateDef?.isTerminal`: skip `/api/workflow/route-preview` recipient selection (show terminal rejection confirmation banner + `BR-29` `>= 20`-char justification box).
     - Submit `{ processId / entityType / entityId, action: 'REJECT', toState, justification }` to `/api/workflow/spine/route`.

---

## 6. Verification Plan: Pending-Task Reporting, Timeline & Claim History

### Pending-Task Reporting (`CheckReadinessUseCase`, `WorkflowSnapshotQueryService`, `WorkflowFallbackSnapshotService`)
- **`CheckReadinessUseCase.ts`:**
  - Fix line `150`: change `FLOWS[proc.flowCode]` -> `this.engine.getFlow(proc.flowCode) ?? resolveFlow(proc.flowCode)`.
  - Fix line `192`: change `GUARDS[guardName]` -> `resolveGuardFn(proc.flowCode, guardName, this.engine)`.
  - Fix lines `86-126`: remove hardcoded `application` / `compensation_payroll` / `form_i_claim` queries; invoke `plugin.resolveState(entityId, entityType)`.
  - Propagate `res.pendingItems` alongside `res.reason` and `res.blockers` in the readiness payload.
- **`GetAvailableRoutesUseCase.ts:174` & `GetInboxUseCase.ts:42,142`:**
  - Use `resolveGuardFn(proc.flowCode, guardName, this.engine)` and `this.engine.getFlow(proc.flow_code) ?? resolveFlow(proc.flow_code)`.
- **`WorkflowSnapshotQueryService.ts`:**
  - Use `resolveGuardFn(proc.flow_code, guardName, engine)` (`133`); map `res.pendingItems` into `WorkflowPendingAction[]` (`150-153`); replace inline `.toLowerCase()` role equality (`172-174`) with `RoleHierarchyResolver.matches` / `hasRole`.
- **`WorkflowFallbackSnapshotService.ts`:**
  - Fix `DRAFTING` terminal bug (`465,479`) by computing `isTerminal` strictly from `Boolean(flow.states[stateCode]?.isTerminal)`.
  - Replace the 310-line entity switch (`254-566`) with `plugin.resolveState()` + `plugin.getSnapshotFallbackData()`.

### Timeline & Claim History (`WorkflowSpineEngine`, `GetWorkflowHistoryUseCase`, `TransitionRouter`)
- **`WorkflowSpineEngine.route()` (`engine.ts:882-896`):** Preserves single-writer advisory transaction lock, `tasks_completed` JSONB snapshot, `onTransition`/`onReturn` in-tx hooks, and automatic claim release (`claimed_by: null` unless `targetUserId` or `isRecallToPreviousState`).
- **`GetWorkflowHistoryUseCase.ts`:**
  - Fix `actorRole` attribution bug (`362-363`, also in `WorkflowHeaderService.ts:252`): resolve `meta?.actorRole ?? actorUserRole ?? 'Officer'` rather than `meta?.targetRole`.
  - Scope fallback `checklist_submission` & `manual_milestone` queries (`250-280`, `372-454`) by `{ entity_type, entity_id }` (or entityType aliases) instead of `entity_id` alone.
  - Remove `GENERIC_MODULE_CODES` allowlist (`19-22`) so every plugin module uses canonical `public.workflow_action` history.
- **`TransitionRouter.ts:409-420` (`loadLastForwardIntoActor`):** Migrate from legacy `db.timeline_event` (`PHASE_TRANSITION`) to `db.workflow_action` (`FORWARD` / `to_state`) scoped by `process_id`.

---

## 7. Checklist, Section & Milestone Decoupling

1. **`GetChecklistStatusUseCase.ts` & `ChecklistVerificationService.ts`:** Move `CBA_STAGE_MAP`, `RFCTLARR_STAGE_MAP`, `DP_STAGE_MAP`, `EMPLOYMENT_STAGE_MAP`, `PAYROLL_STAGE_MAP`, regex stage matching, `FORM_V`/`FORM_VI`/`FORM_VII` logic, and `PossessionFactAdapter` into module-provided adapters/plugin hooks (`plugin.getChecklistStageMapping()`, registered fact adapters in DI). Resolve current state's checklist stage from `FlowDefinition.states[state].checklistStage`.
2. **`ManualMilestoneService.ts` & `ProposalMilestoneProgressionService.ts`:** Derive terminal state checks from `flow.states[state]?.isTerminal`; replace `['acq_proposal', 'proposal']` entity aliasing with plugin registry aliases; replace direct `ProposalMilestoneProgressionService` cross-module import with `plugin.onMilestoneRecorded(event, tx)`.
3. **`SectionRegistry.ts` & `EdxOutcomeGuard.ts`:** Register module section evaluators and EDX requirement tables from module bootstrap/DI instead of static imports in `src/core/workflow/`.

---

## 8. Affected Callers & Test Suites

### External Callers Requiring Signature Preservation or Coordinated Updates
- **API Routes (`src/app/api/**`):** `proposals/[id]/checklist`, `proposals/[id]/workflow-header`, `checklists/status`, `workflow/header-summary`, `workflow/route-preview/[moduleCode]/[entityType]/[entityId]`, `workflow/snapshot/[moduleCode]/[entityType]/[entityId]`, `workflow/spine/*`, `workflow/transition`, `workflow/inbox`, `workflow/states`, `workflow/routing-action/[id]`, `workflow/routing-history`.
- **Application & DI (`src/application/**`, `src/infrastructure/di/**`):** `SubmitProposalUseCase.ts`, `core.di.ts`, `proposal.di.ts`, `workflow.di.ts`.
- **Module & Shared UI (`src/modules/**`, `src/shared/components/coalrr/**`):** `ProposalHeaderBar.tsx`, `ProposalHeaderSection.tsx`, `PafFamilyDetailView.tsx`, `ManualMilestonePanel.tsx`, `DisbursementWorkspaceView.tsx`, `EmploymentView.tsx`, `PayrollBuilderView.tsx`, `PossessionWorkspaceView.tsx`, `RnrAssetView.tsx`, `WorkflowInboxView.tsx`, `GenericWorkflowWorkspace.tsx`.

### Test Suites to Verify / Extend
- **`tests/unit/workflow/` (36 files):** Specifically `generic-module-plugin.test.ts`, `spine-engine.test.ts`, `claim-exclusivity-and-reforward.test.ts`, `route-preview.test.ts`, `workflow-snapshot-and-repair.test.ts`, `transition-router-multientity.test.ts`, `transition-router-multitier.test.ts`, `transition-router.test.ts`, `spine-endpoints.test.ts`, `forward-return-dialogs.test.tsx`, `generic-workflow-workspace.test.tsx`, `stage-progress-line.test.tsx`, `workflow-tasks-completed.test.ts`, `workflow-inbox.test.ts`, `workflow-role-matching.test.ts`, `flows.test.ts`, `resolveCurrentState.test.ts`, `RoutingHistoryRoute.test.ts`, `WorkflowReturnInvalidation.test.ts`.
- **`tests/integration/workflow/`:** `m2-to-m3-handoff.test.ts`.
- **`tests/unit/employment/` (27 files):** Especially `employment-workflow-routing.test.ts`, `employment-guards-hardening.test.ts`, `employment-di-wiring.test.ts`, `EmploymentWorkflowDiscrepancies.test.ts`, `EmploymentChecklistResolver.test.ts`, `employment-production-readiness.test.ts`.

---

## 9. Recommended Wave Decomposition (`18-01` .. `18-05`)

| Wave / Plan | Scope & Deliverables | Dependencies | Primary Verification |
|---|---|---|---|
| **`18-01`: Core Spine SPI, Namespaced Guards & Use Case Fixes** | Extend `types.ts` (`WorkflowModulePlugin`, `StateDefinition`, `FlowDefinition`, `GuardResult.pendingItems`, `EntityScopeContext` — zero Prisma); add `resolveGuardFn` + `entityTypeAliases` + dynamic flow/permission lookups to `registry.ts`, `guards.ts`, `engine.ts`; fix `CheckReadinessUseCase`, `GetAvailableRoutesUseCase`, `GetInboxUseCase`, `GetWorkflowHistoryUseCase` (`actorRole` + `entity_type` scoping). | None | `spine-engine.test.ts`, `generic-module-plugin.test.ts`, `claim-exclusivity-and-reforward.test.ts`, `flows.test.ts` |
| **`18-02`: Module Plugin Implementations (All 9 Plugin Modules)** | Implement `viewPermissions`, `entityTypes`, `resolveFlowCode`, `resolveScope`, `resolveState`, `getSnapshotFallbackData`, `onMilestoneRecorded` (moving M2 progression out of core), and `checklistStage` mappings across all 9 `src/modules/*/workflow/index.ts` module directories (15 plugins); move all module guard wrappers out of core `guards.ts` into `plugin.guards`; wire DI cleanly in `workflow.di.ts`. | `18-01` | `generic-module-plugin.test.ts`, `employment-di-wiring.test.ts`, `employment-guards-hardening.test.ts` |
| **`18-03`: Core Services & Workflow API Routes Decoupling** | Refactor `TransitionRouter.ts`, `WorkflowHeaderService.ts` (fix `DEC-62` colors & `actorRole`), `WorkflowRepairService.ts`, `WorkflowSnapshotQueryService.ts` (fix `RoleHierarchyResolver` & `pendingItems`), `WorkflowFallbackSnapshotService.ts` (fix `DRAFTING` terminal bug), `ManualMilestoneService.ts`, `ProposalMilestoneProgressionService.ts`, `AssignmentService.ts`, `resolveCurrentState.ts`, `WorkflowReturnInvalidationService.ts`, and all `/api/workflow/*` routes (`route-preview` w/ `intent=reject`, `transition` w/ `REJECT`, `header-summary`, `inbox`, `snapshot`, `states`, `spine/*`). | `18-01`, `18-02` | `route-preview.test.ts`, `workflow-snapshot-and-repair.test.ts`, `transition-router*.test.ts`, `spine-endpoints.test.ts`, `RoutingHistoryRoute.test.ts`, `milestone-claim-validation.test.ts` |
| **`18-04`: Checklist/Section Decoupling & Generic Flow-Driven `REJECT` UI** | Decouple `GetChecklistStatusUseCase.ts`, `ChecklistVerificationService.ts`, `SectionRegistry.ts`, `EdxOutcomeGuard.ts`; add `'REJECT'` to `workflow-action.schema.ts`; enable flow-driven `REJECT` in `GenericWorkflowHeroHeader.tsx`, `GenericWorkflowActionCenter.tsx`, `UnifiedRoutingActionDialog.tsx` (also remove M2 preflight/entity/invalidation/DRAFTING hardcoding); switch `StageProgressLine.tsx` & `UnifiedWorkflowTimeline.tsx` to `phase_category` + `branchAnchorState`; remove hardcoded `ALL_MODULES` in `WorkflowInboxView.tsx`. | `18-01`, `18-03` | `forward-return-dialogs.test.tsx`, `generic-workflow-workspace.test.tsx`, `stage-progress-line.test.tsx`, `workflow-ui.test.ts`, `payroll-ui-workflow.test.ts` |
| **`18-05`: Zero-Edit Synthetic Module E2E Test, Regression Suite & Docs/Memory Sync** | Add comprehensive test proving a brand-new synthetic `WorkflowModulePlugin` works across `CheckReadinessUseCase`, `GetAvailableRoutesUseCase`, `WorkflowSnapshotQueryService`, `TransitionRouter`, `route-preview`, `spine/route` (including `REJECT`, `pendingItems`, claim & history) with **zero edits** to core files; run full `vitest` workflow + employment suites & `npx tsc --noEmit`; update `docs/workflow*.md` & `.agent-memory/decisions.md`. | `18-01`..`18-04` | Full `tests/unit/workflow/`, `tests/integration/workflow/`, `tests/unit/employment/`, `npx tsc --noEmit` |
