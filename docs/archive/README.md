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
| [`COALRR_Technical_Documentation_legacy.md`](./COALRR_Technical_Documentation_legacy.md) | `docs/sop/COALRR_Technical_Documentation.md` | 2026-09-24 | Prototype-era technical document (August 2026) containing pre-M51 architectural assumptions, outdated gap analysis, and prototype status labels that no longer reflect the mature Clean Architecture implementation. | [`docs/prd.md`](../prd.md)<br>[`docs/process-platform.md`](../process-platform.md)<br>[`docs/workflow-service-layer.md`](../workflow-service-layer.md)<br>[`docs/land-acquisition.md`](../land-acquisition.md)<br>[`docs/project-master.md`](../project-master.md)<br>[`MEMORY.md`](../../MEMORY.md) |
| [`database_analysis_2026_09_16.md`](./database_analysis_2026_09_16.md) | `docs/database_analysis.md` | 2026-09-24 | Raw database analysis of an older `disputedb` dump (dated 2026-09-16) detailing pre-M51 tables, dropped legacy compatibility views, and obsolete schemas superseded by migrations M51–M55. | [`prisma/schema.prisma`](../../prisma/schema.prisma)<br>[`MEMORY.md`](../../MEMORY.md) (Schema Registry)<br>[`docs/schema-sync-audit.md`](../schema-sync-audit.md)<br>[`docs/db-audit-report.md`](../db-audit-report.md) |
| [`security_audit_remediation_pre_m51.md`](./security_audit_remediation_pre_m51.md) | `docs/security_audit_remediation.md` | 2026-09-24 | Historical snapshot of Phase 1 emergency audit remediation (2026-09-11). The security posture has since evolved through Next.js Edge Middleware hardening, rate limiting, and consolidated RBAC authorization policies. | [`docs/security.md`](../security.md)<br>[`docs/authorization.md`](../authorization.md)<br>[`docs/authorization-matrix-a1.md`](../authorization-matrix-a1.md)<br>[`.agents/rules/security.md`](../../.agents/rules/security.md) |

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
