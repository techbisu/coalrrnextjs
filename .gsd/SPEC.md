# SPEC.md — COALRR Checklist Service Gap Remediation

> **Status**: `FINALIZED`
>
> ⚠️ **Planning Lock**: No code may be written until this spec is marked `FINALIZED`.

## Vision
The Checklist Service in COALRR is the statutory compliance backbone across all land acquisition regimes (CBA Act 1957, Direct Purchase, RFCTLARR 2013). This project addresses 37 architectural and statutory gaps across the Checklist Engine, Document Engine Linkage, Notifications & Desk Routing, and Testing/Migration/Reuse to eliminate non-canonical naming drift, prevent workflow transition bypasses, enforce cryptographic tamper-evidence, and provide automated multi-stage desk synchronization.

## Goals
1. **Canonical Integrity & Fact Unification** — Eliminate entity alias drift, enforce UUID PK/FK identity (DEC-6), standardize all `show_if` AST expressions in PostgreSQL, and eliminate raw SQL from context resolution.
2. **Event-Driven Workflow Gating & Polymorphism** — Implement `ChecklistFullySatisfiedGuard` in `TaskWorkflowEngine`, replace imperative Server Action coupling with asynchronous domain events (`CHECKLIST_ITEM_SUBMITTED`, `CHECKLIST_STAGE_SATISFIED`), and support multi-module completion (`COMPENSATION_PAYROLL`, `EMPLOYMENT_APP`, `PAF_CENSUS`).
3. **Evidentiary & Document Engine Hardening** — Integrate generated document lifecycle (`PENDING` -> `DRAFT` -> `COMPLETED`), require PDF generation completion, enforce dossier sealing (DEC-9/CR4), and record tamper-evident SHA-256 submission hashes.
4. **Real-Time Outbox & Desk Routing** — Enforce Transactional Outbox pattern (DEC-22) for checklist events, stream real-time updates via SSE, anchor compliance milestones to desk inboxes, and sweep statutory deadline alerts.
5. **Immutable Audit & Cross-Module Truth Table** — Record structured activity logs in `audit.activity_log` (DEC-2) and provide parameterized matrix tests covering all acquisition regimes and secondary modules.

## Non-Goals (Out of Scope)
- Modifying underlying statutory acts (CBA Act 1957, RFCTLARR 2013).
- Altering core authentication or session management (auth tokens, OAuth providers).
- Direct schema modifications via `prisma migrate dev` (all DB DDL delivered via reviewed SQL migrations in `db/migrations/`).
- Redesigning unrelated UI domains (e.g. payroll calculation formula engine or map viewer canvas).

## Constraints
- **Zero Raw SQL Outside Repositories (DEC-2)**: No `db.$queryRawUnsafe` or manual SQL in use cases or resolvers.
- **Universal Naming Conventions & Constants (AGENTS.md & DEC-6)**: Must use constants from `module-codes.config.ts` (`CHECKABLE_ENTITY_TYPES`, `MODULE_CODES`); zero loose strings (`'proposal'`, `'acq_proposal'`).
- **FK Name Identity (DEC-6)**: All `chk_id` references must strictly match `master.checklist_requirement_rule.chk_id` as valid UUIDs.
- **Single Source of Truth Validation (validation.md)**: Server and client share Zod schemas in `src/shared/schemas/`.
- **Dossier Seal Invariant (DEC-9 / CR4)**: Checklist submissions cannot mutate after dossier apex sanction.

## Success Criteria
- [ ] 100% of 37 gaps documented in `COALRR_Checklist_Service_Gap_Register_Review_and_Implementation_Plan.md` resolved.
- [ ] Zero TypeScript compilation errors (`npx tsc --noEmit`).
- [ ] Schema memory snapshot fresh and verified (`npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`).
- [ ] Truth-table matrix tests passing for CBA, DP, and RFCTLARR regimes.
- [ ] `TaskWorkflowEngine` transitions strictly gated by `ChecklistFullySatisfiedGuard`.

---

*Last updated: 2026-10-28*

