# COALRR Architectural Decisions Registry (ADR)

> **Protocol**: Append-Only. Architectural decisions once ratified and recorded are never deleted. When an architectural strategy is revised, append a new ADR citing the superseded decision.
> **Authoritative Single Source of Truth (SSoT)** for platform architectural paradigms, database design standards, and operational guidelines.

---

## Ratified Architectural Decisions (DEC-1 through DEC-6)

### DEC-1: Incremental Development-On without Database Wipe & Re-baseline
- **Date**: 2026-09-23
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  A comprehensive schema synchronization audit (`docs/schema-sync-audit.md`) evaluated whether to wipe and re-baseline the database or proceed with targeted schema-drift corrections.
  The audit measured:
  - 71% clean structural match (99/140 tables) between Prisma and PostgreSQL.
  - Zero phantom Prisma models (`PRISMA_ONLY = 0`).
  - Zero models mapping to views (`MODEL_ON_VIEW = 0`).
  - Zero cross-family epoch mismatches (`K3 = 0`).
  - Zero FK naming drift at the constraint level (`K4 = 0`).
  - 100 foreign keys, 59+ CHECK constraints, 11 triggers, 60 routines/functions, 15 views, 2 stored generated columns, extensions, and sequences.
- **Decision**:
  Develop on without wiping or re-baselining the database. The migration chain has not rotted; re-authoring all 60 migrations and catalog machinery would introduce massive regression risk and consume 3–5 days, whereas targeted surgical fixes require ~1 day.
- **Consequences**:
  - `prisma migrate dev` is strictly prohibited. Schema changes must be delivered via reviewed manual SQL migration scripts in `db/migrations/`.
  - Continuous schema memory regeneration via `scripts/audit/generate-schema-memory.ts` and automated freshness validation in CI guards against silent schema drift.

---

### DEC-2: Clean Architecture and Domain-Driven Design Layering
- **Date**: 2026-07-22
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  Enterprise applications handling statutory compliance, financial transactions, and land entitlement are prone to domain logic leakage into presentation components and database query scripts.
- **Decision**:
  Enforce a strict 4-tier Clean Architecture / DDD boundary across all modules in `src/`:
  1. **Domain Layer**: Pure business entities, value objects, domain events, and repository interfaces (`src/domain/`, `src/modules/*/interfaces/`). Zero dependencies on Prisma, Next.js, or external libraries.
  2. **Infrastructure Layer**: Technical implementations (`src/infrastructure/`), including Prisma repositories, external API clients, security adapters, and email/SMS drivers.
  3. **Application Layer**: Use cases orchestrating domain rules, DTOs, and event listeners (`src/application/use-cases/`).
  4. **Presentation Layer**: Next.js route handlers (`src/app/api/`) and React components (`src/modules/*/components/`, `src/shared/components/`).
  Direct Prisma calls outside repository implementations are strictly prohibited.
- **Consequences**:
  - Core domain logic is decoupled from PostgreSQL / Prisma specifics and fully testable via in-memory unit mocks.
  - Dependency inversion is mediated cleanly by `Container.ts` (`src/infrastructure/di/`).

---

### DEC-3: Cryptographic & Architectural Separation of Citizen and Enterprise Realms
- **Date**: 2026-09-09
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  Public citizens filing Form-I claims have fundamentally different security requirements, authentication lifecycles (mobile OTP, Aadhaar/PAN verification), and privacy protections (DPDP Act 2023) compared to internal colliery and enterprise administrative staff (multi-role RBAC, organizational tier scoping).
- **Decision**:
  Maintain strict separation between the public citizen realm and the internal enterprise realm:
  - **Citizen Realm**: Authentication via mobile OTP (`/api/citizen/auth/`), backing tables `citizen.account`, `citizen.session`, and `citizen.consent`. Public portal isolated at `src/app/citizen/` using cookie `coalrr_citizen_session` (24-hour expiry). Citizen PANs are hashed using deterministic HMAC-SHA256 (`pan_hash`); plaintext PANs are never stored.
  - **Enterprise Realm**: Authentication via enterprise credentials / session tokens, backing tables `public.user`, `public.auth_session`. Internal portal using cookie `coalrr_session`.
  - **Non-Interchangeable**: Under no circumstances may citizen authentication tables, middleware, or sessions be merged with enterprise user models.
- **Consequences**:
  - The public citizen portal can be safely exposed to the internet without exposing enterprise RBAC boundaries or internal employee sessions.
  - Compliance with the Digital Personal Data Protection (DPDP) Act 2023 is guaranteed by design.

---

### DEC-4: Database-Seeded Workflow State Machines as Single Source of Truth (SSoT)
- **Date**: 2026-08-14
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  COALRR manages land acquisitions under multiple distinct statutory regimes: Coal Bearing Areas (Acquisition and Development) Act 1957, RFCTLARR 2013, and Direct Purchase. Hardcoding transitions in code creates deployment coupling and prevents configuration changes.
- **Decision**:
  Store workflow state machine topologies as database records in `public.workflow_states` (101 rows) and `public.workflow_transitions` (116 rows). Workflows are identified by canonical codes (`MODULE_CODES.LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR`) and loaded dynamically by `TaskWorkflowEngine`. Caching is handled transparently by `ConfigCacheService` (L1 process RAM + L2 Redis).
- **Consequences**:
  - Workflow modifications, stage task assignments, and approval sequences are treated as database data migrations, eliminating code redeployment for operational rule adjustments.
  - Application code remains completely generic and data-driven.

---

### DEC-5: Centralized Asynchronous Job Execution via JobDispatcherService
- **Date**: 2026-07-27
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  Background tasks (21-day statutory notice sweeps, PDF/DOCX document generation, audit log archiving, and outbox event publishing) require reliable scheduling and execution across single-process local development and containerized multi-instance production environments.
- **Decision**:
  All asynchronous and background work must be dispatched exclusively through `JobDispatcherService` (`Container.jobDispatcher.dispatch(jobName, payload)`).
  - In local development (`NODE_ENV === 'development'`), jobs execute immediately in-process.
  - In production (`NODE_ENV === 'production'`), jobs are dispatched to Redis-backed BullMQ queues with retry policies, failure logging, and concurrency control.
  - Application use cases and API routes are strictly forbidden from checking `process.env.NODE_ENV` to branch async behavior.
- **Consequences**:
  - Zero rogue unhandled promises or floating `setTimeout` timers.
  - Operational transparency with centralized job monitoring and failure handling.

---

### DEC-6: Universal Foreign Key & Primary Key Naming Convention
- **Date**: 2026-08-21
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  Historical migrations suffered from inconsistent primary key naming (generic `id` columns) and foreign key naming drift (`requirement_id` vs `chk_id`, `project_id` vs `proj_cd`), causing Prisma ORM relation hydration bugs, broken joins, and ambiguity in cross-schema reporting.
- **Decision**:
  Mandate the standard documented in `docs/database-naming-convention.md`:
  1. **Primary Key Explicit Identity**: Generic bare `id` primary keys are forbidden. Every PK must be named `<entity>_id` (e.g. `user_id`, `role_id`, `file_id`, `workflow_task_id`) or use its canonical business identifier (`proj_cd`, `acq_mode_id`, `mouza_lgd`).
  2. **FK Name Identity**: Every foreign key column MUST identically match the column name of the target primary key it references:
     $$\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$$
  3. **Strict Whitelist**: Exceptions are restricted to self-referential hierarchies (`parent_id`, `superseded_by`), actor tracking columns (`entry_by`, `updt_by`, `completed_by`), and polymorphic checkable identifiers.
- **Consequences**:
  - Database system catalogs (`information_schema`, `pg_constraint`) reflect clean, self-documenting relationships.
  - Automated tests (`tests/unit/memory/schema-memory-fresh.test.ts`) enforce this convention in CI.

---

### DEC-7: Epoch-Second Time Convention and `nowEpoch()` Gate
- **Date**: 2026-09-29
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  All `*_ts` timestamp columns across the COALRR database store **epoch seconds** in `BIGINT`. Every DDL default uses `EXTRACT(EPOCH FROM clock_timestamp())::BIGINT`, and the SQL touch functions (`master.touch_timestamps()`, `acquisition.set_*_current_timestamp()`) follow the same convention. An infrastructure audit found TypeScript write paths (PAF use-cases, employment repositories, jobs, seeds, and the global `PrismaAuditExtension`) setting these columns directly to `BigInt(Date.now())` — **milliseconds** — corrupting values by a factor of 1000 (a "now" row reads back as ~56,000 AD) and silently breaking expiry comparisons such as `employment.nominee_pool_publication.publication_expires_ts`.
- **Decision**:
  1. Every application write to an epoch-second column MUST use `nowEpoch()` (`src/shared/utils/epoch.ts`) or arithmetic on it (`nowEpoch() + BigInt(seconds)`). Raw `Date.now()` milliseconds must never be written to `*_ts` columns.
  2. ESLint enforces this via a `no-restricted-syntax` selector banning the `BigInt(Date.now())` call pattern across all `*.{ts,tsx,js,mjs}` sources.
  3. Where millisecond precision is legitimately required *outside* timestamp columns (e.g. the `aprv_cd` business-key generator in `PrismaProjectRepository`, which embeds millisecond entropy in a surrogate approval code), a targeted `eslint-disable-next-line no-restricted-syntax` with a justification comment is required — file-wide suppression is forbidden.
- **Consequences**:
  - New `*_ts` write paths fail lint before commit if they bypass `nowEpoch()`.
  - DB-side touch triggers remain the authority for `entry_ts`/`updt_ts`; repository-level `dbDefaults()` mirrors exist only for raw seed/infrastructure inserts.
  - Rows already written with millisecond values during development (audit trail, PAF drafts) are display-corrupt but not statutorily significant; a dev-data backfill may be scripted if reporting is affected.

---

### DEC-8: PAF Identifier Sequence Keyed by Project Code (not Proposal)
- **Date**: 2026-09-29
- **Status**: **AFFIRMED & BINDING** (migrations M62/M63 APPLIED 2026-09-29 — verified live)
- **Context**:
  PAF identifiers are issued as `PAF/<PROJ_CD>/<SEQ>` (`PafId.fromParts`) — the uniqueness scope is the **project code**. But `paf.paf_id_sequence` was created in M16 keyed by `proposal_id`, so two proposals belonging to the same `proj_cd` each start their counter at 1 and mint colliding `paf_id`s (duplicate-PK on insert). `paf.paf_family` additionally carried **zero FKs** on `proposal_id`/`proj_cd` (M16 legacy), allowing orphan families.
- **Decision**:
  1. `paf.paf_id_sequence` is re-keyed to `proj_cd VARCHAR(30)` PK with FK → `master.project(proj_cd)` (DEC-6 name identity), applied via `db/migrations/M63_paf_id_sequence_rekey.sql`; legacy per-proposal counters fold forward to project scope and the max already-minted suffix per project is preserved (idempotent UPSERT seeding).
  2. Repository API re-keyed: `allocatePafId(projCd: string, tx?)` — `proposal_id` is no longer accepted; UPSERT `ON CONFLICT (proj_cd)` under `pg_advisory_xact_lock(hashtextextended(proj_cd, 0))`.
  3. `db/migrations/M62_paf_family_fk_remediation.sql` adds `fk_paf_family_proposal` and `fk_paf_family_project` (RESTRICT) behind an orphan preflight abort.
  4. Apply both migrations manually **before** deploying the re-keyed code — fail-loud ordering: the legacy table shape makes the new column list fail with `P2022` rather than silently double-minting IDs.
- **Consequences**:
  - Cross-proposal `PAF/<PROJ_CD>/<SEQ>` collisions become arithmetically impossible.
  - The M46 `paf.id_sequence` compatibility view is rebuilt over the new shape in M63 (M59 dependency-order rule: views after tables). **Lesson (M63 v2): PostgreSQL views bind to table OIDs, not names — a RENAME swap drags dependent views along and blocks the legacy-table DROP (SQLSTATE 2BP01). Any rename-swap migration MUST `DROP VIEW` the dependents BEFORE the swap and recreate them AFTER; M63 v2 additionally preflights `pg_depend` and aborts on unexpected view/matview dependents.**
  - `prisma/schema.prisma` `paf_id_sequence` model aligned; after the SQL is applied, regenerate schema memory (`scripts/audit/generate-schema-memory.ts`) and re-run `tests/unit/memory/schema-memory-fresh.test.ts`.

---

### DEC-9: Dossier Seal at Apex Entry (CR4) — Whitelist Mutation-Set + Byte-Carrying ZIP
- **Date**: 2026-10-01
- **Status**: **AFFIRMED & BINDING** (walk-verified: CBA 40/40, DP 26/26, RF 26/26, T3 negatives 14/14, full run 97/97 — `scripts/walks/m2-walk.ts --mode=all`)
- **Context**:
  Apex-recording states (`CmdSanctionPending` on DP/RFCTLARR machines; `AdministrativeApproval` on the CBA machine — walk-probe-proved: CBA has NO CmdSanctionPending spine stop, its apex gate is AdministrativeApproval directly) historically had no paper-world integrity gate: dossier artifacts could be mutated after CMD_SANCTION was recorded, and downstream EDX guards could not distinguish sealed evidence from fabricated evidence.
- **Decision**:
  1. **Seal = whitelist mutation-set.** A SEALED dossier permits only explicitly whitelisted mutations (`SealDossierUseCase.assertMutationAllowed`, incl. the 'PROPOSAL' alias); every other mutation refuses. Seal timeline = DOSSIER_SEALED / BROKEN / VOIDED events.
  2. **Byte-carrying ZIP.** Seal artifacts embed the dossier bytes (pizzip), verified by three-sided seal tests (`tests/unit/workflow/dossier-seal.test.ts`, 11/11).
  3. **Seal trigger states** (`SEAL_TRIGGER_STATES`): `CmdSanctionPending: 'CMD_SANCTION'` and `AdministrativeApproval: 'CMD_SANCTION'` — the second entry is an idempotent no-op for DP/RF (which seal earlier at CmdSanctionPending) but is the actual CBA apex trigger.
  4. **Seal fires at apex ENTRY** (`forwardToPhase` pre-assert + auto-seal). The dossier must be populated BEFORE the forward that enters the apex state; an empty dossier refuses to seal (BR-21 fail-loud: "refusing to seal an empty dossier").
  5. **VOIDED exchange invisibility.** VOIDED seals/exchanges are excluded from `EdxFactsLoader` facts (no fabricated downstream evidence).
- **Consequences**:
  - Any post-seal dossier mutation outside the whitelist is refused and logged — no silent tampering path.
  - Walk harnesses must populate dossiers before apex-entering forwards (ordering invariant, encoded in `scripts/walks/m2-walk.ts` DP/RF sequences).
  - Unit coverage: dossier-seal 11/11, transition-router 8/8, transition-modes 10/10, EdxOutcomeGuard suite green.

---

### DEC-10: PermissionCache Freshness — Config-Driven TTL + Gated Admin Invalidation Endpoint
- **Date**: 2026-10-05
- **Status**: **AFFIRMED & BINDING** (unit-verified 16/16; live-verified deny→grant pickup without restart)
- **Context**:
  `PermissionCache` (in-process `Map<user_id, {data, expires_at}>`) served stale permission denies for up to 15 minutes after direct DB grant writes (seed re-runs, manual SQL migrations like M66/M67) because every invalidator (`RoleService` ×4, `PrismaRoleRepository` ×3, admin API ×1) fires only on app-level writes. Root-caused during the M2 DP walk bare-403 hunt; documented as a hazard in `docs/m2-readiness-report.md` §2.
- **Decision**:
  1. TTL is config-driven: `securityConfig.permissionCache.ttlSeconds` (env `PERMISSION_CACHE_TTL_S`, default 60s) — no magic durations inline. `PermissionCache.setTtlMs(ms?)` is an ops/test hook; omit to restore the configured default.
  2. App-level invalidators are preserved unchanged and remain MANDATORY — the TTL is a safety net for out-of-band (seed/SQL) writes, not a substitute.
  3. Admin escape hatch: `POST /api/authorization/cache` with zod `cacheInvalidateSchema` `{scope:'user', user_id}` | `{scope:'all'}`; `GET /api/authorization/cache` returns `{ttl_seconds, entries}`. Gated via `authorizeApi('permission.manage')` → fallback `role.manage` (wildcard holders pass through `canAny`/`isPrivileged`) — canonical gating only, no inline checks.
  4. The cache Map MUST be pinned to `globalThis` (`__coalrrPermissionCache`). Live-probed: Next 16 dev (Turbopack) compiles per-route bundles, so a plain module-level Map yields one instance PER ROUTE — invalidations (app-level or endpoint) never reach the instances other routes read (stale allow survived invalidate until pinning; `entries` read 0 from a sibling route). globalThis restores one process-wide store and also fixes the app-level invalidators' dev-mode cross-route blindness.
  5. Known bound: the cache is per-process; in multi-process/multi-instance production only the TTL bounds cross-process staleness. Redis-backed cache + pub/sub invalidation is the tracked upgrade path.
- **Consequences**:
  - Direct grant writes (seeds, M66/M67-class migrations) converge within one TTL window in dev without a server restart; immediate convergence via the admin endpoint.
  - Revocation latency from out-of-band writes is bounded (60s default) instead of unbounded-until-restart.
  - Unit coverage: `tests/unit/core/authorization/permission-cache.test.ts` (16 tests: TTL expiry/config default, invalidate/invalidateAll, route 401/403/400/200).
  - Route files consumed by vitest must import via `@/core/authorization/...` — the `@/authorization/*` tsconfig alias is not resolvable under vitest.

