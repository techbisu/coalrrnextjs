> [!WARNING]
> **DEPRECATED & ARCHIVED (September 2026)**
> This document contains historical prototypes, pre-M51 legacy database schemas (e.g., dropped `*_legacy` tables and compatibility views), and outdated instructions.
> **Do not use as an active architectural or operational reference.**
> Refer to canonical documentation in `docs/` and `prisma/schema.prisma`.

# COALRR Architecture & Security Audit: Remediation Record

**Date Executed:** 2026-09-11  
**Audit Scope:** Full codebase scan across 952 source files, 141 API routes, 125 Prisma models, and test suites.  
**Objective:** Zero `any` types, Zero security & validation bypass, Zero deprecated code.

---

## 1. Executive Summary of Audit Findings

A rigorous read-only architectural audit was conducted across the COALRR codebase to verify compliance with government enterprise standards:

1. **Type Safety:** 1,584 occurrences of `any` discovered across `src/` (465 `as any` assertions, 708 `: any` variables/parameters, 189 untyped arrays, and 7 `zodResolver as any` form erasures).
2. **Security & Authorization Bypass:** 31 publicly exposed, unauthenticated API routes were discovered in production routing directories. An additional 17 routes checked authentication but omitted granular RBAC permissions.
3. **Validation Bypass:** 3 routes used the strictly banned `schema.parse()` (which throws unhandled `ZodError` instead of returning `Result<T, E>`), and 71 mutation routes accepted unvalidated payloads without Zod `safeParse()`.
4. **Data Protection & Direct DB Calls:** 354 direct Prisma queries were identified outside clean repositories (118 in API routes, 11 in Dashboard Server Components and Actions).
5. **Deprecated Code:** 4 dangerous/stale API routes were identified along with 5 legacy/deprecated Prisma models in `schema.prisma`.

---

## 2. Emergency Security Remediation Executed (Phase 1)

All critical emergency items approved for immediate remediation have been executed and verified:

### 2.1 Dangerous Endpoints Deleted
The following publicly accessible endpoints have been permanently deleted:
- `src/app/api/internal/seed-all-form-permissions/route.ts` *(Exposed GET route mutating DB permissions and Super Admin role)*
- `src/app/api/test-event/route.ts` *(Public test trigger injecting mock records into production DB)*
- `src/app/api/admin/clean-signature-rules/route.ts` *(Public admin script)*
- `src/app/api/route.ts` *(Dead placeholder route)*

### 2.2 Complete Lockdown of 28 Sensitive Routes
Every sensitive endpoint now enforces server-side authentication and granular RBAC permissions via `authorizeApi()` or authenticated session verification:

| Module / Domain | Endpoint | Methods | Guard Enforced | Security Impact |
| :--- | :--- | :--- | :--- | :--- |
| **M3: Form-I Claims** | `/api/claims` | `GET` | `claim.view` | Prevents unauthorized citizen claim enumeration |
| **M3: Form-I Claims** | `/api/claims` | `POST` | `claim.create`, `citizen.formA.submit` | Prevents unauthenticated claim injection |
| **M3: Form-I Claims** | `/api/claims/[id]` | `PATCH` | `claim.edit`, `citizen.formA.submit` | Prevents IDOR tampering of claimant bank/share data |
| **M10: Employment** | `/api/employment/apply` | `POST` | `employment.apply` | Blocks anonymous draft application generation |
| **M10: Employment** | `/api/employment` | `GET` | `employment.view` | Protects candidate list and threshold data |
| **M10: Employment** | `/api/employment/[id]` | `GET` | `employment.view` | Prevents anonymous applicant enumeration |
| **M10: Employment** | `/api/employment/[id]` | `PATCH` | `employment.approve`, `workflow.approve` | Prevents unauthorized promotion to Approved state |
| **M9: Nominee Pool** | `/api/nominate` | `POST` | `pool.contribute`, `pool.create` | Prevents unauthorized pool contribution creation |
| **M8: Disbursement** | `/api/ledger` | `GET` | `payment.view` | Protects Form-D financial ledger data |
| **M8: Disbursement** | `/api/ledger` | `POST` | `payment.create` | Blocks unauthenticated financial ledger insertions |
| **User Directory** | `/api/users/[id]` | `GET` | `user.view` | Blocks anonymous harvesting of mobile, email, and scopes |
| **Plot Acquisition** | `/api/proposals/[id]/plots/[plot_no]/status` | `PATCH` | `proposal.edit` | Blocks unauthenticated plot acquisition status modifications |
| **Executive Dashboard**| `/api/dashboard` | `GET` | `dashboard.view` | Protects enterprise KPI aggregations |
| **Checklist Engine** | `/api/checklists/clear-cache` | `GET`, `POST` | `*` (Super Admin) | Blocks unauthenticated cache clearing |
| **Background Cron** | `/api/cron/process-jobs` | `GET` | `CRON_SECRET` / Super Admin | Protects asynchronous background task queue |
| **Notification Engine**| `/api/notifications` | `GET`, `PATCH` | Verified session user | Query parameter `user_id` tampering prevented |
| **PAF Census** | `/api/paf` & `/api/paf/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | `PAF_PERMISSIONS.*` | Legacy redirect stubs protected before redirection |
| **Proposal Ref Gen** | `/api/proposals/generate-ref` | `POST` | `proposal.create` | Protects reference number sequence generation |
| **Master Data** | `/api/master-data/lookup/[table]` | `GET` | User session | Protects government master records from scrapers |
| **Master Data** | `/api/master-data/version` | `GET` | User session | Protects table version metadata |
| **Math Engine** | `/api/math/preview` | `POST` | `['proposal.view', 'payroll.view']` | Protects statutory compensation calculations |
| **Milestone Engine** | `/api/milestones/definitions` | `GET` | `['milestone.view', 'proposal.view']` | Protects workflow milestone definitions |
| **Workflow Engine** | `/api/workflow/recipients` | `GET` | `['workflow.view', 'proposal.view']` | Replaced mock `userId = 1` with authenticated session user |
| **Workflow Engine** | `/api/workflow/states` | `GET` | `['workflow.view', 'proposal.view']` | Protects workflow state transition metadata |
| **Workflow Engine** | `/api/workflow/steps/status`| `GET` | `['workflow.view', 'proposal.view']` | Protects step completion status |

### 2.3 Documented Pre-Authentication Routes
Per `.agents/rules/security.md`, the following endpoints have been formally documented as intentionally public:
- `POST /api/auth/logout` *(Terminates active session and clears cookies)*
- `POST /api/captcha/generate` *(Bot prevention on public login screen)*
- `POST /api/captcha/refresh` *(Bot prevention on public login screen)*
- `GET /api/localization/languages` *(Provides supported UI languages across public and private layouts)*

### 2.4 Validation Hardening
- **`PUT /api/proposals/[id]/plots/[plot_no]`**: Replaced uncaught `PlotScheduleSchema.parse()` with `PlotScheduleSchema.safeParse()`. Unhandled `ZodError` 500 crashes are eliminated in favor of structured 400 Bad Request responses.

### 2.5 Circular Dependency Resolved
- Refactored `src/core/jobs/handlers/onDisbursementCompleted.reaction.ts` to use dynamic repository lookup (`getNomineePoolRepository()`). This eliminated the circular module evaluation deadlock with `src/infrastructure/di/modules/core.di.ts`, allowing unit test suites to pass at 100%.

---

## 3. Verification & Test Metrics

- **TypeScript Compilation:** `npx tsc --noEmit` exited with code 0 (zero type errors).
- **Automated Test Suite:** `npx vitest run` executed across all 36 test suites:
  - **Test Suites:** 36 passed (100%)
  - **Tests:** 233 passed (100%), 0 failed.

---

## 4. Remediation Backlog & Remaining Roadmap

### Phase 2: Validation & Audit (Upcoming)
1. Add `Container.auditService.log()` to the 28 state mutations that currently lack audit logging.
2. Add granular RBAC checks to the 17 endpoints that verify authentication but lack action-level permissions.
3. Migrate remaining ad-hoc mutation bodies to dedicated Zod schemas in `src/shared/schemas/`.

### Phase 3: Architecture & Type Safety (Sprint Roadmap)
1. **Repository Extraction:** Extract the 118 direct Prisma calls from API routes into domain repositories.
2. **Schema Cleanup:** Drop deprecated legacy models from `schema.prisma`:
   - `rnr_asset_payroll_legacy`
   - `rnr_asset_payroll_line_legacy`
   - `form_d_ledger_entry_legacy`
   - `application_log`
3. **Type Safety (`any` elimination):**
   - Replace React-Hook-Form `zodResolver(Schema) as any` with typed `Resolver<T>` across the 7 flagged forms.
   - Replace `(record: any)` repository mapping signatures with strongly-typed `@prisma/client` types.
   - Eliminate remaining `as any` type assertions.

---

## 5. Phase 2 Security Controls — 2026-09-23

**Scope:** Inactivity timeout, auth endpoint rate limiting, proxy-ready security stages, Redis-backed rate limiter, XSS sanitization.  
**Status:** ✅ All implemented. `tsc --noEmit` → 0 errors. M54 migration applied and live.

### 5.1 Session Inactivity Timeout (S2)

**DB Migration M54** — `last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now()` added to `public.auth_session`.

**New:** `src/core/config/security.config.ts` — all security knobs, fully env-overridable:

| Config key | Default | Env var |
|---|---|---|
| `inactivityTimeout.enterpriseMinutes` | 30 | `AUTH_TIMEOUT_ENTERPRISE_MIN` |
| `inactivityTimeout.citizenMinutes` | 60 | `AUTH_TIMEOUT_CITIZEN_MIN` |
| `sessionActivityDebounceMs` | 60 000 ms | `SESSION_DEBOUNCE_MS` |
| `headers.hstsMaxAgeSeconds` | 31 536 000 | `HSTS_MAX_AGE` |
| `headers.allowedHosts` | `[]` (skip in dev) | `ALLOWED_HOSTS` |
| `rateLimiter.*` | see file | `RL_<TIER>_WINDOW_MS`, `RL_<TIER>_MAX` |

**`src/lib/auth.ts` — `getCurrentUser` changes:**
1. Hard expiry check (`expires_at`) — unchanged.
2. **Inactivity check:** `now - last_activity_at > timeout` → destroy session, clear cookie, fire `Audit.logCustomAction('Session expired (inactivity timeout)')`, return `null`.
3. **Debounced touch:** if idle > 60 s → fire-and-forget `UPDATE auth_session SET last_activity_at = now()`. Never blocks the response.
4. Realm: enterprise = `user.tenant_id !== null` (30 min); citizen = no tenant (60 min).

`createSession` now sets `last_activity_at: new Date()` at login time.

### 5.2 Auth Endpoint Rate Limiting (Critical gap closed)

`authRateLimiter` (5 req/min, fail-closed, Redis-backed) applied to all 5 auth endpoints:

| Endpoint | Risk closed |
|---|---|
| `POST /api/auth/login` | ECL password brute-force + citizen OTP trigger |
| `POST /api/auth/verify-otp` | OTP brute-force (10⁶ combinations) |
| `POST /api/auth/forget-password` | User enumeration + reset-link flood |
| `POST /api/auth/register` | Spam Aadhaar registration |
| `POST /api/auth/resend-otp` | SMS/email OTP bombing |

All return `429` with `Retry-After` and `X-RateLimit-*` headers on breach.

### 5.3 `debug-auth` Production Guard

`GET /api/debug-auth` returned full RBAC dump to any authenticated user. Now returns `404` when `NODE_ENV !== 'development'`. Accessible in dev; invisible in production.

### 5.4 Security Pipeline Stages — Ready for `proxy.ts`

`src/infrastructure/security/stages/` — three composable stages:

| Stage | Contract | Config |
|---|---|---|
| `SecurityHeadersStage.apply(req, res, nonce?)` | Mutates response headers | `HSTS_MAX_AGE` |
| `HostValidationStage.check(req)` | `{ ok }` or `{ ok: false, response: 400 }` | `ALLOWED_HOSTS` |
| `CsrfValidationStage.check(req)` | `{ ok }` or `{ ok: false, response: 403 }` | `CSRF_ALLOWED_ORIGINS` |

CSRF strategy: Origin header (preferred) → Referer fallback → reject if neither present on mutations. Dev defaults to `localhost` variants.

### 5.5 Rate Limiter Upgrade

`src/infrastructure/security/RateLimiter.ts` rewritten with Redis (`ioredis`) + in-memory fallback. Five tier exports:

| Export | Limit | Fail policy |
|---|---|---|
| `unauthRateLimiter` | 30/min | Closed |
| `citizenRateLimiter` | 60/min | Open |
| `enterpriseRateLimiter` | 120/min | Open |
| `authRateLimiter` | 5/min | **Closed** |
| `uploadRateLimiter` | 10/min | Open |

Backwards-compatible sync `check()` preserved. New async `checkAsync(id, tier)` for future call sites.

### 5.6 XSS Sanitization — DOCX Preview

`FilePreview.tsx` — mammoth HTML output now wrapped with `DOMPurify.sanitize()` (package: `isomorphic-dompurify` v1.x, MIT, no CVEs) before `dangerouslySetInnerHTML`. Strips `<script>`, `<iframe>`, all inline event handlers.

### 5.7 Global Route Audit

148 routes scanned. 131 auth-gated. 7 intentionally public (documented in source). Security headers, host validation, CSRF, and global RL deferred to `proxy.ts` (all stages coded and ready to mount).

