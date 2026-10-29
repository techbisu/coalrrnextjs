---
milestone: checklist-service-remediation
version: 1.1.0
updated: 2026-10-28T16:10:00+05:30
---

# Roadmap: Checklist Service Gap Remediation

> **Current Phase:** 3 - Document Engine Linkage & Evidentiary Hardening
> **Status:** ready for execution

## Must-Haves (from SPEC)

- [x] All entity types and module codes strictly consume canonical constants from `module-codes.config.ts`.
- [x] `master.checklist_requirement_rule` rules strictly use standardized AST format `{ op, field, value }`.
- [x] `GenericEntityContextResolver` eliminates `db.$queryRawUnsafe` and uses `FactResolver`.
- [x] `TaskWorkflowEngine` transitions gate on mandatory checklist satisfaction via `ChecklistFullySatisfiedGuard`.
- [ ] Submissions and document instances maintain bi-directional status synchronization.
- [ ] Checklist mutations publish outbox events and stream updates via SSE.
- [ ] Comprehensive truth-table matrix tests pass across CBA, DP, and RFCTLARR regimes.

---

## Phases

### Phase 1: Canonical Names, Fact Catalog, & AST Normalization
**Status:** ✅ Complete
**Objective:** Eliminate entity alias drift, enforce UUID PK/FK identity, standardize all `show_if` AST expressions in PostgreSQL, and eliminate raw SQL from context resolution.
**Requirements:** K1, K6, K12, K13

**Plans:**
- [x] Plan 1.1: Canonical Constants & UUID Preflight (Wave 1)
- [x] Plan 1.2: Context Resolver & Fact Catalog Unification (Wave 2)
- [x] Plan 1.3: AST Rule Normalization Migration & Conformance (Wave 2)

---

### Phase 2: Event-Driven Checklist Re-evaluation & Task Synchronization
**Status:** ✅ Complete
**Objective:** Replace imperative Server Action coupling with asynchronous domain events, wire `ChecklistFullySatisfiedGuard` into `TaskWorkflowEngine`, and harden staging and inheritance.
**Requirements:** K2, K3, K4, K5, K7, K8, K9, K10, K11
**Depends on:** Phase 1

**Plans:**
- [x] Plan 2.1: Event Registry & Domain Event Dispatches (Wave 1)
- [x] Plan 2.2: Workflow FSM Gating & Polymorphic Task Bridge (Wave 2)
- [x] Plan 2.3: Staging Partitioning & Inheritance Hardening (Wave 3)

---

### Phase 3: Document Engine Linkage & Evidentiary Hardening
**Status:** 🔄 Ready for Execution
**Objective:** Synchronize generated document lifecycle, enforce PDF generation pipeline gates, apply dynamic Zod schemas, and assert dossier seals.
**Requirements:** D1, D2, D3, D4, D5, D6, D7, D8, D9, K14, K15, K16, K17, K18
**Depends on:** Phase 2

**Plans:**
- [ ] Plan 3.1: Document Lifecycle & PDF Pipeline Gate (Wave 1)
- [ ] Plan 3.2: Multi-Target Context & Signature Rules (Wave 2)
- [ ] Plan 3.3: Tamper Fingerprinting, Review & Dossier Seals (Wave 3)

---

### Phase 4: Transactional Outbox & Desk Routing
**Status:** ⬜ Not Started
**Objective:** Enforce Transactional Outbox pattern for checklist events, wire real-time SSE streaming, anchor compliance items to workflow desk tasks, and implement deadline sweeps.
**Requirements:** N1, N2, N3, N4, N5
**Depends on:** Phase 3

**Plans:**
- [ ] Plan 4.1: Transactional Outbox & Real-Time SSE Stream (Wave 1)
- [ ] Plan 4.2: Desk Task Routing & Statutory Deadline Sweeps (Wave 2)

---

### Phase 5: Verification, Audit Persistence, & Cross-Module Reuse
**Status:** ⬜ Not Started
**Objective:** Persist structured audit activity logs, generate tamper-evident SHA-256 submission hashes, and build the truth-table test matrix.
**Requirements:** K19, K20, T1, T2, T3
**Depends on:** Phase 4

**Plans:**
- [ ] Plan 5.1: Immutable Audit Activity Logging & Cryptographic Seals (Wave 1)
- [ ] Plan 5.2: Cross-Regime Truth-Table Matrix & Cross-Module Reuse (Wave 2)

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 1 | ✅ | 3/3 | 100% |
| 2 | ✅ | 3/3 | 100% |
| 3 | 🔄 | 0/3 | 0% |
| 4 | ⬜ | 0/2 | 0% |
| 5 | ⬜ | 0/2 | 0% |
