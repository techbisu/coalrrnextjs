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
- **IdentityCryptoService** (`src/core/security/`) — AES-256-GCM two-way encryption for PAN/EPIC/Aadhaar/bank (`encrypt`/`decrypt`), plus `mask()` for display. DB stores `_enc` columns + `citizen_id_hash` (SHA-256) for lookups; plaintext never persisted.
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
- **Form-I citizen claim flow** (`docs/form-i-claim-flow.md`): UI `FormIWizardView` (5 steps: KYC identity → plot selection → share/bank → documents → review) → `POST /api/claims` → `Container.submitClaimUseCase` → validates plot capacity (`own_share ≤ to_be_acquired_area`), hashes identifier → `citizen_id_hash`, blocks duplicates, generates `claim_code FORM1-YYYY-XXXX`, state `TitleScrutiny`, 21-day transparency window. Tables: `public.form_i_claim` + `form_i_claim_plot` (multi-plot claims) + `land_loser_master` (KYC cache keyed by `citizen_id_hash`).
- **Land-loser lookup**: `GET /api/claims/land-loser/lookup?authType=pan|aadhaar|epic` → `LookupLandLoserProfileUseCase` (PAN/Aadhaar hashed, EPIC by unique column; falls back to prior claim's statutory_declarations q_no=0 metadata).
- **Claim review/certify**: `ecl_approval_status` PENDING→APPROVED flips claim state to APPROVED; per-plot `title_approval_status`, `legal_searching_doc_id`, `scrutiny_remarks`.
- **Employment**: `nominee_pool` (pooled acreage from claims) → `employment_application` (Form IX/X balances).
- **Payrolls**: `compensation_payroll(_line)` (RFCTLARR multiplier formulas with `formula_snapshot`), `rnr_asset_payroll(_line)`, immutable `form_d_ledger_entry` (row_hash/previous_hash chain).
- **Process platform**: `process_definition/instance`, `workflow_task`, `workflow_branch/cycle`, `timeline_event`, `process_step_group/definition/tracking`, `workflow_reaction`, `deadline_tracker`, `outbox_events`.
- **Audit**: `audit.application_log` (old/new data JSON) + `audit.activity_log`.

## 8. Current work-in-progress (uncommitted on branch `kaushik`, as of 2026-09-07)

Active area: **Form-I claims / land-loser KYC**. Touched: `prisma/schema.prisma`, `SubmitClaimUseCase`, `GetClaimsUseCase`, `LookupLandLoserProfileUseCase`, `PrismaClaimRepository`, `land-loser/lookup/route.ts`, claim UI (`FormIWizardView`, `FormIWizardForm`, `LandLoserKycStep`, `EditClaimModal`, `ClaimECLView`, `ClaimReviewCertifyView`, `ClaimTypes`), selects (`CasteSelect`, `VillageSelect`, `selects/index.ts`), schemas (`claim.schema.ts`, `land-loser-kyc.schema.ts`), `env.ts`, `IdentityCryptoService`.

## 9. Known rule tensions (apply judgment, prefer the stricter)

- `database.md` says use `prisma migrate dev`; AGENTS.md + README say deliver raw SQL for manual execution (user runs SQL, then `db pull` + `generate`). → Follow AGENTS.md (SQL delivery), keep one-table-per-migration discipline if migrations are ever used.
- `validation.md` requires translation-key zod messages; some current claim schemas still contain raw English messages. → New/edited fields must use `validation.*` keys; fix in-place when touching a schema.
- Some use cases (e.g. `LookupLandLoserProfileUseCase`, `GetClaimsUseCase`) import `db` directly and the lookup route instantiates its use case inline — legacy deviations from the DI/repository rules. → Don't propagate the pattern; route new work through repositories + Container.
- `env.ts` has a default `ENCRYPTION_SECRET` fallback — acceptable today, but never add more default secrets.
