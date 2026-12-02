# Workflow State Naming & Canonical Equality Rule (MANDATORY)

## Core Requirement: Strict `UPPER_SNAKE_CASE` Across Database, Seeds, and Application Code

All workflow state, stage, phase, and status identifiers across the entire COALRR platform MUST strictly use canonical `UPPER_SNAKE_CASE` (matching `WORKFLOW_STAGE` in `src/core/config/workflow-stages.ts`, `WORKFLOW_STATES` in `src/core/workflow/config/workflow-states.config.ts`, and domain flow constants such as `CLAIM_STATES`, `EMPLOYMENT_STATES`, and `DISBURSEMENT_STATES`).

> Note the boundary with [naming-conventions.md](./naming-conventions.md): property names / JSON keys / DB column names use `snake_case` (e.g. `current_state`, `workflow_state`, `stage_code`), whereas workflow state **values** stored in those columns/keys MUST be `UPPER_SNAKE_CASE` (e.g. `{"current_state": "AREA_VETTING"}`).

---

### 1. Database Schema, Constraints, Functions & Migrations
- Every workflow `state`, `status`, `overall_status`, `workflow_state`, `stage_code`, `from_state`, `to_state`, `from_phase`, and `to_phase` column MUST store and default to `UPPER_SNAKE_CASE` literals (e.g. `'DRAFTING'`, `'UNIT_SUBMITTED'`, `'AREA_VETTING'`, `'HQ_VETTING'`, `'AWARD_PUBLISHED'`, `'RNR_AWARD_APPROVED'`, `'REJECTED'`).
- PostgreSQL `DEFAULT` clauses, `CHECK` constraints, partial unique index `WHERE` predicates, views, triggers, and `PL/pgSQL` / `SQL` functions MUST ONLY compare against `UPPER_SNAKE_CASE` state codes.
- NEVER write PascalCase, camelCase, TitleCase, or lowercase state literals (such as `'Drafting'`, `'Draft'`, `'UnitSubmitted'`, `'AreaVetting'`, `'HqVetting'`, `'DirectorConsent'`, `'CmdSanction'`, `'AwardPublished'`, `'RnRAwardApproved'`, `'Published'`, `'Rejected'`, `'Approved'`, `'approved'`, `'published'`) in any SQL migration, constraint, trigger, view, or DB function.

### 2. Seeds (`prisma/seed/*`)
- All seed scripts (`compensation_payroll.seed.ts`, `rnr_asset_payroll.seed.ts`, `form_i_claim.seed.ts`, `land_schedule.seed.ts`, `document_template_signature.seed.ts`, `*_checklist.seed.ts`, `workflow_action_history.seed.ts`, etc.) MUST insert `UPPER_SNAKE_CASE` state codes, `workflow_state` values, and `show_if` AST state arrays (preferring imports from canonical state constants where practical).

### 3. Application Code (`src/`) & Zod Schemas
- Single Source of Truth constants (`WORKFLOW_STATES`, `WORKFLOW_STAGE`, `CLAIM_STATES`, `DISBURSEMENT_STATES`, `EMPLOYMENT_STATES`, `POSSESSION_STATES`, `RNR_ALLOTMENT_STATES`, `PAF_CENSUS_STATES`, `PROJECT_MASTER_STATES`) MUST map every key identically to its `UPPER_SNAKE_CASE` value (e.g. `DRAFTING: 'DRAFTING'`, `AWARD_PUBLISHED: 'AWARD_PUBLISHED'`).
- UI labels and localized descriptions belong strictly in i18n translations (`translations.seed.ts` / `StateBadge` / flow `label` metadata), NEVER in persisted state codes.

### 4. Forbidden Patterns (Post-M107 Cutover)
- **Zero Force-Matching / Casing-Translation Helpers**: Runtime casing-conversion bridges (`dbValueToWorkflowStage`, `workflowStageToDbValue`, `DB_VALUE_TO_STAGE`, `STAGE_TO_DB_VALUE`) and fallback alias dictionaries bridging `'Drafting' <-> 'DRAFTING'` or `'AwardPublished' <-> 'AWARD_PUBLISHED'` are **FORBIDDEN** once database migration `M107_canonical_uppercase_workflow_states.sql` is applied.
- **Direct Canonical Equality Only**: Compare persisted DB values directly against exported `UPPER_SNAKE_CASE` constants (or `Set.has()` on canonical constant sets). Never normalize with `.toLowerCase()`, regexes, `.includes()`, or ad-hoc `if (state === 'Drafting' || state === 'DRAFTING')` dual checks.
- **Keep Terminal / Outcome Semantics Distinct**: Never collapse distinct workflow concepts through alias maps (e.g. keep `'DRAFT'` vs `'DRAFTING'`, `'APPROVED'` vs `'AWARD_PUBLISHED'` vs `'RNR_AWARD_APPROVED'`, and `'PUBLISHED'` vs `'GAZETTE_S9_PUBLISHED'` explicitly distinct per machine).
