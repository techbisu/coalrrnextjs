---
phase: 1
plan: 2
wave: 2
depends_on:
  - "01"
files_modified:
  - src/core/checklist/registry/ChecklistContextRegistry.ts
  - src/core/checklist/services/GenericEntityContextResolver.ts
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "GenericEntityContextResolver executes zero raw SQL queries (eliminating db.$queryRawUnsafe)."
    - "ChecklistContextRegistry injects ConditionContextBuilder / FactResolver into generic context resolvers."
  artifacts:
    - "src/core/checklist/registry/ChecklistContextRegistry.ts"
    - "src/core/checklist/services/GenericEntityContextResolver.ts"
---

# Plan 1.2: Context Resolver & Fact Catalog Unification

## Objective
Eliminate raw SQL query execution (`db.$queryRawUnsafe`) in `GenericEntityContextResolver` by integrating context resolution with `FactResolver` and `ConditionContextBuilder` in compliance with Clean Architecture (DEC-2) and Repository rules (DEC-16).

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- src/core/flags/services/ConditionContextBuilder.ts
- src/core/flags/services/FactResolver.ts
- src/core/checklist/registry/ChecklistContextRegistry.ts
- src/core/checklist/services/GenericEntityContextResolver.ts
- src/core/checklist/interfaces/IChecklistContextResolver.ts

## Tasks

<task type="auto">
  <name>Refactor ChecklistContextRegistry to inject FactResolver and ConditionContextBuilder</name>
  <files>src/core/checklist/registry/ChecklistContextRegistry.ts</files>
  <action>
    Update `ChecklistContextRegistry` to support dependency injection of fact builders:
    1. Update constructor to optionally accept `conditionContextBuilder?: ConditionContextBuilder` and/or `factResolver?: FactResolver`.
    2. Provide a setter or factory method `setConditionContextBuilder(builder: ConditionContextBuilder)` for DI containers.
    3. In `getResolver(moduleCode: string)` fallback branch, pass the injected `conditionContextBuilder` to `new GenericEntityContextResolver(canonical, this.conditionContextBuilder)`.
    
    AVOID: Instantiating `GenericEntityContextResolver` without access to domain fact resolvers.
    USE: Clean dependency injection pattern per DEC-2 and container architecture.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/ChecklistConditionContextIntegration.test.ts && npx tsc --noEmit</verify>
  <done>ChecklistContextRegistry accepts and forwards ConditionContextBuilder to generic resolver instances.</done>
</task>

<task type="auto">
  <name>Refactor GenericEntityContextResolver to resolve facts via ConditionContextBuilder and eliminate raw SQL</name>
  <files>src/core/checklist/services/GenericEntityContextResolver.ts</files>
  <action>
    Purge raw SQL from `GenericEntityContextResolver.ts`:
    1. Inject `ConditionContextBuilder` (or `FactResolver`) into `GenericEntityContextResolver` constructor:
       `constructor(private readonly moduleCode: string, private readonly contextBuilder?: ConditionContextBuilder)`
    2. In `resolve(entityId: string)`:
       - If `this.contextBuilder` is present, call `await this.contextBuilder.buildContext(this.moduleCode, entityId)` to obtain domain facts.
       - If facts are obtained, return `context.getAllFacts()` or the facts dictionary.
    3. Remove the entire `db.$queryRawUnsafe` invocation (lines 64-67).
    4. For cached fallback when context builder is unavailable, query `db.checklist_entity_context.findUnique` via Prisma typed methods rather than raw SQL text.
    
    AVOID: Using `db.$queryRawUnsafe` or any string-concatenated SQL queries outside repositories.
    USE: `ConditionContextBuilder` and typed Prisma repository calls.
  </action>
  <verify>npx vitest run tests/unit/core/checklist/ChecklistConditionContextIntegration.test.ts && npx tsc --noEmit</verify>
  <done>GenericEntityContextResolver contains zero raw SQL calls and resolves context facts via ConditionContextBuilder.</done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] GenericEntityContextResolver executes zero raw SQL queries.
- [ ] ChecklistContextRegistry injects ConditionContextBuilder / FactResolver into generic context resolvers.

## Success Criteria
- [ ] All tasks verified passing with runnable commands.
- [ ] Must-haves confirmed against codebase reality.
- [ ] No regressions in TypeScript compilation or unit tests.

