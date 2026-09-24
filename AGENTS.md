# coalrrnextjs — Agent Rules

Stack: Next.js + Prisma + Postgres. Architecture: Clean Architecture/DDD in src/.

## ⚠️ STRICT DIRECTIVES FOR ANTIGRAVITY AGENT ⚠️
*   **MANDATORY DELEGATION:** For *every single task*, you MUST utilize a subagent. You are forbidden from executing tasks directly without delegating to a specialized subagent first.
*   **MANDATORY TOOL & MCP USAGE:** You MUST use the available skills and MCP servers for every action to ensure maximum accuracy and output quality. Do not rely on baseline knowledge if a skill or MCP server is available for the task.
*   **CONTINUOUS LEARNING & MEMORY:** You must actively learn from the ongoing development process. Memorize architectural decisions, user corrections, past mistakes, and project context to continuously improve output quality and never repeat the same error twice.
*   **ABSOLUTE RULE COMPLIANCE:** You must flawlessly follow every single rule listed below and in the `.agents/rules/` directory without exception.

## MANDATORY before any code change
*   Run reuse-check skill — never create new code without checking existing first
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
*   **Validation:** one zod schema per entity, shared client+server — validation.md
*   **Optimization:** think structure/perf before coding — optimization.md
*   **No Hardcoding:** absolutely NOTHING should be hardcoded statically in the code (magic strings, IDs, UI labels, limits) — always use DB, env, or config.
*   **Translations:** every page/module must use i18n, seeded module-wise — translations.md
*   **Naming Conventions:** strict snake_case for payloads/DB, no camelCase aliases — naming-conventions.md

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

# AGENT DEVELOPMENT PROTOCOL

This protocol is a mandatory governing instruction set for all AI agents operating within this repository. To eliminate architectural drift, eliminate phantom models, and maintain strict consistency across sessions, the AI must maintain `MEMORY.md` as the authoritative Single Source of Truth (SSoT) for system state, database topology, and business invariants.

---

## 1. Schema Registry Requirements

Every database table across all schemas in **[DATABASE_NAME]** must be documented in `MEMORY.md` within a structured **Schema Registry**.

### Mandatory Table Entry Format
Every table entry must strictly follow this structure:
```markdown
### [SCHEMA_NAME].[TABLE_NAME]
- **Description**: [Clear 1-sentence statement of entity domain purpose]
- **Primary Key (PK)**: `[COLUMN_NAME]` ([DATA_TYPE])
- **Foreign Keys (FK)**:
  - `[FK_COLUMN]` -> `[TARGET_SCHEMA].[TARGET_TABLE]([TARGET_COLUMN])` [ON DELETE: CASCADE|SET NULL|RESTRICT]
- **Unique Invariants**: `[UNIQUE_CONSTRAINT_OR_INDEX_COLUMNS]`
- **Active State / Consumers**: [List of core repositories/use-cases consuming this table]
```

### Constraints:
- **Zero Phantom Tables**: Never retain a model in the ORM schema or data access layer if the corresponding physical table does not exist in **[DATABASE_NAME]**.
- **Bidirectional FK Auditing**: Every foreign key declared in the application layer must have its physical constraint status in **[DATABASE_NAME]** verified and recorded.
- **No Unmapped Tables**: Any table added to a migration or seed script must be immediately cataloged in `MEMORY.md`.

---

## 2. Business Logic Documentation Standards

Core business rules, state machines, and calculations must be formally captured in `MEMORY.md` under a dedicated **Business Rules Engine** section before or during feature execution.

### Documentation Requirements:
1. **State Machine Invariants**:
   - Document all legal state transitions for lifecycle-bearing entities (e.g., `Drafting -> UnderReview -> Approved -> Locked`).
   - Explicitly list lock conditions (e.g., fields made immutable upon transition).
2. **Formulae & Calculation Precision**:
   - Record mathematical definitions, rounding algorithms, monetary units, and fractional area precision thresholds.
3. **Authorization & Boundary Gates**:
   - Document permission keys, multi-tenant boundaries, and role-based action filters governing the domain logic.
4. **Integration Reactions & Jobs**:
   - Document asynchronous side effects (e.g., domain events, audit trail dispatches, background jobs) triggered by mutations.

---

## 3. The Cleanup Protocol

Before commencing any new development, refactoring, or schema modification, the AI MUST execute a **Mandatory Deprecation & Cleanup Audit**.

### Imperative Cleanup Directives:
1. **Deprecation Identification**:
   - Scan schemas and source code for deprecated markers: `_legacy`, `_old`, `_bak`, `_temp`, or obsolete prototype endpoints.
2. **Strict Ban on Redundant/Dead Code**:
   - The AI is strictly **PROHIBITED** from keeping dormant, commented-out, or superseded code "for reference."
   - If a table, column, use-case, or endpoint is replaced by a newer standard (e.g., consolidated into an SSoT entity), the superseded entity must be explicitly scheduled for deletion.
3. **Safe Removal Execution**:
   - Verify that target tables have zero live rows or that existing data is non-production/migrated.
   - Generate standalone drop DDL (e.g., `DROP TABLE IF EXISTS [SCHEMA_NAME].[TABLE_NAME] CASCADE;`).
   - Remove dead ORM models, relations, resolvers, and repositories.
   - Run typechecking and tests to confirm zero regressions before proceeding with new feature work.

---

## 4. Memory Maintenance Workflow

The AI must strictly adhere to the following sequence for every task involving architectural, database, or domain logic changes.

```
+-----------------------------------------------------------------------------------+
|  STEP 1: PRE-EDIT MEMORY INSPECTION                                               |
|  - Read MEMORY.md to understand active topology, rules, and deprecated items.     |
+-----------------------------------------------------------------------------------+
                                         │
                                         ▼
+-----------------------------------------------------------------------------------+
|  STEP 2: RUN CLEANUP PROTOCOL                                                     |
|  - Check for obsolete or superseded tables, columns, or logic in scope.           |
|  - Flag/remove dead components; confirm zero phantom models.                      |
+-----------------------------------------------------------------------------------+
                                         │
                                         ▼
+-----------------------------------------------------------------------------------+
|  STEP 3: ATOMIC MEMORY UPDATE (MANDATORY BEFORE CODE FINALIZATION)                |
|  - Update MEMORY.md with new tables, PKs, FKs, constraints, and business rules.   |
|  - Explicitly mark deprecated elements as [DEPRECATED / SCHEDULED FOR REMOVAL].   |
+-----------------------------------------------------------------------------------+
                                         │
                                         ▼
+-----------------------------------------------------------------------------------+
|  STEP 4: EXECUTE CODE & DDL CHANGES                                               |
|  - Apply schema adjustments and implement domain use-cases following clean arch.  |
|  - Sync ORM client and repository delegates.                                      |
+-----------------------------------------------------------------------------------+
                                         │
                                         ▼
+-----------------------------------------------------------------------------------+
|  STEP 5: VERIFICATION & SYNCHRONIZATION AUDIT                                     |
|  - Execute full test suite and type check (npx tsc --noEmit).                     |
|  - Confirm physical DB, ORM schema, code repositories, and MEMORY.md are synced. |
+-----------------------------------------------------------------------------------+
```

> **CRITICAL DIRECTIVE**: `MEMORY.md` must be updated **before** finalizing any commit, pull request, or user task handoff. A code change without corresponding synchronization in `MEMORY.md` is considered incomplete and rejected.