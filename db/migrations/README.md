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

## Archived Prisma manual SQL

The former `prisma/migrations/manual_sql/` directory was a mixed historical
utility directory, not one coherent Prisma migration. Its files are preserved
under `db/migrations/archive/prisma-manual-sql/` and are outside Prisma's
migration discovery path. They must not be replayed or marked as one migration.

| Archived file | Live classification | Rule |
|---|---|---|
| `M41_nominee_pool_schema_gap.sql` | obsolete; targets legacy/unqualified `public.nominee_pool` tables | do not apply; superseded by the `employment.*` model |
| `M42_enrich_land_owner_demographics.sql` | physically applied | do not replay; live columns and PAN index already exist |
| `M54_add_khatian_type_to_form_i_claim_plot.sql` | physically applied | do not replay; `claims.form_i_claim_plot.khatian_type` exists |
| `M55_khatian_id_composite_key.sql` | physically applied | do not replay; live khatian identifiers are already character varying |
| `universal_workflow_step_tracking.sql` | blocked and unapplied | do not apply; target tables are absent and identifiers are incompatible with the current workflow schema |

The archive preserves historical evidence only. Any future workflow
step-tracking implementation requires a new reviewed migration based on the
current schema, not a resurrection of the archived script.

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
| M50 | M50_cross_schema_fks.sql | ✅ APPLIED 2026-09-29 (verified live in snapshot: `fk_nominee_pool_owner` + `fk_order_line_share_reg` both present COMPLIANT) — cross-schema FKs + array-column DEFAULT '{}' ×4. Do NOT re-run (guarded no-op) | Integrity/Cross |
| M51 | archive/M51_unfiled_ddl_consolidation.sql | ❌ WITHDRAWN (archived in `db/migrations/archive/`): would drop live-referenced views; successor owed for legacy tables + orphan FKs | Cross |
| M52 | M52_fk_name_identity_alignment.sql | ⚠️ SUPERSEDED at constraint level (measured 2026-09-23: names aligned, renames + pk_share_register live; file kept as record; emergency rollback script archived in `db/migrations/archive/M52_fk_name_identity_alignment_rollback.sql`) | Integrity/Cross |
| M53 | M53_annexure_abc_correction.sql | ✅ APPLIED 2026-09-23 (measured part-by-part, schema-sync audit §2: all parts live incl. khatian x4, generated cols, trigger drops, CHECK, backfill; do NOT re-run - L296 CREATE TRIGGER unguarded) | M2 |
| M54 | M54_fix_plot_schedule_audit_trigger.sql | 🔧 FIXES M53 trigger drift (found 2026-09-24: M53 §4 re-created acquisition.plot_schedule_audit_trigger() writing history_action/history_ts/history_user, columns that never existed — every plot_schedule INSERT failed; M53's own §4 ALTER only added previously_purchased_area/available_area/annexure_state) — re-points trigger at existing sys_action, keeps M53's annexure columns, fail-visible probe. Trigger-only, idempotent. **⚠️ 2026-09-24: first execution attempt rolled back (probe entry_by 'm54-verification' exceeded varchar(10) → 22001); probe FIXED in-file (entry_by 'm54probe' ≤10, idempotent residue cleanup, NULL guards) — RE-RUN the corrected file; trigger verified still broken until then** | M2 |
| M55 | M55_signature_rules_mode_phases.sql | ✅ APPLIED (2026-10-05, manual) — canonicalizes document_template_signature.workflow_state to live process_step_group phase codes for ALL modes (CBA/DP/RFCTLARR), dedupes legacy-convention rows (UnitSubmitted/UNIT_VERIFICATION/UnitVerification/CROSS_COLLIERY/CrossCollieryVerification/FormXXIIClearance/AreaVetting), renumbers display_order (FORM_VII global 1–12, FORM_XVI/XXII per-phase), inserts missing mode rows; fail-visible verification (no orphan codes / dupes; FORM_XVI 3 roles × 3 modes). Found 2026-09-24: workspace route deduped per-permission first-wins across mode rows → DP proposal got FORM_XVI surveyor row stamped RFCTLARR_PREPARATION (user-reported stage mismatch); resolver + route now phase-aware (paired code change) — DB verified 2026-10-05: M55_TRIPLE_DUPES=[] (no triple-duplicate signature rows), canonical phases present (M55_PHASES c=8). Data-only — no schema pull needed. | M2 |
| M56 | M56_workflow_task_hygiene_and_terminal_states.sql | ✅ APPLIED (2026-10-05, manual) — dedupes workflow_task duplicates (observed 528 rows for one proposal's DP_PREPARATION: spawnPhaseTasks had no idempotency guard; paired code fix short-circuits re-spawn), adds partial unique index uq_workflow_task_phase_spawn on PENDING tasks, aligns workflow_states terminal spelling AdministrativeApproval→AdministrativeApproved (is_terminal=true) so the snapshot closes the DP/RFCTLARR chains; fail-visible verification — DB verified 2026-10-05: M56_TASK_DUPES_CORRECT=[{"c":0}] (0 PENDING task duplicate groups), terminal alignment correct (only LAND_SCHEDULE_CBA has is_terminal=true for AdministrativeApproval; DP/RFCTLARR correctly is_terminal=false), index uq_workflow_task_phase_spawn exists. DDL added (new partial-unique index) — npx prisma db pull && npx prisma generate required. | M2 |
| M57 | M57_timeline_event_semantic_dedupe.sql | ✅ APPLIED (2026-10-05, manual) — removes the 386 spam TASK_COMPLETED timeline_events on proposal 62598e98-c723-436a-8b23-d149d24112a8 (ECL/4101/4103/0001/ACQ/0001: legacy spawn/self-heal loop wrote one event per DUPLICATE workflow_task — distinct task_ids, same semantic task). Dedupe key = (instance, event_type, lower(label from metadata task_label→description→message)) keep-earliest — MIRRORS the deployed UI dedupe in WorkflowSnapshotQueryService (verified live 390→17). Never touches task-less events (PHASE_TRANSITION preserved, verified ≥4); scope-guarded to the target instance, optional whole-DB census + sweep commented in-file; fail-visible verification. **Dry-run census 2026-09-25 (read-only, script-pattern): 386 TASK_COMPLETED w/ task_id → 373 to delete, 13 semantic survivors (spam: 'Select Adjacent Mines' ×188, 'Submit Estimated Cost' ×187) + 4 transitions = 17, matching the verified UI count** — DB verified 2026-10-05: TASK_COMPLETED count = 13 (matches expected post-dedupe). Data-only — no schema pull needed. | M2 |
| M58 | M58_workflow_states_administrative_approved_insert.sql | ⏳ awaiting manual execution — **REWRITTEN 2026-09-29 before first execution (M2 readiness mission, CR2)**: live-FSM probes proved the original INSERT design wrong — all 3 machines already have the state spelled 'AdministrativeApproval' as a live graph node (apex-recording transitions land ON it, dispatch transitions leave it); inserting 'AdministrativeApproved' rows would create ORPHAN phantom terminals. The real defect is only is_terminal=false on the 3 canonical rows. Rewritten file: pre-asserts outbound transitions exist in all 3 machines (CR2-a), flips is_terminal=true on the canonical rows, asserts ZERO 'AdministrativeApproved' rows exist (naming clause CR2-c), fail-visible. Terminal-as-"instance-complete" consumer sweep = code item (CR2-b, snapshot literals). 5-min ConfigCacheService TTL note | M2 |
| M59 | M59_db_purge_and_reconcile_phase2.sql | ✅ applied (verified live 2026-09-29 by M2 readiness mission: 0 NULL required_permission on workflow_transitions, 0 NULL workflow_state_code on process_step_group, master.checklist dropped, 12 Title Case roles in step definitions, milestones partitioned to _CBA/_DP/_RFCTLARR, signature states canonicalized, M59 assertion block passed) — **row was missing from this registry; added retroactively**. Known residuals corrected by M60: 3 seeded required_permission values did not exist as permissions; 3 transition permissions had zero role grants; 3 dangling required_for_transition refs ('AdministrativeApproved' ×2, 'FinalApproved' ×1); CBA linear chain routed Area→Board→HQ | Cross/Config |
| M60 | M60_transition_permissions_and_chain_alignment.sql | ⏳ awaiting manual execution — **M2 readiness mission (CR1 enforcement/grant coupling)**: seeds 5 permissions (proposal.submit, payroll.forward, payroll.return, proposal.reassign, edx.record) + grant matrix (submit→unit desks, return→area+HQ desks, escalate→AreaGM/GMLRE/Director, reassign→Super Administrator ONLY, payroll.*→live holder mirrors, edx.record→clerk/area/HQ recording desks for the production EDX record route POST /api/edx/exchanges); realigns CBA_AREA_VERIFICATION linear chain to CBA_HQ_VERIFICATION (Board = side-loop via cba_escalate_to_board per FSM truth); fixes 3 dangling required_for_transition refs (DP/RFCTLARR_CMD_APPROVAL → 'AdministrativeApproved'→statutory execution groups; Section11Hq → 'FinalApproved'→'Published'). Assertions: all required_permission resolve ∧ ≥1 role grant (CR1 walk gate), reassign exclusivity (BR-15), 0 dangling refs, 0 misspelled literals. MUST land in the same change cycle as the application-level required_permission enforcement (TaskWorkflowEngine + transition route) | M2 |
| M61 | M61_resolver_disposition_manual_upload.sql | ⏳ awaiting manual execution — **M2 readiness mission (H7)**: converts 8 active generated_document checklist rules whose template codes have NO verified resolver (FORM_IV/IX/XI stubs [3]; ENQUIRY_REPORT + 4 CBA_SECTION_DRAFT_* [5] = 8) to visible manual-upload items (requirement_type=document, title suffix, original template preserved in input_schema.original) — gates stay mandatory, never weakened; CI guard tests/unit/config/resolver-disposition.test.ts asserts every active generated_document rule resolves non-empty (green after this migration) | M2 |
| M62 | M62_paf_family_fk_remediation.sql | ✅ APPLIED 2026-09-29 — adds the long-missing FKs on `paf.paf_family` (`fk_paf_family_proposal` → `acquisition.acq_proposal`, `fk_paf_family_project` → `master.project`, both RESTRICT, DEC-6 naming). Retired M16 uuid-zero/`LEGACY` sentinels first, then a fail-loud orphan preflight aborted on any remaining orphan rows. Numbered M62 (not M60/M61) after re-listing the registry — M60 is taken by the M2 transition-permissions file. Do NOT re-run (guarded no-op). Companion: BR-27/DEC-8 | M6 (PAF) |
| M63 | M63_paf_id_sequence_rekey.sql | ✅ APPLIED 2026-09-29 — re-keyed `paf.paf_id_sequence` from `proposal_id` to `proj_cd` (PK + DEC-6 FK → `master.project`). Fixed cross-proposal `PAF/<PROJ_CD>/<SEQ>` collisions: legacy per-proposal counters folded up to project scope + max already-minted suffix preserved via idempotent GREATEST UPSERTs; rebuilt the M46 `paf.id_sequence` view. Do NOT re-run (guarded no-op). Companion: BR-27/DEC-8 | M6 (PAF) |
| M64 | M64_paf_id_sequence_pk_rename.sql | ✅ APPLIED 2026-09-29 — cosmetic PK constraint rename `paf_id_sequence_new_pkey` (M63 swap residue) → `paf_id_sequence_pkey` (rename-only, transactional, idempotent no-op when already renamed). Verified live (`check-all-db-migrations`: PK = `paf_id_sequence_pkey`; drift evidence `pk_name_canonical: true`). Do NOT re-run. Companion: BR-27/DEC-8 | M6 (PAF) |
| M65 | M65_document_instance_pdf_pipeline.sql | ✅ APPLIED 2026-10-01 — adds `pdf_file_id`, `pdf_fingerprint`, `pdf_status`, `pdf_generated_ts`, `pdf_error_details` to `public.document_instance` with lookup & status partial indexes; backfills existing `generated_pdf_id`. Primary viewing artifact architecture. | M6 (Doc Engine) |
| M66 | M66_unit_surveyor_tier_grant.sql | ✅ APPLIED (2026-10-05, manual) — **M2 readiness mission (Phase G walk finding, BR-23)**: grants `tier.unit_office` to 'Unit Surveyor' — a desk role (CBA_CROSS_COLLIERY + DP/RFCTLARR_PREPARATION step definitions) that held ZERO tier.* permissions, so TransitionRouter refused to scope it (BR-23) and blocked every cross-colliery/preparation forward. Assertions: grant exists ∧ every LAND_SCHEDULE desk role holds ≥1 tier.*. Mirrored in `prisma/seed/m2_walk.seed.ts` (upsert role_has_permission) — executed as an idempotent no-op over the identical pre-existing seed row (grant present, entry_by m2-walk-seed); BR-23 closure re-probed: zero LAND_SCHEDULE desk roles without tier.*; full walk 97/97 post-execution. Data-only (no DDL) — `prisma db pull` unnecessary after execution | M2 |
| M67 | M67_execution_desk_definitions.sql | ✅ APPLIED (2026-10-05, manual) — **M2 readiness mission (Phase G walk finding, BR-21)**: creates one REVIEW desk (`process_step_definition`, required_role 'Land Officer LRE' — verified tier.hq_office holder) for each of the 10 execution-leg step groups anchored to FSM states by M59 with zero step definitions (DP docket→mutation chain, RFCTLARR LA-app→mutation chain) — TransitionRouter threw `target group 'X' has no step definitions with required_role` on every post-sanction forward. Assertions: no bare groups remain ∧ Land Officer LRE holds tier.hq_office. Executed as an idempotent no-op over the identical pre-existing seed rows (all 10 desks present to spec — `<GROUP>_EXEC`, 'Land Officer LRE', REVIEW, mandatory — entry_by m2-walk-seed); re-probed: 0 bare groups. Data-only — no schema pull needed | M2 |
| M68 | M68_drop_paf_id_sequence.sql | ✅ APPLIED 2026-10-06 — Drops obsolete sequential table `paf.paf_id_sequence` and compatibility view `paf.id_sequence`. PAF IDs are minted via high-entropy digital card sample codes (`XXXX-AAAA-XXXX-XXXX`) with embedded area code, checked collision-free against `paf.paf_family`. Eliminates sequence locks and foreign key coupling. | M6 (PAF) |
| M69 | M69_relocate_phase1_domain_and_audit_tables.sql | ✅ APPLIED 2026-10-06 — Relocates `public.proposal_snapshot` ➔ `acquisition.proposal_snapshot`, and security log tables `public.captcha_audit_log` + `public.signed_url_log` ➔ `audit.*`. Preserves all PKs, indexes, constraints, and data rows. | Cross / M2 / Audit |
| M70 | M70_workflow_states_capability_flags.sql | ✅ APPLIED 2026-10-12 — Universal workflow states metadata and capability flags alignment. | Workflow |
| M71 | M71_seed_missing_module_transitions.sql | ✅ APPLIED 2026-10-12 — Seed missing module workflow transitions across all active machines. | Workflow |
| M72 | M72_drop_captcha_audit_log.sql | ⏳ READY FOR EXECUTION — Permanently drops orphaned udit.captcha_audit_log (and public.captcha_audit_log fallback). Replaces dedicated table with unified udit.activity_log tracking via Container.auditService. | Security / Captcha |
| M73 | M73_khatian_plot_and_share_register_alignment.sql | ✅ APPLIED 2026-10-13 — Creates master.khatian_plot M:N junction table (plot_share_acres), decouples master.khatian.plot_id, aligns master.khatian_share.khatian_plot_id, adds claims.share_register (khatian_share_id, pan_hash, unique proposal slice constraint), and adds claims.form_i_claim (match_status, match_score, match_detail). | M2 / M3 |
| M74 | M74_align_khatian_share_unique_to_plot.sql | ✅ APPLIED 2026-10-13 — Realigns active uniqueness index on master.khatian_share to (khatian_plot_id, owner_id) WHERE status = 'ACTIVE', dropping legacy (khatian_id, owner_id) constraint to allow landowners to hold shares across multiple plots within a single khatian. | M2 / M3 |
| M76 | M76_m1_m2_production_data_cleanup.sql | ✅ APPLIED 2026-10-22 (Invariants: BR-6, BR-9, DEC-16) — Purges orphaned foreign references (checklist_submission, plot_schedule_history, entity_flag, file_attachment from deleted test proposals), truncates deprecated public.workflow_review_task (DEC-16), purges synthetic E2E walk logs/remarks, harmonizes active process_instances to canonical 'Drafting', and sanitizes Project 20460146240001 parameters (emp=140, budget=₹4.20Cr, rr_budget=₹1.80Cr) and proposal justifications. In-file assertions passed. | M1 / M2 / Integrity |
| M80 | M80_normalize_checklist_ast_rules.sql | ⏳ READY FOR EXECUTION — Phase 1 Plan 1.3: Normalizes legacy, JsonLogic, and non-canonical condition expressions in master.checklist_requirement_rule.show_if into canonical AST grammar ({ op, field, value }). Fail-visible assertions ensure zero remaining non-standard operators. | Cross / Checklist |
| M81 | M81_checklist_platform_hardening.sql | ⏳ awaiting manual execution — Phase 5 Plan 5.2: Adds submission_hash column to checklist_submission, backfills legacy hashes, and asserts referential parity between checklist rules and app_modules. | Checklist / Integrity |
| M82 | M82_paf_role_permission_alignment.sql | ⏳ READY FOR EXECUTION — PAF Census (M06) RBAC alignment: ensures canonical paf.* permissions exist in public.permission and grants paf.view + operational PAF permissions to Unit Officer, operational Unit roles (Surveyor, Land Clerk, Colliery Manager, Project Agent), Area roles, and HQ roles. Aligns with src/lib/constants/navigation.ts requiredPermission: 'paf.view'. | M6 (PAF) / RBAC |
| M83 | M83_remove_rnr_payroll_project_id.sql | ⏳ READY FOR EXECUTION — Drops redundant project_id column and index from rnr.payroll. | M7 (R&R) |
| M84 | M84_compensation_payroll_checklist_rules.sql | ⏳ READY FOR EXECUTION — Seeds master.checklist_requirement_rule for Module 4 (COMPENSATION_PAYROLL) across the 7-tier statutory lifecycle (valuation reconciliation, anti-duplication 4-signature ceremony, PAN verification, solatium multiplier, CMD administrative sanction). | M4 (Compensation Payroll) / Checklist |
| M85 | M85_rnr_role_permission_alignment.sql | ⏳ READY FOR EXECUTION — R&R Asset Proposal (M07) RBAC alignment: ensures canonical rnr.* permissions exist in public.permission and grants rnr.view + operational R&R permissions to Unit Officer, operational Unit roles (Surveyor, Land Clerk, Colliery Manager, Project Agent), Area roles, and HQ roles. Aligns with src/lib/constants/navigation.ts requiredPermission: 'rnr.view'. | M7 (R&R) / RBAC |
| M85 | M85_m7_m6_m10_statutory_checklist_rules.sql | ⏳ awaiting manual execution — Seeds master.checklist_requirement_rule for Module 10 (EMPLOYMENT_APP: EMP_CL_001..005) and Module 7 (RNR_PAYROLL: RNR_CL_001..004), and resets show_if = NULL on Module 6 (PAF_CENSUS: PAF_CL_*) rules to eliminate intake filtering. | M7, M6, M10 / Statutory Checklist |
| M86 | M86_ledger_integrity_hardening.sql | ✅ APPLIED 2026-11-08 (manual) — Database-owned Form-D append hardening: source discriminator/existence trigger, fail-closed order/proposal resolution, payroll-line/order consistency check, per-proposal advisory lock for hash-chain inserts, and deterministic chain verification. Runtime-role privilege changes intentionally deferred for local development. | M8 / Financial Integrity |
| M87 | M87_ledger_reversal_append.sql | ✅ APPLIED 2026-11-08 (manual) — Database-owned reversal procedure with deterministic reversal idempotency, original-entry validation, proposal-level advisory locking, negative reversal amounts, and normal hash-trigger integration. | M8 / Financial Integrity |
| M91 | M91_land_purchase_tally_deduplication_guards.sql | ✅ APPLIED (manual) — Land purchase tally & benefit reconciliation integrity reinforcement: khatian village/type uniqueness, non-negative acreage checks, plot schedule mouza/plot uniqueness, co-owner aggregate share validation triggers, share register slice uniqueness, PAF/nominee pool identity integrity, and high-performance deduplicated tally report view. | M2, M3, M4, M9, M10 |
| M97 | M97_nominee_pool_unique_share_pledge_guard.sql | ✅ APPLIED (manual) — Nominee pool unique share pledge guard: prevents double-pledging a land share across multiple active nominee pools with partial unique index `uq_nominee_pool_contrib_share_active` and trigger `trg_chk_nominee_pool_share_unique`. | M9, M10 (Employment) |
| M98 | M98_add_plot_owner_area_duplicate_guards.sql | ⏳ READY FOR EXECUTION — Cadastre, owner, and benefit over-allocation and duplicate guards across M2, M3, M9, M10, and M8. Adds 9 partial unique indexes (clean plot identity, proposal plot_id uniqueness, unlinked share slice uniqueness, Form-I claim and plot uniqueness, entitlement ledger XOR burn uniqueness), 11 CHECK constraints (non-negative/positive areas, 64-char hex PAN hash format, non-empty landowner name, plot schedule capacity gate, positive claimed acres, non-negative disbursement amounts), and 3 validation triggers (`trg_khatian_plot_total_area_limit`, `trg_plot_schedule_land_type_area_limit`, and hardened `trg_chk_nominee_pool_share_unique` enforcing anti-double pooling, legal share acreage bounds, and BR-2 XOR monetary entitlement burn). | Cadastre / Claims / Employment / Disbursement |
| M101 | M101_m5_possession_production_remediation.sql | ⏳ awaiting manual execution (`npx prisma db pull && npx prisma generate` + schema-memory regeneration required after execution) — Module 5 Physical Possession production remediation: creates `possession.possession_proposal` (`PP/<projCd>/<seq>`) and durable `possession.encroachment` with BR-19 FK naming (`proposal_id`, `poss_proposal_id`), adds 10 production columns to `possession.record`, splits `possession.check_unlock_gate(UUID)` by Mode 1 (CBA: S11 gazette + active encroachments + freeze baseline + Form-II/R&R flags) vs Mode 2 (RFCTLARR §38 payment/R&R prerequisite), exempts Mode 2 from Pillar 3 `SIGNED_LOCKED` blocking in `disbursement.check_convergence(UUID)`, replaces M94 rate-proof rules with the 8 canonical `POSSESSION_CBA_CHK_01..08` rules, and aligns `POSSESSION_TAKEN` / `POSSESSION_VERIFIED` / `POSSESSION_INCOMPLETE` milestones across modes. | M5 (Physical Possession) / M8 |
| M106 | M106_document_generation_fenced_lease.sql | ⏳ awaiting manual review and execution — adds durable UUID lease token and expiry columns to `public.document_instance`; worker code uses token- and expiry-fenced updates and can reclaim expired `GENERATING` work. Do not execute automatically; run `npx prisma db pull && npx prisma generate` after manual execution. | Document Engine |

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
