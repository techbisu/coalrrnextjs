---
phase: 8
plan: "01"
wave: 1
depends_on: []
files_modified:
  - src/core/config/workflow-mapping.config.ts
  - src/core/workflow/services/TransitionRouter.ts
  - tests/unit/workflow/transition-router-multitier.test.ts
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Workflow mapping configuration in src/core/config/workflow-mapping.config.ts provides single source of truth for routing tiers, scope hierarchies, and operational roles."
    - "TransitionRouter.ts eliminates all raw SQL ($queryRawUnsafe) and ad-hoc string slicing in favor of typed workflow-mapping configuration."
    - "Universal multi-tier routing supports Unit <-> Unit peer, Unit -> Area, Area <-> Area peer, Area -> HQ, and Area -> Adjacent Area with GM return routing."
    - "Candidate recipient lists strictly filter by user_org_scopes (area_cd, mine_cd) and canonical tier.* permissions."
  artifacts:
    - "src/core/config/workflow-mapping.config.ts defines ROUTING_TIERS, OPERATIONAL_ROLES, and SCOPE_HIERARCHIES."
    - "src/core/workflow/services/TransitionRouter.ts implements resolveRoute and resolveMultiTargetRoute using Prisma model relations and workflow mapping."
    - "tests/unit/workflow/transition-router-multitier.test.ts validates all 5 multi-tier routing permutations and vacant desk handling."
---

# Plan 8.01: Configurable Workflow Mapping & Universal Multi-Tier Routing Service

<objective>
Establish a single-file typed workflow mapping configuration (`src/core/config/workflow-mapping.config.ts`) and refactor `TransitionRouter.ts` to deliver universal multi-tier routing across Unit, Area, HQ, and Adjacent Colliery desks. Eliminate all raw SQL queries and ad-hoc string replacements, strictly enforce `user_org_scopes` and `tier.*` permissions, and provide deterministic candidate recipient lists.

Purpose: Eradicate brittle string slicing (e.g. `officer$ -> office`, `.includes('unit')`) and raw SQL from routing resolution, ensuring fail-closed, multi-tier routing governance compliant with DEC-2, DEC-6, and BR-23.
Output: `workflow-mapping.config.ts`, refactored `TransitionRouter.ts`, and comprehensive unit tests in `tests/unit/workflow/transition-router-multitier.test.ts`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md (Phase 8 requirements)
- .agent-memory/decisions.md (DEC-2, DEC-6, DEC-40, DEC-41)
- .agent-memory/business-rules.md (BR-21, BR-23, BR-29)
- src/core/config/module-codes.config.ts
- src/core/workflow/services/TransitionRouter.ts
- src/core/workflow/flows/landAcquisition.flow.ts
</context>

<tasks>

<task type="auto">
  <name>Author Typed Workflow Mapping Configuration</name>
  <files>
    src/core/config/workflow-mapping.config.ts
  </files>
  <action>
    Create `src/core/config/workflow-mapping.config.ts` exporting:
    1. `ROUTING_TIERS`: Strongly-typed enum/object (`UNIT: 'tier.unit_office'`, `AREA: 'tier.area_office'`, `HQ: 'tier.hq_office'`, `BOARD: 'tier.board'`).
    2. `OPERATIONAL_ROLES`: Map of operational display roles to tier permissions and canonical titles (e.g., 'Surveyor', 'Colliery Manager', 'Project Agent', 'Land Clerk' -> UNIT; 'Area Land Officer', 'Area General Manager', 'Area Finance Manager' -> AREA; 'GM LRE', 'GM Planning', 'Director Technical', 'CMD' -> HQ).
    3. `ROUTING_PATTERNS`: Strongly-typed routing hops:
       - `UNIT_PEER`: Same unit mine scope (Unit <-> Unit peer review).
       - `UNIT_TO_AREA`: Unit forward to parent Area Office.
       - `AREA_PEER`: Area to adjacent Area Office.
       - `AREA_TO_HQ`: Area forward to Headquarters.
       - `CROSS_COLLIERY`: Originating Area -> Adjacent Area -> Adjacent Colliery Surveyor -> Adjacent Area GM -> Originating Area GM.
       - `RETURN`: Deterministic reverse hop memory-pinning previous forwarder.
    4. Helper functions: `resolveTierForRole(role: string): RoutingTier`, `isPeerTransition(fromTier, toTier): boolean`, `isLevelUpTransition(fromTier, toTier): boolean`.

    AVOID: Ad-hoc regex/lowercase string hacking (`str.toLowerCase().replace(/[\s\-_]+/g, '').replace(/officer$/, 'office')`).
    USE: Exact dictionary lookups and normalized constants backed by `ROUTING_TIERS` and `OPERATIONAL_ROLES`.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `src/core/config/workflow-mapping.config.ts` exports typed configurations, role-to-tier mappings, and routing pattern helpers with 0 TypeScript compilation errors.
  </done>
</task>

<task type="auto">
  <name>Refactor TransitionRouter with Multi-Tier Scoping & Zero Raw SQL</name>
  <files>
    src/core/workflow/services/TransitionRouter.ts
  </files>
  <action>
    Refactor `src/core/workflow/services/TransitionRouter.ts`:
    1. Replace `roleTier()` raw SQL query (`db.$queryRawUnsafe<Array<{ tier: string }>>`) with Prisma relations using `db.role.findFirst({ where: { name: role }, include: { role_has_permission: { include: { permission: true } } } })` or lookup against `workflow-mapping.config.ts`.
    2. Enforce strict `user_org_scopes` joining in `usersForDesk`:
       - Unit desks: require exact match on `area_cd` AND `mine_cd`.
       - Area desks: require match on `area_cd` (mine_cd null or ignored).
       - HQ desks: unscoped.
       - Cross-Colliery desks: join against adjacent `mine.area_cd` and `mine.mine_cd` for each item in `proposal.cross_colliery_cds`.
    3. Implement universal multi-tier routing logic:
       - Detect transition pattern (`UNIT_PEER`, `UNIT_TO_AREA`, `AREA_PEER`, `AREA_TO_HQ`, `CROSS_COLLIERY`, `RETURN`).
       - For Adjacent Area routing, construct bilateral desk descriptors ensuring Adjacent Area GM concurrence returns to Originating Area GM.
    4. Preserve VACANT desk semantics (when no active user holds the desk role in scope, ship `vacant: true` and surface `WAITING_ON_ASSIGNEE` without throwing fatal error).

    AVOID: `db.$queryRawUnsafe` or SQL string concatenation anywhere in the service (DEC-2).
    USE: Prisma ORM relation queries with explicit schema typings.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    `TransitionRouter.ts` compiles cleanly with zero raw SQL calls, supports all 5 multi-tier routing modes, and properly filters assignees by `user_org_scopes`.
  </done>
</task>

<task type="auto">
  <name>Author Multi-Tier Routing Unit Tests</name>
  <files>
    tests/unit/workflow/transition-router-multitier.test.ts
  </files>
  <action>
    Create `tests/unit/workflow/transition-router-multitier.test.ts` with comprehensive unit tests:
    1. Test Unit <-> Unit peer routing (Surveyor to Colliery Manager in same mine scope).
    2. Test Unit -> Area level-up routing (Colliery Manager to Area Land Officer scoped to proposal `area_cd`).
    3. Test Area <-> Area peer routing between distinct area scopes.
    4. Test Area -> HQ level-up routing (unscoped headquarters GM desks).
    5. Test Area -> Adjacent Area -> Return to Originating Area GM (DEC-41).
    6. Test vacant desk resolution and suggestion ranking.

    AVOID: Network calls or live database dependencies; mock Prisma queries using standard vitest mocks.
    USE: Explicit test scenarios matching COALRR organizational hierarchy.
  </action>
  <verify>
    npx vitest run tests/unit/workflow/transition-router-multitier.test.ts
  </verify>
  <done>
    All unit test scenarios in `tests/unit/workflow/transition-router-multitier.test.ts` pass with 100% assertions satisfied.
  </done>
</task>

</tasks>

<verification>
After all tasks complete, verify:
- [ ] `src/core/config/workflow-mapping.config.ts` exists and defines complete operational role and tier maps.
- [ ] Zero raw SQL `$queryRawUnsafe` calls exist in `src/core/workflow/services/TransitionRouter.ts`.
- [ ] `npx vitest run tests/unit/workflow/transition-router-multitier.test.ts` passes.
- [ ] `npx tsc --noEmit` reports 0 errors.
</verification>

<success_criteria>
- [ ] All tasks verified passing.
- [ ] Multi-tier routing patterns verified across Unit, Area, HQ, and Adjacent Colliery scopes.
- [ ] Zero regressions in existing workflow tests (`npx vitest run tests/unit/workflow/`).
</success_criteria>

