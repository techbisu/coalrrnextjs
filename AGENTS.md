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