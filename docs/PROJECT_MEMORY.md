# PROJECT MEMORY — COALRR Platform (coalrrnextjs)

> Durable context snapshot for AI agents. Read this file FIRST in every new session.
> Last updated: 2026-09-07 · Branch baseline: `kaushik` · Version 0.2.0

---

## 1. What this project is

**COALRR** — Coal Land Acquisition, Rehabilitation & Resettlement platform for **Eastern Coalfields Limited (ECL)**.
A government-grade enterprise web app managing the full lifecycle of coal land acquisition: proposals, plot schedules, checklists, statutory forms (Form-I claims, compensation, R&R), employment quotas, payrolls, and workflow approvals.

- **Stack:** Next.js 16 (App Router) + React 19 + TypeScript 5 + Prisma 6 + PostgreSQL (multi-schema) + Tailwind 4 + shadcn/Radix + Zod 4 + next-intl + Vitest.
- **Architecture:** Clean Architecture + DDD. Reference implementation to mirror: the **Project module**.
- **Domain schemas in Postgres:** `master`, `acquisition`, `public`, `audit`.

## 2. Source layout (src/) — nothing outside these folders

| Folder | Purpose |
|---|---|
| `src/app/` | Next.js routes & API routes — **no business logic**, routes only call UseCases |
| `src/application/` | Cross-cutting Use Cases (e.g. `use-cases/land-acquisition/claims/*`) |
| `src/components/` | Shared UI components |
| `src/core/` | System-wide services: audit, authorization, config (`env.ts`, `module-codes.config.ts`), jobs (JobDispatcherService), notifications, Result, security (`IdentityCryptoService`), workflow |
| `src/domain/` | Entities, Value Objects — pure business rules |
| `src/infrastructure/` | PrismaRepository implementations + DI (`di/Container.ts`, `di/modules/<module>.di.ts`) |
| `src/lib/` | Technical utilities (db client, url, document-engine, formatters) |
| `src/localization/` | i18n services, caches, components |
| `src/modules/` | Feature modules: admin, audit-log, captcha, docs, document-engine, employment, file-management, land-acquisition, ledger, localization, org, paf, payrolls, project, project-master, proposal, rnr-payrolls |
| `src/providers/` | React context providers |
| `src/shared/` | Shared hooks, layouts, components (`components/coalrr/*`), **schemas** (`shared/schemas/*.schema.ts`), utils |

Other top-level: `prisma/` (schema + seeds), `db/` (manual SQL scripts — **migrations are imported manually, not `prisma migrate`**), `docs/` (module docs + `docs/sop/` with all statutory SOP forms & process flows), `tests/`, `design-system/` (MASTER.md is the UI source of truth).

## 3. Mandatory agent workflow (from AGENTS.md)

Before **any** code change:
1. **reuse-check** — search for existing implementation; extend, never duplicate. Report "Reusing: X" or "Nothing found, creating: Y".
2. **impact-check** — trace dependents of any file with dependents; list affected files; wait for confirmation if 3+ files impacted.
3. Follow `.agents/rules/architecture.md` exactly.

Codebase-memory MCP (search_graph / trace_path / get_architecture) is preferred for discovery. **If unavailable, say explicitly: "codebase-memory-mcp unavailable, falling back to grep — confirm before proceeding."** Never fall back silently.

## 4. Hard rules (condensed — full text in .agents/rules/)

- **architecture** — Layer flow: Entity → Repo interface (domain) → PrismaRepository (infrastructure) → UseCase (application) → API route → UI. SOLID enforced. Mutations return `Result<T,E>` (`Ok()`/`Fail()`), never throw in domain/application. DI via module containers (`src/infrastructure/di/modules/<module>.di.ts` with `globalThis` Fast-Refresh pattern), registered in `Container.ts` — never wire use cases directly into Container.ts.
- **architecture-boundaries** — Business rules live ONLY in domain entities. No `db` (Prisma) access in application layer or API routes. No raw `throw new Error()`.
- **service-layer** — Never call Prisma outside repositories; never instantiate services directly — always `Container.<service>`. Workflow transitions ONLY via `WorkflowEngineServer.attemptTransitionAsync()`; audit via `WorkflowActionHistoryService.recordAction()`. `ProposalWorkflowService` is deprecated/banned.
- **database** — `schema.prisma` is the only source of truth. PKs named `<entity>_id` (UUID default). Every table: 4 audit fields (`entry_ts`/`updt_ts` BigInt epoch, `entry_by`/`updt_by` = authenticated user ID only, never email). Files NEVER stored as `document_id` on entity tables — always polymorphic `public.file_attachment` (`file_id`, `entity_type`, `entity_id`, `module`). One migration file per table; one seed file per table in `prisma/seed/`, registered in `prisma/seed/index.ts`; translations seeded in same task. **NEVER `prisma migrate reset` / drop DB without typed explicit user confirmation.** Note: AGENTS.md overrides — deliver schema changes as raw SQL for manual user execution, then `npx prisma db pull && npx prisma generate`.
- **security** — Zod-validate everything server-side (client validation is UX only). Every API route has explicit auth check; authorization via `AuthorizationService` through Container, enforced client AND server, on the specific resource. Sessions: httpOnly+secure+sameSite cookies only. No secrets client-side; never log .env/credentials; all env via `src/core/config/env.ts` (zod-validated). Rate-limit mutations & auth endpoints. PII (Aadhaar, bank, salary) access-logged on read; masked in UI/logs. Never leak stack traces to client. Close sensitive tasks stating: "Auth check: … Permission check: … Audit logged: …".
- **IdentityCryptoService** (`src/core/security/`) — AES-256-GCM two-way encryption for PAN/EPIC/Aadhaar/bank (`encrypt`/`decrypt`), plus `mask()` for display AND canonical SHA-256 hashes (`hashPAN`/`hashMobile`/`hashAadhaar`, `panLast4`/`mobileLast4` from plaintext). DB stores `_enc` columns + canonical hashes on `master.land_owner` (`pan_hash` unique) / `citizen.account`; claim identity is `claims.form_i_claim.owner_id` → `land_owner` + `citizen_id` → `citizen.account` (there is NO `citizen_id_hash` column — removed with the legacy table). Plaintext never persisted.
- **validation** — ONE zod schema per entity in `src/shared/schemas/<entity>.schema.ts`, imported by BOTH client (react-hook-form + zodResolver) and server (`safeParse()` only — `parse()` banned). Forms: `mode: 'onTouched'`, `reValidateMode: 'onChange'`. Errors below field via shared `<FormField>`/`<FormMessage>` (`src/shared/components/ui/form.tsx`) with aria-invalid/role=alert and reserved error space (`min-h-[1.25rem]`). Zod messages are translation keys (`validation.*`), never raw English.
- **naming-conventions** — STRICT snake_case for DB columns, JSON payloads (API + DB-stored config), zod schema properties, domain data bags. No camelCase alias maps ever. PascalCase for classes/types; camelCase allowed for local variables (but match snake_case if it mirrors a payload key).
- **config-management** — ABSOLUTE BAN on hardcoding (magic strings/IDs/limits/labels). Module config files export typed readonly consts reading validated env. Module codes & checkable entity types ONLY from `src/core/config/module-codes.config.ts` (`MODULE_CODES.LAND_SCHEDULE|COMPENSATION_PAYROLL|EMPLOYMENT_APP|FORM_I_CLAIM`, `CHECKABLE_ENTITY_TYPES.*`, alias `ACQ_LAND_SCHEDULE`). Never raw `'LAND_SCHEDULE'` strings in queries.
- **translations** — No hardcoded user-facing text anywhere. Use `useAppTranslation('<module>')` / `t('module.entity.field')`. Every new key MUST be added to `prisma/seed/translations.seed.ts` (single file, module-sectioned) in the SAME task. Form fields: `<module>.form.<field_name>`. Self-report: "Translations used: [keys]. Seed updated: [yes/no + reason]".
- **ui-consistency** — Reuse `src/ui/components/` first, then shadcn MCP, then custom (custom must land in src/ui/components/). `design-system/MASTER.md` is fixed — never regenerate per page. No generic admin-panel look; pick view-type pattern (dashboard/drill-down for lists, sectioned detail, multi-step forms, timeline/stepper for approvals). Workflow action buttons ONLY inside `ApprovalPanel` sidebar in numbered order — `RoleActionBanner` banned. Master-data dropdowns MUST use `@/shared/components/coalrr/selects` (`<AreaSelect/>`, `<MineSelect/>`, `<MouzaSelect/>`, `<VillageSelect/>`, `<CasteSelect/>`, `<StateSelect/>`, `<DistrictSelect/>`, `<BlockSelect/>`, `<ProjectSelect/>`, etc.) with cascading parent filtering (child disabled until parent chosen; props: `ignoreScope`, `ignoreCascade`, `showAllOption`, `isMulti`). Never hardcode static dropdown lists.
- **structure** — Only approved src/ folders; no new top-level folders without approval; files ≤ ~500 lines — split into reusable, data-agnostic sub-components. Temp files only in gitignored `tmp/`, deleted before task end ("Temp files created: [list] — all removed" or "None created").
- **package-first / package-hygiene** — Prefer installed > Next-ecosystem > custom; state "Using [pkg] because [reason]". New deps must be maintained (<6mo), vuln-free, TS-typed, license-compatible; report before install. No blanket `npm update`; majors one-at-a-time with approval.
- **background-jobs** — All async work behind `JobDispatcherService` (`Container.jobDispatcher.dispatch(name, payload)`); handlers in `src/core/jobs/handlers/`. Dev = in-process immediate; prod = BullMQ/Redis. Callers never check NODE_ENV.
- **file-management** — All uploads through central File Manager (`UploadFileUseCase` / `/api/files/upload`); links via `file_attachment`; config from `src/core/config/upload.config.ts`; filename sanitization + magic-byte validation + ClamAV; document regeneration MUST replace (delete old file record + physical file) — no duplicates/orphans.
- **data-scope-boundary** — Org scope from `user_org_scope` where `effective_to IS NULL`: HQ (all) / AREA (its mines) / UNIT (its mine or proposals forwarded to it). All project/proposal/schedule/compliance queries MUST apply `UserScopeService.scopeToWhere(scope, 'area_cd', 'mine_cd')` — never inline `where: { area_cd }`. Mine adjacency in `master.mine.adjacent_mine_ids`, synced bidirectionally.
- **optimization** — State approach in 1–2 lines before coding; mirror Project module; avoid N+1 (proper `include`/`select`); shared services for reusable logic.
- **documentation** — After any feature: update/create `docs/<module>.md` (what it does, data flow, key files, packages). Treat as part of "done".

## 5. Do NOT touch

- `old_schema.prisma` (deprecated)
- `.env` — never read/write/print contents
- Never run destructive DB commands without typed confirmation

## 6. Commands

```bash
npm run dev          # next dev -p 3000
npm run type-check   # tsc --noEmit  ← run after non-trivial changes
npm run lint         # eslint .
npm test             # vitest (test:unit / test:integration / test:coverage)
npm run db:generate  # prisma generate
# DB: manual SQL import from db/ + prisma db pull (no prisma migrate)
```

## 7. Key domain facts

- **Acquisition modes** (`master.acqu_mode`): 1=CBA (A&D) Act 1957, 2=RFCTLARR 2013, 3=Govt land transfer (LTS), 4=Lease govt land, 5=Forest diversion, 6=Direct Purchase.
- **Land categories** via `master.landtype_master` traversal: TENANCY & PATTA earn jobs (`floor((tenancy+patta)/2)`); GOVT & FOREST earn 0.
- **Proposal lifecycle**: Direct Purchase: Drafting → UnitSubmitted → CrossCollieryVerification → AreaVetting → HqParallelVetting → GmLreReview → DocketIssued → Published. Standard LAP: Drafting → UnitSubmitted → AreaVetting → HqParallelVetting → BoardEscalation → Published.
- **Form-VII**: 12-signature joint reconciliation (6 purchasing colliery + 6 adjacent), seeded via `document_template_signature.seed.ts`, resolved in `FormVIIResolver.ts`; MULTI_TARGET routing on `cross_colliery_cds`; `PROPOSAL_RETURNED` event voids target-specific Form-VII instances.
- **Checklist Service**: `master.checklist_requirement_rule` (`chk_id` UUID PK, `chk_code` unique) + `public.checklist_submission`; `show_if` JSON filters per acquisition mode; cached via ConfigCacheService (L1 RAM + L2 Redis); schema in `src/shared/schemas/checklist-rule.schema.ts`.
- **Form-I citizen claim flow** (`docs/form-i-claim-flow.md`): UI `FormIWizardView` (5 steps: KYC identity → plot selection → share/bank → documents → review) → `POST /api/claims` → `Container.submitClaimUseCase` → validates plot capacity (`own_share ≤ to_be_acquired_area`), resolves identity via `land_owner` upsert (keyed by full 64-hex `pan_hash`), blocks duplicates, generates `claim_code FORM1-YYYY-XXXX`, 21-day transparency window. Tables (M33 cut-over): `claims.form_i_claim` + `claims.form_i_claim_plot` (multi-plot claims) + `master.land_owner` (KYC cache keyed by `pan_hash`).
- **Land-loser lookup**: `GET /api/claims/land-loser/lookup?authType=pan|aadhaar|epic` → `LookupLandLoserProfileUseCase` (PAN/Aadhaar hashed, EPIC by unique column; falls back to prior claim's statutory_declarations q_no=0 metadata).
- **Claim review/certify**: `ecl_approval_status` PENDING→APPROVED flips claim state to APPROVED; per-plot `title_approval_status`, `legal_searching_doc_id`, `scrutiny_remarks`.
- **Employment**: `nominee_pool` (pooled acreage from claims) → `employment_application` (Form IX/X balances).
- **Payrolls**: `compensation_payroll(_line)` (RFCTLARR multiplier formulas with `formula_snapshot`), `rnr_asset_payroll(_line)`, immutable `form_d_ledger_entry` (row_hash/previous_hash chain).
- **Process platform**: `process_definition/instance`, `workflow_task`, `workflow_branch/cycle`, `timeline_event`, `process_step_group/definition/tracking`, `workflow_reaction`, `deadline_tracker`, `outbox_events`.
- **Audit**: `audit.application_log` (old/new data JSON) + `audit.activity_log`.
- **Canonical identity hashes (M3, source of truth `IdentityCryptoService`)**: `pan_hash = sha256('PAN:' + upper(trim(pan)))` FULL 64-hex (never truncated, never of ciphertext); `mobile_hash = sha256('MOB:' + digits)`; `hashAadhaar = sha256('AADHAAR:' + digits)` (legacy 16-char slice for land-loser lookup). `pan_last4`/`mobile_last4` always derive from PLAINTEXT. SQL never re-derives hashes (cannot decrypt AES-GCM).
- **Gender codes**: every `gender CHAR(1)` column (M33: `master.land_owner`, claim/nominee tables) stores `'M'|'F'|'T'`; the UI sends full words. Normalize at write boundaries with `toGenderCode()` and expand with `fromGenderCode()` from `src/shared/utils/gender.utils.ts` — raw "Male" into the DB throws "value too long".
- **Citizen portal (M3)**: login = mobile OTP (`/api/citizen/auth/login` → `otp_session` with `contact_value`, purpose `CITIZEN_LOGIN`) → verify (`/api/citizen/auth/verify`) binds PAN↔verified mobile via `bindCitizenAccount` (upserts `citizen.account`, `kyc_status='VERIFIED'`, links `owner_id` when the PAN exists in `master.land_owner`) → session in `citizen.session` under cookie `coalrr_citizen_session` (24 h; separate from employee `coalrr_session`). Dashboard `/citizen` renders `/api/citizen/capabilities` (wraps `citizen.get_capabilities(pan_hash)` with a TS fallback keyed by the caller's own `citizen_id`).

## 8. Current work-in-progress (uncommitted on branch `kaushik`, as of 2026-09-09)

**M3 (citizen claims) cut-over — demo-data-free edition**:
- `db/db_table_improve.txt` M33 FINAL rewritten: `pgcrypto` added (Section 1); **Sections 9–10 (legacy data migration + compatibility views) REMOVED BY DESIGN** — demo data is disposable, replaced by Section 1.5 demo-row cleanup (`DELETE` from `public.form_i_claim(_plot)`, `land_loser_master`, `grievance`, `form_ii_claim`, `nominee_*`, `paf_census_record`). `citizen.account` gained PII-format CHECKs + `mobile_hash` index; `citizen.session.token` UNIQUE; `master.land_owner` extended with the legacy `land_loser_master` KYC columns (`epic_no_enc`, `pan_number_enc`, bank, LGD, `photo_file_id`); `claims.form_i_claim` gained doc columns + `updt_by`; state/title CHECKs relaxed to NOT NULL (app writes `APPROVED`, `UnitSubmitted`, legacy demo states — vocabulary lands with M3.1); `citizen.get_capabilities` rewritten (nested per-claim plots, `share_register_entries`, keyed by the caller's own `citizen_id`, guarded `already_employed`).
- **M34–M39 still contain `digest()` calls and compatibility views** (`payroll`, `employment`, `rnr` migrations) — they need the same treatment when those modules are cut over.
- Prisma `datasource schemas` now `[acquisition, audit, claims, citizen, master, public]`; models moved/added: `form_i_claim`/`form_i_claim_plot`/`form_ii_claim`/`grievance` → `claims`, new `land_owner` (master), `citizen_account`/`citizen_session` (citizen); legacy `land_loser_master` model removed; `opted_monetary_in_lieu_of_employment` renamed `opted_monetary_in_lieu`.
- App consumers re-pointed: `PrismaClaimRepository` (owner-based identity; projects a virtual `citizen_id_hash` = `owner.pan_hash` for downstream read sites), `SubmitClaimUseCase` (upserts `land_owner` keyed by `pan_hash`, links claim by UUID `owner_id` + `citizen_id`), `LookupLandLoserProfileUseCase`, `GetClaimsUseCase`, `PrismaDashboardRepository` (`db.grievance` now = claims), employment + nomination-form-d + approve-claim routes, `FormI/II/III/A` resolvers, `FormIStatutoryDocumentView`, seeds (`grievance`, `rnr_asset_payroll`, `form_i_claim`, `citizen_portal`).
- **M42**: dropped the five superseded `public.*` tables (`form_i_claim`, `form_i_claim_plot`, `form_ii_claim`, `grievance`, `land_loser_master`) after re-pointing `nominee_pool_contribution`'s RESTRICT FK from `public.form_i_claim` to `claims.form_i_claim`. `nominee_pool*`, `employment_application`, `rnr_asset_payroll*`, `form_d_ledger_entry`, `paf_census_record` stay in `public` until M34–M39 cut over.
- New citizen auth: `src/lib/citizen-auth.ts` + `/api/citizen/auth/{login,verify,me,logout}` + `/api/citizen/capabilities`; portal UI at **`src/app/citizen/`** (NOT a route group — `(citizen)/page.tsx` collided with `(dashboard)/page.tsx` on `/`): `/citizen/portal` login (mobile OTP → PAN KYC binding), `/citizen` dashboard; seed `prisma/seed/citizen_portal.seed.ts` (demo PAN `ABCDE1234F`, mobile `9800000001`).
- Seed runner: `npx prisma db seed` executes `scripts/run-seed.cjs` (jiti TS runner; loads `.env` itself because Prisma 6.19 skips env auto-load when `prisma.config.ts` exists; seed command is wired in package.json `"prisma".seed` — the config file does NOT accept `seed`/`dotenv` keys in 6.19). Orchestrator exports `seedMain`; runner sets `SEED_SKIP_AUTO_RUN=1` and awaits it.
- Dev-DB drift fixed in the canonical SQL: M32 gained §4.1a (keeps `plot_schedule_history` column-aligned with `plot_schedule` — the audit trigger does positional `INSERT ... SELECT nextval, op, now(), NEW.*`, so every added column must be mirrored or the trigger breaks), §9.2 uses real column names `milestone_id`/`required_milestone_id`, §10/M33 §11 permissions use `WHERE NOT EXISTS` + explicit `updt_ts` (no UNIQUE on `name`, NOT NULL `updt_ts`); M33 §13 `get_capabilities` JSON nesting fixed (`COALESCE(json_agg(...), '[]') FROM` shape); new **M41** repoints legacy trigger fns `val_mine_area`/`sync_mine_adjacency` from the pre-rename `master.mine_master` to `master.mine`; new seed `app_modules.seed.ts` (LAND_SCHEDULE, COMPENSATION_PAYROLL, EMPLOYMENT_APP, FORM_I_CLAIM, PROJECT — checklist FK target; `proposal_checklist.seed` now uses canonical `LAND_SCHEDULE`, not the legacy alias).
- Dev-DB also needed `prisma/migrations/manual_sql/universal_workflow_step_tracking.sql` applied (adds `workflow_transitions.allow_self` etc.) and the M32+M33 SQL sections applied manually via `prisma db execute`. M34–M39 remain unapplied on this dev DB.
- `user.seed.ts` picks area/mine consistently (mine's own `area_cd`) — `trg_val_mine_area` correctly rejects UNIT scopes pairing a mine with a foreign area.
- **Deploy order**: run M33 SQL on the DB → regenerate client → seed. If real production data ever needs migration, write a Node backfill (decrypt PANs via `IdentityCryptoService`) — never SQL-side hashing.

Active area: **Form-I claims / citizen portal**. Touched: `prisma/schema.prisma`, `db/db_table_improve.txt`, `SubmitClaimUseCase`, `GetClaimsUseCase`, `LookupLandLoserProfileUseCase`, `PrismaClaimRepository`, claim UI (`FormIWizardView`, `FormIWizardForm`, `LandLoserKycStep`, `EditClaimModal`, `ClaimECLView`, `ClaimReviewCertifyView`, `ClaimTypes`), selects, schemas (`claim.schema.ts`, `land-loser-kyc.schema.ts`), `env.ts`, `IdentityCryptoService`.

## 9. Known rule tensions (apply judgment, prefer the stricter)

- `database.md` says use `prisma migrate dev`; AGENTS.md + README say deliver raw SQL for manual execution (user runs SQL, then `db pull` + `generate`). → Follow AGENTS.md (SQL delivery), keep one-table-per-migration discipline if migrations are ever used.
- `validation.md` requires translation-key zod messages; some current claim schemas still contain raw English messages. → New/edited fields must use `validation.*` keys; fix in-place when touching a schema.
- Some use cases (e.g. `LookupLandLoserProfileUseCase`, `GetClaimsUseCase`) import `db` directly and the lookup route instantiates its use case inline — legacy deviations from the DI/repository rules. → Don't propagate the pattern; route new work through repositories + Container.
- `src/app/api/claims/[id]/approve-claim/route.ts` still runs `ALTER TABLE public.form_i_claim ...` / `UPDATE public.form_i_claim` raw SQL against the OLD schema location — it will fail (or silently no-op via `.catch`) once the public table is dropped. Must be re-pointed to `claims.form_i_claim` in the M3.1 cut-over.
- Aadhaar lookup in `LookupLandLoserProfileUseCase` uses `pan_hash startsWith(16-char aadhaar hash)` as a bridge — fragile; replace with a real `aadhaar_hash` column on `master.land_owner` when available.
- `env.ts` has a default `ENCRYPTION_SECRET` fallback — acceptable today, but never add more default secrets.
