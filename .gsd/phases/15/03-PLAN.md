---
phase: 15
plan: "03"
type: execute
wave: 2
depends_on:
  - "15.01"
  - "15.02"
files_modified:
  - src/app/api/citizen/profile/route.ts
  - src/app/api/citizen/profile/mobile-change/route.ts
  - src/app/api/citizen/auth/logout/route.ts
  - src/app/api/claims/land-loser/lookup/route.ts
  - src/app/api/document-engine/workspace/route.ts
  - src/app/api/document-engine/generate/route.ts
  - src/app/api/claims/[id]/acknowledgment/route.ts
autonomous: true
gap_closure: false

must_haves:
  truths:
    - "GET /api/citizen/profile authenticates strictly via getCurrentCitizen() (no empUser fallback), preventing enterprise staff IDs from querying citizen.account/consent rows."
    - "DELETE /api/citizen/profile blocks DPDP consent withdrawal when active/in-flight claims exist (or handles statutory retention cleanly) and calls destroyCitizenSession() after consent withdrawal so the revoked session cannot continue operating."
    - "POST /api/citizen/profile/mobile-change removes the '123456' dev OTP bypass and enforces unique mobile_hash checks before updating citizen.account."
    - "POST /api/citizen/auth/logout explicitly expires all citizen cookies (coalrr_citizen_session, coalrr_citizen_session_ts) on the returned NextResponse with maxAge: 0, path: '/', expires: new Date(0)."
    - "GET /api/claims/land-loser/lookup, GET/POST /api/document-engine/workspace, POST /api/document-engine/generate, and GET /api/claims/[id]/acknowledgment succeed for verified citizens ONLY on their own PAN/claims (never 403-broken by ['...', '*'] AND-matching, and never allowing access to another citizen's claim/document)."
  artifacts:
    - "src/app/api/citizen/profile/route.ts"
    - "src/app/api/citizen/profile/mobile-change/route.ts"
    - "src/app/api/citizen/auth/logout/route.ts"
    - "src/app/api/claims/land-loser/lookup/route.ts"
    - "src/app/api/document-engine/workspace/route.ts"
    - "src/app/api/document-engine/generate/route.ts"
    - "src/app/api/claims/[id]/acknowledgment/route.ts"
  key_links:
    - "Plan 15.03 endpoints consume the updated authorizeApi(..., { allowCitizen: true }) and destroyCitizenSession()/cookie-clearing patterns established in Plans 15.01 and 15.02."
    - "Document workspace/generate and acknowledgment endpoints enforce claim/application ownership against citizen.id / citizen.pan_hash."
---

# Plan 15.03: Citizen Auth/Profile Endpoints & Citizen Lookup/DocEngine Separation

<objective>
Harden citizen self-service profile/auth endpoints (`/api/citizen/profile`, `/api/citizen/profile/mobile-change`, `/api/citizen/auth/logout`) and restore secure, ownership-scoped citizen access to legitimate Form-I workflows (`/api/claims/land-loser/lookup`, `/api/document-engine/workspace`, `/api/document-engine/generate`, `/api/claims/[id]/acknowledgment`) that were broken by `authorizeApi`'s `perms.every` bug or lacked strict ownership checks.

Purpose: Eliminate cross-realm fallback leaks, dev OTP bypasses, duplicate mobile account hijacks, dangling sessions post-consent-withdrawal/logout, and document/KYC cross-citizen IDORs.
Output: Hardened citizen profile/logout routes and ownership-scoped lookup, document-engine, and acknowledgment routes.
</objective>

<context>
Load these files for context:
- .agent-memory/decisions.md (DEC-3, DEC-16, DEC-30)
- .agents/rules/security.md
- src/app/api/citizen/profile/route.ts
- src/app/api/citizen/profile/mobile-change/route.ts
- src/app/api/citizen/auth/logout/route.ts
- src/app/api/claims/land-loser/lookup/route.ts
- src/app/api/document-engine/workspace/route.ts
- src/app/api/document-engine/generate/route.ts
- src/app/api/claims/[id]/acknowledgment/route.ts
- src/core/authorization/middleware/authorize.ts
- src/lib/citizen-auth.ts
</context>

<tasks>

<task type="auto">
  <name>Harden citizen profile, mobile-change & logout endpoints</name>
  <files>
    src/app/api/citizen/profile/route.ts
    src/app/api/citizen/profile/mobile-change/route.ts
    src/app/api/citizen/auth/logout/route.ts
  </files>
  <action>
    1. Remediate `src/app/api/citizen/profile/route.ts`:
       - Remove `getCurrentUser()` (`empUser`) fallback at lines 13–14! `GET` must authenticate strictly via `getCurrentCitizen()`.
       - Replace silent `catch {}` blocks around `IdentityCryptoService.decrypt` (lines 52, 59) with structured `console.warn` logging.
       - In `DELETE` (DPDP consent withdrawal, lines 102–116): check whether the citizen has active/non-terminal `form_i_claim` or `employment_application` records; if active statutory proceedings exist, return `400 badRequest` explaining statutory retention lock (or record withdrawal + freeze); when withdrawal succeeds, audit-log the action AND invoke `await destroyCitizenSession()` + expire citizen cookies on the `NextResponse` so the revoked session cannot continue submitting claims.
    2. Remediate `src/app/api/citizen/profile/mobile-change/route.ts`:
       - Remove `const isDevBypass = process.env.NODE_ENV !== 'production' && otp === '123456'` (lines 62–66)! All OTP verification must pass real `db.otp_session` / `verifyOTP()` verification (respecting `authConfig` only where designed, never a hardcoded `'123456'` backdoor).
       - Validate `send_otp` payload with a Zod schema (`safeParse`) instead of manual regex `if`.
       - Before updating `db.account` with `mobile_hash` (lines 79–86), check whether another `citizen.account` (`id: { not: citizen.id }`) already holds that `mobile_hash` (preventing unique constraint 500s or account-takeover collisions) and return `400 badRequest` if already registered to another account.
    3. Remediate `src/app/api/citizen/auth/logout/route.ts`:
       - Call `await destroyCitizenSession()`, AND explicitly expire `authConfig.cookies.citizenSession` and `authConfig.cookies.citizenSessionTimestamp` on the returned `NextResponse` via `res.cookies.set(name, '', { maxAge: 0, path: '/', expires: new Date(0), httpOnly: true, sameSite: 'lax', secure: isCookieSecure() })` so Route Handler responses always emit `Set-Cookie` deletion headers cleanly.

    AVOID: Leaving `empUser` fallback in `/api/citizen/profile` (violates DEC-3) or relying solely on `cookies().delete()` inside a Route Handler without setting expired cookies on the `NextResponse`.
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/citizen/citizen-auth-and-realm.test.ts tests/unit/security/CitizenMobileAuth.test.ts
  </verify>
  <done>
    `/api/citizen/profile` rejects enterprise staff sessions and destroys citizen session on consent deletion; `mobile-change` has zero `'123456'` bypass and checks `mobile_hash` uniqueness; `/api/citizen/auth/logout` emits explicit `Max-Age=0` `Set-Cookie` headers.
  </done>
</task>

<task type="auto">
  <name>Restore citizen-capable auth & strict ownership scoping on lookup, document-engine & acknowledgment routes</name>
  <files>
    src/app/api/claims/land-loser/lookup/route.ts
    src/app/api/document-engine/workspace/route.ts
    src/app/api/document-engine/generate/route.ts
    src/app/api/claims/[id]/acknowledgment/route.ts
  </files>
  <action>
    1. Remediate `src/app/api/claims/land-loser/lookup/route.ts`:
       - Replace `authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])` (which broke citizens due to `'*'` and `'dashboard.view'` under `perms.every`) with `authorizeApi(['claim.view', 'claim.create'], { allowCitizen: true })`.
       - When `auth.user.is_citizen` is true: enforce identity match! A citizen may ONLY look up their OWN verified PAN (`authType === 'pan'` matching `auth.user.pan_hash` / `auth.user.pan_number`), or fail with `403 forbidden` if querying an unrelated citizen's PAN/Aadhaar/EPIC (preventing un-scoped land-loser PII harvesting by any authenticated citizen!). Staff with `claim.view` retain full lookup capability.
    2. Remediate `src/app/api/document-engine/workspace/route.ts`:
       - Replace `['project.view', 'claim.view', ... '*']` in `GET` and `POST` with `authorizeApi(['claim.view', 'document.view', 'document.generate', 'project.view'], { allowCitizen: true })`.
       - When `auth.user.is_citizen` is true:
         - Restrict `templateCode` strictly to citizen-permitted templates (e.g., `DOCUMENT_TEMPLATES.FORM_I` — block `FORM_II`, `FORM_III`, `FORM_VII`, `FORM_XXII`, etc. with `403 forbidden`).
         - Verify ownership of `applicationId` (must match a `form_i_claim` belonging to this citizen's `id`, `pan_hash`, or `owner_id`, or `employment.application` if citizen-permitted) — reject foreign `applicationId` with `403 forbidden`.
    3. Remediate `src/app/api/document-engine/generate/route.ts`:
       - Replace `['project.view', 'claim.view', 'claim.create', 'dashboard.view', '*']` with `authorizeApi(['document.generate', 'claim.create', 'project.view'], { allowCitizen: true })`.
       - When `auth.user.is_citizen` is true: load the `document_instance` by `instanceId` BEFORE generating, verify its `template_code` is citizen-permitted (`FORM_I`), and verify its `application_id` belongs to a claim owned by `auth.user` (`citizen_id` / `citizen_id_hash` / `entry_by`), returning `403 forbidden` otherwise.
    4. Remediate `src/app/api/claims/[id]/acknowledgment/route.ts`:
       - Replace `authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])` with `authorizeApi(['claim.view', 'document.download.own'], { allowCitizen: true })` (or separate `staffAuth` with `{ allowCitizen: false }` cleanly before the existing citizen claimant fallback, eliminating the redundant failing `authorizeApi` call on citizen requests and ensuring `auth.user.is_citizen` cannot bypass the claimant ownership check!). Verify `isAllowed` is ONLY true for staff (`!auth.user.is_citizen`) OR matching claim owner (`claim.citizen_id_hash` / `claim.citizen_id` / `claim.owner_id` / `claim.entry_by`).

    AVOID: Allowing an authenticated citizen to pass `applicationId` or `instanceId` of another citizen's claim into `/api/document-engine/workspace` or `/api/document-engine/generate` (that would leak another landowner's Form-I PDF and personal data).
  </action>
  <verify>
    npx tsc --noEmit && npx vitest run tests/unit/claims/ClaimAcknowledgment.test.ts tests/unit/document-engine/
  </verify>
  <done>
    Verified citizens can look up their own KYC status, open/generate their own `FORM_I` document workspace, and download their own acknowledgment PDF without hitting 403, while any cross-citizen `applicationId`/`instanceId`/PAN lookup or staff-only template (`FORM_II`/`FORM_III`/`FORM_VII`) is rejected with 403.
  </done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `npx tsc --noEmit` exits 0
- [ ] `/api/citizen/profile` has no `empUser` fallback and calls `destroyCitizenSession()` on `DELETE`
- [ ] `/api/citizen/profile/mobile-change` has no `'123456'` bypass and checks `mobile_hash` uniqueness
- [ ] `/api/citizen/auth/logout` clears citizen cookies on `NextResponse` with `maxAge: 0`
- [ ] `/api/claims/land-loser/lookup`, `/api/document-engine/workspace`, `/api/document-engine/generate`, and `/api/claims/[id]/acknowledgment` enforce ownership for citizens and no longer fail on `'*'` `perms.every`
</verification>

<success_criteria>
- [ ] All 2 tasks verified with passing unit tests and clean TypeScript compilation
- [ ] Must-haves confirmed
</success_criteria>
