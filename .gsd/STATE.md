---
updated: 2026-10-28T15:47:00+05:30
---

# Project State

## Current Position

**Milestone:** checklist-service-remediation
**Phase:** 1 - Canonical Names, Fact Catalog, & AST Normalization
**Status:** complete
**Plan:** 01-PLAN.md (complete), 02-PLAN.md (complete), 03-PLAN.md (complete)

## Last Action

Completed Plan 1.3: Condition AST Case Normalization & M80 Data Migration (`03-PLAN.md`).
- Authored idempotent database migration `db/migrations/M80_normalize_checklist_ast_rules.sql` standardizing legacy, JsonLogic, and flat rules in `master.checklist_requirement_rule.show_if` into canonical `{ op, field, value }` AST format.
- Registered M80 in `db/migrations/README.md` and updated `tests/unit/migrations/migration-status-gate.test.ts`.
- Created comprehensive AST rule conformance unit test suite in `tests/unit/core/checklist/AstRuleConformance.test.ts` (69/69 passing).
- Verified with TypeScript `tsc --noEmit` (0 errors), Vitest suites (`AstRuleConformance.test.ts`, `migration-status-gate.test.ts`, `schema-memory-fresh.test.ts`, `ChecklistConditionContextIntegration.test.ts`).

## Next Steps

1. Proceed to Phase 2: Codebase Integrity, Deprecation Elimination, & AGENTS.md Compliance.

## Active Decisions

Decisions made that affect current work:

| Decision | Choice | Made | Affects |
|----------|--------|------|---------|
| DEC-2 | Clean Architecture: zero raw SQL outside repositories | Ratified | GenericEntityContextResolver refactoring |
| DEC-6 | Universal Naming & FK Name Identity (UUID chk_id) | Ratified | chk_code to UUID preflight in UpdateChecklistSubmissionUseCase |
| DEC-9 | Dossier Seal Invariant (CR4) blocks mutations post-sanction | Ratified | UpdateChecklistSubmissionUseCase & GeneratedDocumentChecklistAdapter |
| DEC-22 | Transactional Outbox for all domain events | Ratified | Checklist event emission and reaction handlers |

## Blockers

None.

## Concerns

- Virtual adjacent-mine rules must persist under base rule UUID with context stored in `respondent_context`.

## Session Context

Phase 1 Plan 1.3 executed and verified. Database migration M80 delivered for manual DBA execution per AGENTS.md SQL delivery policy.
