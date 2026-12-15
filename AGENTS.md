# coalrrnextjs — Agent Rules

Stack: Next.js + Prisma + Postgres. Architecture: Clean Architecture/DDD in src/.

## ⚠️ STRICT DIRECTIVES FOR ANTIGRAVITY AGENT ⚠️
*   **MANDATORY DELEGATION:** For *every single task*, you MUST utilize a subagent. You are forbidden from executing tasks directly without delegating to a specialized subagent first.
*   **MANDATORY TOOL & MCP USAGE:** You MUST use the available skills and MCP servers for every action to ensure maximum accuracy and output quality. Do not rely on baseline knowledge if a skill or MCP server is available for the task.
*   **CONTINUOUS LEARNING & MEMORY:** You must actively learn from the ongoing development process. Memorize architectural decisions, user corrections, past mistakes, and project context to continuously improve output quality and never repeat the same error twice.
*   **ABSOLUTE RULE COMPLIANCE:** You must flawlessly follow every single rule listed below and in the `.agents/rules/` directory without exception.
*   **MANDATORY USER SCOPE BOUNDARY (binding):** Operational user login accounts in this application are strictly **`UNIT`**, **`AREA`**, and **`HQ (LRE)`**. At Corporate Headquarters (HQ), **ONLY officers of the Land & Revenue / Land & Estate (L&RE) Department and the General Manager (GM L&RE)** operate within the software. All other apex corporate authorities (Director Personnel, Director Technical, Director Finance, CMD, Corporate Board, Ministry of Coal) are strictly **OFFLINE** with zero interactive login accounts; their physical approvals, sanctions, and resolutions are recorded into the software exclusively as **Milestones** (`manual_milestone` with reference numbers, dates, and scanned PDF attachments) by operating officers. Never model CMD, Corporate Board, or Functional Directors as interactive software users or workflow transition blockers.

## MANDATORY before any code change
*   Run reuse-check skill — never create new code without checking existing first
*   **UTILS REUSE-FIRST (binding):** NEVER write a local helper that duplicates an existing shared util. Before writing ANY function, search `src/lib/utils/` (formatters, cn) and `src/shared/utils/` (plot, epoch, shared UI helpers) — if a util exists, import it. If a genuinely NEW reusable helper is needed (used in 2+ places or likely to be), ADD it to the correct utils file (`src/lib/utils/<domain>.ts` for technical formatters, `src/shared/utils/<domain>.ts` for domain display helpers) with unit tests — do NOT leave it module-local. Local copies, aliased re-imports under a colliding name (`import { X as Y }`), and god-file helpers (utils living inside types/fetch files) are FORBIDDEN.
*   Run impact-check skill on any file with dependents
*   Follow .agents/rules/architecture.md exactly

## Codebase Memory (codebase-memory-mcp)
*   ALWAYS use search_graph / trace_path / get_architecture instead of grep/glob for code discovery.
*   If codebase-memory-mcp is unavailable, state explicitly: "codebase-memory-mcp unavailable, falling back to grep — confirm before proceeding." Never fall back silently.

## Hard Rules (full detail in .agents/rules/)
*   **Architecture:** SOLID + Clean Architecture layering — architecture.md
*   **Database:** DO NOT trust seeder files for real configuration. ALWAYS check the actual DB tables for records (e.g., via script or Prisma Studio). No raw SQL outside repositories — database.md
*   **Security:** input validation, auth, secrets — security.md
*   **Package-first:** use a maintained package before building custom — package-first.md
*   **UI consistency:** reuse components, enterprise standards, no forced custom UI — ui-consistency.md
*   **Structure:** no arbitrary folders/files, temp files must be deleted — structure.md
*   **Documentation:** update docs/<module>.md after every feature — documentation.md
*   **Service layer:** no direct Prisma calls outside repositories — service-layer.md
*   **Core Service Isolation (Zero Module Hardcoding):** Plugin/Adapter SPI only; zero module branches, direct `db.<moduleEntity>` queries, or module allowlists in core/workflow infrastructure — service-layer.md & architecture.md
*   **Validation:** one zod schema per entity, shared client+server — validation.md
*   **Optimization:** think structure/perf before coding — optimization.md
*   **No Hardcoding:** absolutely NOTHING should be hardcoded statically in the code (magic strings, IDs, UI labels, limits) — always use DB, env, or config.
*   **Role & Permission Checks:** MUST use canonical `hasRole` & `hasPermission` (and their `hasAny*` / `hasAll*` variants) across the full application (client & server). Inline checks (`===`, `.includes()`, regex, or alias maps) are strictly FORBIDDEN.
*   **Translations:** every page/module must use i18n, seeded module-wise — translations.md
*   **Naming Conventions:** strict snake_case for payloads/DB, no camelCase aliases — naming-conventions.md
*   **Workflow State Naming:** strict `UPPER_SNAKE_CASE` for all workflow states/phases/stages across DB, constraints, PL/pgSQL functions, seeds, and `src/`; runtime force-matching (`dbValueToWorkflowStage` / `workflowStageToDbValue`) forbidden post-M107 — workflow-state-naming.md

## Role & Permission Verification (Single Source of Truth)
*   **Zero Inline Comparison**: NEVER perform inline checks like `user.role === 'admin'`, `user.roles?.includes(...)`, `user.permissions?.includes(...)`, or custom alias maps.
*   **Server-Side**: MUST use `hasRole(user, role)`, `hasAnyRole(user, roles)`, `hasAllRoles(user, roles)`, `hasPermission(user, permission)`, `hasAnyPermission(user, permissions)`, and `isPrivileged(user)` from `@/core/authorization/utils/auth-user-guards`.
*   **Client-Side**: MUST use `useRole()` (`hasRole`, `hasAnyRole`, `hasAllRoles`) and `usePermission()` (`hasPermission`, `hasAnyPermission`, `hasAllPermissions`) from `@/core/authorization/hooks`, or declarative UI components `<Can permission="...">`, `<CanAny permissions={[...]}>`, `<Cannot permission="...">`, `<RoleGuard role="...">` from `@/core/authorization/components`.
*   **API Route Guarding**: API routes MUST use `const auth = await authorizeApi('permission')` (or `authorizeModuleApi(module, action)`) from `@/core/authorization/middleware/authorize` which handles 401/403 responses automatically, or call `hasRole`/`hasPermission` on the session `user` before executing logic.
*   **Tiers vs Roles & Scope Boundaries**: `unit_office`, `area_office`, and `hq_office` are **tier permissions** (`tier.*`), not role names. Operational user login scopes in this application are strictly **`UNIT`**, **`AREA`**, and **`HQ`**. At the **HQ level, ONLY HQ Land & Revenue (L&RE) Department Officers and the General Manager (GM L&RE)** operate within the software. All other apex corporate authorities (Director Personnel, Director Technical, Director Finance, CMD, Corporate Board, Ministry of Coal) are strictly **OFFLINE**; no user logs in under CMD, Board, or functional Director accounts. High-level corporate sanctions (Director Consents, CMD Sanction Orders, Corporate Board Resolutions, Gazette Publications) are offline statutory actions recorded exclusively through the **Milestones** subsystem (`manual_milestone` records with reference numbers, dates, and scanned PDF attachments) by operating HQ L&RE officers and GM L&RE. Never model CMD, Corporate Board, or Functional Directors as interactive software users or workflow transition blockers. Evaluate workflow routing via `RoleHierarchyResolver.matches(role, requiredRole, permissions)` or tier permission holding, never by inventing role aliases.

## Zero Module-Specific Hardcoding in Core Service Layer — Plugin/Adapter SPI Only (binding)
1.  **Zero Module Leakage in Core/Workflow Infrastructure:** `src/core/workflow/**`, `src/core/checklist/**`, `src/application/use-cases/workflow/spine/**`, `src/app/api/workflow/**`, and `src/shared/components/coalrr/workflow/**` MUST NEVER be modified to add module-specific business logic, hardcoded `moduleCode` / `entityType` `if`/`switch` branches, direct `db.<moduleEntity>` Prisma queries, or module permission/entity allowlists.
2.  **Module Logic Lives in `src/modules/<module>/`:** All module-specific logic (guards, scope resolution, uninitialized state lookup, header/section summaries, checklist stage maps, and milestone/transition side effects) MUST live inside `src/modules/<module>/`, connected via repository-backed `WorkflowModulePlugin` / adapter interfaces defined in `src/core/workflow/spine/types.ts` and registered in `WorkflowSpineEngine` / `MODULE_PLUGINS`.
3.  **Generic Plugin/Adapter Orchestration (OCP):** Core services act strictly as generic plugin/adapter orchestrators driven by `FlowDefinition` metadata and `WorkflowModulePlugin` hooks (Open/Closed Principle).

## Do not touch
*   old_schema.prisma (deprecated)
*   .env (never read/write/print contents)

## After ANY DB/seed change
*   Explicitly list: files touched, and whether translations were updated. If skipped, state why.

## Tool Usage Transparency
*   At the start of any code discovery or pre-edit step, state which tool you used (search_graph/trace_path) or flag if falling back to grep.

## SQL delivery preference
*   When a schema change is needed, generate the raw SQL (ALTER TABLE/CREATE INDEX/etc.) for manual review and execution by the user — do NOT auto-run `prisma migrate dev` unless explicitly told to. 
*   After the user confirms they've run it manually, remind them to run `npx prisma db pull && npx prisma generate` to sync schema.prisma.

## Background jobs
*   dev=immediate, prod=BullMQ/Redis, via JobDispatcherService only — background-jobs.md

## Config
*   no hardcoded values — module-wise config files + validated env vars — config-management.md
*   MUST use exported constants (`ACQ_LAND_SCHEDULE`, `CHECKABLE_ENTITY_TYPES`, `MODULE_CODES`) everywhere in application — no raw magic strings.

## Package hygiene
*   stable, secure, maintained, enterprise-fit deps only — package-hygiene.md

---

## Agent Memory Protocol (binding)

This protocol is a mandatory governing instruction set for all AI agents operating within COALRR (`coalrrnextjs`). To eliminate architectural drift, eliminate phantom models, and maintain strict consistency across sessions, the AI must maintain the `.agent-memory/` directory as the authoritative Single Source of Truth (SSoT) for system state, database topology, business invariants, and architectural decisions.

### 1. Agent Memory Architecture (`.agent-memory/`)
- **`.agent-memory/schema-map.md`**: Single Source of Truth for database catalog topology across all 13 PostgreSQL schemas (`acquisition`, `audit`, `citizen`, `claims`, `disbursement`, `edx`, `employment`, `master`, `paf`, `payroll`, `possession`, `public`, `rnr`). Contains snapshot metadata, migration state, per-schema table registries with PK/FK/model/row mappings, compact FK naming compliance matrix, and the 5-point anomaly appendix. Generated via `scripts/audit/generate-schema-memory.ts`.
- **`.agent-memory/business-rules.md`**: Append-only registry of active business rules, statutory invariants, calculation precision formulas, and boundary gates (BR-1 through BR-20+). Rules once recorded are never deleted; modifications require formal supersession logging.
- **`.agent-memory/decisions.md`**: Append-only Architectural Decision Records (ADR DEC-1 through DEC-6+) capturing ratified platform paradigms, data boundaries, and operational guidelines.

### 2. Mandatory Pre-Edit Inspection
Before commencing any architectural, database, or domain logic task, the AI MUST:
1. Read `.agent-memory/schema-map.md` to verify current tables, primary keys, foreign keys, and model mappings in scope.
2. Read `.agent-memory/business-rules.md` to confirm active business invariants (e.g. BR-1 one job per PAN, BR-2 XOR burn, BR-6 append-only ledger, BR-9 Annexure Golden Invariant $B + C \equiv T$, BR-19 FK naming identity).
3. Read `.agent-memory/decisions.md` to align with ratified architectural decisions (e.g. DEC-1 develop-on, DEC-2 Clean Architecture layering, DEC-3 realm separation, DEC-4 DB-seeded workflows, DEC-5 JobDispatcherService).

### 3. Schema & Model Constraints
- **Zero Phantom Tables**: Never retain a model in `prisma/schema.prisma` if the corresponding physical table does not exist in the database (`PRISMA_ONLY = 0`).
- **FK Name Identity**: Every foreign key column must identically match the target PK column name ($\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$), except for approved whitelist exceptions (`parent_id`, `superseded_by`, actor tracking).
- **Read-Only Inspection**: Database inspections and audit scripts must remain strictly read-only (SELECTs / `information_schema` / `pg_catalog` only; no ALTER/DROP/UPDATE/INSERT).

### 4. Mandatory Memory Regeneration & Verification Workflow
For every change involving schema adjustments, migrations, or domain logic:
1. **Regenerate Schema Memory**: Execute `npx tsx scripts/audit/generate-schema-memory.ts` to rebuild `.agent-memory/schema-map.md` with fresh snapshot metadata and SHA256 checksum.
2. **Execute Freshness Test**: Run `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` to ensure 100% structural and cryptographic compliance.
3. **Execute Type Check**: Run `npx tsc --noEmit` to confirm zero TypeScript compilation errors.
4. **Append New Invariants**: Record any newly introduced business rule or architectural decision in `.agent-memory/business-rules.md` or `.agent-memory/decisions.md` following the append-only protocol.

> **CRITICAL DIRECTIVE**: A code or schema change without corresponding synchronization in `.agent-memory/` and passing verification tests is considered incomplete and rejected.