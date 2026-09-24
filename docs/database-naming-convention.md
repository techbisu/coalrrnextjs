# COALRR Database Naming & Foreign Key Identity Convention

## 1. Core Rule: FK Name Identity

Every foreign key column in the COALRR database **MUST** identically match the column name of the target primary key it references:

$$\text{Column Name}(\text{FK}) \equiv \text{Column Name}(\text{Target PK})$$

### Rationale
- **Schema Clarity**: Eliminates guesswork across cross-schema and multi-module queries.
- **Prisma & ORM Alignment**: Avoids hydration discrepancies, broken relation maps, and dual-naming bugs.
- **Catalog Consistency**: PostgreSQL system catalogs (`information_schema`, `pg_constraint`) reflect clean, self-documenting relationships.

### Examples
| Referenced Table & PK | Correct FK Column Name | Forbidden FK Column Names |
|-----------------------|-----------------------|---------------------------|
| `master.checklist_requirement_rule(chk_id)` | `chk_id` | `requirement_id`, `rule_id` |
| `master.gis_plot(gis_plot_id)` | `gis_plot_id` | `gis_boundary_id`, `plot_id` |
| `master.project(proj_cd)` | `proj_cd` | `project_id`, `project_cd` |
| `master.land_owner(owner_id)` | `owner_id` | `landowner_id`, `owner_uuid` |
| `claims.share_register(share_reg_id)` | `share_reg_id` | `share_id`, `register_id` |

---

## 2. Primary Key Identity (No Bare `id`)

Generic bare `id` column names are **strictly forbidden** for primary keys across all schemas.
Every entity's primary key column must explicitly identify the entity:
- Entity ID pattern: `<entity>_id` (e.g. `user_id`, `role_id`, `permission_id`, `file_id`, `checklist_submission_id`, `translation_id`, `workflow_task_id`, `auth_session_id`, `language_id`).
- Domain code pattern: Canonical business identifier (e.g. `proj_cd`, `acq_mode_id`, `state_lgd`, `mouza_lgd`).

---

## 3. Approved Exceptions & Whitelist

In specific architectural scenarios, semantic prefixes or role-based names are permitted:

1. **Self-Referential Hierarchies**:
   - `parent_id` referencing `<entity>_id` (e.g. `paf_family.parent_id` -> `paf_family.family_id`).
2. **Audit & Actor Tracking**:
   - Columns tracking user actions: `entry_by`, `updt_by`, `attached_by`, `assigned_user_id`, `completed_by` referencing `public.user(user_id)`.
3. **Multi-Role References**:
   - Multiple foreign keys referencing the same target table in one model (e.g. `from_state_cd` and `to_state_cd` referencing `master.state(state_cd)`).
4. **Polymorphic Checkables**:
   - Generic checkable context columns (`checkable_id`, `entity_id`) that resolve dynamically across multiple target entities based on `checkable_type` / `entity_type`.

---

## 4. Historical Alignments (Migration M52)

Applied in `db/migrations/M52_fk_name_identity_alignment.sql`:
- **Section 1: Bare `id` PK Renames (12 tables in `public` schema)**:
  - `public.user`: `id` -> `user_id`
  - `public.role`: `id` -> `role_id`
  - `public.permission`: `id` -> `permission_id`
  - `public.file_record`: `id` -> `file_id`
  - `public.file_attachment`: `id` -> `file_attachment_id`
  - `public.file_version`: `id` -> `file_version_id`
  - `public.document_instance`: `id` -> `document_instance_id`
  - `public.checklist_submission`: `id` -> `checklist_submission_id`
  - `public.translation`: `id` -> `translation_id`
  - `public.workflow_task`: `id` -> `workflow_task_id`
  - `public.auth_session`: `id` -> `auth_session_id`
  - `public.language`: `id` -> `language_id`
- **Section 2: FK Column Renames**:
  - `public.checklist_submission`: `requirement_id` -> `chk_id` (constraint `checklist_submission_chk_id_fkey`)
  - `master.project`: `gis_boundary_id` -> `gis_plot_id` (constraint `project_gis_plot_id_fkey`)
- **Section 3: Constraint Normalization**:
  - `employment.nominee_pool`: `nominee_pool_project_id_fkey` -> `nominee_pool_proj_cd_fkey`
- **Section 4: Primary Key Addition**:
  - `claims.share_register`: added `CONSTRAINT pk_share_register PRIMARY KEY (share_reg_id)`

---

## 5. Automated Verification (CI / Pre-commit)

To guarantee that future migrations and schema evolution never violate FK name identity or reintroduce bare `id` primary keys, run:

```bash
npm run check:fk-naming
```

Script definition: [`scripts/db-audit/check-fk-naming.ts`](../scripts/db-audit/check-fk-naming.ts).
Exit code is `0` on 100% compliance and `1` on detected violations.
