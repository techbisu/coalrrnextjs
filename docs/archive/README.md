# COALRR Documentation Archive

## Purpose

The `docs/archive/` directory isolates obsolete, deprecated, and historical documentation files. While preserving development history and context for auditing purposes, these documents are separated from active system specifications to prevent architectural drift, phantom schema references, and outdated operational guidance.

> [!WARNING]
> Documents in this directory are **deprecated and historical**. They may describe superseded database schemas, obsolete prototypes, or pre-migration system states.
> **Never use files in this directory as active architectural, operational, or database references.**

---

## Catalog of Archived Documents

| Archived File | Original Path | Archival Date | Reason for Archival | Canonical Replacements in `docs/` & Project |
| :--- | :--- | :--- | :--- | :--- |
| [`COALRR_Technical_Documentation_legacy.md`](./COALRR_Technical_Documentation_legacy.md) | `docs/sop/COALRR_Technical_Documentation.md` | 2026-09-24 | Prototype-era technical document (August 2026) containing pre-M51 architectural assumptions, outdated gap analysis, and prototype status labels that no longer reflect the mature Clean Architecture implementation. | [`docs/prd.md`](../prd.md)<br>[`docs/process-platform.md`](../process-platform.md)<br>[`docs/workflow.md`](../workflow.md)<br>[`docs/land-acquisition.md`](../land-acquisition.md)<br>[`docs/project-master.md`](../project-master.md)<br>[`MEMORY.md`](../../MEMORY.md) |
| [`database_analysis_2026_09_16.md`](./database_analysis_2026_09_16.md) | `docs/database_analysis.md` | 2026-09-24 | Raw database analysis of an older `disputedb` dump (dated 2026-09-16) detailing pre-M51 tables, dropped legacy compatibility views, and obsolete schemas superseded by migrations M51–M55. | [`prisma/schema.prisma`](../../prisma/schema.prisma)<br>[`.agent-memory/schema-map.md`](../../.agent-memory/schema-map.md) |
| [`security_audit_remediation_pre_m51.md`](./security_audit_remediation_pre_m51.md) | `docs/security_audit_remediation.md` | 2026-09-24 | Historical snapshot of Phase 1 emergency audit remediation (2026-09-11). The security posture has since evolved through Next.js Edge Middleware hardening, rate limiting, and consolidated RBAC authorization policies. | [`docs/security.md`](../security.md)<br>[`docs/authorization.md`](../authorization.md)<br>[`docs/authorization-matrix-a1.md`](../authorization-matrix-a1.md)<br>[`.agents/rules/security.md`](../../.agents/rules/security.md) |
| [`technical_design_document.md`](./technical_design_document.md) | `docs/technical_design_document.md` | 2026-10-14 | Initial prototype technical design document (v1.0, 2026-08-03) written prior to Clean Architecture restructuring, migrations M51–M73, and full multi-tier statutory state machine implementation. | [`docs/prd.md`](../prd.md)<br>[`docs/architecture.md`](../architecture.md)<br>[`docs/module-data-contracts.md`](../module-data-contracts.md) |
| [`coalrr_project_proposal_module_plan.md`](./coalrr_project_proposal_module_plan.md) | `docs/coalrr_project_proposal_module_plan.md` | 2026-10-14 | Early prototype development plan and scoping notes for Project and Proposal modules. | [`docs/prd.md`](../prd.md)<br>[`docs/project-master.md`](../project-master.md)<br>[`docs/land-acquisition.md`](../land-acquisition.md) |
| [`project-merging-plan.md`](./project-merging-plan.md) | `docs/project-merging-plan.md` | 2026-10-14 | Speculative architecture proposal for project merging columns on `master.project` that were never adopted or migrated into schema. | [`docs/project-master.md`](../project-master.md)<br>[`.agent-memory/schema-map.md`](../../.agent-memory/schema-map.md) |
| [`immutable-snapshots.md`](./immutable-snapshots.md) | `docs/immutable-snapshots.md` | 2026-10-14 | Unadopted proposal for an "Option B" temporal history table (`plot_schedule_history`). The live architecture adopted `acquisition.proposal_snapshot` via M69. | [`docs/milestone_service_docs.md`](../milestone_service_docs.md)<br>[`docs/m2.md`](../m2.md) |
| [`prisma-7-upgrade.md`](./prisma-7-upgrade.md) | `docs/prisma-7-upgrade.md` | 2026-10-14 | Completed execution log of the Prisma 6 to 7 migration. | [`prisma.config.ts`](../../prisma.config.ts)<br>[`docs/developer_handbook.md`](../developer_handbook.md) |
| [`config-consistency-mismatch-register.md`](./config-consistency-mismatch-register.md) | `docs/config-consistency-mismatch-register.md` | 2026-10-14 | Historical Phase 1 DB mismatch diagnostic (September 2026). Remediated in M59 and ratified in Phase 4. | [`.agent-memory/schema-map.md`](../../.agent-memory/schema-map.md)<br>[`docs/prd.md`](../prd.md) |
| [`over-engineering-audit.md`](./over-engineering-audit.md) | `docs/over-engineering-audit.md` | 2026-10-14 | Historical over-engineering audit (2026-09-23) superseded by schema-sync audit, DEC-1 ("develop-on"), and subsequent DB hygiene. | [`docs/justified-complexity-register.md`](../justified-complexity-register.md)<br>[`.agent-memory/decisions.md`](../../.agent-memory/decisions.md) |
| [`schema-sync-audit.md`](./schema-sync-audit.md) | `docs/schema-sync-audit.md` | 2026-10-14 | Historical snapshot of DB vs Prisma sync counts (144 tables / 140 models) from 2026-09-23. | [`.agent-memory/schema-map.md`](../../.agent-memory/schema-map.md) (131 base tables, 8 views, 100 FKs) |
| [`db-audit-report.md`](./db-audit-report.md) | `docs/db-audit-report.md` | 2026-10-14 | Historical DB cross-reference audit (2026-09-16) on an older 139-table schema state. | [`.agent-memory/schema-map.md`](../../.agent-memory/schema-map.md) |
| [`phase4-verification-completion-report.md`](./phase4-verification-completion-report.md) | `docs/phase4-verification-completion-report.md` | 2026-10-14 | Phase 4 verification signoff report for Migration M59 DB config consistency. | [`.agent-memory/decisions.md`](../../.agent-memory/decisions.md)<br>[`docs/prd.md`](../prd.md) |
| [`m2-readiness-report.md`](./m2-readiness-report.md) | `docs/m2-readiness-report.md` | 2026-10-14 | Verification walk report (2026-10-01) for M2 walk scripts and migrations M66/M67. | [`docs/workflow-golden-walks-baseline.md`](../workflow-golden-walks-baseline.md)<br>[`docs/m2.md`](../m2.md) |
| [`form-generation-audit.md`](./form-generation-audit.md) | `docs/form-generation-audit.md` | 2026-10-14 | Historical audit (2026-09-24) of statutory form templates and resolver wiring. | [`docs/document-engine.md`](../document-engine.md) |
| [`form-generation-v-report.md`](./form-generation-v-report.md) | `docs/form-generation-v-report.md` | 2026-10-14 | Historical companion report on document engine resolver usage. | [`docs/document-engine.md`](../document-engine.md) |
| [`form-generation-matrix.md`](./form-generation-matrix.md) | `docs/form-generation-matrix.md` | 2026-10-14 | Historical matrix of active vs dead document resolvers. | [`docs/document-engine.md`](../document-engine.md) |
| [`workflow-service-layer.md`](./workflow-service-layer.md) | `docs/workflow-service-layer.md` | 2026-10-14 | Redundant subset of workflow engine documentation. | [`docs/workflow.md`](../workflow.md) |
| [`docs_checklist_setup.md`](./docs_checklist_setup.md) | `docs/docs_checklist_setup.md` | 2026-10-14 | Separate checklist setup instructions superseded by consolidated developer guide. | [`docs/how_to_add_workflow_state_checklist_milestone.md`](../how_to_add_workflow_state_checklist_milestone.md)<br>[`docs/checklist_service.md`](../checklist_service.md) |
| [`docs_milestone_setup.md`](./docs_milestone_setup.md) | `docs/docs_milestone_setup.md` | 2026-10-14 | Separate milestone setup instructions superseded by consolidated developer guide. | [`docs/how_to_add_workflow_state_checklist_milestone.md`](../how_to_add_workflow_state_checklist_milestone.md)<br>[`docs/milestone_service_docs.md`](../milestone_service_docs.md) |
| [`docs_workflow_setup.md`](./docs_workflow_setup.md) | `docs/docs_workflow_setup.md` | 2026-10-14 | Separate workflow engine setup instructions superseded by consolidated developer guide. | [`docs/how_to_add_workflow_state_checklist_milestone.md`](../how_to_add_workflow_state_checklist_milestone.md)<br>[`docs/workflow.md`](../workflow.md) |

---

## Archival Guidelines

When deprecating documentation in the COALRR project:
1. Move the file into `docs/archive/` with a descriptive suffix or date marker (e.g. `_legacy.md`, `_<YYYY_MM_DD>.md`).
2. Prepend the standard deprecation banner:
   ```markdown
   > [!WARNING]
   > **DEPRECATED & ARCHIVED (Month Year)**
   > This document contains historical prototypes, pre-M51 legacy database schemas (e.g., dropped `*_legacy` tables and compatibility views), and outdated instructions.
   > **Do not use as an active architectural or operational reference.**
   > Refer to canonical documentation in `docs/` and `prisma/schema.prisma`.
   ```
3. Catalog the document in this `README.md` detailing the original location, archival date, rationale, and canonical replacements.
4. Remove the document from its original active location so no stale specifications linger.
