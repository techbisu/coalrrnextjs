# A1 — Eligibility Matrix: Old (Fuzzy) vs New (Exact) Authorization

> Review artifact for the RBAC Unification work. Generated before any Phase-2
> replacement. Every behavioral delta between the old heuristics and the new
> exact predicate is listed with an explicit disposition.
>
> Inputs: `prisma/seed/role.seed.ts` (20 canonical roles), live-DB census
> (`scripts/audit/out/db-config.json`, 20 role rows, all `guard_name='web'`).

## Roles under test (seed = live names)

| Tier grant (A7 closure) | Roles |
|---|---|
| `tier.board` (all tiers) | Director, Super Administrator |
| `tier.hq_office` | Land Officer LRE, GM LRE, GM Planning, GM Finance, GM Safety |
| `tier.area_office` | Area Land Officer, Area Land Cell Member, Area General Manager, Area Finance Manager, Area Officer (legacy) |
| `tier.unit_office` | Land Clerk, Surveyor, Colliery Manager, Project Agent, Unit Officer (legacy), Deo |
| (none) | Citizen |
| Wildcard `*` | Super Administrator **only** (new seed grant) |

## Privilege sites (old heuristic → new rule)

| # | Site | Old logic | New rule |
|---|---|---|---|
| S1 | `authorize.ts` `authorizeModuleApi` | perms has `*` **or role name contains `admin`/`super`** | `isPrivileged(user)` — `*` only |
| S2 | `PermissionResolver.hasPermission` | same as S1 | `isPrivileged(user)` |
| S3 | `AuthorizationService.can/canAny/canAll` | `isSuperAdmin` (exact role-name membership) short-circuits every check | wildcard handled by the permission set itself (`*` ∈ perms ⇒ true); role-name short-circuit removed |
| S4 | `RoleHierarchyResolver.matches` | bidirectional `includes` word lists + `admin`/`super` bypass | tier codes → `tier.*` permission hold; `*`/`all` → `isPrivileged` (visible override); everything else → exact normalized `role.name` equality |
| S5 | `ActionEligibilityResolver.evaluate` | `admin`/`super` role-substring + fuzzy permission `includes` + role-name substring for signatures | `isPrivileged` + exact permission equality + `matches()` (S4) |
| S6 | `DocumentSignatureRequirementResolver` | role-substring `admin`/`super` | `isPrivileged` |
| S7 | `GeneratedDocumentChecklistAdapter` | **permission-name** substring `admin`/`super` | `isPrivileged` |
| S8 | `files/[fileId]/download` DOCX guard | role-substring `admin/super/officer/cell` | `isPrivileged` OR exact `document.download_docx` / `document.edit` / `document.generate` |
| S9 | `document-engine/sign` | role-substring `admin/super` | `isPrivileged` OR exact signature permission |
| S10 | `document-engine/review` | role-substring `admin/super/officer/cell/manager/gm` | `isPrivileged` OR exact review permissions |
| C1 | `EnterpriseShell.tsx` nav guard | exact `'Super Administrator'` role + exact permission | `isPrivileged(user)` OR exact permission (client-safe predicate) |
| C2 | `DocumentWorkspaceModal.tsx` (×4) | role-substring lists | `isPrivileged` OR exact permission (mirrors S8/S9) |
| — | `ProposalPlotsTab.tsx` | UI tab-visibility substring (`adjacent/surveyor/admin`) | out of auth path — UI-only; tracked, unchanged in this work |
| — | `UserSelect.tsx`, `syncChecklistContext.job.ts` | text search / land-type naming | **not authorization** — no change |

## Sweep (a) — `authorizeApi('*')` callers under privileged-only semantics

| Caller | Effect of new semantics | Disposition |
|---|---|---|
| `cron/process-jobs` POST | Director loses wildcard bypass; only Super Administrator (and any future `*` holder) passes | **Accept-break** — system/ops endpoint; Director's authority is governance, not system ops. Super Admin retains access. Revisit with a dedicated `system.maintenance` permission if ops needs Director. |
| `checklists/clear-cache` POST | same | **Accept-break** — same rationale. |

Director deliberately keeps ~every concrete permission (governance reach) but
is **not privileged** (no `*`): privilege is escalation bypass, authority is
grants. Documented in `docs/authorization.md`.

## Sweep (b) — enforced-but-unseeded permission strings (F5) → hard 403 under exact matching

These strings are resolved/enforced by `PermissionResolver` and route guards
but absent from the seed, so today they only ever passed via the substring
bypass. Exact matching turns them into deny-by-default for everyone except
`*` holders (same effective result as today minus the accidental pass):

- `workflow.approve`, `claim.view|edit|approve`, `compensation.view|edit|approve`
- `land_schedule.view|edit`, `document.sign`, `proposal.sign`
- `document.download_docx`, `document.edit`, `document.generate`

**Disposition:** accept as hard-403 (bug-fix direction); the F5 seed-completeness
cleanup remains an explicit out-of-scope follow-up. No route loses access it had
by design.

## Per-site delta dispositions (only roles whose outcome CHANGES)

| Site | Old (fuzzy) outcome | New (exact) outcome | Disposition |
|---|---|---|---|
| S1/S2/S5/S6/S7 | Role `Area Land Cell Member` **passed** (contains "cell" at S10; "member" benign at others — but "admin"-family bypass at S1/S2 did not match; net: S10 passed, S1/S2 denied) | Tier-correct: cell member keeps exactly its seeded grants + `tier.area_office` | **Bug-fix** (substring accidental-grant removed) |
| S1/S2/S5/S6/S7/S8/S9/S10 | Any role whose *name* contains `officer`/`manager`/`gm`/`cell` (e.g. hypothetical `Sub Administrator (read-only)`, `Colliery Manager` at S10) gained blanket bypass | Bypass removed; access = exact grants | **Bug-fix** (the class this work exists to kill) |
| S4 | `Unit Officer` matched required role `surveyor` via word lists; `GM Safety` matched `gm_lre`? (no) — mixed | `Unit Officer` matches only exact `unit officer` / tier codes it holds (`tier.unit_office` ✓) | **Bug-fix** + tier grants make unit roles satisfy `unit_office` requirements |
| S4 (snapshot route) | `Director` matched `board` via `u.includes('director')` | `Director` holds `tier.board` ✓ — same outcome, exact mechanism | **No regression** |
| S4 | Any role containing "gm" (e.g. `Area General Manager`) matched `gm_lre`/`gm_planning` | Fails exact `gm lre` equality — `Area General Manager` is not an HQ GM | **Bug-fix** (area↔HQ confusion removed) |
| S8 (DOCX) | `Area Land Cell Member`/`Deo` passed (role contains `cell`/nothing? Deo contains neither → denied) | Denied unless exact document perms granted (they are not seeded) | **Accept-break** — DOCX stays privileged/exact-grant only |
| S3 | `Director` short-circuited every `can()` via `isSuperAdmin`? **No** — `isSuperAdmin` = exact `'Super Administrator'` role; Director never short-circuited | Unchanged for Director; Super Administrator now passes via `*` ∈ perms instead of role name | **Behavior-equal** for all seeded users |
| Wildcard request `authorizeApi('*')` | Granted to `Super Administrator` by role-name; `Director` by substring | Granted iff `*` ∈ user perms (Super Admin ✓, Director ✗) | See Sweep (a) — accept-break |
| Citizen (all sites) | Never matched any substring | Unchanged — exact grants only | **No regression** |

## Verification hooks (built in Phase 5)

1. Every seeded role name resolves through `ROLE_TIER_GRANTS` (no orphan).
2. `'Sub Administrator'`-style names grant **nothing** by name.
3. Super Administrator holds `*` in seed (and live, where reachable).
4. `COUNT(DISTINCT guard_name) = 1` from `role` (A11(b), seed + live).
5. `required_role ⊆ role.name` for workflow tasks (A8 tripwire, scoped to the
   routing guard per A11(c)).
