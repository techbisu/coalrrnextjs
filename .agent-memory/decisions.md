# COALRR Architectural Decisions Registry (ADR)

> **Protocol**: Append-Only. Architectural decisions once ratified and recorded are never deleted. When an architectural strategy is revised, append a new ADR citing the superseded decision.
> **Authoritative Single Source of Truth (SSoT)** for platform architectural paradigms, database design standards, and operational guidelines.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

## Ratified Architectural Decisions (DEC-1 through DEC-40)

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

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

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

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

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

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-4: Database-Seeded Workflow State Machines as Single Source of Truth (SSoT)
- **Date**: 2026-08-14
- **Status**: **AFFIRMED & BINDING** (SUPERSEDED by DEC-40: Code-Defined Typed Workflow Spine with Derived Projections)
- **Context**:
  COALRR manages land acquisitions under multiple distinct statutory regimes: Coal Bearing Areas (Acquisition and Development) Act 1957, RFCTLARR 2013, and Direct Purchase. Hardcoding transitions in code creates deployment coupling and prevents configuration changes.
- **Decision**:
  Store workflow state machine topologies as database records in `public.workflow_states` (101 rows) and `public.workflow_transitions` (116 rows). Workflows are identified by canonical codes (`MODULE_CODES.LAND_SCHEDULE_CBA`, `LAND_SCHEDULE_DP`, `LAND_SCHEDULE_RFCTLARR`) and loaded dynamically by `TaskWorkflowEngine`. Caching is handled transparently by `ConfigCacheService` (L1 process RAM + L2 Redis).
- **Consequences**:
  - Workflow modifications, stage task assignments, and approval sequences are treated as database data migrations, eliminating code redeployment for operational rule adjustments.
  - Application code remains completely generic and data-driven.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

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

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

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

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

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

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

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

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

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
  6. **On-Demand Polymorphic Docket Export (`getOrCompileDossierZip`)**:
     Any module (Proposals, Claims, PAF, Employment, R&R Payroll) can export its entire compiled docket on demand. If the entity is sealed post-apex, the byte-carrying sealed ZIP artifact is retrieved directly with manifest verification (`status: 'SEALED'`). If unsealed or actively undergoing review/verification, artifacts (vaultable documents + attachments excluding prior seal ZIPs) are compiled on the fly into a working docket (`status: 'WORKING_DOSSIER'`). Universal UI component `<DownloadDossierButton>` and polymorphic route `/api/dossier/[entityType]/[entityId]/download` make the docket exportable across workflow verification stages without forcing an apex barrier.
- **Consequences**:
  - Any post-seal dossier mutation outside the whitelist is refused and logged — no silent tampering path.
  - Walk harnesses must populate dossiers before apex-entering forwards (ordering invariant, encoded in `scripts/walks/m2-walk.ts` DP/RF sequences).
  - Unit coverage: dossier-seal 13/13 (including live working docket compilation and apex sealed docket retrieval), transition-router 8/8, transition-modes 10/10, EdxOutcomeGuard suite green.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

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

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-11: M58/M60/M61 Pending Invariants & CR1/CR2 Coupling Requirements
- **Date**: 2026-10-05
- **Status**: **PENDING BINDING** (awaiting manual execution — DO NOT deploy application changes that depend on these migrations until they are applied)
- **Context**:
  Three migrations remain ⏳ pending (awaiting manual execution) despite being documented in `db/migrations/README.md` and `docs/m2-readiness-report.md` §4. Their application-level coupling requirements must be treated as binding invariants to prevent production regressions:

  - **M58** (`M58_workflow_states_administrative_approved_insert.sql`): Rewritten 2026-09-29 before first execution — live-FSM probes proved the original INSERT design wrong (all 3 machines already have `AdministrativeApproval` as a live graph node). The rewritten file flips `is_terminal=true` on the 3 canonical rows (CBA/DP/RFCTLARR).

  - **M60** (`M60_transition_permissions_and_chain_alignment.sql`): Seeds 5 permissions (`proposal.submit`, `payroll.forward`, `payroll.return`, `proposal.reassign`, `edx.record`) + grant matrix; realigns CBA_AREA_VERIFICATION linear chain (Board = side-loop); fixes 3 dangling `required_for_transition` refs.

  - **M61** (`M61_resolver_disposition_manual_upload.sql`): Converts 8 active `generated_document` checklist rules with no verified resolver to visible `document` manual-upload items.

- **Decision (CR1/CR2 coupling invariants — binding while pending)**:
  1. **CR1 (M60 coupling)**: Application-level enforcement of `workflow_transitions.required_permission` (the `hasPermission` gate in `TaskWorkflowEngine.transitionPhase` + `/api/workflow/transition` route) MUST land in the SAME change cycle as M60's permission grants. Enforcement without grants → 403 on every forward transition. Grants without enforcement → inert config. The permission-diff CI guard (`tests/unit/config/permission-diff.test.ts`) asserts both halves stay married.

  2. **CR2-a (M58 pre-assertion)**: M58 pre-asserts that `AdministrativeApproval` has ≥1 outbound transition in ALL 3 machines before flipping `is_terminal=true` — this must hold at execution time or the migration RAISES EXCEPTION and refuses.

  3. **CR2-c (M58/M60 naming clause)**: The FSM-canonical spelling is `AdministrativeApproval` (no "d"). Neither migration creates or permits `AdministrativeApproved` rows — M58 asserts ZERO exist; M60 asserts no misspelled literal persists in `process_step_group` config columns. Application code must not hardcode either spelling.

  4. **M59 prerequisite (M58 dependency)**: M59 (`db_purge_and_reconcile_phase2.sql`) is ✅ APPLIED and cleaned up the `required_for_transition` + `workflow_state_code` namespace that M58/M60 operate on. M58/M60 must not re-introduce the dangling refs M59 removed.

  5. **ConfigCache TTL bound (M58 consumer note, CR2-b)**: `ConfigCacheService.getTerminalStates()` caches for `PERMISSION_CACHE_TTL_S` (default 60s) / `TERMINAL_STATE_CACHE_TTL_S`. Post-execution convergence within one TTL window; no server restart strictly required (DEC-10 cache is globalThis-pinned in dev).

  6. **Deployment ordering invariant**: M60/M61 are data-only (M58 too — flags only). `npx prisma db pull && npx prisma generate` is a no-op safety step for all three (no new columns/Tables). Do NOT deploy application code that calls `hasPermission('proposal.submit')` or `hasPermission('edx.record')` until M60 has been manually executed — the gates would hard-403.

- **Consequences**:
  - M2 readiness is blocked at the migration layer until M58/M60 are manually executed and re-verified by the full walk (`scripts/walks/m2-walk.ts --mode=all`, 97/97).
  - The M61 count in `db/migrations/README.md` was corrected from 7 to 8 (SQL `IN` list + assertion A1 both enumerate 8 template codes: FORM_IV/IX/XI [3] + ENQUIRY_REPORT + 4 CBA_SECTION_DRAFT_* [5]).
  - The M61 SQL header comment (`M61_resolver_disposition_manual_upload.sql`) still reads "7 rules" — a pre-existing discrepancy flagged for the migration author to fix before manual execution.
  - **Files touched in this pass**: `.agent-memory/decisions.md` (this DEC-11 entry), `docs/m2-readiness-report.md` (§4 corrected M58/M60/M61 pending status + §5 audit row), `db/migrations/README.md` (M61 count 7→8).
  - **Translations**: N/A — agent-memory + doc corrections only.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-12: Migration-Status CI Gate — README Registry versus Live DB Probes
- **Date**: 2026-10-05
- **Status**: **AFFIRMED & IMPLEMENTED** (structural tests green — 8 passed / 2 skipped without live DB)
- **Context**:
  Manual verification of migration status is error-prone: the M61 header comment still read "7 rules" (the SQL `IN`-list and assertion A1 both enumerate 8), and pending migrations M58/M60/M61 must be confirmed NOT applied before deploying application code that depends on their grants/states. A reproducible, automated gate prevents stale README claims and prevents deploying dependent code against an un-migrated database.
- **Decision**:
  1. **`tests/unit/migrations/migration-status-gate.test.ts`** cross-checks the `db/migrations/README.md` numbering-registry statuses against read-only DB probes (SELECT / `information_schema` / `pg_catalog` only — zero writes).
  2. **Probe table**: 16 live probes cover M50–M67 (`PROBES` constant). Each probe returns `applied=true` when the migration's DB effects are present. The test asserts: README ✅ APPLIED ⟺ probe.applied = true; README ⏳ pending ⟺ probe.applied = false.
  3. **Coverage gaps**: 10 numbering-registry M-numbers (M43–M49, M51, M52) have no automated probe — catalogued in `PROBE_COVERAGE_GAPS` with reasons. Withdrawn (M51) and superseded (M52) entries are explicitly excluded from live probes.
  4. **Two-tier execution**:
     - Structural tests (registry parsing, M-number uniqueness, file-existence match, status recognition, PROBES↔gap mutual exclusion, full accounting) **always run**.
     - Live DB tests **skip** when no production-like `DATABASE_URL` is configured (matches `schema-memory-fresh.test.ts` convention: skips on localhost / `postgresql://test:`).
  5. **Fail-visible**: probe errors are captured per-migration (not thrown) and reported in the assertion message with the evidence string. The test prints a full evidence report to stdout on failure.
- **Consequences**:
  - Any drift between a README registry status and the actual DB state is caught in CI before deployment.
  - Pending migrations (M58/M60/M61) are guarded: if someone manually applies them without updating the README, the probe detects the DB effects and flags the mismatch.
  - Applied migrations that silently lose their DB effects (rollback, partial deploy) are caught.
  - The 10 coverage-gap M-numbers are documented but require manual verification or future probe authorship.
  - **M61 documentation fix applied**: the M61 SQL header comment count was corrected from 7 to 8 (3 header-comment occurrences), matching the `IN` list and assertion A1. This is a documentation-only fix in the migration file itself, not covered by the live-DB probe — the gate probes M61's `updt_by='m61-migration'` absence in `master.checklist_requirement_rule`, which is the functional signal that M61 has not been executed.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-13: Retiring Sequential paf.paf_id_sequence in Favor of Card-Aligned Sample-Code PAF ID
- **Date**: 2026-10-06
- **Status**: **AFFIRMED & IMPLEMENTED** (migration M68 generated; prisma schema synced to 131 models; unit tests 89/89 passing)
- **Context**:
  Previously, `paf.paf_id_sequence` maintained sequential counters to mint IDs like `PAF/<PROJ_CD>/<SEQ>`. This introduced advisory lock bottlenecks, required `proj_cd` foreign key coupling (`fk_paf_id_sequence_project`), and failed when proposals lacked explicit project codes. Additionally, the PAF module digital card standard specifies an area-traceable sample-code format `XXXX-AAAA-XXXX-XXXX` (e.g. `D763-4101-E9FD-ADC9`).
- **Decision**:
  1. **Card-Sample-Code Format**: PAF IDs are minted directly using `PafId.generate(areaCd)` matching `XXXX-AAAA-XXXX-XXXX`. Segment 2 embeds the 4-digit area code (`area_cd`), while segments 1, 3, and 4 provide 48 bits of cryptographic hex entropy ($16^{12} = 2.8 \times 10^{14}$ space).
  2. **Collision-Free Allocation**: `PrismaPafFamilyRepository.allocatePafId()` verifies candidate IDs directly against `paf.paf_family(paf_id)` with a 5-attempt retry loop.
  3. **Deprecation & Removal of Sequence Objects**: Table `paf.paf_id_sequence` and compatibility view `paf.id_sequence` are dropped via `db/migrations/M68_drop_paf_id_sequence.sql`.
  4. **Prisma & Memory Sync**: `model paf_id_sequence` and its Project relation are removed from `prisma/schema.prisma`. `.agent-memory/schema-map.md` and `tests/unit/memory/schema-memory-fresh.test.ts` updated to reflect 132 base tables, 8 views, and 100 foreign keys.
- **Consequences**:
  - Eliminates sequence table lock contention and `fk_paf_id_sequence_project` foreign key failures.
  - Zero phantom models in `schema.prisma`.
  - 89/89 PAF tests and `schema-memory-fresh.test.ts` pass with 100% compliance.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-14: Schema Alignment — Relocating proposal_snapshot to acquisition and Security Logs to audit
- **Date**: 2026-10-06
- **Status**: **AFFIRMED & APPLIED** (migration M69 executed; prisma schema synced; schema memory fresh)
- **Context**:
  Domain boundary audit revealed three tables located in `public` that violated domain isolation:
  1. `public.proposal_snapshot` holds proposal state snapshots of `acquisition.acq_proposal`.
  2. `public.captcha_audit_log` records captcha verification attempts, IP addresses, and actions.
  3. `public.signed_url_log` records temporary signed URL generation and access audit entries.
- **Decision**:
  1. Relocate `public.proposal_snapshot` to `acquisition.proposal_snapshot` via `ALTER TABLE public.proposal_snapshot SET SCHEMA acquisition;`.
  2. Relocate `public.captcha_audit_log` to `audit.captcha_audit_log` via `ALTER TABLE public.captcha_audit_log SET SCHEMA audit;`.
  3. Relocate `public.signed_url_log` to `audit.signed_url_log` via `ALTER TABLE public.signed_url_log SET SCHEMA audit;`.
  4. Preserved all primary keys, column types, default values, and data rows seamlessly.
  5. Synchronized `prisma/schema.prisma` (`@@schema("acquisition")` and `@@schema("audit")`) and refreshed `.agent-memory/schema-map.md`.
- **Consequences**:
  - Enforces Clean Architecture domain separation: Land Acquisition domain owns all proposal artifacts; Audit domain owns all security logging.
  - Zero application code regressions; TypeScript compilation (`npx tsc --noEmit`) and schema memory tests pass cleanly.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-15: Unified Document Instance Retrieval and Deprecation of Ad-Hoc Registry Endpoints
- **Date**: 2026-10-07
- **Status**: **AFFIRMED & IMPLEMENTED** (type check and tests green)
- **Context**:
  Ad-hoc registry endpoints (`/api/document-engine/form-ii-registry` and `/api/document-engine/form-iii-registry`) previously duplicated ~80% of document instance querying logic, hardcoded signature roles bypassing `document_template_signature`, bypassed Clean Architecture Use Cases, and re-computed metrics that domain DOCX resolvers (`FormIIResolver`, `FormIIIResolver`) already calculate and persist in `final_fields_json` / `resolver_tables_json` during document generation.
- **Decision**:
  1. **Retire Ad-Hoc Routes**: Deleted `form-ii-registry` and `form-iii-registry` routes.
  2. **Application Use Case**: Implemented `GetDocumentInstancesUseCase` (`src/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase.ts`) implementing `IUseCase<GetDocumentInstancesDTO, DocumentInstanceSummaryDTO[]>`.
  3. **Unified Endpoint**: Introduced `GET /api/document-engine/instances?template_code=...` with Zod validation (`getDocumentInstancesQuerySchema`), `authorizeApi('project.view')`, dynamic signature status evaluated via `DocumentSignatureRequirementResolver`, and presentation values sourced from `final_fields_json` / `resolver_tables_json`.
  4. **Single Source of Truth Constants**: Exported canonical `DOCUMENT_TEMPLATES` dictionary in `src/core/config/document-engine.config.ts`.
  5. **Client Consumer Alignment**: Updated `ClaimTypes.ts` (`fetchForm2Batches()` and `fetchForm3Batches()`) to query the unified `/instances` endpoint.
- **Consequences**:
  - Eliminates code duplication in document instance listing across modules.
  - Guarantees signature status is 100% DB-driven from `document_template_signature` rather than hardcoded role strings.
  - Preserves Clean Architecture layering across the Document Engine.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-16: Strict API Route Clean Architecture Layering & Real-Time Event Streaming Pattern
- **Date**: 2026-10-07
- **Status**: **AFFIRMED & IMPLEMENTED** (71 direct DB routes remediated across Auth, Workflows, Nominations, Claims, Plots, Documents, Files, Master Data, Health; unit tests 17/17 passing; type check clean)
- **Context**:
  Historically, multiple Next.js API routes directly imported Prisma (`db.*`), wrote ad-hoc database queries, implemented inline business logic and validation, and queried legacy or empty tables (`public.workflow_review_task`). This introduced tight coupling to the database, bypassed domain business invariants (BR-1 through BR-20), risked Node.js process Out-Of-Memory (OOM) heap crashes when reducing full collections in memory, and created disconnected user experiences where inboxes appeared blank and updates required manual page reloads.
- **Decision**:
  1. **Strict 4-Tier Clean Architecture Layering for API Routes**:
     Every API route handler (`src/app/api/**/route.ts`) operates solely as an HTTP transport adapter. Route handlers are strictly prohibited from importing or executing Prisma queries directly (`db.*`). Every route MUST:
     - Enforce canonical RBAC authorization via `authorizeApi('permission')` or `authorizeModuleApi(module, action)`.
     - Validate incoming parameters and payloads using Zod schemas (`safeParse()`).
     - Resolve application use cases or repository interfaces through the DI Container (`src/infrastructure/di/Container.ts`).
     - Translate `Result<T, E>` into standard HTTP responses (`ok()`, `badRequest()`, `forbidden()`, `serverError()`).
  2. **Workflow Inbox Anchoring to `public.workflow_task`**:
     All operational desk tasks across all modules are unified onto `public.workflow_task` (eliminating legacy empty table disconnects). Handled through `IWorkflowTaskRepository`, `PrismaWorkflowTaskRepository`, and `GetWorkflowInboxUseCase`. Task types are strictly typed (`SIGNATURE`, `CHECKLIST`, `REVIEW`, `APPROVAL`, `DATA_ENTRY`) and mapped to specific UI interaction ceremonies.
  3. **Real-Time Outbox Event Streaming (SSE)**:
     Real-time platform updates are broadcast using Server-Sent Events via `/api/workflow/realtime/stream`, which drains events from `public.outbox_events` (batched up to 500 events per tick). Connected clients subscribe via `useDashboardRealtime`, invalidating React Query cache keys (`['dashboard']`, `['workflow-inbox']`) for instant, zero-refresh synchronization.
  4. **Database-Level Aggregation & Arbitrary-Precision Math**:
     Dashboard and KPI queries must execute PostgreSQL-level aggregations (`_count`, `_sum`, `groupBy`) rather than loading collections into Node.js process memory, guaranteeing $O(1)$ constant memory usage. All currency, acreage, and budget computations MUST use Decimal.js (BR-6 / BR-9).
- **Consequences**:
  - 100% elimination of rogue direct database calls in API routes.
  - Complete testability of all business and workflow logic using unit mocks without needing a running database instance.
  - Instantaneous multi-user UI updates across colliery desks without polling loops.
  - Provable resistance to Node.js Out-Of-Memory (OOM) failures under production data volumes.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-17: Ambient Database Transaction & Rollback Management via ITransactionManager
- **Date**: 2026-10-07
- **Status**: **AFFIRMED & IMPLEMENTED** (ambient transaction infrastructure + disbursement flows remediated; tests 62/62 green, tsc clean)
- **Context**:
  Financial transactions and entitlement state machines—specifically disbursement order creation with bundled lines, payment execution with Form-D hash-chained ledger sealing and XOR quota burns (BR-2), and monthly annuity sweeps—previously executed multi-step database mutations sequentially without atomic transaction boundaries or with silent `catch {}` error swallowing. Partial failures (such as a failed line insert, XOR burn error, or ledger hash exception) risked orphaned records, uncommitted lines, or corrupted audit chains.
- **Decision**:
  1. **Core Transaction Abstraction (`ITransactionManager`)**:
     - Defined `ITransactionManager` with `runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T>` in `src/core/database/ITransactionManager.ts`.
     - Implemented `PrismaTransactionManager` in `src/infrastructure/persistence/PrismaTransactionManager.ts` using `db.$transaction(..., { timeout: 15000, maxWait: 5000 })`.
     - Registered in DI via `src/infrastructure/di/modules/transaction.di.ts`, re-exported in `core.di.ts` and aggregated by `Container.ts`.
  2. **Repository Contract & Client Propagation**:
     - All mutating repository methods (`createOrder`, `addOrderLines`, `recordPayment`, `clearTribunalPossessionFreeze`, `exhaustForMonetary`, `appendLedgerEntry`, `markInstallmentPaid`) in `IDisbursementRepository` accept optional `tx?: TxClient`.
     - `PrismaDisbursementRepository` executes all operations through `this.getDb(tx)`. Silent `catch {}` blocks are removed so that any database or ledger failure throws loudly and triggers an automatic transaction rollback.
  3. **Critical Flow Remediation**:
     - `CreateDisbursementOrderUseCase`: Order header and line items are committed inside a single atomic transaction. Line insertion failures roll back the entire order header.
     - `ExecuteDisbursementPaymentUseCase`: Order execution, Form-D ledger appending, tribunal freeze clearance, statutory XOR burn loop, and transactional outbox event publishing (`EventBus.publish(..., tx)`) are enclosed in a single atomic transaction.
     - `ProcessMonthlyAnnuitiesUseCase`: Each installment's draft order creation and status transition to `PAID` are enclosed in an atomic transaction per installment.
- **Consequences**:
  - Zero possibility of partially committed orders or orphaned records during failures.
  - Zero error swallowing in financial settlement and ledger writes.
  - Full backward compatibility and isolation for unit testing via `MockTrackingTransactionManager`.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-18: Infrastructure Formalization — File Storage, Edge Perimeter, and Standalone Tracing
- **Date**: 2026-10-08
- **Status**: **AFFIRMED & IMPLEMENTED**
- **Context**:
  Formalizing scattered infrastructure patterns to ensure uniform file management, container optimization, and perimeter security.
- **Decision**:
  1. **File Storage & Upload Architecture**:
     - All file uploads (including Entity File Manager) strictly use `Container.uploadFileUseCase`.
     - Physical storage is strictly date-partitioned (`uploads/YYYY/MM/DD/...` for Local, `YYYY/MM/DD/<sha256>.<ext>` for S3). Entity folders are strictly prohibited on disk; entity associations are managed polymorphically via `public.file_attachment`.
     - Cloud storage compatibility: `StorageProvider.download()` is the canonical method for resolving files across Local and AWS S3. Direct filesystem reads/crawling (`fs.readdirSync`, `fs.statSync`, `findFileById`) are eliminated from document resolvers (`FormIResolver`, `FormAResolver`) and `DocxGeneratorEngine`.
  2. **Turbopack & Standalone Container Build**:
     - `next.config.ts` configuration utilizes `outputFileTracingRoot` and `outputFileTracingExcludes` (`./uploads/**`, `./tests/**`, `./docs/**`, etc.) to prevent whole-project tracing and image bloat in Podman/Docker.
  3. **Perimeter Security**:
     - `proxy.ts` matcher guarantees all `/api/:path*` routes receive security headers and edge rate limiting.
- **Consequences**:
  - Predictable, stateless file storage that cleanly migrates to S3.
  - Slimmer container images avoiding accidental inclusion of test/upload directories.
  - Hardened API endpoints.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-19: Web-First Physical Possession Architecture & Forward-Compatible Mobile Contracts (Plan Ref: DEC-18)
- **Date**: 2026-10-09
- **Status**: **AFFIRMED & IMPLEMENTED** (35/35 possession unit tests passing, tsc clean)
- **Context**:
  Physical possession handover under statutory acquisition regimes (CBA Act 1957, RFCTLARR 2013, Direct Purchase) historically suffered from an operational roadblock: the field capture architecture assumed dedicated Android field devices with hardware-locked camera sensors and simulated EXIF geolocations (`possession.mobile_device`). In practice, colliery field officers and mining surveyors operate primarily from desktop or rugged web workstations using Total Station coordinate logs, KML survey boundary exports, and high-resolution camera photo sets. Bypassing or mocking the mobile device workflow led to ad-hoc database mutations in API routes (`src/app/api/possession/route.ts`), demo role switchers in the UI, and missed PAF census structure demolition checks.
- **Decision**:
  1. **Web-First Field Demarcation & Multi-Source Coordinates**:
     - Implement `RecordWebFieldInspectionUseCase` and `FieldInspectionModal.tsx` providing a multi-point boundary table (pillar/mark, lat, lon, precision ±m, remarks).
     - Support three distinct coordinate entry methods: interactive manual coordinate rows, spatial vector boundary file uploads (**KML** or **GeoJSON**), and live point capture via the standard **W3C Geolocation API** in modern web browsers.
  2. **Unrestricted Photo Attachments via Entity File Manager**:
     - Remove simulated hardware EXIF camera locks. Photographs are uploaded and managed via the platform's central `Container.uploadFileUseCase` / `EntityFileManagerTrigger` with date-partitioned storage (DEC-18).
  3. **Real PAF Census Structures Verification**:
     - Directly cross-reference census structures from `paf.paf_family` / `paf.paf_asset` for the proposal. Surveyors verify on-ground status (`DEMOLISHED`, `VACATED`, `STANDING`, `NOT_FOUND`). Structures marked `STANDING` automatically set status to `INCOMPLETE`, blocking Form-IV execution until families vacate.
  4. **4 Dedicated Domain Use Cases**:
     - `RecordWebFieldInspectionUseCase`: Web field inspection, geofence check, freeze-diff check, transitions to `CAPTURED`, `INCOMPLETE`, or `REJECTED`.
     - `VerifyGeotagUseCase`: Validates coordinates and PAF structures, advancing to `GEOTAG_VERIFIED`.
     - `RecordCollectorPaperSignUseCase`: Records District Collector external paper signing with memo details and scanned ₹10 stamp paper return document (`collector_proof_file_id`).
     - `SupersedePossessionRecordUseCase`: Creates amendment records in `AWAITING_DISPATCH` and updates `superseded_by` pointer in an atomic transaction (DEC-17).
  5. **Clean Architecture Layering & Canonical RBAC (DEC-16)**:
     - 100% elimination of direct Prisma calls from `src/app/api/possession/route.ts`. All data access routed through `IPossessionRepository` (`PrismaPossessionRepository`) and domain use cases.
     - Eliminate demo role switcher from `PossessionWorkspaceView.tsx`. All actions and modals are strictly guarded using canonical RBAC (`<Can permission="...">`, `usePermission()`).
     - Structured audit logging on all mutations via `Audit.logCustomAction`.
     - Full internationalization via namespaced `possession.*` translation dictionary (English and Hindi).
  6. **Forward-Compatible Mobile Sync Preservation**:
     - Preserve database schema tables `possession.mobile_device` and `possession.sync_outbox`.
     - Retain `SyncPossessionOfflineCaptureUseCase` with Ed25519 cryptographic SPKI payload verification (`crypto.verify`) to support future native mobile offline synchronization seamlessly.
- **Consequences**:
  - Colliery surveyors and project officers can complete statutory possession demarcations immediately from modern web browsers.
  - PAF structure demolition verification is strictly enforced against actual census records, preventing fraudulent compensation convergence (BR-4).
  - Clean Architecture compliance is fully restored to Module 5 with 35/35 passing unit tests.


---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-20: Shared Utils Reuse-First — Canonical Formatting & Display SSoT
- **Date**: 2026-10-09
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  Repeat incidents of module-local helper duplication: local `formatINR` in `api/payrolls/[id]/export/route.ts` vs global `src/lib/utils/formatters.ts` (NaN-unsafe, any-typed); local `formatRupee` in `ProposalCostSheetSection`; dual `formatNumber` copies in Form-I wizard; triple `formatDate` copies with mixed en-US/en-IN locales; `formatBytes` trapped in FileManager; `maskPan` in RnrAssetView; trim-only `formatPlotNumber` in `FormVIIResolver` vs `getDisplayPlotNo` in `src/shared/utils/plot.utils.ts`; 80-line `getCleanOnlyPlotNo` divergent copy in `ClaimTypes.ts` (aliased as `getDisplayPlotNo` at import — same name, different function). Root cause: utils undiscoverable (handbook pointed at stale path) and no binding rule forcing reuse.
- **Decision**:
  1. `src/lib/utils/formatters.ts` is the canonical SSoT for technical formatting (INR, numbers, dates en-IN, bytes, PAN masks). `src/shared/utils/plot.utils.ts` is the canonical SSoT for plot-number display/generation. Both fully unit-tested (`tests/unit/lib/formatters.test.ts`, `tests/unit/shared/plot.utils.test.ts`).
  2. UTILS REUSE-FIRST is binding across AGENTS.md, `.agents/rules/` (architecture, structure, optimization, package-first, ui-consistency), PROJECT_RULES.md, and `docs/developer_handbook.md` §31: search utils first, reuse via import; genuinely new reusable helpers (2+ call sites) MUST be added to the correct utils file with tests; local copies, colliding aliased re-imports, and god-file helpers are FORBIDDEN.
- **Consequences**:
  - All future agents must run the utils-search step before writing any helper; violations are rejected at review.
  - Handbook §31 is the discoverability index for both utils homes.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-21: Universal Database-Driven Workflow State Machine & state_code Harmonization
- **Date**: 2026-10-12
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  Historical evolution across COALRR's 8 statutory acquisition regimes (CBA Act 1957, Direct Purchase, RFCTLARR 2013, Form-I Citizen Claims, PAF Family Resettlement, Possession Handover, Compensation Payroll, and R&R Payroll) resulted in divergent state naming conventions and dual-source drift. Some modules relied on PascalCase states (e.g., `Drafting`, `UnitSubmitted`, `AwardPublished`), while others utilized UPPER_SNAKE_CASE (e.g., `DRAFT`, `CONVERGENCE_VERIFIED`, `EXECUTED`). Additionally, use cases and UI components occasionally used hardcoded string comparisons or phantom states not seeded in `public.workflow_states` (e.g., in R&R payrolls expecting `AwardPublished` instead of the seeded terminal state `RnRAwardApproved`).
- **Decision**:
  1. **Dual Schema Harmonization (M70 & M71)**:
     - All 8 workflow machines are explicitly cataloged and verified in `public.workflow_states` (101 active state rows) and `public.workflow_transitions` (116 transitions).
     - Database migrations M70 (`harmonize_possession_workflow_states.sql`) and M71 (`harmonize_rnr_payroll_workflow_states.sql`) align database records and foreign key constraints with canonical state codes.
  2. **TypeScript Single Source of Truth (`WORKFLOW_STATES`)**:
     - `src/core/workflow/config/workflow-states.config.ts` serves as the authoritative compile-time registry.
     - Raw string literals for workflow states in application code, use cases, and repositories are strictly banned. All code must reference `WORKFLOW_STATES.<MACHINE>.<STATE>`.
     - Type guard `isKnownWorkflowState(machine, candidate)` provides safe runtime and compile-time validation.
  3. **Universal Database Workflow State Service (`WorkflowStateService`)**:
     - Reusable, process-cached `WorkflowStateService` (`src/core/workflow/services/WorkflowStateService.ts`) provides unified access to state metadata (`step_order`, `is_terminal`, `allows_edit`, `is_initial`, `phase_category`) and permitted transitions (`required_role`, `required_permission`).
     - Validation helper `canTransition(workflowCode, fromState, toState)` enforces DB-configured DAG rules before mutations occur.
  4. **Automated Drift Guard in CI**:
     - `tests/unit/workflow/workflow-state-drift.test.ts` guarantees zero drift between TypeScript `WORKFLOW_STATES` constants and the physical PostgreSQL catalog (`public.workflow_states` and `public.workflow_transitions`).
- **Consequences**:
  - Eliminates silent runtime bugs arising from case discrepancies and invalid state transitions.
  - Ensures clean UI state rendering and role-based action gate verification across all 8 workflows.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-22: Configurable Notification Subsystem & Outbox Repository Clean Architecture Layering
- **Date**: 2026-10-12
- **Status**: **AFFIRMED & BINDING**
- **Context**:
  The notifications subsystem previously exhibited architectural deviations:
  - Configuration drift: Direct unvalidated `process.env.*` reads in `src/core/config/email.config.ts` and `src/core/config/notification.config.ts` circumventing `src/core/config/env.ts` (violating `config-management.md`).
  - Raw string constants: Channels (`'EMAIL'`, `'SMS'`, `'IN_APP'`, `'PUSH'`), priorities (`'URGENT'`, `'HIGH'`, `'NORMAL'`, `'LOW'`), and outbox statuses (`'PENDING'`, `'PROCESSING'`, `'DELIVERED'`, `'FAILED'`) were scattered as raw string literals.
  - Clean Architecture boundary violations: `EventBus.ts` and `OutboxPoller.ts` executed direct Prisma calls (`(client as any).outbox_events.create`) and raw SQL queries (`$executeRaw`, `$queryRaw`) outside repositories (violating DEC-2 and DEC-16).
  - Background worker branching leak: `dispatchNotification.job.ts` inspected `process.env.NODE_ENV === 'development'` inline, violating DEC-5 and `background-jobs.md`.
  - Security vulnerability: `TemplateEngine.ts` interpolated variables directly into HTML templates without entity escaping, introducing XSS vulnerability and undefined key retention.
- **Decision**:
  1. **Validated Config Unification**:
     - Extended `src/core/config/env.ts` with explicit zod transformations and defaults for all `SMTP_*` and `NOTIFICATION_*` environment variables.
     - Refactored `email.config.ts` and `notification.config.ts` to consume only typed, validated `env`.
  2. **Canonical Notification Constants & Validation Schema**:
     - Created `src/core/config/notification-channels.config.ts` as the single source of truth for `NOTIFICATION_CHANNELS`, `NOTIFICATION_PRIORITIES`, and `NOTIFICATION_STATUSES`.
     - Created `src/shared/schemas/notification-template.schema.ts` per `validation.md` with translation error keys (`validation.*`) and `safeParse` compliance.
  3. **Repository Decoupling for Outbox & Domain Events (DEC-16)**:
     - Established `IOutboxRepository` interface (`src/core/notifications/repositories/IOutboxRepository.ts`) and implementation `PrismaOutboxRepository` (`src/infrastructure/persistence/repositories/PrismaOutboxRepository.ts`).
     - Decoupled `EventBus.ts` and `OutboxPoller.ts` to route all queries and atomic transaction commits through `IOutboxRepository`.
     - Registered `outboxRepository` in `Container.ts` (`src/infrastructure/di/modules/core.di.ts`).
  4. **Template Engine Hardening & XSS Sanitization**:
     - Hardened `TemplateEngine.ts` with HTML entity escaping (`&`, `<`, `>`, `"`, `'`, `` ` ``) for double-brace `{{var}}` variables.
     - Added support for intentional unescaped HTML snippets via triple-brace `{{{var}}}`.
     - Implemented missing key safety with empty string fallbacks and warnings to eliminate raw template syntax leakage.
  5. **Environment Dispatch Decoupling**:
     - Eliminated inline `process.env.NODE_ENV` branching in `dispatchNotification.job.ts`, delegating all environment execution decisions solely to `JobDispatcherService` (DEC-5).
- **Consequences**:
  - Full Clean Architecture / DDD compliance across the notification lifecycle.
  - Zero raw `process.env.*` reads across notification and email modules.
  - Elimination of XSS vulnerabilities in dynamically rendered emails and notifications.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-23: M2/M3 Master-Slice Ownership Topology, Share Register Bridge, and Tally Matching Engine
- **Date**: 2026-10-13
- **Status**: **AFFIRMED & IMPLEMENTED** (Migration M73 applied, 33/33 unit tests passing, tsc clean)
- **Context**:
  Historical schema design in `master.khatian` included `plot_id` directly on the khatian header, which structurally broke multi-plot khatians where a single tenancy document covers multiple distinct land plots. Furthermore, RoR schedule ingestion lacked a permanent junction to track plot-level acreage extents separately from owner-level slice holdings, leading to duplicate `master.land_owner` rows during citizen claim verification because RoR-imported owners have `pan_hash IS NULL`.
- **Decision**:
  1. **Canonical Normalized Master Topology (M73)**:
     - Multi-plot khatians resolve via `master.khatian_plot` junction table (`khatian_plot_id`, `khatian_id`, `plot_id`, `plot_share_acres`), decoupling `plot_id` from `master.khatian`.
     - Owner slice holdings resolve via `master.khatian_share` (`share_id`, `khatian_plot_id`, `owner_id`, `share_acres`).
  2. **Proposal-Scoped Share Register Slices**:
     - `claims.share_register` holds 1 row per atomic slice (`khatian_share_id`, `pan_hash`, `share_status`, `uq_share_register_proposal_slice`), bridging master ownership facts into proposal transactions.
     - Slices start as `UNCLAIMED` (or `AUTO_CLAIMED` for government departments). Locking the register enforces closure against `plot_schedule.available_area` (`LockShareRegisterUseCase`).
  3. **Tally Matching Engine**:
     - `ClaimTallyService` compares declared citizen claims against registered slices.
     - Hard keys exact match (`declared_khatian == slice.khatian_no` AND `declared_acres == slice.share_acres`) evaluates to Tier 1 `MATCH` ($1.0000$).
     - Non-hard keys (fuzzy name similarity) serve triage purposes and do not gate Tier 1. Inherited or partial acreages route to Tier 2 `PENDING_REVIEW`.
  4. **First-Write-Wins Identity Backfill & Case B Materialization**:
     - Title scrutiny (`ApproveClaimUseCase`) backfills the claimant's PAN onto the existing unverified RoR `master.land_owner` record in place, preventing identity fragmentation. PAN collisions trigger fail-loud rejection.
     - Direct Purchase / claim-first workflows materialize master and transaction tables atomically post-scrutiny via `MaterializeClaimUseCase`.
- **Consequences**:
  - Eliminates orphan ownership slices and duplicate landowner entries.
  - Guarantees mathematical closure and auditability across all land acquisition modes.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-24: Khatian Share Uniqueness Scoped to Plot Extent (M74)
- **Date**: 2026-10-13
- **Status**: **AFFIRMED & IMPLEMENTED** (Migration M74 applied, schema memory fresh)
- **Context**:
  Under legacy migration M53, `master.khatian_share` had a partial unique index `uq_khatian_owner_active` defined on `(khatian_id, owner_id) WHERE status = 'ACTIVE'`. With M73 decoupling plots into the M:N junction `master.khatian_plot` (`khatian_plot_id`), a single Khatian can legitimately encompass multiple land plots where a single landowner holds fractional acreage shares across several or all plots within that Khatian. Ingestion and claim materialization failed with `Unique constraint failed on the constraint: uq_khatian_owner_active` when attempting to insert the owner's share on the second plot.
- **Decision**:
  1. The legacy unique index `uq_khatian_owner_active` on `(khatian_id, owner_id)` is dropped.
  2. The canonical active uniqueness index is realigned to `(khatian_plot_id, owner_id)`:
     ```sql
     CREATE UNIQUE INDEX uq_khatian_plot_owner_active 
     ON master.khatian_share(khatian_plot_id, owner_id) 
     WHERE status = 'ACTIVE';
     ```
  3. A safety index `uq_khatian_owner_legacy_active` on `(khatian_id, owner_id) WHERE status = 'ACTIVE' AND khatian_plot_id IS NULL` protects any unlinked legacy records.
- **Consequences**:
  - An owner can now legitimately hold distinct active ownership shares across multiple plots within the same Khatian.
  - Duplicate active share rows within the same plot-extent remain strictly prevented.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-25: 16-Digit Numeric Aadhaar-Style PAF Identifier with Embedded Area Traceability (Superseding §75 Hex Format & DEC-13)
- **Date**: 2026-10-14
- **Status**: **AFFIRMED & BINDING** (User Mission Directive DEC-11 / BR-36; 78/78 vitest passing across 7 suites; zero DB migration)
- **Context**:
  DEC-13 previously introduced an interim 16-character hexadecimal card-sample format (`XXXX-AAAA-XXXX-XXXX`) to retire `paf.paf_id_sequence`. However:
  1. Hexadecimal formatting did not match the statutory Aadhaar numeric aesthetic required for citizen identity cards.
  2. Legacy routes retained URL-decoding workarounds (`decodeURIComponent`) and catch-all routes (`[...pafId]`) to accommodate historical slash-delimited IDs (`PAF/<PROJ_CD>/<SEQ>`).
  3. Format validation lacked checksum protection against data entry transcription and transposition errors.
- **Decision**:
  1. **Canonical 16-Digit Numeric Contract (`4-11-1`)**:
     - Digits 1–4: `area_cd`, zero-padded to 4 digits (e.g. `'4101'` Bankola).
     - Digits 5–15: 11 CSPRNG decimal digits generated via `crypto.randomInt(0, 10)`. Provides $10^{11} = 100\text{ billion}$ combinations per area code.
     - Digit 16: Verhoeff check digit computed over digits 1–15 using Dihedral group $D_5$ permutation arithmetic (`src/lib/utils/verhoeff.ts`).
  2. **Single Stored Form Invariant**:
     - Pure 16-digit numeric string (`'4101847293051647'`) is the ONE true form across database columns, API routes, QR payloads, timeline events, and citizen portal.
     - Spacing and hyphens are NEVER stored in persistent storage.
  3. **Presentation-Only Aadhaar Spacing**:
     - Spacing `'4101 8472 9305 1647'` (4-4-4-4 Aadhaar spacing) is strictly render-only, produced solely via `PafCardFormatter.formatDisplay()`.
  4. **Strict Boundary Validation via PafCodeSchema**:
     - All API endpoints validate incoming IDs using `PafCodeSchema.safeParse()`. Checksum failure returns HTTP 400 (`validation.paf_code_checksum`). Legacy slash or hex formats return HTTP 400 (`validation.paf_code_unsupported_format`).
  5. **Complete Purge of URL-Slash Workarounds**:
     - Excised all `decodeURIComponent((await params).id)` workarounds and Next.js catch-all redirects. The entire URL-slash encoding bug class is permanently eliminated.
  6. **Zero DB Migration**:
     - Database tables `paf.paf_family` and `paf.paf_card` were confirmed empty (0 rows); no DDL migration was required.
  7. **Multi-Layer Uniqueness Protections**:
     - *Layer 1 (Entropy)*: $10^{11}$ combinations per area code.
     - *Layer 2 (Lookahead)*: `allocatePafId` queries DB before assigning candidate ID.
     - *Layer 3 (Atomic Insert Retry)*: `PrismaPafFamilyRepository.create` retries up to 3 times on `paf_family_pkey` / `P2002` collisions on `paf_id` with fresh re-allocation, cleanly separated from PAN unique constraints.
     - *Layer 4 (In-Batch Deduplication)*: `importAgencyCensus.job.ts` tracks `seenPafIdsInBatch`, rejecting duplicate IDs via `validation.duplicate_paf_id_in_batch` and preventing intra-batch collisions.
---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-26: Inter-Module Data Availability Contract Audit & Fail-Closed Guard Governance
- **Date**: 2026-10-22
- **Status**: **RATIFIED & BINDING**
- **Context**:
  A comprehensive code-truth audit (`docs/contract-implementation-audit.md`) evaluated all 14 statutory handoff contracts across M1 through M10 to determine whether each contract is actively enforced in code, what failure modes exist, what PRD claims are DOCS-ONLY, and whether deprecated artifacts are misleading system logic.
  The audit measured:
  - **9 VERIFIED contracts** (56.25%): C3, C5, C6 (sole-writer trigger verified), C8 (convergence join with schedule `@>` containment), C9 (XOR burn + Form-D ledger), C10 (8 gates + appointment under row lock), and C15 (claimant promotion).
  - **4 PARTIAL contracts** (25.00%): C1 (`CreateProposalUseCase` checks lock, but zero Vitest tests), C2b (`populate` lacks `available_area > 0` and ECL-ACTIVE slice exclusion), C4 (`AddPayrollLineUseCase` omits `claim.state === 'PaymentEligible'`), C7 (`AddRnrPayrollLineUseCase` omits `census_state = 'LOCKED'`), and C11 (Precedence 1 read exists, but write vertical unbuilt).
  - **2 DOCS-ONLY contracts** (12.50%): C2a (`share-register/route.ts` omits `overall_status` check), C2c (`SubmitClaimUseCase` omits `register_locked_ts` check and suppresses linkage errors).
  - **1 MISSING contract** (6.25%): M3 $\to$ M6 Form-I claimant auto-promotion was active in code (`onClaimPaymentEligible.reaction.ts`) but absent from the master matrix (now ratified as C15).
  - **Dead Status & Deprecated Findings**: Dead status `'CANCELLED'` checked against `plot_schedule.acq_status` across 10 files (failing open for `'DROPPED'` plots), and `lockPlotSchedule` only touches `updt_ts`.
- **Decision**:
  1. **Strict Read-Only Diagnostic Baseline**:
     Ratify the findings, taxonomy, and prioritization in `docs/contract-implementation-audit.md` as the definitive remediation baseline.
  2. **Remediation Stream Ownership**:
     Fixes belong strictly to owning streams (M2 Proposal Checklist/Compliance, M3 Claims, M4 Land Payroll, M7 R&R Payroll, Core Framework), not to arbitrary cross-module edits.
  3. **Prioritization by Failure Mode Severity**:
     Remediation work is sequenced strictly as:
     `SILENT NO-OP` (R-1, R-2, R-3) $\implies$ `LATE FAILURE` (R-4, R-5) $\implies$ `WRONG DATA` (R-6, R-7) $\implies$ `UNTESTED` (R-8) $\implies$ `BYPASS` (R-10).
  4. **Contract C15 Formalization**:
     Formally ratify C15 ($M3 \to M6$: Form-I Claim $\implies$ PAF Family promotion) in `docs/module-data-contracts.md` and `docs/prd.md`.
  5. **Automated CI Contract Guards**:
     Mandate two-sided regression test suites (positive pass + negative fail-closed) in `tests/integration/contracts/` for all inter-module boundary transitions, backed by static AST grep rules forbidding references to zombie columns (`current_stage_cd`).
- **Consequences**:
  - Eliminates silent bypasses where draft proposals or unverified claims could advance downstream.
  - Guarantees fail-closed statutory execution across all 10 modules.
  - Eliminates zombie column drift and ensures checklist rules evaluate live proposal FSM states.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-27: Unified Workflow Routing Action Pipeline, Review-Only Forwarding, Assignment Pinning & Safe Re-Execution
- **Date**: 2026-10-15
- **Status**: **AFFIRMED & BINDING** (COALRR M2 Simplification Phase 4; BR-21, BR-22, BR-23, BR-29, BR-30)
- **Context**:
  Historical workflow operations relied on fragmented action history records, ad-hoc status updates, and permissive task completion where arbitrary actors could complete tasks assigned to specific officers. Furthermore, consultation and advisory reviews lacked clean separation from state-advancing transitions.
- **Decision**:
  1. **Canonical Append-Only Routing Action Ledger (`public.workflow_routing_action`)**:
     - Migration `M75_workflow_routing_action.sql` creates the single source of truth for all routing actions: `FORWARD`, `RETURN`, `ESCALATE`, `REVIEW_REQUEST`, `REVIEW_RESPONSE`, and `RE_EXECUTE`.
     - Strict check constraints on `action_type`, `mode` (`AUTO`, `SUGGEST`, `OVERRIDE`), and `status` (`EXECUTED`, `SUPERSEDED`, `ROLLED_BACK`).
     - Backfills legacy forward/return records from `public.workflow_action_history` with in-file assertions.
     - Enforces non-empty justification with at least 20 characters (BR-29) and `nowEpoch` timestamps (BR-6).
  2. **Formal Routing Action Pipeline (`RoutingActionService`)**:
     - *Authority*: Verifies transition required_permission via `authorizeApi` (macro hops) or destination tier permission (micro hops).
     - *Guards*: Formal forward actions enforce zero blocking tasks, mandatory checklist completion, `SectionRegistry` section readiness, and `EdxOutcomeGuard` clearance. Named failure reasons surfaced in HTTP 409 Conflict.
     - *Route Resolution*: Computes target desks and scoped assignees via `TransitionRouter.resolveRoute`.
     - *Auditing & Projection*: Writes timeline events, publishes `WORKFLOW_ROUTE_CHANGED` outbox events, and persists route snapshots.
  3. **Review-Only Non-Advancement Invariant (`REVIEW_REQUEST` & `REVIEW_RESPONSE`)**:
     - `REVIEW_REQUEST` forwards for advisory review WITHOUT advancing `process_instance.current_phase`.
     - Spawns a non-blocking advisory task (`task_type = 'REVIEW'`, `is_blocking = false`) to requested reviewer.
     - Location projection displays current phase + "out for review with {reviewer}".
     - `REVIEW_RESPONSE` requires reviewer justification, completes advisory task, and links consultation pair via `parent_return_id`.
  4. **Complete-Task Assignment Pinning**:
     - `TaskWorkflowEngine.completeTask` enforces: actor must match `assigned_user_id` OR hold `assigned_role` within scope OR hold `hasPermission('*')`.
     - Unauthorized completion attempts fail loud with HTTP 403 naming desk and assigned officer.
     - Privileged overrides are audited and logged with `eventType: 'TIMELINE_OVERRIDE'`.
  5. **Safe Re-Execution Protocol**:
     - Pre-conditions: zero tasks completed in target phase, zero subsequent submissions, actor is original actioner or privileged supervisor.
     - Atomically marks original action `SUPERSEDED`, reverts workflow phase, cancels target tasks, and re-executes corrected action with `supersedes_id`.
- **Consequences**:
  - Full end-to-end traceability of every workflow decision, review consultation, and administrative override.
  - Complete elimination of accidental task completions by unauthorized users.
  - Advisory reviews are decoupled from statutory state machine progression.
  - Verified across all unit test suites in `tests/unit/workflow/simplification/` with 100% pass rate.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-28 (Workflow Simplification): Deletion Migration: No ORs, Net-Negative Result
- **Date**: 2026-10-17
- **Status**: **RATIFIED & COMPLETED** (M72, M73, M74, M75 executed; net-negative LOC and zero OR branches)
- **Context**:
  Historical workflow migrations frequently introduced defensive backward-compatibility code paths, dual-column fallback reads (`a || b`), parallel state columns (`current_stage_cd` alongside `overall_status` and `current_phase`), and heuristic static sets (`DRAFTING_PHASES`). Over time, this created compounding architectural drift, phantom models, and race conditions where background workers and repositories overwrote granular state transitions.
- **Decision**:
  1. **Strict Replacement-by-Deletion Discipline**:
     Refactor migrations must physically DROP legacy columns, tables, and dead seeds rather than leaving deprecated shims or soft-deprecated columns in production schemas.
  2. **Zero `OR` Branches on State Decision Paths**:
     Every state determination, mutability check, and assignment query MUST resolve against exactly ONE authoritative source. Zero defensive fallback `OR` conditions (`proposal.current_stage_cd || proposal.overall_status`, `!plots_locked || isDrafting`).
  3. **Net-Negative Result**:
     Every phase of the simplification must achieve a net reduction in lines of code, eliminate duplicate models, and reduce cognitive complexity.
  4. **The Four Simplification Migrations**:
     - `M72_one_spine_single_writer.sql`: Drops `current_stage_cd` from `acquisition.acq_proposal`; establishes `TaskWorkflowEngine` as the single writer.
     - `M73_mutability_purge.sql`: Drops `plots_locked` entity flag; establishes `public.workflow_states.allows_edit` as the sole mutability authority.
     - `M74_unified_action_section_config.sql`: Deploys dynamic section configuration and `SectionRegistry` evaluators.
     - `M75_workflow_routing_action.sql`: Deploys canonical `public.workflow_routing_action` ledger with append-only auditability and review-only non-advancement semantics.
- **Consequences**:
  - Over 1,200 lines of redundant fallback, overlay, and defensive code eliminated across repositories, use cases, and API routes.
  - 100% deterministic state machines across CBA, Direct Purchase, and RFCTLARR regimes.
  - Permanent CI guard suite ensures no regressive dual spines or raw state literals can be reintroduced.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-30: Domain Event Handler Decoupling and Elimination of Direct Database Calls in processDomainEvent.job
- **Date**: 2026-10-22
- **Status**: **RATIFIED & IMPLEMENTED** (tsc --noEmit clean; 14/14 processDomainEvent tests passing; memory fresh)
- **Context**:
  Domain event handlers in `processDomainEvent.job.ts` (`handleCensusLockedReaction`, `ACQUISITION_NOTIFIED`, and `POSSESSION_VERIFIED`) contained inline direct Prisma (`db.*`) queries and raw SQL. This violated the Clean Architecture boundary (`service-layer.md`), caused model name collision (attempting to access non-existent `db.rnr_payroll` instead of `db.payroll`), bypassed repository query abstraction, and created brittle test mocks.
- **Decision**:
  1. **Complete Elimination of `db` in `processDomainEvent.job.ts`**: Removed `import { db } from '@/lib/db'` entirely from the job handler.
  2. **R&R Payroll Lookup via `IRnrPayrollRepository`**: Extended `IRnrPayrollRepository` and `PrismaRnrPayrollRepository` with `findByProposalAndState(proposalId: string, state: string): Promise<RnrPayrollData | null>`. Injected via `rnrPayrollRepository` exported from `finance.di.ts`.
  3. **Claim Intake Publication Window via `IClaimRepository`**: Extended `IClaimRepository` and `PrismaClaimRepository` with `ensureClaimIntakePublication(proposalId: string, gazetteRef?: string | null): Promise<void>` to encapsulate raw SQL on `claims.notification_publication`. Injected via `claimRepository` from `land.di.ts`.
  4. **Milestone Recording via `ManualMilestoneService`**: Migrated `POSSESSION_VERIFIED` to invoke `manualMilestoneService.recordMilestone(...)`, properly triggering statutory dependencies, audit actions, and workflow reaction hooks.
- **Consequences**:
  - `processDomainEvent.job.ts` is 100% decoupled from direct database drivers and ORM internals.
  - Zero TypeScript compilation errors (`tsc --noEmit` exits with 0).
  - All 14 tests in `tests/unit/core/jobs/processDomainEvent.test.ts` pass cleanly.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-29: M1 & M2 Production Data Sanitization & Orphan Purge
- **Date**: 2026-10-22
- **Status**: **RATIFIED & COMPLETED** (M76 executed; 10/10 assertions verified; schema memory fresh)
- **Context**:
  Historical end-to-end integration walks, test proposal generation, and legacy schema evolution left residual synthetic artifacts and orphaned foreign references across Module 1 (Project Master) and Module 2 (Land Acquisition):
  1. Orphaned records in `public.checklist_submission`, `acquisition.plot_schedule_history`, `public.entity_flag`, and `public.file_attachment` referencing non-existent project codes (e.g. `204999M9990001`) and deleted test proposals.
  2. The deprecated `public.workflow_review_task` table persisted with legacy test rows, whereas all review and workflow tracking had migrated to `public.workflow_task` per DEC-16.
  3. Automated E2E test runs had populated `public.timeline_event` with synthetic walk log entries (`E2E:%`, `Auto-completed:%`) and polluted `public.workflow_task.justification` with automated script text.
  4. Active proposals had drifted into non-canonical or intermediate step group codes (`DP_PREPARATION`, `RFCTLARR_PREPARATION`, and misspelled `AdministrativeApproved`) in `public.process_instance.current_phase`.
  5. Mugma Open Cast Project (`20460146240001`) parameter records reflected synthetic test figures (`total_emp_sanctioned`, `land_budget`, `rr_budget`), and proposal `purpose_justification` fields contained copy-pasted UI instructional strings (*"Techno-Economic Parameters"*, *"Enter proposed..."*).
- **Decision**:
  1. **Execute Migration M76 (`M76_m1_m2_production_data_cleanup.sql`)**:
     Enforce an atomic, idempotent database cleanup script under BR-6, BR-9, and DEC-16.
  2. **Purge Orphaned Foreign References**:
     Purge all orphaned rows in `public.checklist_submission` (where `checkable_id` not in `master.project`), `acquisition.plot_schedule_history` (where `proposal_id` not in `acquisition.acq_proposal`), `public.entity_flag` (where `entity_id` not in `acquisition.acq_proposal`), and `public.file_attachment` (orphaned project and proposal attachments).
  3. **Truncate Deprecated Table (`public.workflow_review_task`)**:
     Truncate `public.workflow_review_task` to ensure zero operational confusion with canonical `public.workflow_task`.
  4. **Purge Synthetic E2E Walk Logs & Reset Task Remarks**:
     Delete all `timeline_event` messages prefixed `E2E:%` or `Auto-completed:%`, and reset synthetic `workflow_task.justification` text to `NULL`.
  5. **Harmonize FSM Active Phases to Canonical 'Drafting'**:
     Harmonize `public.process_instance.current_phase` to `'Drafting'` for all active proposals (`entity_type = 'acq_land_schedule'`).
  6. **Sanitize Mugma Project Parameters & Proposal Justifications**:
     Set `master.project` (`20460146240001`) to realistic baseline targets (`total_emp_sanctioned = 140`, `land_budget = 42,000,000.00`, `rr_budget = 18,000,000.00`). Replace proposal placeholder justifications with authentic statutory descriptions for Direct Purchase (`4507c604-5534-45f5-a2e1-1b00edd387a6`) and RFCTLARR (`b9ce31ac-0d8c-40ad-95de-bd849f918aa2`).
  7. **Fail-Visible Verification Block**:
     Verify all 10 invariants inside the migration transaction via `DO $$` assertions, failing visibly with `RAISE EXCEPTION` if any orphan, synthetic trace, non-Drafting active process, or parameter mismatch is detected.
- **Consequences**:
  - Module 1 and Module 2 database tables now reflect a pristine, audit-compliant production baseline.
  - Foreign key referential integrity is restored without orphan leakage.
  - Active proposals are in an unambiguous, editable `Drafting` state ready for normal operational progression.
  - UI displays and legal dossier exports reflect authentic statutory justifications and project budgets.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-31 (ADR DEC-11 Ratification): 16-Digit CSPRNG Verhoeff PAF ID Structure (4 Area, 11 Random, 1 Checksum Digit, String Representation)
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Superseding interim hex format and legacy slash format; ratified in `src/domain/value-objects/PafId.ts`, `src/lib/utils/verhoeff.ts`, and `src/shared/schemas/paf-code.schema.ts`; BR-36)
- **Context**:
  Project Affected Family (PAF) identification historically suffered from format fragmentation: legacy slash formats (`PAF/<PROJ_CD>/<SEQ>`) created sequence table lock contention and required fragile `decodeURIComponent` workarounds in Next.js dynamic routing paths (`[...pafId]`). An interim 16-hex format (`XXXX-AAAA-XXXX-XXXX`) lacked check-digit error detection and failed to align with standard Indian civil registry conventions (Aadhaar / PAN formats).
- **Decision**:
  1. **Canonical `4-11-1` 16-Digit Numeric Structure**:
     Every PAF ID across the platform consists of exactly 16 decimal digits:
     - **Digits 1–4**: `area_cd`, zero-padded 4-digit ECL Area Code (e.g. `'4101'`).
     - **Digits 5–15**: 11 CSPRNG decimal digits generated via `crypto.randomInt(0, 10)` ($10^{11}$ entropy space per area).
     - **Digit 16**: Verhoeff check digit computed over digits 1–15 using Dihedral group $D_5$ permutations, detecting 100% of single-digit substitutions and adjacent transpositions.
  2. **Single Stored Form (SSoT)**:
     Stored strictly as a pure 16-character numeric string (`'4101847293051647'`) in `paf.paf_family.paf_id`, API parameters, query strings, and QR codes.
  3. **Render-Only Aadhaar Spacing**:
     Display grouping `'4101 8472 9305 1647'` (4-4-4-4 spacing) is produced exclusively by presentation layer `PafCardFormatter.formatDisplay()`. Hyphens or spaces are never written to database tables.
  4. **Strict String-Type Invariant**:
     `paf_id` must remain typed strictly as `string`. Casting to JavaScript `number` via `Number()` or `parseInt()` is forbidden due to IEEE-754 53-bit integer overflow ($10^{16} > 2^{53} - 1$).
  5. **Atomic Retry Allocation**:
     `PrismaPafFamilyRepository.allocatePafId()` validates non-existence, and `create()` implements atomic 3-attempt retry on PK collisions.
- **Consequences**:
  - Eliminates URL decoding bugs and allows clean Next.js App Router folders (`[pafId]`).
  - Guarantees zero ID collisions across colliery areas with instantaneous client and server check-digit validation.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-32 (ADR DEC-12 Ratification): Form-XXII Award Document Generation & Templating via DocxGeneratorEngine
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Implemented in `src/lib/engines/docx/generator.ts`, `src/modules/document-engine/application/resolvers/FormXXIIResolver.ts`, and `src/application/use-cases/payrolls/PublishAwardUseCase.ts`)
- **Context**:
  Form-XXII represents the official statutory land acquisition award determination document under the Coal Bearing Areas (Acquisition and Development) Act 1957 and RFCTLARR Act 2013. Producing legally enforceable, court-admissible award documents requires dynamic document generation with precise table formatting, multi-party signature blocks, and exact valuation breakdowns.
- **Decision**:
  1. **Template-Driven Generation via `DocxGeneratorEngine`**:
     All Form-XXII documents are generated from `src/lib/engines/docx/templates/Form-XXII-Template.docx` using `DocxGeneratorEngine` (`src/lib/engines/docx/generator.ts`) backed by `docxtemplater` and `pizzip`.
  2. **Domain Data Resolution (`FormXXIIResolver`)**:
     Data projection is encapsulated in `FormXXIIResolver`, integrating:
     - Project ceilings from `master.project` (tenancy, govt, forest areas, financial budgets, sanctioned employment).
     - Proposal plot schedules from `acquisition.plot_schedule` (mouza, khatian, plot numbers, land classification).
     - Claimant share schedules and verified ownership proportions from `claims.share_register`.
     - Statutory compensation breakdowns: base land value, structural/timber/crop valuations from EDX valuation certificates, solatium (30% CBA / 100% RFCTLARR), and 12% p.a. escalation.
  3. **Permanent Award Sequence Naming (`AWD/<PROJ>/<YYYY>/<SEQ:5>`)**:
     Permanent award numbers are allocated atomically via stored procedure `payroll.allocate_award_no(p_project_id)` from sequence table `payroll.award_sequence`. The 5-digit zero-padded sequence and 4-digit calendar year eliminate multi-year ambiguity.
  4. **CMD Sanction Execution Gate**:
     Permanent award allocation and document generation are gated strictly on `CmdSanction` state in `PublishAwardUseCase`. Intermediate drafts cannot mint award numbers or publish statutory Form-XXII notices.
- **Consequences**:
  - Consistent, tamper-evident DOCX/PDF award documentation generated on demand.
  - Zero divergence between database financial totals and generated legal document schedules.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-33 (ADR DEC-13 Ratification): Statutory 4-Way Convergence Verification Join before Batch Allocation
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Implemented in `src/modules/disbursement/services/ConvergenceGate.ts`, `ConvergenceService.ts`, and `PrismaConvergenceRepository.ts`; Contract C8, BR-4, BR-5)
- **Context**:
  Premature disbursement of public funds before legal title, physical possession, and census locks are achieved creates catastrophic statutory liability, risk of unlawful mining, and financial loss. Conversely, blocking an entire colliery payroll because an unrelated family has an R&R dispute stalls coal production.
- **Decision**:
  1. **Statutory 4-Way Convergence Invariant**:
     No compensation payment line or disbursement batch may be created, released, or paid unless all 4 statutory pillars are verified:
     $$\text{Convergence} \iff \text{AwardPublished} \land \text{PaymentEligible} \land (\text{Possession TAKEN} \lor \text{Mode 6 DP Bypass}) \land \text{PAF Census LOCKED}$$
  2. **Pillar Definitions**:
     - *Pillar 1 (Award)*: `payroll.compensation_payroll.state = 'AwardPublished'` (or `AWARD_GENERATED`).
     - *Pillar 2 (Claim)*: `claims.form_i_claim.claim_state = 'PaymentEligible'` (or `TribunalDeposited` for court escrow).
     - *Pillar 3 (Possession)*: `possession_status = 'TAKEN'` or `'SIGNED_LOCKED'` for CBA (Mode 1) and RFCTLARR (Mode 2) via per-payee schedule containment (`@>`). For Direct Purchase (Mode 6), physical possession is statutorily bypassed per BR-4 upon verified deed registration (`deed_reg_no IS NOT NULL`).
     - *Pillar 4 (PAF Census)*: `paf.paf_family.census_state = 'LOCKED'`.
  3. **Fail-Closed Diagnostics (`ConvergenceGate`)**:
     `ConvergenceGate.assertConverged()` validates candidate items and throws `ConvergenceError` fail-closed with detailed `missing_pillars` enumeration (`AWARD_NOT_PUBLISHED`, `CLAIM_NOT_PAYMENT_ELIGIBLE`, `POSSESSION_NOT_TAKEN`, `CENSUS_NOT_LOCKED`).
- **Consequences**:
  - Guarantees 100% legal compliance before public funds leave CIL/ECL accounts.
  - Per-payee isolation ensures undisputed landowners receive prompt compensation without being blocked by unrelated disputes.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-34 (ADR DEC-14 Ratification): Form-D Append-Only Ledger & Cryptographic Idempotency Key ($C9$)
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Implemented in `src/modules/disbursement/services/FormDLedgerService.ts`, `BankBatchFileGenerator.ts`, and `SettleDisbursementBatchUseCase.ts`; Contract C9, BR-3, BR-6)
- **Context**:
  Financial transactions in statutory land acquisition require strict double-pay prevention, immutable auditability, and tamper-evident bank transmission records. Retrying network requests, accidental double-clicks, or parallel batch releases must never result in duplicate financial debits.
- **Decision**:
  1. **Database-Level Immutability**:
     `REVOKE UPDATE, DELETE ON disbursement.form_d_ledger` enforced at the PostgreSQL database grant level. Financial records are permanent and append-only. Adjustments require negative-value reversal entries with `REV:` prefixed keys.
  2. **Authoritative SHA-256 Idempotency Key**:
     Every ledger transaction computes a cryptographic idempotency key:
     $$\text{IdempotencyKey} = \text{SHA-256}(\text{batchId} : \text{lineId} : \text{claimId} : \text{amount.toFixed(2)} : \text{ifsc})$$
     Backed by database constraint `CONSTRAINT form_d_ledger_idempotency_key_key UNIQUE (idempotency_key)`. Duplicate release requests return the existing ledger entry idempotently (`already_existed = true`).
  3. **3-Stage Batch Lifecycle**:
     `DRAFT` $\to$ `RELEASED` $\to$ `SETTLED`.
     - *Release* (`releaseDisbursementBatchUseCase`): Authorizes release, generates Form-D ledger records in `RELEASED` status, and compiles bank transmission file.
     - *Settle* (`settleDisbursementBatchUseCase`): Captures bank UTR references, updates ledger and batch states to `SETTLED`, and automatically promotes linked `claims.form_i_claim` to `Paid` status in the same database transaction.
  4. **RFC 4180 Bank Batch Transmission & Whole-Batch Hash**:
     `BankBatchFileGenerator` compiles released payment lines into standard RFC 4180 CSV format (7-column layout: Line Seq, Beneficiary Name, Account Number, IFSC, Banker's rounded Amount, Transaction Reference, Narration) and computes a whole-batch SHA-256 `batch_hash` for banking portal validation.
- **Consequences**:
  - Mathematical impossibility of duplicate disbursements across all colliery projects.
  - End-to-end cryptographic traceability from award publication to bank settlement.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-35: Boundary Demarcation Pillar Chaining, WGS84 Geodesic Closure Tolerance (≤ 0.50 m), and Form-IV Joint Certification
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Implemented in `src/domain/services/possession/BoundaryDemarcationService.ts`, `FormIVPossessionResolver.ts`, and `GenerateFormIvCertificateUseCase.ts`; Wave 1 & 2)
- **Context**:
  Physical possession handover under Section 10 of the CBA Act 1957 and Section 16 of the RFCTLARR Act 2013 requires unambiguous ground boundary demarcation, perimeter closure verification, and tamper-evident joint statutory certification. Inaccurate GPS points or open polygonal traverses lead to boundary litigation, encroachment disputes, and overlapping colliery leaseholds.
- **Decision**:
  1. **WGS84 Spherical Geodesic Standard**:
     Great-circle inter-pillar distances are calculated using Haversine geodesy with Earth mean radius $R = 6,371,000\text{ m}$ implemented in pure domain service `BoundaryDemarcationService`.
  2. **Positional Accuracy Threshold**:
     Every boundary demarcation GPS pillar coordinate must satisfy a maximum positional uncertainty threshold of $\le 3.0\text{ m}$ (`MAX_ACCURACY_THRESHOLD_METERS = 3.0`). Coordinates with $\text{accuracy} > 3.0\text{ m}$ fail validation.
  3. **Strict Perimeter Closure Tolerance ($\le 0.50\text{ m}$)**:
     Traverse boundary demarcation requires a minimum of 3 non-collinear pillars ($P_1, P_2, \dots, P_n$). The perimeter closure error (great-circle misclosure between terminal pillar $P_n$ and origin pillar $P_1$) must satisfy:
     $$\Delta_{\text{closure}} = d(P_n, P_1) \le 0.50\text{ m} \quad (\text{`MAX_CLOSURE_ERROR_METERS = 0.5`})$$
     Demarcations with $\Delta_{\text{closure}} > 0.50\text{ m}$ are rejected fail-closed.
  4. **Pillar Structural Integrity**:
     Every pillar records physical condition (`INSTALLED_INTACT`, `DAMAGED`, `DISPLACED`, `MISSING`). Any compromised pillar halts certification.
  5. **Form-IV Joint Inspection Word Template Integration**:
     Statutory Form-IV certificate generation integrates with `DocxGeneratorEngine` via `FormIVPossessionResolver` on ₹10 statutory stamp paper, featuring dual signatory blocks (Mine Manager / Project Officer and District Collector / Competent Authority) and automated injection of plot schedules and pillar coordinates.
- **Consequences**:
  - Eliminates geodetic ambiguity and boundary overlap disputes.
  - Ensures legal compliance with statutory handover mandates prior to colliery ground breaking.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-36: CIL R&R Policy 2012 & RFCTLARR Schedule II Entitlement Calculation Engine and 1-Plot-per-PAF Colony Allotment Invariant
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Implemented in `src/domain/services/rnr/RnrEntitlementCalculationService.ts`, `PopulateRnrPayrollLinesUseCase.ts`, and `AllotColonyPlotUseCase.ts`; Wave 2)
- **Context**:
  Rehabilitation and Resettlement entitlements for coal mining projects are governed by statutory mandates (RFCTLARR Act 2013 Schedule II and CIL R&R Policy 2012). Manual calculation or ad-hoc spreadsheet allocation leads to misclassification of displaced vs affected families, duplicate colony plot allotment, rounding discrepancies, and statutory audit failure.
- **Decision**:
  1. **Pure Domain Entitlement Engine**:
     `RnrEntitlementCalculationService` encapsulates non-discretionary statutory rules:
     - Displaced family classification strictly requires loss of residential dwelling / homestead structure.
     - Affected families (agricultural/land loss only) are excluded from housing packages and shifting grants.
  2. **Statutory Benefit Scale**:
     - Housing Entitlement (Displaced): Developed house plot ($100\text{ m}^2$ rural, $50\text{ m}^2$ urban) or Cash-in-Lieu (₹3,00,000 rural / ₹5,00,000 urban).
     - Transportation / Shifting Allowance (Displaced): Flat ₹50,000 per family.
     - Subsistence Allowance (Displaced): Flat ₹36,000 (₹3,000/month for 12 months).
     - Cattle Shed / Artisan Grant: ₹25,000 for families owning livestock, dairy, cattle shed, or artisan assets.
     - Vulnerability Grant: ₹50,000 for SC, ST, BPL, female-headed, or disabled families.
  3. **Strict 1-Plot-per-Displaced-PAF Invariant**:
     Resettlement colony plots (`rnr.colony_plot`) are allotted strictly at most once per displaced PAF family head (`paf_id`). Re-allotment attempts fail closed with `FAMILY_ALREADY_ALLOTTED`.
  4. **Banker's Rounding (`HALF_EVEN`)**:
     All cash entitlements are computed using `decimal.js` with Banker's Rounding (`ROUND_HALF_EVEN`) to exactly 2 decimal places, eliminating cumulative roundoff bias across payroll batches.
- **Consequences**:
  - Deterministic, tamper-evident R&R compensation packages.
  - Zero duplicate resettlement colony plot allotments across colliery projects.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-37: Zero-Tolerance Active Encroachment Blocker on Statutory 4-Way Convergence Gate
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Implemented in `src/modules/disbursement/services/ConvergenceService.ts`, `ConvergenceGate.ts`, `PrismaEncroachmentRepository.ts`, and `IssueEvictionNoticeUseCase.ts`; Wave 3)
- **Context**:
  Releasing public compensation disbursements on parcels with active unauthorized encroachments creates acute financial loss and legal vulnerability: landowners receive compensation while unauthorized occupants retain possession, preventing mining operations.
- **Decision**:
  1. **Statutory Eviction Lifecycle**:
     Encroachments progress through the Public Premises (Eviction of Unauthorised Occupants) Act 1971 / CBA Sec 10 statutory lifecycle:
     $$\text{DETECTED} \longrightarrow \text{PP_ACT_NOTICE_1_SERVED} \longrightarrow \text{EVICTION_ORDERED} \longrightarrow \text{POLICE_REQUISITIONED} \longrightarrow \text{DEMOLISHED_VACATED} \longrightarrow \text{CLOSED}$$
  2. **Zero-Tolerance Convergence Blocker**:
     In `ConvergenceService.checkConvergence()` and `ConvergenceGate.evaluate()`, Pillar 3 (Physical Possession) explicitly queries active encroachments for candidate plots:
     - Active statuses (`DETECTED`, `PP_ACT_NOTICE_1_SERVED`, `EVICTION_ORDERED`, `POLICE_REQUISITIONED`) immediately fail Pillar 3.
     - `missing_pillars` includes `ENCROACHMENT_ACTIVE_BLOCKER`.
     - Payment batch generation or release is strictly blocked until eviction is resolved (`DEMOLISHED_VACATED` or `CLOSED`).
  3. **Direct Purchase Bypass**:
     In accordance with statutory property transfer law, Direct Purchase (Mode 6) bypasses physical possession and encroachment blockers upon verified registered sale deed execution (`deed_reg_no IS NOT NULL`).
- **Consequences**:
  - Prevents premature public fund release on encumbered colliery land.
  - Aligns physical clearance with legal disbursement authorization.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-38: Form-I Citizen Intake vs Internal ECL Registry Boundary
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Enforced in `src/app/(dashboard)/claims/`, `ClaimsPageClient.tsx`, `FormIWizardView.tsx`, and `ClaimECLView.tsx`)
- **Context**:
  Form-I claims are statutory applications filed by displaced land losers under the RFCTLARR Act 2013 / CBA Act. Internal colliery staff operating within the `/claims` dashboard previously had access to the "New Form-I Claim" button and interactive claim application wizard. Allowing internal staff to initiate or edit claim intake directly introduces severe risk of fabricated submissions, bypass of citizen mobile OTP/DPDP consent, and confusion between the citizen applicant realm and the enterprise administrative oversight realm (DEC-3).
- **Decision**:
  1. **Strict Intake Realm Isolation**: The Citizen Portal (`/citizen`) is strictly and exclusively the intake interface for land losers/displaced persons filing Form-I claims.
  2. **Internal Panel is Registry Only**: The internal enterprise dashboard at `/claims` is exclusively the Claims Registry, inquiry management (Form 2 inquiry notice), allotment (Form 3 entitlement), and share register management console.
  3. **UI Enforcement**: `FormIWizardView` accepts `allowApply?: boolean`. When embedded in the internal panel (`ClaimsPageClient.tsx`), it forces `allowApply={false}` and defaults mode to `'list'`, completely hiding the "New Form-I Claim" action and row-level edit controls, and barring non-citizen navigation into `mode === "wizard"`.
- **Consequences**:
  - Reinforces cryptographic and realm boundary separation between citizen self-service and enterprise administration (DEC-3).
  - Eliminates unauthorized claim origination or modification by internal enterprise staff.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-39: Multi-Schema SQL Stored Procedure Qualification Invariant & Runtime Fallbacks
- **Date**: 2026-10-27
- **Status**: **RATIFIED & BINDING** (Enforced in migration `M78_fix_possession_unlock_gate_schema_refs.sql` and `PrismaPossessionRepository.ts`)
- **Context**:
  As the platform matured across 70+ migrations, core tables were progressively relocated from the legacy `public` schema into domain-specific schemas (e.g., `payroll.compensation_payroll` and `payroll.compensation_payroll_line` in M51). However, legacy PostgreSQL routines, triggers, and functions originally authored in earlier migrations (e.g. `possession.check_unlock_gate` in M45) continued to reference unqualified or `public.*` table paths (`public.compensation_payroll`, `public.form_i_claim`), causing PostgreSQL to throw runtime error `42P01` (`relation "public.compensation_payroll" does not exist`) upon query execution.
- **Decision**:
  1. **Explicit Multi-Schema Qualification**: Every table, view, or sequence referenced in a PostgreSQL routine, stored procedure, or trigger MUST be explicitly qualified with its correct schema name across all 13 PostgreSQL schemas (`acquisition`, `audit`, `citizen`, `claims`, `disbursement`, `edx`, `employment`, `master`, `paf`, `payroll`, `possession`, `public`, `rnr`). Migration `M78` repaired `possession.check_unlock_gate`.
  2. **Domain Repository Fallbacks**: Repository implementations that invoke database stored procedures via `$queryRaw` MUST wrap calls with defensive error trapping. When an unexpected `42P01` error is trapped, the repository MUST fall back cleanly to Prisma ORM model queries (e.g., `evaluateUnlockGateFallback()`) to prevent production downtime while database schema synchronization is completed.
- **Consequences**:
  - Eliminates silent stored procedure breakage across database schema reorganizations.
  - Guarantees high availability and zero runtime downtime for statutory gate checks.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-40: Code-Defined Typed Workflow Spine with Derived Projections
- **Date**: 2026-10-30
- **Status**: **RATIFIED & BINDING** (Supersedes DEC-4)
- **Context**:
  Historical workflow execution was fragmented across competing state tracking paradigms: `process_instance`, `acq_proposal.current_stage_cd`, dynamic database tables (`public.workflow_states` [101 rows], `public.workflow_transitions` [116 rows]), `TaskWorkflowEngine`, and `WorkflowEngineServer`. This caused multi-spine drift, dynamic SQL query overhead, fragile runtime state resolution, and unvalidated graph traversals across the 10 core modules.
- **Decision**:
  1. **Two Authoritative Runtime Tables**:
     All workflow executions across all modules are governed exclusively by two public schema tables:
     - `public.process`: Stores the singleton execution state per entity (`id`, `entity_type`, `entity_id`, `flow_code`, `state`, `claimed_by`, `pending_review`, `state_entered_at`, `created_at`).
     - `public.workflow_action`: Immutable append-only audit trail capturing every state hop (`id`, `process_id`, `action`, `from_state`, `to_state`, `actor_id`, `justification`, `recommendation`, `in_reply_to`, `meta`, `created_at`).
  2. **Code-Defined Typed Workflow Graphs**:
     Retire dynamic DB-seeded transition lookup (superseding DEC-4). Workflow topologies are declared as static, compile-time typed TypeScript definitions (`FlowDefinition` in `src/core/workflow/spine/flows/`). Transitions, allowed target states, required roles, and prerequisite guards are verified at compile time with exhaustive pattern matching.
  3. **Single-Writer Authority**:
     `WorkflowSpineEngine.route()` (`src/core/workflow/spine/engine.ts`) is the sole authorized writer of `process.state`. All state advancements, regressions, reviews, and terminations must execute through this engine under an exclusive row-level transaction lock (`SELECT ... FOR UPDATE`).
  4. **Pure Derived Projections**:
     Module business entities (such as `acq_proposal`, `compensation_payroll`, `employment_application`) maintain zero independent workflow state counters. Entity stage badges, timeline rendering, and readiness indicators are pure derived projections calculated from `process` and `workflow_action`.
  5. **FK Identity & Constraints**:
     In strict adherence to DEC-6, foreign keys strictly reference `public."user"(user_id)`. Comments and justifications are guarded by PostgreSQL DDL check constraints ($\ge 20$ trimmed characters per BR-29).
  6. **Notify-Only Event Bus Discipline & Fan-Out (WORKFLOW_ROUTE_CHANGED)**:
     Routing correctness NEVER rides asynchronous events (all state advancements and validations execute synchronously in-transaction). Domain event `WORKFLOW_ROUTE_CHANGED` is strictly notify-only and audit-only, fanning out in-app desk advisories (`processNotificationEvent`) and tamper-evident audit logs (`Audit.logCustomAction`) without altering transactional boundary state.
- **Consequences**:
  - Eliminates multi-spine divergence and rogue state mutations across all 10 modules.
  - Guarantees fail-closed guard evaluation and atomic audit trail persistence.
  - Paves the clean decommissioning path for legacy workflow tables (`workflow_states`, `workflow_transitions`, `process_step_definition`, `process_instance`).


---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-41: Area-Dispatched Cross-Colliery Verification Architecture & Reconciled State Decommissioning
- **Date**: 2026-11-02
- **Status**: **RATIFIED & BINDING** (User Directive; implemented across `landAcquisition.flow.ts`, `proposal_checklist.seed.ts`, `GetChecklistStatusUseCase.ts`, `ChecklistVerificationService.ts`, and `TransitionRouter.ts`)
- **Context**:
  Under the historical unit-level routing model, Cross-Colliery Verification was triggered directly from the unit level (`UnitSubmitted` $\to$ `CrossCollieryVerification` / `Reconciled` $\to$ `AreaVetting`). This suffered from several architectural deficiencies:
  1. Unit offices lack statutory authority to commission or mandate boundary verifications from adjacent collieries that may belong to different operational areas or administrative jurisdictions.
  2. The legacy `RECONCILED` state was an artificial intermediate hop that complicated reachability, desk routing, and task allocation.
  3. Form-VII (Cross-Colliery Boundary Reconciliation) was evaluated prematurely during `Drafting` (`INIT`), blocking the initial unit-level submission even before boundary survey data had reached the Area Office for vetting.
- **Decision**:
  1. **Direct Unit Forwarding to Area Vetting**:
     - `UnitSubmitted` transitions directly to `AreaVetting` (`action: 'FORWARD'`, `requiredRoles: ['UnitOffice', 'ProjectOfficer', 'Surveyor', 'CollieryManager', 'Admin']`, `guards: ['checklistComplete']`).
     - At `Drafting` (`INIT`), only Form-XVI (Five-Point Certificate) is mandatory for unblocking the unit-level forward; Form-VII is strictly excluded from gating `Drafting`.
  2. **Area-Dispatched Cross-Colliery Verification**:
     - `AreaVetting` serves as the sole administrative dispatch point when adjacent mines are impacted (`cross_colliery_cds.length > 0`).
     - Forward edge: `AreaVetting` $\to$ `CrossCollieryVerification` (`requiredRoles: ['AreaLandOfficer', 'AreaGeneralManager', 'AreaOffice', 'Admin']`, `variant: 'secondary'`).
     - Concurrence return edge: `CrossCollieryVerification` $\to$ `AreaVetting` (`action: 'FORWARD'`, `requiredRoles: ['AdjacentCollierySurveyor', 'Surveyor', 'CollieryManager', 'UnitOffice', 'Admin']`, `variant: 'primary'`, label: "Concurrence Granted / Return to Area Vetting").
     - Overlap flagged edge: `CrossCollieryVerification` $\to$ `AreaVetting` (`action: 'RETURN'`, `requiredRoles: ['AdjacentCollierySurveyor', 'Surveyor', 'CollieryManager', 'UnitOffice', 'Admin']`, `variant: 'danger'`, label: "Boundary Overlap Flagged / Return to Area Office").
     - Discrepancy return edge: `AreaVetting` $\to$ `UnitSubmitted` (`action: 'RETURN'`, `requiredRoles: ['AreaLandOfficer', 'AreaOffice', 'Admin']`, `variant: 'warning'`, label: "Return to Unit for Discrepancy Rectification").
  3. **Decommissioning of `RECONCILED` State**:
     - The unreachable `RECONCILED` state is permanently excised from all three land acquisition FSM flow definitions (`landAcquisitionCbaFlow`, `landAcquisitionDPFlow`, `landAcquisitionRfctlarrFlow`).
     - Total active states in `FLOWS` are realigned from 141 to 138 (18 CBA, 16 Direct Purchase, 22 RFCTLARR), maintaining 100% reachability across all state graphs.
  4. **Form-VII Checklist Scoping**:
     - Form-VII evaluation is strictly scoped to `current_state IN ('CrossCollieryVerification', 'AreaVetting')` and `is_cross_colliery = true`.
     - In `GetChecklistStatusUseCase` and `ChecklistVerificationService`, initial stage checks skip statutory section items (including Form-VII) during unit drafting and unit review.
  5. **Dynamic MULTI_TARGET Desk Routing & Return Pinning**:
     - When dispatching from `AreaVetting` to `CrossCollieryVerification`, `TransitionRouter.resolveRoute` detects `targetState === 'CrossCollieryVerification'` with non-empty `crossCollieryCds`, generating `MULTI_TARGET` desks scoped to each adjacent colliery surveyor (`mine.area_cd`, `mine_cd`).
     - When returning from `CrossCollieryVerification` to `AreaVetting`, the route automatically re-scopes to `AreaLandOfficer` on the originating proposal's `area_cd`, with timeline-pinned suggestion priority for the dispatching officer.
- **Consequences**:
  - Aligns workflow dispatch authority with corporate governance hierarchy (Area Office coordinates inter-colliery verification).
  - Eliminates premature checklist blockers at unit proposal origination.
  - Guarantees fail-loud, deterministic routing for adjacent colliery concurrence and return loops.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-42: Role-Wise Staged Document Signatures, Fail-Closed Pre-Forward Drafting Gate & Document STALE Return Invalidation
- **Date**: 2026-11-03
- **Status**: **RATIFIED & BINDING** (User Directive; implemented in `landAcquisition.guards.ts`, `guards.ts`, `DocumentSignatureRequirementResolver.ts`, `GetChecklistStatusUseCase.ts`, `GeneratedDocumentField.tsx`, and `WorkflowReturnInvalidationService.ts`)
- **Context**:
  1. Proposal progression from `Drafting` previously lacked hard, fail-closed programmatic verification that statutory plot schedules adhered to BR-9 ($B + C \equiv T$), that cost sheet valuation rates were locked, that initiation checklist items were complete, and that Form-XVI Five-Point Certificate bore the Unit Surveyor's cryptographic signature.
  2. Multi-party statutory documents (such as Form-VII Cross-Colliery Boundary Reconciliation) require signatures from both the originating Purchasing Unit Office and external Adjacent Colliery officers. Requiring all signatures up front blocked the unit-level forward, whereas omitting unit signatures allowed unverified drafts to reach Area Office.
  3. Workflow return transitions previously queried deprecated database tables (`workflow_transitions`, `workflow_states`) and risked either obliterating user-entered document form data or leaving downstream signed PDFs valid when upstream boundary/cost data changed.
- **Decision**:
  1. **Fail-Closed Pre-Forward Drafting Gate (`draftingRequirementsCleared`)**:
     - At `Drafting` pre-forward, `landAcquisitionGuards.draftingRequirementsCleared` enforces:
       - Active plot schedules exist (`del_ts: null`).
       - BR-9 Golden Invariant holds across all plots: $|(B + C) - T| \le 0.0001$.
       - Cost sheet rates are frozen/locked (`cost_sheet_locked` / `freeze_dt` / `grand_total_cost_est`).
       - Initiation checklist (`chk_stage = 'INIT'`) is 100% satisfied.
       - Form-XVI (Five-Point Certificate) is completed and carries the Unit Surveyor's digital signature.
       - Declared adjacent colliery codes are verified against `master.mine`.
  2. **Role-Wise Staged Signatures & Form-VII Scoping**:
     - When adjacent mines are declared (`cross_colliery_cds.length > 0`), Form-VII is generated at Unit level.
     - The purchasing unit officers sign their own unit's signature slots: `form_vii.sign.purchasing_land_clerk` and `form_vii.sign.purchasing_survey_officer` (subject to `SIGNATURE_SEQUENCE_POLICY` supremacy waiver).
     - Gating invariant: The purchasing unit forward is strictly gated ONLY by purchasing unit signatures. Downstream adjacent colliery signatures (`adjacent_land_clerk`, `adjacent_survey_officer`) are evaluated later at `CrossCollieryVerification` / `AreaVetting`.
     - In UI and checklist status resolvers, signatures are segmented role-wise:
       - *Actionable by You*: directly actionable by the logged-in user's canonical role.
       - *Pending Other Roles*: pending current-stage officers (e.g. Colliery Manager).
       - *Downstream Slots*: pending future stages (e.g. Adjacent Colliery Surveyor).
  3. **Downstream Document STALE Return Invalidation**:
     - `WorkflowReturnInvalidationService` consumes code-defined `FlowDefinition` graphs via `FLOWS` registry (zero legacy table queries).
     - Return transitions bypass forward checklist guards and enforce BR-29 ($\ge 20$ trimmed characters justification).
     - Downstream generated document instances have `status` reset to `DRAFT`, `pdf_status` set to `'STALE'`, and `signature_data_json` cleared to `[]`.
     - User `form_data` is preserved 100% intact, appending `_invalidated_due_to_return` audit metadata.
     - Downstream checklist submissions are reverted to `PENDING`.
     - Previous forwarder is memory-pinned (`pinned_user_id`) from `workflow_action` history.
- **Consequences**:
  - Eliminates premature forward transitions with incomplete plot schedules or unverified acreage balances.
  - Enables intuitive multi-party signing across administrative boundaries without artificial forward deadlocks.
  - Guarantees complete data retention on returns while preventing stale signatures from surviving workflow reversions.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-50: Terminal M2 to M3 Hand-off Gate, Annexure B Exclusion Invariant, and Automated Share Register Population and Lock
- **Date**: 2026-11-03
- **Status**: **RATIFIED & BINDING** (Implemented in `src/modules/land-acquisition/workflow/index.ts`, `ReleasePlotsToM3UseCase.ts`, `PopulateShareRegisterUseCase.ts`, `LockShareRegisterUseCase.ts`, and verified in `tests/integration/workflow/m2-to-m3-handoff.test.ts`)
- **Context**:
  1. Completion of Land Acquisition in Module 2 culminates in terminal publication (`Published` / `APPROVED` under CBA Act 1957, Direct Purchase, and RFCTLARR Act 2013).
  2. Verified parcels must immediately transition into claimable state for displaced citizens in Module 3 (Claims & Share Register) without manual re-entry or administrative lag.
  3. Company-owned historical parcels (Annexure B, where previously purchased area $P \ge \text{Total Area } T$) must be strictly barred from entering the compensation pipeline (BR-9 / Contract C3).
  4. Regime-aware share register initialization: Mode 1 (CBA) and Mode 2 (RFCTLARR) populate RoR co-sharers into `claims.share_register` and lock them atomically (`is_locked = true`, stamped with `register_locked_ts`), whereas Mode 6 (Direct Purchase) remains claim-first and locks an empty register until registered sale deeds are verified.
- **Decision**:
  1. **Terminal Transition Lifecycle Hook**:
     In `src/modules/land-acquisition/workflow/index.ts`, `handleLandAcquisitionTerminalTransition` is wired into `landAcquisitionCbaPlugin`, `landAcquisitionDpPlugin`, and `landAcquisitionRfctlarrPlugin` for transitions entering `toState === 'Published'` or `toState === 'APPROVED'`.
  2. **Plot Schedule Activation & Strict Annexure B Exclusion**:
     All active plot schedules (`del_ts IS NULL`) with `NOT: { annexure_state: 'B' }` and positive available area ($A > 0$) are transitioned to `acq_status = 'PUBLISHED'` with `updt_ts` set using `nowEpoch()`. Annexure B plots are strictly excluded from state advancement and share register population.
  3. **Atomic Share Register Population & Lock**:
     Executes `PopulateShareRegisterUseCase` and `LockShareRegisterUseCase` within the transaction boundary. Only proposals with active eligible plots populate and lock share registers. `register_locked_ts` is stamped with canonical epoch seconds (`nowEpoch()`).
  4. **Proposal Status Synchronization**:
     `acq_proposal.overall_status` is updated to `'PUBLISHED'`.
  5. **Transactional Outbox Event Dispatch**:
     Dispatches `PLOTS_RELEASED_TO_M3` via `EventBus` to notify downstream Module 3 (Form-I Claim) subscribers.
  6. **Empirical Verification**:
     End-to-end integration test `tests/integration/workflow/m2-to-m3-handoff.test.ts` validates the complete CBA proposal lifecycle, pre-forward drafting gates, multi-tier administration routing, statutory gazette milestones (S4, S7, S9, S11, MutationPending), terminal hand-off, Direct Purchase Mode 6 claim-first behavior, and mathematical closure under BR-30.
- **Consequences**:
  - Seamless statutory transition from land acquisition completion to displaced citizen entitlement intake.
  - Zero risk of company-owned land leaking into claims or compensation payrolls.
  - Full auditability via outbox event logging and timeline tracking.


---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-51: PAF Supersession Integrity, Ingestion Quarantine Logging, and BR-46 Residential Dwelling Invariant
- **Date**: 2026-11-04
- **Status**: **RATIFIED & BINDING** (Migration `M73_paf_supersession_and_quarantine.sql` applied; Prisma models synced; implemented in `PopulateRnrPayrollLinesUseCase.ts`, `AgencyImportValidator.ts`, `importAgencyCensus.job.ts`, `RnrEntitlementCalculationService.ts`, and workflow guards; verified in unit test suites)
- **Context**:
  1. **PAF Supersession & Payroll Referential Integrity**: When a PAF family is superseded post-census lock, downstream R&R payroll lines on active drafting payrolls must not retain stale awards or duplicate entitlements.
  2. **Bulk Agency Census Import Quarantine**: Ingestion of bulk agency census batches previously risked unmonitored failures or partial imports without audit traces. Malformed, duplicate, or non-compliant records (e.g. invalid Verhoeff checksums, duplicate PANs, dependency < 3 years for non-landowners) must be atomically quarantined rather than swallowed or aborting clean rows.
  3. **Displaced vs. Affected Entitlement Boundary (BR-46)**: Entitlement to housing packages (colony plot allotment or cash-in-lieu) and shifting grants is statutorily restricted under the RFCTLARR Act 2013 and CIL R&R Policy 2012 strictly to families experiencing actual residential dwelling/homestead loss. Farmland/crop/tree loss alone qualifies solely as Affected, irrespective of metadata claims.
- **Decision**:
  1. **Referential Supersession in Payroll Population**:
     - `paf.paf_family.supersedes_id` and `rnr.payroll_line.supersedes_id` establish an explicit lineage.
     - `PopulateRnrPayrollLinesUseCase` inspects `family.supersedes_id`. If active lines exist on a `Drafting` payroll for the predecessor, they are retired (`deleteLine`) and replaced with successor lines linked via `supersedes_id: oldLine.id`.
     - Stamped with `paf_snapshot` (snapshotting predecessor PAF ID, head name, PAN last4, total valuation, asset counts, and supersession timestamp). Fresh lines are stamped with active family snapshot.
     - Automatically invokes `recomputeTotal()` to ensure mathematical consistency.
  2. **Agency Census Batch Quarantine Logging**:
     - Introduced `paf.import_quarantine` table (`quarantine_id`, `proposal_id`, `batch_id`, `row_payload`, `error_code`, `error_message`, `attempted_at`).
     - `AgencyImportValidator.validateAgencyImportBatch` partitions records with zero side-effects, verifying 16-digit Verhoeff PAF IDs, PAN regex + 4th character identity, 12-digit Aadhaar, non-landowner dependency $\ge 3$ years, and intra-batch duplicates.
     - `importAgencyCensus.job.ts` bulk-inserts quarantined rows into `paf.import_quarantine` and executes valid rows inside per-family atomic `$transaction` boundaries. Rollbacks log with `TRANSACTION_ABORTED`.
  3. **BR-46 Residential Dwelling Invariant Enforcement**:
     - `RnrEntitlementCalculationService.isDisplaced(family)` strictly verifies active `STRUCTURE` or `HOMESTEAD` assets matching residential dwelling patterns. Farmland-only families return `isDisplaced = false`.
     - In `rnr.flow.ts`, `pafEligibilityVerified` guard is bound to `CONFIRM_DISPLACED` and `SANCTION` transitions, failing closed if `ctx.meta?.isDisplaced !== true`.
     - `AllotColonyPlotUseCase` strictly rejects non-displaced families with `PAF_NOT_DISPLACED`.
- **Consequences**:
  - Full auditability and historical tracking across PAF supersession in downstream R&R payrolls.
  - Zero loss of malformed import data; quarantined records are queryable and resolvable.
  - Strict statutory compliance: farmland-only PAFs cannot receive residential housing allotments or cash-in-lieu grants.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-52: Complete Elimination of `project_id` from R&R Payroll Schemas and Domain Interfaces
- **Date**: 2026-11-04
- **Status**: **RATIFIED & BINDING** (Implemented in `src/shared/schemas/rnr-payroll.schema.ts`, `IRnrPayrollRepository.ts`, `PrismaRnrPayrollRepository.ts`, `CreateRnrPayrollUseCase.ts`, `PublishRnrAwardUseCase.ts`, and verified in test suites)
- **Context**:
  1. Following the physical column removal of `project_id` from PostgreSQL `rnr.payroll` and Prisma schema, residual optional `project_id` definitions remained in `CreateRnrPayrollSchema`, `RnrPayrollData`, and `IRnrPayrollRepository.create()`.
  2. R&R Payrolls are proposal-scoped domain entities bound directly to an acquisition proposal via required foreign key `proposal_id: string` (UUID). Project identity is canonically resolved via relation `proposal -> project` (`proj_cd` / `projectName`), eliminating redundancy and potential multi-source drift.
- **Decision**:
  1. **Validation Schema SSoT**:
     - Completely removed `project_id` from `CreateRnrPayrollSchema`.
     - Made `proposal_id` strictly required as a valid UUID: `proposal_id: z.string().uuid('validation.invalid_uuid')`.
     - Removed obsolete `.refine()` check asserting either `proposal_id` or `project_id`.
  2. **Domain Repository Contract & Implementation**:
     - Removed `project_id?: string;` from `RnrPayrollData` in `IRnrPayrollRepository.ts`, retaining canonical `proj_cd?: string;` and `projectName?: string;`.
     - Made `proposal_id: string;` strictly required in `IRnrPayrollRepository.create(...)`.
     - Cleaned up `PrismaRnrPayrollRepository.ts` across `mapPayrollRow`, `findAll`, `findById`, `findByProposalAndState`, and `create` to eliminate any residual `project_id` assignments or fallback checks.
  3. **Use Cases, Callers, and Flag Resolvers**:
     - `CreateRnrPayrollUseCase.ts` passes required `proposal_id` without `project_id`.
     - `PublishRnrAwardUseCase.ts` allocates award number using `payroll.proposal_id || ''`.
     - `RnrAssetView.tsx` interface and fetchers purged of `project_id`.
     - `RnrPayrollFactAdapter.ts` and `RnrPayrollChecklistResolver.ts` query and expose `proj_cd` instead of `project_id`.
  4. **Test Suite Modernization**:
     - Updated all unit test cases in `tests/unit/rnr-payrolls/` to pass canonical RFC 4122 v4 UUID `proposal_id`s rather than legacy project IDs.
- **Consequences**:
  - Zero phantom fields or schema discrepancies across client validation, domain interfaces, and database persistence.
  - Consistent single-hierarchy alignment: proposals own R&R payrolls; projects own proposals.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-53: Canonical 7-Tier Statutory Workflow Harmonization for Module 4 (Land Compensation Payroll)
- **Date**: 2026-11-05
- **Status**: **RATIFIED & BINDING** (Implemented in `payroll.flow.ts`, `AdvanceCompensationPayrollUseCase.ts`, `guards.ts`, `payroll.guards.ts`, `UnifiedRoutingActionDialog.tsx`, `TransitionRouter.ts`, `M84_compensation_payroll_checklist_rules.sql`, and verified across unit test suites)
- **Context**:
  1. The compensation payroll state machine in `payroll.flow.ts` historically defined a 10-state banking lifecycle (`Draft` -> `LineCalculated` -> `AwardVerified` -> `LegalScrutinyCleared` -> `AntiDuplicationSigned` -> `DeskApproved` -> `BatchFormed` -> `TransmittedBank` -> `PaidDisbursed` -> `Closed`) which duplicated Module 8 (Disbursement).
  2. Under the Coal India statutory framework, Module 4 terminates upon formal award publication (`AwardPublished`), handing off directly to Module 8 Convergence Pillar 1 (Award Pillar).
  3. Pre-sanction administrative review follows the canonical 7-tier hierarchy (`Drafting` -> `UnitSubmitted` -> `AreaVetting` -> `HqVetting` -> `DirectorConsent` -> `CmdSanction` -> `AwardPublished` / `Rejected`).
  4. Candidate desk routing and route preview in `UnifiedRoutingActionDialog.tsx` was hardcoded to `CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE`, preventing desk preview and recipient selection for compensation payrolls.
- **Decision**:
  1. **Canonical 7-Tier Lifecycle Alignment**:
     - Standardized `PAYROLL_STATES` in `src/core/workflow/flows/payroll.flow.ts` to 8 canonical states matching `WORKFLOW_STATES.COMPENSATION_PAYROLL`:
       - `Drafting` (initial)
       - `UnitSubmitted` (4-signature ceremony and checklist verification)
       - `AreaVetting` (Area Office scrutiny and PAN validation)
       - `HqVetting` (HQ Finance & Legal scrutiny and valuation reconciliation)
       - `DirectorConsent` (Director Finance and Director Technical clearance)
       - `CmdSanction` (CMD administrative sanction order)
       - `AwardPublished` (terminal milestone; permanent award number allocation)
       - `Rejected` (terminal review rejection)
  2. **Statutory Guards & Transition Governance**:
     - Bound `antiDuplicationSigned` (BR-3 4-signature ceremony) and `checklistComplete` to `submit_unit` (`Drafting` -> `UnitSubmitted`).
     - Bound `valuationReconciled` (asserting total lines amount matches `total_award` within 0.01 tolerance) and `checklistComplete` to `forward_hq` (`AreaVetting` -> `HqVetting`).
     - Bound `cmdSanctionCompleted` to `publish_award` (`CmdSanction` -> `AwardPublished`).
     - Wired `valuationReconciled` into universal `GUARDS` registry and added `pafEligibilityVerified` from R&R module.
  3. **Milestone Award Number Allocation in AdvanceCompensationPayrollUseCase**:
     - When advancing to `AwardPublished`, atomically allocates permanent award number via `allocateAwardNo(identifier)` and commits `award_publication` metadata and `compensation_payroll.state`.
     - Automatically creates spine process if missing (`flowCode: 'COMPENSATION_PAYROLL'`, `initialState: 'Drafting'`).
  4. **Universal Routing Action & Preview Parity**:
     - In `UnifiedRoutingActionDialog.tsx`, removed hardcoded `ACQ_LAND_SCHEDULE` check, enabling route preview, desk candidate grouping, and assignee selection for `CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL`.
     - In `TransitionRouter.ts` and `/api/workflow/route-preview/`, extended `loadEntityScope` and return routing to resolve scope and desks for compensation payrolls.
  5. **Checklist Rule Seeding & Migration M84**:
     - Created idempotent migration `db/migrations/M84_compensation_payroll_checklist_rules.sql` and `prisma/seed/compensation_payroll_checklist.seed.ts` seeding 5 statutory checklist rules for `module_code = 'COMPENSATION_PAYROLL'`.
- **Consequences**:
  - Full alignment with Coal India statutory acquisition governance.
  - Zero duplication between Module 4 (Payroll Awarding) and Module 8 (Disbursement Banking).
  - Robust route preview and candidate selection across both land proposals and compensation payrolls.



---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-54: Multi-Entity Workflow Spine Harmonization & Route Preview Parity (M7 R&R Payroll, M6 PAF Census, M10 Employment)
- **Date**: 2026-11-05
- **Status**: **RATIFIED & BINDING** (Implemented in `rnr.flow.ts`, `AdvanceRnrPayrollUseCase.ts`, `TransitionRouter.ts`, `route-preview/route.ts`, `UnifiedRoutingActionDialog.tsx`, and verified by 254/254 workflow unit tests)
- **Context**:
  1. Module 7 (R&R Asset Payroll) in `rnr.flow.ts` historically defined an outdated 10-state banking lifecycle (`Draft` -> `EntitlementsCalculated` -> `LineVerified` -> `AntiDuplicationSigned` -> `DeskApproved` -> `BatchFormed` -> `TransmittedBank` -> `PaidDisbursed` -> `Rejected` -> `Closed`) which directly violated the PostgreSQL check constraint `chk_rp_state` and `src/core/config/rnr.config.ts`.
  2. `TransitionRouter.ts` (`loadEntityScope`) only supported `COMPENSATION_PAYROLL` and fell back to `acq_proposal.proposal_id = entityId`, causing unhandled exceptions when called for `RNR_PAYROLL`, `PAF_FAMILY`, or `EMPLOYMENT_APPLICATION`.
  3. `route-preview` API and `UnifiedRoutingActionDialog.tsx` hardcoded a whitelist of only `ACQ_LAND_SCHEDULE` and `COMPENSATION_PAYROLL`, completely excluding M7, M6, and M10 from candidate desk lookup and route preview.
- **Decision**:
  1. **Harmonized R&R State Machine to 8 Canonical Statutory States**:
     - Standardized `RNR_PAYROLL_STATES` in `src/core/workflow/flows/rnr.flow.ts` to use `WORKFLOW_STATES.RNR_PAYROLL` matching PostgreSQL constraint `chk_rp_state` and `rnr.config.ts`:
       - `Drafting` (initial)
       - `UnitSubmitted` (Unit review & verification)
       - `AreaVetting` (Area Office review)
       - `HqVetting` (HQ legal & financial vetting)
       - `DirectorConsent` (Director Personnel & Director Finance consent)
       - `CmdSanction` (CMD administrative sanction)
       - `RnRAwardApproved` (terminal statutory award approved)
       - `Rejected` (terminal review rejection)
     - Implemented complete forward and return transition edges across all tiers matching `rnrConfig.transitions`.
     - Updated `AdvanceRnrPayrollUseCase.ts` to initialize at `RNR_PAYROLL_STATES.DRAFTING` and gate CMD sanction / award approval with anti-duplication verification.
  2. **Multi-Entity Scope Resolution in TransitionRouter**:
     - Extended `loadEntityScope` in `TransitionRouter.ts` to resolve `areaCd` and `mineCd` across:
       - `CHECKABLE_ENTITY_TYPES.RNR_PAYROLL`: via `rnr.payroll.acq_proposal` / `proposal_id` or `proj_cd` / `project_mine`.
       - `CHECKABLE_ENTITY_TYPES.PAF_FAMILY`: via `paf.paf_family.proposal_id` or `proj_cd` -> `project_mine`.
       - `CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION`: via `employment.application.proj_cd` -> `project_mine`.
     - Extended `loadLastForwardIntoActor` to track timeline transitions across all checkable entity types.
  3. **Universal Route Preview API & Unified Routing Dialog**:
     - Updated `GET /api/workflow/route-preview/[moduleCode]/[entityType]/[entityId]` with canonical permissions `['proposal.view', 'payroll.view', 'rnr.view', 'paf.view', 'employment.view']` and multi-entity scope derivation.
     - Updated `UnifiedRoutingActionDialog.tsx` to enable desk routing preview and candidate user resolution across `ACQ_LAND_SCHEDULE`, `COMPENSATION_PAYROLL`, `RNR_PAYROLL`, `PAF_FAMILY`, and `EMPLOYMENT_APPLICATION`.
- **Consequences**:
  - Eliminates the crash hazard in `TransitionRouter` when resolving desk assignees for M7, M6, and M10.
  - Ensures 100% database check constraint alignment for R&R payroll state transitions.
  - Prepares the platform for complete UI forward and return transition workflows across all modules.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-41: Cadastral Mouza Composite Uniqueness & CTE Deduplicated Tally Reporting
- **Date**: 2026-11-13
- **Status**: **RATIFIED & BINDING**
- **Context**:
  The Land Purchase Tally & Benefit Given report suffered from two fundamental risks:
  1. Cadastral False Collisions & Duplication: Naive single-column uniqueness on `plot_no` in `acquisition.plot_schedule` caused false collisions across distinct villages (since plots repeat from 1 in each mouza), while `master.khatian` lacked composite uniqueness on `(mouza_lgd, khatian_no, khatian_type)`. Furthermore, PAF and employment entities required strict database-level unique constraints on `(proj_cd, pan_hash)` and appointed `nominee_pan_hash` to permanently prevent statutory double-dipping (BR-1, BR-27).
  2. Cartesian Product Row Explosion: Direct relational joining of plots, co-sharers, compensation payroll lines, disbursement orders, employment applications, and R&R allowances multiplied report rows by 10x to 50x, distorting audited financial totals.
- **Decision**:
  1. Enforced database-level composite uniqueness and domain boundary CHECK constraints in `db/migrations/M91_land_purchase_tally_deduplication_guards.sql`:
     - `uq_plot_schedule_mouza_plot_active` on `acquisition.plot_schedule(proposal_id, mouza_lgd, UPPER(TRIM(plot_no)))`.
     - `uq_khatian_mouza_no_type` on `master.khatian(mouza_lgd, UPPER(TRIM(khatian_no)), khatian_type)`.
     - `chk_khatian_total_area_positive` and `chk_khatian_share_acres_positive`.
     - `uq_paf_family_proj_pan_active` on `paf.paf_family(proj_cd, pan_hash)`.
     - `uq_nominee_pool_proj_pan_active` on `employment.nominee_pool(proj_cd, nominee_pan_hash)`.
     - `uq_employment_application_appointed_pan_lifetime` on `employment.application(nominee_pan_hash)` where appointed.
  2. Created canonical reporting projection `acquisition.v_land_purchase_tally_report` utilizing pre-aggregated Common Table Expressions (CTEs) for monetary compensation, payment orders, employment nominations, and R&R allowances, joining at the canonical grain of `(proposal_id, schedule_id)` and eliminating the Cartesian product trap.
- **Consequences**:
  - Eliminates duplicate tally rows while preserving exact 1:1 financial and physical reconciliation.
  - Guarantees database-level enforcement of BR-1, BR-2, BR-9, BR-14, and BR-27.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-55: Acquisition-Mode-Specific Workflow Partitioning for Module 4 (Compensation Payroll Direct Purchase Expedited Lifecycle)
- **Date**: 2026-11-17
- **Status**: **RATIFIED & BINDING** (Implemented in `payrollDp.flow.ts`, `AdvanceCompensationPayrollUseCase.ts`, `guards.ts`, `registry.ts`, `module-codes.config.ts`, `workflow-states.config.ts`, and verified by unit tests)
- **Context**:
  1. Module 4 (Compensation Payroll) historically executed a single 7-tier statutory lifecycle (`Drafting` -> `UnitSubmitted` -> `AreaVetting` -> `HqVetting` -> `DirectorConsent` -> `CmdSanction` -> `AwardPublished`) designed specifically for gazetted compulsory acquisitions under the Coal Bearing Areas (CBA) Act 1957.
  2. For Direct Purchase (DP - Mode 6 / Private Treaty), state legislation and CIL guidelines do not require the full 7-tier statutory gazette staircase, CMD apex sanction, 4-tier anti-duplication committee undertakings (which apply to CBA awards), or statutory `allocateAwardNo()`. Instead, Direct Purchase involves a streamlined 4-step commercial agreement process: legal title search verification, Area Purchase Committee (APC) vetting & negotiation, General Manager (GM) rate sanction, and Area Finance Manager (AFM) payment readiness authorization upon registered sale deed execution.
  3. Running Direct Purchase payrolls through the rigid statutory CBA flow caused administrative bottlenecking, unnatural milestone dependencies, and forced unnecessary apex escalation.
- **Decision**:
  1. **Canonical State Machine for Compensation Payroll Direct Purchase (`COMPENSATION_PAYROLL_DP`)**:
     - Defined 5 distinct states in `WORKFLOW_STATES.COMPENSATION_PAYROLL_DP` (`workflow-states.config.ts`):
       - `Drafting` (Initial, assigned to Surveyor)
       - `ApcVetting` (Assigned to AreaRevenueOfficer)
       - `SanctionApproved` (Assigned to GeneralManager)
       - `PaymentReady` (Terminal milestone state, assigned to AreaFinanceManager)
       - `Rejected` (Terminal review rejection, assigned to GeneralManager)
     - Implemented `payrollDpFlow` in `src/core/workflow/flows/payrollDp.flow.ts`.
  2. **Fail-Closed Statutory Guards for DP Lifecycle**:
     - `titleSearchCleared`: Gates `Drafting` -> `ApcVetting` (verifies legal title search / encumbrance clearance report).
     - `apcMinutesAttached`: Gates `ApcVetting` -> `SanctionApproved` (verifies Area Purchase Committee meeting resolution & negotiated rates).
     - `deedExecuted`: Gates `SanctionApproved` -> `PaymentReady` (verifies registered sale deed execution before marking disbursal authorization).
     - `checklistComplete`: Enforced universally across all forward transitions.
  3. **Deterministic Flow Resolution in Workflow Spine**:
     - Registered `MODULE_CODES.COMPENSATION_PAYROLL_DP` and `payrollDpFlow` in `FLOWS` (`src/core/workflow/spine/registry.ts`).
     - In `resolveFlow(moduleCode, context)`: when `moduleCode === 'COMPENSATION_PAYROLL'`, inspects `context?.acqModeId`. If `mode === ACQ_MODE_ID.DIRECT_PURCHASE` (Mode 6), resolves to `payrollDpFlow`; otherwise defaults safely to statutory `payrollFlow`.
  4. **Clean Architecture Use Case Adaptation (`AdvanceCompensationPayrollUseCase`)**:
     - Inspects `acq_mode_id` from request metadata, repository, or database.
     - For Direct Purchase (`acq_mode_id === 6`):
       - Automatically maps to `flowCode: 'COMPENSATION_PAYROLL_DP'` with `initialState: 'Drafting'`.
       - Skips CBA-specific 4-signature anti-duplication scrutiny check.
       - Upon reaching terminal `PaymentReady`, synchronizes projection state without requiring statutory `allocateAwardNo()`.
- **Consequences**:
  - Provides a legally aligned, expedited 4-step lifecycle for Direct Purchase land acquisitions.
  - Preserves 100% backward compatibility for existing CBA statutory payroll batches.
  - Zero hardcoding of magic strings through centralized `MODULE_CODES`, `WORKFLOW_STATES`, and `ACQ_MODE_ID`.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-56: HQ Operational User Scope Limitation to L&RE Department & GM (L&RE) (Others Handled Offline via Milestones)
- **Date**: 2026-11-18
- **Status**: **RATIFIED & BINDING**
- **Context**:
  1. In statutory public sector coal land acquisition and employment schemes, apex corporate governance approvals (such as Corporate Board Resolutions, CMD Executive Sanction Orders, Director Consents, and 21-Day Gazette Notifications) are issued through physical, formal board meetings and executive committees outside the operational software.
  2. Functional Directors (Director Personnel, Director Technical, Director Finance), the CMD, and the Corporate Board do not operate software user accounts to review and forward individual transactional files.
- **Decision**:
  1. At the Corporate Headquarters (**`HQ`**) level, **ONLY officers of the Land & Revenue / Land & Estate (L&RE) Department and the General Manager (GM L&RE)** operate within the software.
  2. All other apex corporate entities (Director Personnel, Director Technical, Director Finance, CMD, Corporate Board, Ministry of Coal) are strictly **OFFLINE**; no user logs in under CMD, Board, or functional Director accounts.
  3. Model all apex corporate approvals as **Evidentiary Milestones** (`manual_milestone` under `master.milestone_definition`) rather than interactive workflow routing steps.
  4. Operating personnel (HQ L&RE officers, GM L&RE, and Area officers) record these sanctions within the dossier's **Milestones** tab (`ManualMilestonePanel.tsx`) by providing the official reference number, sanction date, remarks, and attaching the scanned signed document.
  5. In-app software workflows terminate and execute at HQ strictly through **HQ L&RE Department Officers and GM (L&RE)**, who verify that required offline milestones/consents are present before issuing final appointment orders (`Form-VIII`) or locking permanent employment serial numbers (`JOB/...`).
- **Consequences**:
  - Eliminates phantom user login accounts for CMD, Board members, and Functional Directors.
  - Aligns the digital audit trail with real-world administrative and statutory PSU governance where L&RE Department acts as the sole custodian and operator of land and rehabilitation dossiers.
  - Guarantees seamless progression of land acquisition and employment dossiers without unclaimable apex workflow bottlenecks.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-57: Harmonization of 33 Genuine Manual Checklist Requirement Rules across Enterprise Modules (M94)
- **Date**: 2026-11-18
- **Status**: **RATIFIED & APPLIED** (Migration M94 executed; Seeder synchronized; Unit Test 6/6 passing)
- **Context**:
  1. Detailed reconciliation of legacy statutory checklist baseline `db/chk_master_new.csv` (201 rules) against `master.checklist_requirement_rule` (92 active rules) revealed 109 unmigrated rules.
  2. Audit identified that 76 rules represent automated capabilities (30 dynamically compiled by Document Engine, 11 auto-calculated by mathematical domain engines, 16 auto-populated/autofetched from upstream baselines, and 19 modeled as workflow states or statutory milestones per DEC-56).
  3. The remaining 33 rules represent core genuine manual physical documents (corporate board approvals, RF 1:4000 scale plans, revenue officer ownership certificates, 1st Class Magistrate affidavits, lawyer title opinions, registered deeds, and joint colliery possession certificates) that cannot be auto-generated by software.
- **Decision**:
  1. **Canonical Database Migration (`db/migrations/M94_seed_statutory_manual_checklist_rules.sql`)**:
     - Idempotent upsert (`ON CONFLICT (chk_code) DO UPDATE`) inserting all 33 rules into `master.checklist_requirement_rule`.
     - Ensures referential integrity across 6 modules in `master.app_modules` (`LAND_SCHEDULE`, `POSSESSION`, `PAF_CENSUS`, `COMPENSATION_PAYROLL`, `RNR_PAYROLL`, `EMPLOYMENT_APP`).
     - Standardized AST condition grammar on `show_if` (e.g. `{ and: [{ op: "eq", field: "acq_mode_id", value: 1 }, { op: "eq", field: "current_stage_cd", value: "SEC_7" }] }`).
     - Typed input schemas (`input_schema`) specifying MIME constraints (`pdf`, `dwg`), file size limits, and structured field arrays.
     - Preserved Hindi vernacular strings (`local_vernacular`) directly on the database table.
  2. **TypeScript Seeder Parity (`prisma/seed/statutory_compliance_checklist.seed.ts`)**:
     - Embedded all 33 rules in application seeder pipeline with `local_vernacular` persistence in both `create` and `update` hooks.
  3. **Verification & Conformance**:
     - Authored `tests/unit/core/checklist/ManualChecklistRules33Conformance.test.ts` asserting 100% AST rule conformance, rule code uniqueness, and module code validity.
- **Consequences**:
  - Colliery operating officers receive unambiguous, typed document upload prompts with explicit stage gating.
  - Zero duplicate paper uploads: automated documents remain managed by the Document Engine, while manual statutory proofs are tracked as first-class compliance records.





---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-58: Airtight Database Calculation, Anti-Duplication, and Sanctioned Quota Guards (M99)
- **Date**: 2026-11-24
- **Status**: **RATIFIED & PENDING MANUAL EXECUTION** (Migration `db/migrations/M99_airtight_calculation_and_deduplication_guards.sql` generated per SQL delivery preference)
- **Context**:
  1. A comprehensive audit was conducted to review all potential failure points across calculation closure, duplicate land purchases, duplicate employment appointments, and duplicate/overdrawn compensation.
  2. The user encountered an execution error `ERROR: column "deed_reg_no" does not exist` when attempting to apply a deed unique index on `payroll.compensation_payroll`. In the actual PostgreSQL physical catalog, Direct Purchase sale deeds are recorded at the proposal level in `acquisition.acq_proposal(deed_reg_no)`.
  3. Aadhaar storage was decommissioned to guarantee DPDP Act privacy compliance; candidate deduplication is strictly anchored on HMAC-SHA256 PAN hashes (`nominee_pan_hash`).
  4. Physical schema verification resolved the project identifier column across all tables as strictly `proj_cd` (never `project_id`).
- **Decision**:
  1. **Direct Purchase Registered Deed Partial Unique Index**:
     - Applied `uq_acq_proposal_deed_reg_no` ON `acquisition.acq_proposal (UPPER(TRIM(deed_reg_no))) WHERE (deed_reg_no IS NOT NULL AND btrim(deed_reg_no) <> '' AND del_ts IS NULL)`.
  2. **Canonical Project Column Naming & Dual Quota Triggers (`proj_cd`)**:
     - Dual database triggers installed on `disbursement.entitlement_ledger` (`trg_project_job_quota_limit`) and `employment.application` (`trg_chk_application_project_job_quota`) checking against `master.project.total_emp_sanctioned`.
  3. **Mathematical Closure Constraints**:
     - Added `chk_cpl_mathematical_closure` on `payroll.compensation_payroll_line` enforcing $\text{total\_award} \equiv \text{land\_value} + \text{asset\_value} + \text{solatium\_amount} + \text{escalation\_amount}$ ($\pm 0.02$).
     - Added `chk_order_component_sum` on `disbursement.order` enforcing $\text{total\_amount} \equiv \text{amount\_land} + \text{amount\_rnr}$ ($\pm 0.02$).
     - Added `chk_rnr_payroll_line_amounts` on `rnr.payroll_line`.
     - Added `trg_form_i_claim_plots_sync` on `claims.form_i_claim_plot` syncing parent claim acreage with itemized plot shares.
  4. **Cross-Proposal Over-Acquisition Prevention**:
     - Added `trg_cross_proposal_plot_capacity` on `acquisition.plot_schedule` preventing cumulative active proposal scheduled area from exceeding `master.land_plot.total_ror_area`.
  5. **Early Intake Candidate Appointment Lock**:
     - Added `trg_nominee_candidate_not_appointed` on `employment.nominee_pool` immediately blocking any candidate with `nominee_pan_hash` who has already received an appointment (`state = 'APPOINTED'`).
  6. **Disbursement Ceiling & Reversal Integrity**:
     - Verified `disbursement.order_line.payroll_line_id` carries `uq_dol_once`.
     - Added `trg_order_line_amount_vs_award` on `disbursement.order_line` enforcing $\text{amount} \le \text{total\_award}$.
     - Added `trg_prevent_double_reversal` on `disbursement.form_d_ledger` blocking duplicate `REV:%` idempotency entries.
- **Consequences**:
  - Provides a mathematically airtight, multi-layer defence against calculation discrepancies, double purchases, quota overflows, and fraudulent over-disbursements.
  - Keeps the database catalog strictly aligned with physical column names (`proj_cd`, `deed_reg_no` on `acq_proposal`).

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

## DEC-30: Security & Statutory Consistency Architecture (Form-A XOR, SSoT Citizen Capabilities, KYC DOB Protection, devOtp Production Guard)
- **Status**: **RATIFIED**
- **Date**: 2026-11-24
- **Context**:
  To prevent statutory nomination bypass, demographic data leakage, permission drift, and accidental production exposure of test credentials, four critical architectural enhancements were ratified:
  1. Form-A write-side XOR check (`POST /api/claims/nomination-form-a`) failing closed with HTTP 400 Bad Request when monetary compensation has been chosen.
  2. A single authoritative citizen capability definition in `src/core/authorization/config/citizen-capabilities.config.ts`, wired into both `authorizeApi` and `prisma/seed/role.seed.ts`.
  3. Strict DOB normalization and verification in Citizen KYC lookup, preventing unauthorized enumeration of stored demographics when the request DOB does not match.
  4. Production startup and runtime guards preventing test OTP exposure when `process.env.NODE_ENV === 'production'`, alongside constant migration to `employmentConfig.minPoolAcreage` and strict project validation against `master.project`.
- **Consequences**:
  - Eliminates RBAC drift between citizen runtime sessions and seeded database roles.
  - Secures citizen personal demographics under DPDP Act 2023.
  - Enforces CIL R&R Policy statutory employment vs monetary XOR invariants on write operations.

## DEC-59: Fenced Database Lease for Document Generation Recovery
- **Status**: **RATIFIED**
- **Date**: 2026-12-01
- **Context**: BullMQ can redeliver a job after worker loss while `document_instance` remains `GENERATING`. An age-only timestamp reclaim cannot prevent the old worker from later overwriting a recovered run.
- **Decision**: Use a durable UUID lease token and expiry on `public.document_instance`. Claim and renew atomically; fence every worker-owned write by the current unexpired token; commit completion events, final status, and lease release together. Defer lease-contention retries in BullMQ without consuming an attempt. Keep lease SQL inside the Prisma repository and deliver the DDL as reviewed manual SQL.
- **Consequences**: A stale worker cannot overwrite the recovery owner's state or publish completion events. Deployments must stop/drain workers, execute reviewed migration M106, run `prisma db pull` and `prisma generate`, then deploy/start the worker.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

## DEC-7 — M5 gate functions have exactly one authoritative definition (M101)

**Date:** 2026-12-02 · **Status:** Ratified

`possession.check_unlock_gate` is redefined by M78, `M80_rfctlarr_s38_convergence_enhancement.sql`
and M101. This is a migration-number collision (three `M80_*` files exist) and makes statutory
behaviour depend on execution order. Ruling: **M101 is the single authoritative definition** of
`possession.check_unlock_gate` (CBA §11 gazette + encroachment + freeze; RFCTLARR §38 payment/R&R;
DP deed + payment) and of `disbursement.check_convergence` (mode-aware Pillar 3). The stale
`M80_rfctlarr_s38_*` file is marked SUPERSEDED and must never be re-run. Verified applied in the
live DB on 2026-12-02 (10 record columns, proposal + encroachment tables, 8 checklist rules,
possession milestones present) — `db/migrations/README.md` was stale, not the database.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-60: Canonical `UPPER_SNAKE_CASE` Workflow States & Decommissioning of Runtime Casing Bridges (M107)
- **Date**: 2026-12-02
- **Status**: **RATIFIED & APPLIED** (Migration `db/migrations/M107_canonical_uppercase_workflow_states.sql` executed manually on 2026-12-02 with 0 remaining mixed-case rows; Prisma schema synced; `src/` cutover applied)
- **Context**:
  1. Legacy database tables (`rnr.payroll`, `payroll.compensation_payroll`, `claims.form_i_claim` defaults, `acquisition.acq_proposal`, `public.process`, `public.workflow_action`, `public.document_template_signature`, `master.checklist_requirement_rule`), `chk_rp_state`, and PL/pgSQL gate functions (`possession.check_unlock_gate`, `disbursement.check_convergence`, `payroll.get_eligible_shares`, `payroll.check_double_award`, `rnr.get_payroll_builder_data`) carried PascalCase / mixed-case state literals (`'Drafting'`, `'UnitSubmitted'`, `'AreaVetting'`, `'AwardPublished'`, `'RnRAwardApproved'`, etc.).
  2. Application code relied on `dbValueToWorkflowStage()` and `workflowStageToDbValue()` in `src/core/config/workflow-stages.ts` to force-match mixed-case DB values to `UPPER_SNAKE_CASE` constants at runtime, introducing first-match semantic collisions (`'Draft'` vs `'Drafting'`, `'Approved'` vs `'AwardPublished'` vs `'RnRAwardApproved'`, `'Published'` vs `'AwardPublished'`).
- **Decision**:
  1. **Database-First Normalization (`M107_canonical_uppercase_workflow_states.sql`)**: Normalize all active table state columns, defaults, `chk_rp_state`, `uq_form_i_claim_active_share_reg`, `master.checklist_requirement_rule.show_if` AST conditions, and the 5 PL/pgSQL/SQL gate functions to canonical `UPPER_SNAKE_CASE` (leaving immutable BR-6 `disbursement.form_d_ledger` untouched).
  2. **Binding Agent Rule (`.agents/rules/workflow-state-naming.md`)**: Require strict `UPPER_SNAKE_CASE` for all workflow states across DB, seeds, schemas, flows, and UI; forbid runtime casing-translation helpers (`dbValueToWorkflowStage`, `workflowStageToDbValue`, `DB_VALUE_TO_STAGE`, `STAGE_TO_DB_VALUE`) post-M107.
  3. **Two-Step Rollout**: Do NOT remove `dbValueToWorkflowStage()` from `src/` until manual execution of `M107` and `npx prisma db pull && npx prisma generate` are confirmed.
- **Consequences**:
  - Eliminates runtime casing impedance mismatch and semantic collisions between `WORKFLOW_STATES` and `WORKFLOW_STAGE`.
  - Enables clean deletion of `dbValueToWorkflowStage` / `workflowStageToDbValue` and all 19 call sites in Step 2.


---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-61: Dual-Realm Authorization Policy, Controlled Portal Component Sharing & Fail-Closed Session/Crypto Guarantees
- **Date**: 2026-12-03
- **Status**: **RATIFIED & IMPLEMENTED** (Phase 15 Plans `15.01`–`15.04`: `IdentityCryptoService.ts`, `citizen-auth.ts`, `EdgeRateLimiter.ts`, `proxy.ts`, `authorize.ts`, `citizen-capabilities.config.ts`, `ClaimTypes.ts`, `FormIWizardView.tsx`, `CitizenDashboard.tsx`, `FormIUploadWorkspaceModal.tsx`, `FormISubmissionSuccessDialog.tsx`)
- **Context**:
  1. Citizen and enterprise staff realms share a single Next.js deployment and selected UI components (`FormIWizardView`, `FormIUploadWorkspaceModal`, `FormISubmissionSuccessDialog`). Historically, `authorizeApi()` lacked an explicit citizen opt-in boundary, `CITIZEN_CAPABILITIES` included broad enterprise browse permissions (`project.view`, `employment.view`, `disbursement.view`), `/api/claims` branched on spoofable `Referer` headers, and shared UI modules fired staff-only batch/project fetches or used substring `.includes()` PAN/hash filters.
  2. In production, `IdentityCryptoService` fell back to known dev secrets and multi-key decryption loops, `citizen-auth.ts` lacked server-side idle expiry and ran unnecessary PAN auto-heal writes due to base64 vs `base64url` mismatch, `EdgeRateLimiter` lacked `'auth'`-tier protection on citizen OTP/KYC verification routes and bounded cache eviction, and `proxy.ts` risked dual-cookie ambiguity and logout timestamp cookie resurrection.
- **Decision**:
  1. **Dual-Realm `authorizeApi(permission, { allowCitizen })` Contract (`src/core/authorization/middleware/authorize.ts`)**:
     - `authorizeApi(perms, options)` defaults to `allowCitizen: false` (fail-closed: citizen-only sessions receive `403 Forbidden` on all staff-only endpoints).
     - Endpoints serving both realms MUST explicitly opt in via `{ allowCitizen: true }`. Citizen permission arrays are evaluated as consistent OR-grants (`perms.some(p => p !== '*' && citizenAllowedPerms.includes(p))`) strictly against `CITIZEN_CAPABILITIES`, never matching wildcard `'*'`.
     - HTTP headers (`Referer`, `X-Pathname`) are NEVER trusted for realm or permission resolution. When both `coalrr_citizen_session` and `coalrr_session` are present simultaneously, a structured security warning is logged and identities are never merged or elevated.
     - `authorizeModuleApi(moduleCode, action)` is strictly staff-only (`403 Forbidden` for citizen sessions).
  2. **Tightened `CITIZEN_CAPABILITIES` & Mandatory Resource-Owner Enforcement**:
     - Removed enterprise-wide browse strings (`project.view`, `employment.view`, `disbursement.view`) from `CITIZEN_CAPABILITIES` (`src/core/authorization/config/citizen-capabilities.config.ts`), replacing them with citizen-scoped capabilities (`citizen.claims.view`, `citizen.documents.view`, `citizen.employment.view.own`, `citizen.disbursement.view.own`).
     - `GET /api/claims` performs DB-level ownership filtering (`claimRepository.findByCitizen`) and PII stripping (`sanitizeClaimForCitizen`).
     - `GET`/`PATCH`/`PUT /api/claims/[id]` and `UpdateDraftClaimUseCase` enforce `isCitizenClaimOwner()`, `.strict()` `updateDraftClaimSchema.safeParse()`, and draft-state / one-time `signed_form_i_doc_id` attachment guards (blocking mutations when `ecl_approval_status === 'APPROVED'` or non-draft).
     - `GET /api/claims/land-loser/lookup` (`{ allowCitizen: true }`) restricts citizen callers strictly to `authType === 'pan'` matching their own verified PAN/hash (`403` otherwise).
     - `/api/document-engine/workspace` and `/api/document-engine/generate` (`{ allowCitizen: true }`) restrict citizen callers to `CITIZEN_PERMITTED_TEMPLATES` (`DOCUMENT_TEMPLATES.FORM_I` via `isCitizenPermittedTemplate()`) and verified claim ownership (`isCitizenClaimOwner()`).
     - `GET /api/claims/[id]/acknowledgment` separates staff `authorizeApi(..., { allowCitizen: false })` from `getCurrentCitizen()` + `isCitizenClaimOwner()`.
     - Staff enumeration lockdowns (`{ allowCitizen: false }`) enforced on `/api/employment`, `/api/disbursement/orders`, `/api/document-engine/instances`, `/api/projects`, and `/api/projects/[id]`.
     - Citizen self-service profile (`GET/DELETE /api/citizen/profile`, `POST /api/citizen/profile/mobile-change`, `POST /api/citizen/auth/logout`) enforces strict `getCurrentCitizen()`, DPDP active-proceeding retention lock on consent withdrawal, real OTP + `mobile_hash` uniqueness checks (zero `'123456'` dev bypass), and `clearCitizenCookiesOnResponse()` (`maxAge: 0`).
  3. **Fail-Closed Session, Cryptography, Edge Proxy & Rate-Limiting Guarantees**:
     - `IdentityCryptoService` throws `[SECURITY FATAL]` in `NODE_ENV === 'production'` if `ENCRYPTION_SECRET` or `PAN_HASH_SECRET` is missing, `< 32` chars, or matches `KNOWN_DEV_SECRETS`; `getDecryptionSecrets()` returns only `[primary]` in production; plaintext fallback in `decrypt()` is restricted to `!isProd`.
     - `src/lib/citizen-auth.ts` wraps `getCurrentCitizen` in React `cache()`, validates existing ciphertext via `base64url` `isValidEncryptedToken()` before auto-healing legacy raw PANs, enforces server-side sliding idle timeout (`authConfig.idleTimeout.citizenMinutes`) with debounced `last_activity_at` updates (`securityConfig.sessionActivityDebounceMs`), sets `httpOnly: true` on `coalrr_citizen_session_ts`, expires cookies with `maxAge: 0`, and logs DB/audit failures via `console.warn`.
     - `EdgeRateLimiter` pins its backing bucket map to `globalThis.__coalrrEdgeRateLimitStore` bounded by `securityConfig.edgeRateLimiterMaxEntries` (`RL_EDGE_MAX_ENTRIES ?? 10_000`) and classifies `/api/citizen/auth/verify`, `/api/citizen/auth/kyc-lookup`, `/api/citizen/auth/login`, and `/api/citizen/nomination/kyc-lookup` under the strict `'auth'` tier.
     - `src/proxy.ts` resolves dual-cookie collisions deterministically via `isCitizenPath(pathname)`, cleans up expired secondary realm cookies, emits structured inactivity expiry warnings, and skips activity timestamp cookie refresh on logout paths (`LOGOUT_PATHS`).
  4. **Controlled Portal Component Sharing (`DEC-38` Parity)**:
     - `FormIWizardView` documents the `allowApply` portal boundary (`DEC-38`), routes citizen queries via `fetchClaims(true)` to `/api/citizen/claims` (with distinct `['citizen-claims']` queryKey), sets `enabled: !isCitizen` on staff-only `fetchProjects`, `fetchForm2Batches`, and `fetchForm3Batches` queries, and replaces substring `.includes()` PAN/hash filtering with exact equality via `isCitizenClaimOwner`.
     - `CitizenDashboard` queries `fetchClaims(true)`, routes unverified CTA buttons to `/citizen/profile`, and passes `citizenProfile?.id` (never `fullName`) as `citizen.id` to `NomineeDashboardView`.
     - `FormIUploadWorkspaceModal` requires a persisted `signedDoc[0]?.id` (removing the `file_name` fallback), and `FormISubmissionSuccessDialog` supports explicit `isCitizenPortal` context and URL-encoded acknowledgment download with visible toast error feedback.
- **Consequences**:
  - Eliminates cross-realm privilege escalation, IDOR paths, and substring PAN collisions across both API routes and shared React views.
  - Guarantees fail-closed production cryptography and deterministic dual-cookie/logout session hygiene.


### DEC-62: Status Colour Contract — No Numbered Status Scale

- **Date**: 2026-12-07
- **Status**: Ratified
- **Context**: `src/app/globals.css` exposes status colour only as `--color-success|warning|info` (+ `-foreground`, `-soft`, `-soft-foreground`, `-solid`) and `--color-destructive` (+ `-soft`, `-soft-foreground`). An earlier palette migration replaced raw Tailwind classes (`emerald-600`, `amber-500`, `sky-600`, `rose-300`) with numbered **status** classes (`bg-success-600`, `text-warning-700`, `border-info-500/30`). Tailwind v4 resolves `bg-<name>` strictly against `--color-<name>`, so every numbered status utility was silently dropped — no build error, no CSS.
- **Observed Defect**: The workflow "Approve & Forward Proposal" dialog's primary submit button (`bg-success-600 … text-white`) rendered white text on the white dialog card — an invisible confirmation CTA. The inbox "Claimed by You" badges were equally invisible. Verified with an in-memory Tailwind 4.3.2 compile: `bg-success-600` MISSING, `bg-success-500/10` MISSING, `text-success-700` MISSING, `text-white` GENERATED, `bg-success-solid` GENERATED.
- **Decision**:
  1. The status contract is exactly `success|warning|info` × {base, `-foreground`, `-soft`, `-soft-foreground`, `-solid`} and `destructive` × {base, `-soft`, `-soft-foreground`}. Numbered status utilities are invalid and must never be introduced.
  2. Filled status surfaces: `bg-<status>-solid` + `text-<status>-foreground`. Tinted surfaces: `bg-<status>-soft` + `text-<status>-soft-foreground` + `border-<status>/30`. Interactive status badges: `<Badge variant="success|warning|info">`. Status actions: `<Button variant="brand|warning|info|success">`.
  3. `text-white` is confined to `bg-brand` (`text-brand-foreground`), `bg-destructive`, and pairs that own a `-foreground` token.
  4. Verification for status-colour changes must compile the real theme and assert each utility emits CSS (a class that is silently dropped is indistinguishable from a correct one at review time).
- **Consequences**: The workflow routing surface (14 components) is token-correct in light and dark. ~3,300 numbered-status occurrences remain outside the workflow module (citizen, admin, claims, payroll, registration, checklist) and still render unstyled; that sweep must apply the same mapping before an ESLint guard for numbered status classes can be enabled.

---

### DEC-64: M2 Direct Purchase Mode 6 Hardening, Live Vesting/Freeze Fixes & Spine Dead-Code Consolidation

- **Date**: 2026-12-17
- **Status**: **RATIFIED & BINDING** (Verified via live walk tests and `tests/unit/memory/schema-memory-fresh.test.ts`)
- **Context**: Phase 17 Waves 1–5 hardened the Direct Purchase (`acq_mode_id = 6`, `LAND_SCHEDULE_DP`) workflow, establishing an 18-state statutory machine (`DOCKET_ISSUED`, `NEGOTIATION_IN_PROGRESS`, `COMPENSATION_PENDING` -> `AREA_LAND_OFFICER`), rigorous pre-execution deed gates (`deedVerified` + `DP_DEED_EXECUTED`), forward-payment & mutation application gates, explicit publication milestones across CBA (`MUTATION_COMPLETED`), DP (`DP_MUTATION_COMPLETE`), and RFCTLARR (`RFT_MUTATION_COMPLETE`), along with Mode 6 `PAYMENT_READY` M8 convergence equivalence. In addition, critical live vesting and freeze fixes (`ProposalMilestoneProgressionService` canonical/legacy matching, M4/M7 `autoProgressable`, `chk_sf_event`-valid freeze triggers `S9_NOTIFIED`/`S19_NOTIFIED`/`DEED_EXECUTED`), atomic CBA (`GAZETTE_S11_PUBLISHED`) & RFCTLARR (`SEC19_PUBLISHED`) plot/share release (`ReleasePlotsToM3UseCase` + DP claim-first), Form VII drafting signature lookups, and `claims.config.ts` SSoT + `ROLE_NAMES` UI cleanup were finalized. Dead code (`17-03B`–`17-03C`, including `AdvanceLandAcquisitionWorkflowUseCase.ts`) was removed, and manual SQL migrations `M117` & `M118` were applied.
- **Decision**:
  1. **Hardened 18-State `LAND_SCHEDULE_DP` FSM**: Operationalized the dedicated Direct Purchase lifecycle with explicit role assignments (`AREA_LAND_OFFICER`), strict conveyancing checks (`deedVerified`), and mutation completion milestones (`DP_MUTATION_COMPLETE`).
  2. **Statutory Vesting & Atomic Plot Release**: Enforced atomic plot/share release on statutory gazette publication (`ReleasePlotsToM3UseCase` for CBA/RFCTLARR; claim-first matching for Direct Purchase) ensuring M3 claims and M6 census receive verified net parcels.
  3. **Milestone Progression & Freeze Trigger Harmonization**: Reconciled canonical/legacy milestone matching and standardized `autoProgressable` rules so statutory freezes (`S9_NOTIFIED`, `S19_NOTIFIED`, `DEED_EXECUTED`) trigger reliably without manual deadlocks.
  4. **Codebase Consolidation & Dead-Code Removal**: Permanently removed obsolete temporary modules (`17-03B`–`17-03C` files, including `AdvanceLandAcquisitionWorkflowUseCase.ts`), ensuring single-writer Spine adherence and clean architecture layers.
- **Consequences**:
  - Direct Purchase mode fully aligns with statutory conveyancing and audit requirements.
  - Zero dead/duplicate workflow orchestration paths.
  - Complete integrity of downstream M3/M4/M6 convergence.

### DEC-63: Phase 16 Architecture Ratification — Employment Single-Writer Spine, Atomic Proc Delegation, Dual Partial Unique Indexes, Canonical 8-State + 9-Gate Parity, Strict Operational Scope Boundaries

- **Date**: 2026-12-10
- **Status**: **RATIFIED & BINDING** (Implemented across Plans 16.01–16.08; verified via `npx tsc --noEmit` zero source errors)
- **Context**: Phase 16 remediated Employment M9/M10 production-readiness gaps across the workflow engine, SQL procedures, database constraints, use cases, API routes, background jobs, repositories, and frontend components. Critical single-writer violations, fail-open error swallows, schema/constraint gaps, role-fallback bypasses, and workflow-to-UI drift were identified and closed.
- **Decision**:
  1. **Employment Single-Writer Spine**: `WorkflowSpineEngine.route()` is the sole authorized writer of `employment.application.state` and `public.process.state`. `M115 appoint_nominee()` writes `appointment_data` JSONB only — state transition driven by Spine after verifying `out_success = true`. No competing writers (`ApplyEmploymentUseCase`, `PATCH /api/employment/[id]`, `handleEmploymentTransition`, or direct SQL) may write `application.state`.
  2. **Atomic Proc Delegation (M115)**: `employment.appoint_nominee()` simplified — redundant inline 8-gate SQL checks stripped, `application.state` write removed, `EXCEPTION WHEN OTHERS` swallow replaced with `RAISE EXCEPTION` (fail-closed). Validates `v_app.state = 'WEBSITE_PUBLICATION'`. Returns `(out_success, out_serial_code, out_sequence, out_ledger_id, out_message)`.
  3. **Dual Partial Unique Indexes (M114)**: `uq_emp_app_pool_active` on `employment.application(pool_id) WHERE state <> 'REJECTED'` preserves 1:N application history. `uq_entitlement_ledger_job_consumed_pan` on `disbursement.entitlement_ledger(payee_pan_hash) WHERE delta_type = 'JOB_CONSUMED'` enforces cross-project PAN anti-duplication.
  4. **Canonical 8-State + 9-Gate Parity**: Part B2 8-state machine (`FORM_V_SUBMITTED -> ACCEPTED -> UNIT_VERIFICATION -> PROPOSAL_DRAFTED -> AREA_VERIFICATION -> HQ_SCREENING -> WEBSITE_PUBLICATION -> APPOINTED` + `REJECTED`) with 9 fail-closed statutory gates (including Gate 9: Offline Apex Sanctions recorded as `manual_milestone`). `eightGatesPass` vs `CheckApplicationGatesUseCase` parity enforced inside `ctx.tx`.
  5. **Strict Operational Scope Boundaries**: Operational logins strictly `UNIT`/`AREA`/`HQ (L&RE)`. CMD, Board, functional Directors, Ministry are strictly OFFLINE — never workflow actors or login blockers. Their sanctions recorded via `manual_milestone` only. Tier permission checks via `RoleHierarchyResolver.matches()` or tier permission holding — never role aliases.
- **Consequences**:
  - Zero competing writers on `employment.application.state` — single-writer Spine architecture enforced
  - Fail-closed quota fallback of 0 (never 50) — no silent over-allocation
  - Offline apex governance modeled as evidentiary milestones, not interactive workflow steps
  - Complete acceptance + static regression test suite (`tests/unit/employment/employment-production-readiness.test.ts`) proving end-to-end readiness
  - `docs/employment.md` updated with 9-gate table, BR-56 lifecycle, SOP 7.F boundary, M114/M115 invariants

