---
phase: 15
plan: "02"
type: execute
wave: 1
depends_on: []
files_modified:
  - src/core/authorization/middleware/authorize.ts
  - src/core/authorization/config/citizen-capabilities.config.ts
  - src/app/api/claims/route.ts
  - src/app/api/claims/[id]/route.ts
  - src/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase.ts
  - src/app/api/employment/route.ts
  - src/app/api/disbursement/orders/route.ts
  - src/app/api/document-engine/instances/route.ts
  - src/app/api/projects/route.ts
  - src/app/api/projects/[id]/route.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "authorizeApi() supports explicit dual-realm semantics (e.g. AuthorizeOptions { allowCitizen?: boolean } or citizen-safe OR capability matching) so citizens are never accidentally granted access to staff-only endpoints nor falsely 403-blocked on valid OR-permission arrays."
    - "CITIZEN_CAPABILITIES no longer exposes broad internal permissions (employment.view, disbursement.view, project.view) to un-scoped staff endpoints; citizen access to employment, disbursement, projects, or document instances is either strictly blocked or strictly owner-scoped."
    - "PATCH and PUT /api/claims/[id] + UpdateDraftClaimUseCase enforce strict claimant ownership (citizen_id / pan_hash / entry_by), Zod safeParse validation, and DRAFTING state guard, closing the cross-citizen overwrite IDOR."
    - "GET /api/claims removes spoofable referer.includes('/citizen') detection, replaces silent catch {} blocks with explicit error handling/logging, and separates citizen-scoped queries cleanly from staff queries."
    - "GET /api/employment, GET /api/disbursement/orders, GET /api/document-engine/instances, GET /api/projects, and GET /api/projects/[id] prevent un-scoped citizen enumeration of other citizens' PII, disbursement orders, Form-II/III instances, and internal project records."
  artifacts:
    - "src/core/authorization/middleware/authorize.ts"
    - "src/core/authorization/config/citizen-capabilities.config.ts"
    - "src/app/api/claims/route.ts"
    - "src/app/api/claims/[id]/route.ts"
    - "src/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase.ts"
    - "src/app/api/employment/route.ts"
    - "src/app/api/disbursement/orders/route.ts"
    - "src/app/api/document-engine/instances/route.ts"
    - "src/app/api/projects/route.ts"
    - "src/app/api/projects/[id]/route.ts"
  key_links:
    - "authorizeApi() option/capability policy in authorize.ts governs /api/claims, /api/claims/[id], /api/employment, /api/disbursement/orders, /api/document-engine/instances, /api/projects, and /api/projects/[id] (plus Wave 2 endpoints in Plan 15.03)."
    - "PATCH/PUT /api/claims/[id] passes actor identity & ownership context into UpdateDraftClaimUseCase (and validates via shared Zod schema from src/shared/schemas/claim.schema.ts)."
---

# Plan 15.02: Authorization Middleware, `/api/claims` & Cross-Citizen IDOR Closure

<objective>
Close critical cross-citizen IDOR and horizontal/vertical PII enumeration vulnerabilities caused by the mismatch between `authorizeApi()`'s `perms.every(...)` vs `canAny(...)`, overly broad `CITIZEN_CAPABILITIES`, spoofable `Referer` checks in `/api/claims`, missing ownership checks in `PATCH/PUT /api/claims/[id]`, and un-scoped citizen access to `/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`, `/api/projects`, and `/api/projects/[id]`.

Purpose: Guarantee strict DEC-3 realm isolation and resource-level ownership enforcement across every claims, employment, disbursement, document-instance, and project endpoint.
Output: Reconciled `authorize.ts` + `citizen-capabilities.config.ts`, IDOR-hardened claims routes & use case, and enumeration-closed staff endpoints.
</objective>

<context>
Load these files for context:
- .agent-memory/decisions.md (DEC-2, DEC-3, DEC-15, DEC-16, DEC-30)
- .agents/rules/security.md
- .agents/rules/validation.md
- src/core/authorization/middleware/authorize.ts
- src/core/authorization/config/citizen-capabilities.config.ts
- src/app/api/claims/route.ts
- src/app/api/claims/[id]/route.ts
- src/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase.ts
- src/shared/schemas/claim.schema.ts
- src/app/api/employment/route.ts
- src/app/api/disbursement/orders/route.ts
- src/app/api/document-engine/instances/route.ts
- src/app/api/projects/route.ts
- src/app/api/projects/[id]/route.ts
</context>

<tasks>

<task type="auto">
  <name>Reconcile dual-realm authorizeApi() semantics and tighten CITIZEN_CAPABILITIES</name>
  <files>
    src/core/authorization/middleware/authorize.ts
    src/core/authorization/config/citizen-capabilities.config.ts
  </files>
  <action>
    1. Update `src/core/authorization/middleware/authorize.ts`:
       - Add an optional `options?: { allowCitizen?: boolean }` parameter to `authorizeApi(permission: string | string[], options?: AuthorizeApiOptions)` (and export `isCitizenAuthUser(user)` helper or canonical `is_citizen: true` flag on `AuthorizeApiSuccess.user`).
       - Default behavior when `citizen` session is active:
         - Fix the asymmetric `perms.every(...)` vs `canAny(...)` bug! When `options?.allowCitizen === true` (or when checking citizen-allowed capabilities cleanly via `perms.some((p) => citizenAllowedPerms.includes(p))` ONLY if `options?.allowCitizen !== false`), evaluate capability matching consistently with staff OR-arrays (`some` instead of `every`), while STILL rejecting any staff-only endpoint that sets `allowCitizen: false` (or does not opt into citizen access).
         - Specifically: distinguish staff-only routes from dual-realm routes cleanly so a citizen session NEVER passes `authorizeApi(...)` on staff-only endpoints (`allowCitizen: false` or absent from `CITIZEN_CAPABILITIES`), and dual-realm endpoints explicitly pass `{ allowCitizen: true }` (or match `CITIZEN_CAPABILITIES` with `.some()` once broad internal permissions are removed from `CITIZEN_CAPABILITIES`).
         - Handle dual-session precedence cleanly: if BOTH `citizen` and `empUser` cookies exist, do NOT silently elevate or mix identities — require explicit realm separation or check `empUser` only when `options?.allowCitizen === false` and `citizen` is absent, or log a security warning when dual cookies collide.
       - Also guard `authorizeModuleApi()` explicitly against citizen sessions (`citizen` returns 403/401).
    2. Tighten `src/core/authorization/config/citizen-capabilities.config.ts`:
       - Audit and remove broad internal staff permissions from `CITIZEN_CAPABILITIES` that allowed cross-tenant/cross-citizen enumeration (`employment.view`, `disbursement.view`, `project.view`) — replace with citizen-scoped capabilities if needed (e.g. `citizen.claims.view`, `citizen.documents.view`, `citizen.employment.view.own`, `citizen.disbursement.view.own`) or keep only strict citizen-scoped permissions (`claim.view`, `claim.create`, `claim.submit`, `claim.edit`, `claim.withdraw`, `document.view`, `document.generate`, `document.save`, `document.download.own`, `grievance.*`, `pool.view.own`, `citizen.*`, `employment.apply`, `employment.form_v.submit`). Verify `prisma/seed/role.seed.ts` / `tests/unit/core/authorization/` compatibility (remember DEC-30 notes `CITIZEN_CAPABILITIES` is the SSoT shared with `role.seed.ts`; do NOT break `permission-diff` or `rbac-invariants` tests — check all references via `search_graph` before removing a string).

    AVOID: Keeping `perms.every(...)` for citizens while `authService.canAny(...)` runs for staff (breaks valid OR-arrays for citizens while failing open on single-perm internal endpoints).
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/core/authorization/authorize-api.test.ts tests/unit/core/authorization/rbac-invariants.test.ts
  </verify>
  <done>
    `authorizeApi()` supports explicit `{ allowCitizen }` control and consistent OR capability evaluation for citizens, and `CITIZEN_CAPABILITIES` no longer grants un-scoped access to internal staff endpoints.
  </done>
</task>

<task type="auto">
  <name>Harden /api/claims and close cross-citizen IDOR in PATCH/PUT /api/claims/[id] + UpdateDraftClaimUseCase</name>
  <files>
    src/app/api/claims/route.ts
    src/app/api/claims/[id]/route.ts
    src/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase.ts
  </files>
  <action>
    1. Remediate `src/app/api/claims/route.ts`:
       - Remove spoofable `const referer = req.headers.get('referer') || ''` and `const isCitizenPortal = referer.includes('/citizen')` (lines 21–22, 72)! Derive citizen vs staff context strictly from the verified session (`auth.user.is_citizen` / `getCurrentCitizen()` vs staff `getCurrentUser()`).
       - Remove silent `catch {}` blocks at lines 68, 92, 171, and 221: fail visibly (return `serverError(...)` on DB enrichment/account query failures; log structured warnings on malformed JSON `meta` rather than swallowing silently).
       - Enforce explicit dual-realm separation in `GET /api/claims`: if `citizen` (or `is_citizen`), either return citizen-scoped masked claims via `claimRepository.findByCitizen(...)` (never loading all claims into memory first and filtering in JS) OR require `authorizeApi(['claim.view', 'dashboard.view', 'project.view'], { allowCitizen: false })` if citizen traffic is migrated to `/api/citizen/claims` (coordinate cleanly with Plan 15.04's `fetchClaims()` so neither breaks!). Wait: keep citizen support safe via DB-level `claimRepository.findByCitizen()` + PII masking if `is_citizen`, while removing in-memory full-table `.filter()` OOM/leak risk and removing `referer` checks completely.
    2. Close critical cross-citizen overwrite IDOR in `src/app/api/claims/[id]/route.ts` and `src/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase.ts`:
       - In `PATCH` and `PUT /api/claims/[id]`: pass `{ allowCitizen: true }` on `authorizeApi('claim.edit', { allowCitizen: true })`, load/verify ownership of the target claim (`claim.citizen_id === citizen.id || claim.citizen_id_hash === citizen.pan_hash || claim.entry_by === citizen.id` for citizen callers; return `403 forbidden()` if not owner!).
       - Validate incoming `PATCH`/`PUT` body with a strict Zod schema (`safeParse`, importing/adding update draft schema in `src/shared/schemas/claim.schema.ts` or validating allowable draft fields — whitelist updatable fields and forbid overwriting `citizen_id`, `citizen_id_hash`, `pan_hash`, `state`, `ecl_approval_status`, `entry_by` from client payload!).
       - In `UpdateDraftClaimUseCase.ts`: accept `{ id, body, actor: { id, isCitizen, panHash, ownerId } }`, enforce claimant ownership check in the use case as defense-in-depth, enforce state guard (allow draft step edits only when `claim.state === WORKFLOW_STAGE.DRAFT` / `DRAFTING` or signed-Form-I upload only by owner when `signed_form_i_doc_id` is submitted in allowed states — verify exact `FormIUploadWorkspaceModal` state flow so citizen signed Form-I upload still works!), and return `Fail('Forbidden')` / `Fail('Claim is locked and cannot be edited')` cleanly mapped to 403/400 in the route handler.

    AVOID: Passing raw `body` straight into `claimRepository.update(id, body)` without ownership, state, or field-allowlist validation (that allowed any citizen to overwrite any other citizen's `pan_hash`, `bank_account_number`, or submitted claim).
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/citizen/citizen-remediation-phase1.test.ts tests/unit/claims/
  </verify>
  <done>
    `/api/claims` no longer inspects `Referer` or swallows DB errors silently, and `PATCH`/`PUT /api/claims/[id]` strictly rejects cross-citizen updates with 403 and post-draft mutations with 400.
  </done>
</task>

<task type="auto">
  <name>Block un-scoped citizen enumeration on employment, disbursement, document-instance, and project APIs</name>
  <files>
    src/app/api/employment/route.ts
    src/app/api/disbursement/orders/route.ts
    src/app/api/document-engine/instances/route.ts
    src/app/api/projects/route.ts
    src/app/api/projects/[id]/route.ts
  </files>
  <action>
    Audit and lock down all 5 internal/mixed endpoints against cross-citizen PII and corporate record enumeration:
    1. `src/app/api/employment/route.ts`: Set `authorizeApi('employment.view', { allowCitizen: false })` (citizens view their own employment applications through `/api/citizen/capabilities` and citizen-scoped endpoints, never the enterprise full-roster `/api/employment` endpoint containing all applicants' PAN hashes, phone numbers, addresses, and Form-V/VI payloads).
    2. `src/app/api/disbursement/orders/route.ts`: Set `authorizeApi('disbursement.view', { allowCitizen: false })` on `GET` (and `{ allowCitizen: false }` on `POST`) — citizens track their own compensation payments via `/api/citizen/payment-status` and `/api/citizen/claims/[id]/payment-status`, never querying arbitrary `proposal_id` disbursement orders with other payees' bank/tribunal data.
    3. `src/app/api/document-engine/instances/route.ts`: Enforce `{ allowCitizen: false }` on `authorizeApi('project.view', { allowCitizen: false })` for listing arbitrary Form-II / Form-III document instances (unless an explicit citizen-scoped Form-III batch endpoint `/api/citizen/claims/form-iii-batch` is used — verify `FormIWizardView` in Plan 15.04 only fetches Form-II/III batches when not in citizen-only mode, or filter strictly to public notices / citizen's own claim IDs when `is_citizen`). Keeping `/api/document-engine/instances` staff-only (`allowCitizen: false`) ensures citizens cannot enumerate all claimants' Form-II/III batches.
    4. `src/app/api/projects/route.ts` and `src/app/api/projects/[id]/route.ts`: Set `authorizeApi('project.view', { allowCitizen: false })` (and `project.create`/`project.edit`/`project.delete` with `{ allowCitizen: false }`), or if public project list is needed by Form-I wizard for verified citizens, confirm whether Form-I wizard uses `/api/plots` / citizen lookup instead of internal `/api/projects/[id]` corporate budgets and `mouza` details (`use` `search_graph` on `fetchProjects` callers first!). Never allow citizens to hit `GET /api/projects/[id]` internal project details.

    AVOID: Leaving any single-permission `authorizeApi('...')` call on a staff list/detail route open to `coalrr_citizen_session` cookies.
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/core/authorization/authorize-api.test.ts
  </verify>
  <done>
    Citizen sessions receive 403 Forbidden on `/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`, and `/api/projects/[id]` (and `/api/projects` unless public-safe projection is explicitly required), eliminating cross-citizen PII enumeration.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `npx tsc --noEmit` passes with 0 errors
- [ ] `authorizeApi()` enforces `allowCitizen` option consistently and eliminates the `perms.every` vs `canAny` discrepancy
- [ ] `PATCH/PUT /api/claims/[id]` enforces ownership + `DRAFT` state guard + field allowlist
- [ ] `/api/claims` removes `referer.includes('/citizen')` and silent `catch {}` blocks
- [ ] `/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`, `/api/projects`, and `/api/projects/[id]` reject un-scoped citizen enumeration
</verification>

<success_criteria>
- [ ] All 3 tasks verified with passing unit tests and clean TypeScript compilation
- [ ] Zero file overlap with Plan 15.01 (both Wave 1)
</success_criteria>
