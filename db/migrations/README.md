# COALRR Database Migrations — Authoritative Order & Conventions

These SQL migrations are the **single source of truth for schema and workflow
configuration**. They are executed **manually** (review → execute per the
AGENTS.md SQL delivery protocol) — never auto-run by tooling. Prisma
`schema.prisma` is kept in sync *after* execution via
`npx prisma db pull && npx prisma generate`.

## Naming convention

`M<NN>_<slug>.sql` — uppercase `M`, zero-padded two-digit number, unique
across the directory. The numeric prefix defines execution order. Do not
reuse a number; if two migrations collide, renumber the later one and update
its internal header and any doc references.

## Execution order (fresh database)

| # | File | Purpose | Status on current DB |
|---|------|---------|----------------------|
| 1 | `M16_paf.sql` | PAF census module schema | ✅ applied — `paf` schema + 4 tables, 32 asset types, `PAF_CENSUS` states/groups/rules verified live |
| 2 | `M32_fix_legacy_phase_codes.sql` | One-statement legacy `current_stage_cd` data fix | ✅ post-condition holds — 0 legacy `DOCKET_PREP`/`INITIATION` DRAFT rows remain |
| 3 | `M32_FINAL_m2_land_acquisition.sql` | M2 Land Acquisition: state machines `LAND_SCHEDULE_CBA/_DP/_RFCTLARR` (incl. `Published`/`Rejected` terminals), milestones, comp-rate config, permissions, verification block. **Sole seeder of workflow config** — the TS seeds (`workflow_states.seed.ts`, `workflow_transitions.seed.ts`) were removed. | ✅ applied (machines verified live) |
| 4 | `M33_initial_phase_flags.sql` | `master.acqu_mode.initial_phase_cd` column + backfill (1→`CBA_PREPARATION`, 2→`RFCTLARR_PREPARATION`, 3–6→`DP_PREPARATION`) | ✅ applied + backfill verified |
| 5 | `M34_workflow_code_consolidation.sql` | Canonical workflow-code namespace: defensive backfill/healing, legacy `_1/_2/_6` purge, verification assertions | ✅ applied (0 legacy rows) |
| 6 | `M35_land_compensation_payroll.sql` | M4 Land Compensation Payroll module (renumbered M34→M35): schema evolution, `payroll.*` views/functions, workflow states & milestones | ✅ applied (objects verified live) |
| 7 | `M36_checklist_submission_uuid_fix.sql` | Data repair: remap non-UUID `checklist_submission.requirement_id` (`chk_code` → `chk_id`), orphan report, conditional uuid-type drift fix. Pairs with `PrismaChecklistRepository` UUID guards. | ✅ objective verified on current DB — column is native `uuid` (no drift), 0 non-UUID rows of 27 |
| 8 | `M38_payroll_sql_function_fixes.sql` | M4 payroll function fixes: `calculate_award` CBA-standard solatium → (Land + Assets) per M32 config (golden: ₹10L + ₹2L → ₹3.6L solatium), `get_eligible_shares` joined on `schedule_id` via `LEFT JOIN LATERAL` (was `plot_no` — wrong key + fan-out). Fail-visible verification block. Pairs with TS MF-scoping fix. | ⏳ awaiting manual execution on current DB (verified NOT applied via golden probe) |

After any migration that adds columns used by the app, follow with
`npx prisma db pull && npx prisma generate`. If it feeds seed data, re-run
`npm run seed` (seed files are safe to repeat).

## Authoring rules (enforced by review)

1. **Idempotent.** Every statement must be safe to run twice:
   `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`,
   `CREATE OR REPLACE`, `ON CONFLICT DO NOTHING`, or `WHERE NOT EXISTS` guards.
2. **No fabricated columns.** Only reference columns that exist in
   `prisma/schema.prisma` or are created earlier in the same file. (Regression
   seen once: `process_instance.workflow_code` does not exist — verify against
   the schema, not memory.)
3. **Fail visibly.** End data-bearing migrations with a `DO $$` verification
   block that `RAISE WARNING`s on drift (counts, invariants) and `RAISE NOTICE`s
   success. A migration that "succeeds" silently with 0 rows seeded is a bug.
4. **Transaction-wrapped** unless a statement cannot be (e.g. concurrent index
   builds).
5. **Parameterize at the app layer too** — seeds use Prisma tagged-template
   `$executeRaw`...``, never string-concatenated `$executeRawUnsafe`.
6. **No secrets** in migration files; procedures reference env-provided config
   only.
7. Update the relevant `docs/<module>.md` and this README's status column in
   the same change.

## Numbering registry (authoritative)
RULE: before creating ANY migration, list db/migrations/ and use highest + 1.
Parallel agents coordinate through this table (M##a/M##b sub-numbers) - never reuse a number.

| # | File | Status | Module |
|---|---|---|---|
| M43 | M43_possession_workflow_transitions.sql | applied | M5 |
| M43b | M43_fix_audit_by_columns.sql | applied | Cross |
| M44 | M44_dead_table_cleanup.sql | applied | Cross |
| M45 | M45_possession_immutability_and_gate_remediation.sql | applied | M5 |
| M46 | M46_paf_phase1_remediation.sql | applied | M6 |
| M47 | M47_nominee_pool_schema_gap.sql | applied | M9 |
| M48 | M48_nominee_pool_constraint_fix.sql | applied | M9 |
| M49 | M49_pool_progress_trigger.sql | applied — pool progress trigger + threshold_met CHECK | M9 |
| M50 | M50_cross_schema_fks.sql | awaiting manual execution — fk_nominee_pool_owner (owner_id text→uuid first), fk_order_line_share_reg, array-column DEFAULT '{}' ×4 | Integrity/Cross |
| M51 | M51_unfiled_ddl_consolidation.sql | ❌ WITHDRAWN as-written (measured 2026-09-23: would drop live-referenced views; successor owed for 6 legacy tables + 3 orphan FKs) — first checked-in DDL for claims.share_register/form_i_claim_plot/notification_publication + public.user; drops 3 *_legacy residue tables + 7 dead/bridge views (master.project_quota_status preserved per premise correction) | Cross |
| M52 | M52_fk_name_identity_alignment.sql | ⚠️ SUPERSEDED at constraint level (measured 2026-09-23: names aligned, renames + pk_share_register live; file kept as record) — Bare id PK renames x12 (public), FK column renames (checklist_submission.chk_id, project.gis_plot_id), constraint normalization (nominee_pool_proj_cd_fkey), PK addition (claims.share_register) | Integrity/Cross |
| M53 | M53_annexure_abc_correction.sql | ✅ APPLIED 2026-09-23 (measured part-by-part, schema-sync audit §2: all parts live incl. khatian x4, generated cols, trigger drops, CHECK, backfill; do NOT re-run - L296 CREATE TRIGGER unguarded) | M2 |
| M54 | M54_fix_plot_schedule_audit_trigger.sql | 🔧 FIXES M53 trigger drift (found 2026-09-24: M53 §4 re-created acquisition.plot_schedule_audit_trigger() writing history_action/history_ts/history_user, columns that never existed — every plot_schedule INSERT failed; M53's own §4 ALTER only added previously_purchased_area/available_area/annexure_state) — re-points trigger at existing sys_action, keeps M53's annexure columns, fail-visible probe. Trigger-only, idempotent. **⚠️ 2026-09-24: first execution attempt rolled back (probe entry_by 'm54-verification' exceeded varchar(10) → 22001); probe FIXED in-file (entry_by 'm54probe' ≤10, idempotent residue cleanup, NULL guards) — RE-RUN the corrected file; trigger verified still broken until then** | M2 |
| M55 | M55_signature_rules_mode_phases.sql | ⏳ awaiting manual execution — canonicalizes document_template_signature.workflow_state to live process_step_group phase codes for ALL modes (CBA/DP/RFCTLARR), dedupes legacy-convention rows (UnitSubmitted/UNIT_VERIFICATION/UnitVerification/CROSS_COLLIERY/CrossCollieryVerification/FormXXIIClearance/AreaVetting), renumbers display_order (FORM_VII global 1–12, FORM_XVI/XXII per-phase), inserts missing mode rows; fail-visible verification (no orphan codes / dupes; FORM_XVI 3 roles × 3 modes). Found 2026-09-24: workspace route deduped per-permission first-wins across mode rows → DP proposal got FORM_XVI surveyor row stamped RFCTLARR_PREPARATION (user-reported stage mismatch); resolver + route now phase-aware (paired code change) | M2 |

LESSON LEARNED (4 collisions: M41, M43, M44, M45): parallel workstreams picked numbers
without a registry. The M41 collision also shipped an unqualified nominee_pool ALTER
(search_path-dependent) - retired by M47.

COLLISION ALERT (2026-09-16): two M44 files now exist - M44_dead_table_cleanup.sql (Cross)
and M44_disbursement_p0_remediation.sql (M8). Per the registry rule the newer file should
be renumbered M50 by its owner. Do not create M50/M51 without re-listing this directory.

RESOLUTION (2026-09-16, later same day): directory re-listed before M50/M51 creation as
required — M49 was taken by M49_pool_progress_trigger.sql (M9 workstream), M50/M51 were
free and are now registered above. The M44_disbursement_p0_remediation.sql renumber is
still owed by its owner and MUST take M52 or higher (M50 is now permanently assigned).
