# Authorization (RBAC) — Unified Model

> Living documentation for the RBAC unification work. The pre-flight eligibility
> matrix with per-site delta dispositions lives in
> [authorization-matrix-a1.md](./authorization-matrix-a1.md).

## Privilege = the wildcard permission (A2)

There is exactly **one** privilege predicate in the codebase:
`isPrivileged()` in `src/core/authorization/privilege.ts` — true iff the
subject's permission set contains `'*'` (`WILDCARD_PERMISSION` from
`src/core/config/rbac.config.ts`).

- **No role-name heuristic exists anywhere.** A role named *Sub Administrator*
  grants nothing by its name; only its grants matter. Role/permission-name
  substring matching (`includes('admin')` and friends) was removed from every
  privilege-decision site (11 server sites + client parity).
- **Privilege vs authority.** `Director` holds nearly every concrete permission
  (authority) but NOT `'*'` (privilege). Privilege is an escalation bypass;
  authority is the grant list. Consequence: `authorizeApi('*')` callers
  (`cron/process-jobs`, `checklists/clear-cache`) accept only wildcard holders.
- `AuthorizationService.isSuperAdmin()` remains as an **exact role-membership
  query** by identity key for routing/display callers — it must not be used for
  privilege decisions.
- Requesting `'*'` (`can(user, '*')`) has a defined meaning: granted iff the
  subject holds `'*'` — one wildcard semantic on both sides of the check.

## Row identity and the single-guard invariant (A10/A11)

Role row identity is the **pair `(name, guard_name)`** — enforced by the
`role_name_guard_name_key` UNIQUE(name, guard_name) constraint (verified live,
Step 0). Bare-name matching is sound **only** because exactly one guard exists:

- `SINGLE_GUARD_NAME = 'web'` (`rbac.config.ts`); every writer uses it.
- Pinned by `bun scripts/audit/rbac-drift-check.ts` (A11(b):
  `COUNT(DISTINCT guard_name) FROM role = 1`).
- **If a second guard is ever introduced:** `required_role` must become
  guard-qualified BEFORE name collision can matter. Do not rely on names never
  colliding across guards.

`role.name` is the identity key; `role.display_name` is a mutable label (A9).
No privilege decision may compare against `display_name`, and role-management
UI edits display names only.

## Hierarchy tiers are permissions (A7)

The role hierarchy is four **permission rows** granted per role as a transitive
closure by the seed (`ROLE_TIER_GRANTS` in `prisma/seed/role.seed.ts`):

| Tier permission | Closure | Seeded roles (examples) |
|---|---|---|
| `tier.unit_office` | unit | Land Clerk, Surveyor, Colliery Manager, Project Agent, Unit Officer, Deo |
| `tier.area_office` | unit + area | Area Land Officer, Area Land Cell Member, Area General Manager, Area Finance Manager, Area Officer |
| `tier.hq_office` | unit + area + hq | Land Officer LRE, GM LRE, GM Planning, GM Finance, GM Safety |
| `tier.board` | all | Director, Super Administrator |

`RoleHierarchyResolver.matches()` resolves tier requirements by permission
holding — not by name lists. There is no code-side `ROLE_HIERARCHY_CODES`
registry; the seed is the source of truth.

## Workflow required_role is routing, not authorization (A8)

`required_role` / `required_roles` values select who a task routes to:

- Tier codes (`unit_office`, `area_office`, `hq_office`, `board`) resolve via
  tier permission holding.
- Office codes (`gm_lre`, `gm_planning`, …) match **exact normalized
  `role.name`** (`[-_ ]`-folded). `Area General Manager` does NOT match
  `gm_lre` — the old substring behaviour was a bug.
- `'*'` is a **visible privileged override**: the task still shows its real
  assignee; `*` holders may execute it.
- `'all'` routes everyone. Anything else must resolve to a seeded role name —
  the drift check enforces this against **seed AND live DB** (they have drifted
  before). Values that are dead under both the old and new matchers
  (`adjacent_mine_office`, `cmd`, `director_tech`, `gm_land`, `area_gm`) are
  reported and await a business routing decision.

## Error shapes (Phase 3)

Auth failures use the shared `src/app/api/_lib.ts` helpers:

- `401` — no/invalid session (`unauthorized()`).
- `403` — authenticated but lacking the permission (`forbidden()`).
- Never `500` or `200` for an auth decision; `serverError` details stay
  server-side (no stack/PII leakage).

## Dual-Realm API Authorization (`authorizeApi` & `CITIZEN_CAPABILITIES`, DEC-61)

COALRR serves two isolated authentication realms (`coalrr_session` for internal
enterprise staff and `coalrr_citizen_session` for external citizens per `DEC-3`):

- **Fail-closed default (`allowCitizen: false`):** `authorizeApi(permission, options)`
  in `src/core/authorization/middleware/authorize.ts` rejects citizen-only
  sessions with `403 Forbidden` unless the route explicitly opts in with
  `{ allowCitizen: true }`. `authorizeModuleApi()` is strictly staff-only and
  always rejects citizen sessions with `403`.
- **Dual-realm opt-in (`{ allowCitizen: true }`):** Citizen sessions are
  evaluated strictly against `CITIZEN_CAPABILITIES`
  (`src/core/authorization/config/citizen-capabilities.config.ts`) using OR
  semantics (`perms.some(p => p !== '*' && citizenAllowedPerms.includes(p))`).
  Wildcard `'*'` is never granted to citizens, and `CITIZEN_CAPABILITIES`
  excludes enterprise-wide browse strings (`project.view`, `employment.view`,
  `disbursement.view`) in favor of citizen-scoped grants
  (`citizen.claims.view`, `citizen.documents.view`, `citizen.employment.view.own`,
  `citizen.disbursement.view.own`).
- **Zero header trust & dual-cookie isolation:** HTTP headers (`Referer`,
  `X-Pathname`) are never inspected for realm or permission decisions. When
  both `coalrr_citizen_session` and `coalrr_session` coexist, `authorizeApi()`
  logs a security warning and never merges or elevates identities.
- **Mandatory ownership enforcement:** Dual-realm routes (`GET /api/claims`,
  `GET/PATCH/PUT /api/claims/[id]`, `GET /api/claims/land-loser/lookup`,
  `/api/document-engine/workspace`, `/api/document-engine/generate`,
  `GET /api/claims/[id]/acknowledgment`) must enforce claimant ownership via
  `isCitizenClaimOwner()` (`src/shared/utils/claim.utils.ts`) and template/PAN
  scoping (`isCitizenPermittedTemplate()` in
  `src/core/config/document-engine.config.ts`) whenever
  `isCitizenAuthUser(auth.user)` is true. Staff-only enumeration routes
  (`/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`,
  `/api/projects`, `/api/projects/[id]`) enforce `{ allowCitizen: false }`.

## Org-scope enforcement (Phase 4)

`ScopeEnforcement` (`src/core/authorization/services/ScopeEnforcement.ts`):

- **List endpoints** filter INSIDE the query via `scopedWhere()` (no N+1
  post-filtering) — currently wired for claims (`form_i_claim → plot.mouza`)
  and compensation payrolls (via `acq_proposal` relation).
- **Detail/action endpoints** deny 404-class via `assertEntityInScope()`
  (existence is not confirmed to out-of-scope callers).
- HQ scope (or no scope) sees everything; scope is a visibility restriction on
  top of permission gates, never a substitute.
- **Behavior change (A6, announced):** scoped (area/unit) users now see only
  their org's claims/payrolls in list endpoints. HQ is unchanged.
- Deferred follow-up slice: detail scoping for proposals and the deep-join
  class (rnr-payrolls, disbursement, ledger, possession, milestones, dashboard).

## Permission cache freshness (TTL + admin invalidation)

`AuthorizationService.loadUserContext` caches each user's roles+permissions in
the in-process `PermissionCache`
(`src/core/authorization/cache/PermissionCache.ts`). App-level writes
(`RoleService`, `PrismaRoleRepository`, the user/role admin APIs) invalidate
eagerly — but **direct DB grant writes (seeds, manual SQL migrations) bypass
every app-level invalidator**, so without a bound a stale deny/allow can be
served until the process restarts. Two mechanisms close that gap:

- **TTL (safety net).** Entries expire after
  `securityConfig.permissionCache.ttlSeconds` (env `PERMISSION_CACHE_TTL_S`,
  default **60** seconds). After any direct grant write, the new permission
  state is picked up within one TTL window with no restart.
- **Admin invalidation (immediate).**
  `POST /api/authorization/cache` with `{ "scope": "all" }` (everyone) or
  `{ "scope": "user", "user_id": "46" }` (one user) drops cached contexts
  instantly. `GET /api/authorization/cache` returns
  `{ ttl_seconds, entries }` for ops checks. Both are gated on
  `permission.manage` (fallback `role.manage`; wildcard holders pass via the
  standard `authorizeApi` path — no inline role checks).

Notes:

- The cache Map is pinned to `globalThis` (`__coalrrPermissionCache`). This
  is load-bearing: Next.js dev (Turbopack) compiles per-route bundles, so a
  plain module-level Map yields one instance PER ROUTE and invalidations
  never reach the instances other routes read (live-verified: a stale allow
  survived an admin invalidate until the Map was globalThis-pinned).
- The cache is per-process; in a multi-process/multi-instance production
deployment the TTL is the only cross-process bound (Redis-backed cache +
pub/sub invalidation is the tracked upgrade path).
- Invalidation is still mandatory on app-level grant/revoke writes — the TTL
is a fallback for out-of-band writes, not a substitute.
- Live-verified (dev, :3000): direct-SQL grant → stale deny served; admin
`POST /api/authorization/cache {"scope":"user","user_id":"46"}` → immediate
200. Direct-SQL revoke → stale allow served; after one TTL window (no
call, no restart) the deny is served again.

## Verification

- Unit invariants: `tests/unit/core/authorization/rbac-invariants.test.ts`
  (wildcard-only privilege, exact routing, tier closure, single guard).
- Live-DB tripwires: `bun scripts/audit/rbac-drift-check.ts`
  (A5/A8/A10/A11 — exits 1 on any hard finding).
- Permission-string completeness (F5): enforced-but-unseeded strings are
  reported by the drift check; seeding them is a tracked follow-up.
