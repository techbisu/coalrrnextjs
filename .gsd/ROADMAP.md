---
milestone: checklist-service-remediation
version: 1.1.0
updated: 2026-10-28T16:10:00+05:30
---

# Roadmap: Checklist Service Gap Remediation

> **Current Phase:** 5 - Verification, Audit Persistence, & Cross-Module Reuse
> **Status:** ✅ Complete

## Must-Haves (from SPEC)

- [x] All entity types and module codes strictly consume canonical constants from `module-codes.config.ts`.
- [x] `master.checklist_requirement_rule` rules strictly use standardized AST format `{ op, field, value }`.
- [x] `GenericEntityContextResolver` eliminates `db.$queryRawUnsafe` and uses `FactResolver`.
- [x] `TaskWorkflowEngine` transitions gate on mandatory checklist satisfaction via `ChecklistFullySatisfiedGuard`.
- [x] Submissions and document instances maintain bi-directional status synchronization.
- [x] Checklist mutations publish outbox events and stream updates via SSE.
- [x] Comprehensive truth-table matrix tests pass across CBA, DP, and RFCTLARR regimes.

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
**Status:** ✅ Complete
**Objective:** Synchronize generated document lifecycle, enforce PDF generation pipeline gates, apply dynamic Zod schemas, and assert dossier seals.
**Requirements:** D1, D2, D3, D4, D5, D6, D7, D8, D9, K14, K15, K16, K17, K18
**Depends on:** Phase 2

**Plans:**
- [x] Plan 3.1: Document Lifecycle & PDF Pipeline Gate (Wave 1)
- [x] Plan 3.2: Multi-Target Context & Signature Rules (Wave 2)
- [x] Plan 3.3: Tamper Fingerprinting, Review & Dossier Seals (Wave 3)

---

### Phase 4: Transactional Outbox & Desk Routing
**Status:** ✅ Complete
**Objective:** Enforce Transactional Outbox pattern for checklist events, wire real-time SSE streaming, anchor compliance items to workflow desk tasks, and implement deadline sweeps.
**Requirements:** N1, N2, N3, N4, N5
**Depends on:** Phase 3

**Plans:**
- [x] Plan 4.1: Transactional Outbox & Real-Time SSE Stream (Wave 1)
- [x] Plan 4.2: Desk Task Routing & Statutory Deadline Sweeps (Wave 2)

---

### Phase 5: Verification, Audit Persistence, & Cross-Module Reuse
**Status:** ✅ Complete
**Objective:** Persist structured audit activity logs, generate tamper-evident SHA-256 submission hashes, and build the truth-table test matrix.
**Requirements:** K19, K20, T1, T2, T3
**Depends on:** Phase 4

**Plans:**
- [x] Plan 5.1: Immutable Audit Activity Logging & Cryptographic Seals (Wave 1)
- [x] Plan 5.2: Cross-Regime Truth-Table Matrix & Cross-Module Reuse (Wave 2)

---

### Phase 6: M1–M2 End-to-End Workflow Audit, Gap Remediation, and Comprehensive User Manual
**Status:** 🔄 Ready for Execution
**Objective:** Deeply audit M1 and M2 workflows across CBA, RFCTLARR, and DP acquisition modes to verify plots become claimable in M3 without artificial blocks, fix any identified code/UI blockers, and author a comprehensive step-by-step software user manual in docs/usermanual/.
**Requirements:** M1-AUDIT, M2-AUDIT, M3-HANDOFF, E2E-REMEDIATION, USER-MANUAL
**Depends on:** Phase 5

**Plans:**
- [ ] Plan 6.1: M1 Master Data & Hierarchy Audit + M2 Drafting & Boundary Validation Audit (Wave 1)
- [ ] Plan 6.2: M2 Workflow FSM, Gating, Apex Sanction & M3 Claim Availability Audit (Wave 1)
- [ ] Plan 6.3: Fix Identified End-to-End Workflow Blockers & Event Triggers (Wave 2)
- [ ] Plan 6.4: Comprehensive Software User Manual — Overview & M1 Master Data Setup (Wave 3)
- [ ] Plan 6.5: Comprehensive Software User Manual — M2 Land Acquisition Proposal Workflow Guide (Wave 3)

### Phase 7: Workflow Spine Rebuild, 100% 10-Module Integration, UI/UX Modernization & Legacy Decommissioning
**Status:** 🔄 Ready for Execution
**Objective:** Replace fragmented legacy workflow state machines with a unified, single-writer workflow spine (`public.process` and `public.workflow_action`), integrate 100% of all 10 modules across 11 discrete state machines (117 states), deliver a modernized responsive UI/UX (routing action dialog, real-time readiness cards, unified timeline, live inbox), and decommission all obsolete legacy workflow tables and engines with zero regressions.
**Requirements:** WF-SPINE-GOVERNANCE, WF-M80-MIGRATION, WF-CORE-ENGINE, WF-10-MODULE-FLOWS, WF-DERIVED-ENDPOINTS, WF-OPERATIONAL-INTEGRATION, WF-ENTITLEMENT-INTEGRATION, WF-STATUTORY-ACQUISITION-INTEGRATION, WF-APEX-DOSSIER-SEAL, WF-UI-MODERNIZATION, WF-LEGACY-M81-DECOMMISSION, WF-ZERO-LEGACY-CLEANUP
**Depends on:** Phase 6

**Plans:**
- [ ] Plan 7.1: Workflow Spine Governance, Raw SQL Migration M80 & Core Engine (Wave 1)
- [ ] Plan 7.2: 10-Module Flow Definitions (117 States), Flow Registry & Derived Endpoints (Wave 2)
- [ ] Plan 7.3: Operational, Master & Entitlement Module Integration (Wave 3)
- [ ] Plan 7.4: Statutory Land Acquisition Multi-Regime Integration & Dossier Sealing (Wave 4)
- [ ] Plan 7.5: Unified UI/UX Modernization: Dialogs, Timelines, Cards & Dynamic Inbox (Wave 5)
- [ ] Plan 7.6: Full Legacy Decommissioning, Raw SQL Migration M81 & Zero-Legacy Cleanup (Wave 6)

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 1 | ✅ | 3/3 | 100% |
| 2 | ✅ | 3/3 | 100% |
| 3 | ✅ | 3/3 | 100% |
| 4 | ✅ | 2/2 | 100% |
| 5 | ✅ | 2/2 | 100% |
| 6 | 🔄 | 0/5 | 0% |
| 7 | 🔄 | 0/6 | 0% |
