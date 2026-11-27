---
phase: 14
plan: "01"
type: execute
wave: 1
depends_on: []
files_modified:
  - db/migrations/M101_m5_possession_production_remediation.sql
  - db/migrations/README.md
  - prisma/seed/statutory_compliance_checklist.seed.ts
  - prisma/seed/milestone_definition.seed.ts
  - src/core/config/milestone.config.ts
  - prisma/schema.prisma
  - .agent-memory/schema-map.md
autonomous: false
gap_closure: false
user_setup:
  - "Review and manually execute db/migrations/M101_m5_possession_production_remediation.sql against PostgreSQL (DEC-1), then run npx prisma db pull && npx prisma generate and schema-memory regeneration."

must_haves:
  truths:
    - "possession.possession_proposal table exists with PP/<projCd>/<seq> reference format and BR-19 FK naming identity (proposal_id -> acquisition.acq_proposal(proposal_id)), and possession.record has columns poss_proposal_id, handover_type, pillars, closure_error_meters, deed_reference, collector_memo_no, seller_acknowledged, seller_signed_name, seller_signed_date, seller_proof_file_id."
    - "possession.check_unlock_gate(UUID) pushes S11_GAZETTE_NOT_PUBLISHED, ACTIVE_ENCROACHMENT_PRESENT, and FREEZE_BASELINE_MISSING blockers for CBA (acq_mode_id = 1), exposes form_ii_verified/active_encroachment_count/freeze_baseline_captured/rr_payment_cleared, and pushes SECTION_38_DEPOSIT_PENDING for RFCTLARR (acq_mode_id = 2) when compensation ('EXECUTED','RECONCILED','PAID','SETTLED') or R&R entitlements remain unsettled."
    - "disbursement.check_convergence(UUID) exempts RFCTLARR Mode 2 (v_acq_mode = 2) from Pillar 3 possession.record SIGNED_LOCKED blocking so statutory §38 payment precedes physical possession."
    - "master.checklist_requirement_rule contains the canonical 8 CBA Possession Verification Checklist items (POSSESSION_CBA_CHK_01..08) under MODULE_CODES.POSSESSION (deactivating the 4 misplaced M94 rate-proof items), and public.milestone_definition defines POSSESSION_TAKEN cleanly across modes."
  artifacts:
    - "db/migrations/M101_m5_possession_production_remediation.sql"
    - "db/migrations/README.md"
    - "prisma/seed/statutory_compliance_checklist.seed.ts"
    - "prisma/seed/milestone_definition.seed.ts"
    - "src/core/config/milestone.config.ts"
---

# Plan 14.01: M101 SQL Migration, Canonical Checklist Rules & Milestone Definition Parity

<objective>
Create the idempotent PostgreSQL migration `M101_m5_possession_production_remediation.sql` (following `DEC-1` manual SQL delivery), align the CBA 8-item runtime checklist rules (`statutory_compliance_checklist.seed.ts`) and milestone definitions (`milestone_definition.seed.ts`, `milestone.config.ts`), and pause for manual SQL review, `npx prisma db pull && npx prisma generate`, and `.agent-memory/schema-map.md` synchronization before Wave 2 TypeScript compilation.
</objective>

<context>
Load these files for context:
- .agent-memory/schema-map.md (possession, acquisition, disbursement, master, public schemas)
- .agent-memory/business-rules.md (BR-4, BR-19, BR-33, BR-43, BR-45, BR-47, BR-55)
- .agent-memory/decisions.md (DEC-1, DEC-6, DEC-35, DEC-39, DEC-40)
- db/migrations/M35_physical_possession.sql
- db/migrations/M78_fix_possession_unlock_gate_schema_refs.sql
- db/migrations/M44_disbursement_p0_remediation.sql
- db/migrations/M94_seed_statutory_manual_checklist_rules.sql
- db/migrations/README.md
- docs/gap/M5_Physical_Possession_Production_Review_SOP.md (Sections 5, 7, 8, Appendix C)
- prisma/seed/statutory_compliance_checklist.seed.ts
- prisma/seed/milestone_definition.seed.ts
- src/core/config/milestone.config.ts
</context>

<tasks>

<task type="auto">
  <name>Author M101 DDL, BR-19 FK compliance & PL/pgSQL gate/convergence SQL fixes</name>
  <files>
    db/migrations/M101_m5_possession_production_remediation.sql
    db/migrations/README.md
  </files>
  <action>
    Write idempotent SQL migration `db/migrations/M101_m5_possession_production_remediation.sql` wrapped cleanly in `DO $$` / `CREATE OR REPLACE` blocks with fail-visible verification checks:
    1. Create `possession.possession_proposal`:
       - `poss_proposal_id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
       - `proposal_id UUID NOT NULL REFERENCES acquisition.acq_proposal(proposal_id) ON DELETE RESTRICT` (exact PK column name `proposal_id` per BR-19/DEC-6)
       - `poss_proposal_ref VARCHAR(64) NOT NULL UNIQUE` (enforces `^PP\/[A-Za-z0-9_-]+\/[0-9]{4,}$` check constraint for `PP/<projCd>/<seq>`)
       - `schedule_ids BIGINT[] NOT NULL DEFAULT '{}'`
       - `total_area NUMERIC(12,4) NOT NULL DEFAULT 0`
       - `status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'`
       - `remarks TEXT`, `entry_by VARCHAR(64) NOT NULL`, `entry_ts BIGINT NOT NULL`, `updt_by VARCHAR(64)`, `updt_ts BIGINT`
       - Add index on `proposal_id`.
    2. `ALTER TABLE possession.record` idempotently (`ADD COLUMN IF NOT EXISTS`):
       - `poss_proposal_id UUID REFERENCES possession.possession_proposal(poss_proposal_id) ON DELETE RESTRICT` (exact PK name `poss_proposal_id` per BR-19/DEC-6)
       - `handover_type VARCHAR(20) NOT NULL DEFAULT 'PHYSICAL'` with idempotent CHECK constraint `handover_type IN ('PHYSICAL', 'SYMBOLIC')`
       - `pillars JSONB DEFAULT '[]'::jsonb`
       - `closure_error_meters DOUBLE PRECISION`
       - `deed_reference VARCHAR(120)`
       - `collector_memo_no VARCHAR(120)`
       - `seller_acknowledged BOOLEAN NOT NULL DEFAULT FALSE`
       - `seller_signed_name VARCHAR(200)`
       - `seller_signed_date DATE`
       - `seller_proof_file_id TEXT`
    2b. Create durable `possession.encroachment` table (`CREATE TABLE IF NOT EXISTS possession.encroachment`) replacing the in-memory `Map` stub:
       - `encroachment_id TEXT PRIMARY KEY`
       - `proposal_id UUID NOT NULL REFERENCES acquisition.acq_proposal(proposal_id) ON DELETE RESTRICT` (BR-19 PK identity)
       - `plot_id TEXT NOT NULL`, `schedule_id BIGINT`, `encroacher_name TEXT NOT NULL`, `encroached_area_acres NUMERIC(12,4) NOT NULL`, `encroachment_type VARCHAR(50) NOT NULL`, `eviction_status VARCHAR(30) NOT NULL DEFAULT 'DETECTED' CHECK (eviction_status IN ('DETECTED','PP_ACT_NOTICE_1_SERVED','EVICTION_ORDERED','POLICE_REQUISITIONED','DEMOLISHED_VACATED','CLOSED'))`, `latitude DOUBLE PRECISION`, `longitude DOUBLE PRECISION`, `photo_file_ids TEXT[] NOT NULL DEFAULT '{}'`, `detection_date TEXT NOT NULL`, `description TEXT`, `notice_reference_no TEXT`, `notice_stage TEXT`, `hearing_date TEXT`, `notice_remarks TEXT`, `notice_issued_ts BIGINT`, `resolution_type TEXT`, `vacated_date TEXT`, `certificate_file_id TEXT`, `resolution_remarks TEXT`, `resolved_ts BIGINT`, `entry_by VARCHAR(64)`, `entry_ts BIGINT NOT NULL`, `updt_ts BIGINT`.
    3. Update `possession.check_unlock_gate(p_proposal_id UUID)` via explicit `DROP FUNCTION IF EXISTS possession.check_unlock_gate(UUID);` followed by `CREATE FUNCTION possession.check_unlock_gate(p_proposal_id UUID)` (required because `RETURNS TABLE` adds new output columns `active_encroachment_count INT`, `freeze_baseline_captured BOOLEAN`, `form_ii_verified BOOLEAN`, `rr_payment_cleared BOOLEAN`; schema-qualified per DEC-39 & M78):
       - Split Mode 1 (CBA) vs Mode 2 (RFCTLARR) cleanly (`IF v_mode_id = 1 THEN ... ELSIF v_mode_id = 2 THEN ...`):
         - Mode 1 (CBA): check `v_award` (`payroll.compensation_payroll.state = 'AwardPublished'`), `v_window`, `v_grv_count = 0`, `v_s11` (`gazette_s11_dt IS NOT NULL` -> if FALSE push `'S11_GAZETTE_NOT_PUBLISHED'` to `v_blockers`), `active_encroachment_count` (`possession.encroachment` where `proposal_id = p_proposal_id AND eviction_status NOT IN ('DEMOLISHED_VACATED','CLOSED')` -> if > 0 push `'ACTIVE_ENCROACHMENT_PRESENT'`), and `freeze_baseline_captured` (`EXISTS (SELECT 1 FROM master.satellite_freeze WHERE proposal_id = p_proposal_id)` -> if FALSE push `'FREEZE_BASELINE_MISSING'`); compute `form_ii_verified` (`EXISTS (SELECT 1 FROM public.document_instance di WHERE di.application_id = p_proposal_id::text AND di.template_code = 'FORM_II' AND di.status IN ('APPROVED','SIGNED','SIGNED_AND_LOCKED'))`). Set `v_can_dispatch := (v_award AND v_window AND v_grv_count = 0 AND v_s11 AND v_active_encr = 0 AND v_freeze_captured)`.
         - Mode 2 (RFCTLARR §38): check `v_award`, `v_window`, `v_grv_count = 0`, `v_active_encr = 0`, AND `v_payment` (`EXISTS` `disbursement.order` with `status IN ('EXECUTED', 'RECONCILED', 'PAID', 'SETTLED')` OR `disbursement.form_d_ledger` entry for `p_proposal_id`) AND `rr_payment_cleared` (when `rnr.payroll` rows exist for `p_proposal_id`, verify settled/approved status). Push `'SECTION_38_DEPOSIT_PENDING'` if payment not settled before possession!
         - Mode 6 (DP): check `v_deed` (`deed_reg_no IS NOT NULL`), `v_grv_count = 0`, `v_active_encr = 0`.
         - Modes 3/4/5: retain conveyance deed check + `v_active_encr = 0`.
    4. Update `disbursement.check_convergence(p_order_id UUID)` via `CREATE OR REPLACE FUNCTION` (preserving M44 full structure):
       - For `v_acq_mode = 2` (RFCTLARR 2013 §38), bypass Pillar 3 physical possession (`possession.record.status = 'SIGNED_LOCKED'`) blocking so compensation & R&R disbursements execute BEFORE taking physical possession (still enforcing Pillar 1 Award, Pillar 2 Claim, and zero active encroachments).
    5. Register `M101` entry cleanly at the bottom of `db/migrations/README.md` with manual execution & `prisma db pull && prisma generate` requirement note.

    AVOID: Modifying `prisma/schema.prisma` directly or inventing non-PK FK names violating BR-19.
    USE: `DROP FUNCTION IF EXISTS possession.check_unlock_gate(UUID); CREATE OR REPLACE FUNCTION ...` only when signature columns change cleanly, and explicit schema qualification (`acquisition.`, `claims.`, `disbursement.`, `possession.`, `master.`, `rnr.`, `public.`).
  </action>
  <verify>
    Inspect `db/migrations/M101_m5_possession_production_remediation.sql` for idempotency (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`), BR-19 FK naming (`proposal_id`, `poss_proposal_id`), Mode 1 vs Mode 2 separation, and `README.md` entry.
  </verify>
  <done>
    `M101_m5_possession_production_remediation.sql` compiles syntactically as valid idempotent PostgreSQL DDL+PL/pgSQL covering `possession_proposal`, `possession.record` columns, 7-point `check_unlock_gate`, and Mode 2 `check_convergence`, and is logged in `db/migrations/README.md`.
  </done>
</task>

<task type="auto">
  <name>Align CBA 8-item runtime checklist rules & milestone definitions across M101 and seed configs</name>
  <files>
    db/migrations/M101_m5_possession_production_remediation.sql
    prisma/seed/statutory_compliance_checklist.seed.ts
    prisma/seed/milestone_definition.seed.ts
    src/core/config/milestone.config.ts
  </files>
  <action>
    1. Append Section 4 (Checklist & Milestone Seeds) to `db/migrations/M101_m5_possession_production_remediation.sql`:
       - Deactivate the 4 misplaced M94 rate-proof rules under `module_code = 'POSSESSION'` (`POSSESSION_MOUZA_UTILIZATION_PLAN`, `POSSESSION_TENANCY_RATE_PROOF`, `POSSESSION_GOVT_RATE_PROOF`, `POSSESSION_FOREST_RATE_PROOF` -> `SET is_active = FALSE WHERE module_code = 'POSSESSION'`).
       - Upsert (`ON CONFLICT (chk_code) DO UPDATE`) the canonical 8 CBA Possession Verification Checklist items from SOP Appendix C with `module_code = 'POSSESSION'`, `show_if = '{"op":"eq","field":"acq_mode_id","value":1}'::jsonb`, `stage_code = 'OPERATIONAL'`, `is_mandatory = true`, bilingual `title` + `local_vernacular`, and machine-verified flag metadata in `input_schema`:
         1. `POSSESSION_CBA_CHK_01` (`BOOLEAN_DECLARATION` / attestation): Ownership & Notification Schedule Verified
         2. `POSSESSION_CBA_CHK_02` (`BOOLEAN_DECLARATION` w/ `"machine_verified": true, "fact_key": "s11_notified"`): Section 11 Gazette Publication Verified
         3. `POSSESSION_CBA_CHK_03` (`BOOLEAN_DECLARATION` + `"form_fields": [{"name":"plot_count","type":"number"},{"name":"verified_acres","type":"number"}]`): Plot-wise Boundary & Area Reconciliation Verified
         4. `POSSESSION_CBA_CHK_04` (`DOCUMENT_UPLOAD` / `"machine_verified_optional_fact": "is_form_ii_verified"`): Form-II Land Use Certificate Generated & Signed
         5. `POSSESSION_CBA_CHK_05` (`BOOLEAN_DECLARATION` w/ `"machine_verified": true, "fact_key": "no_active_encroachments"`): No Standing Encroachment / Eviction Clearance Verified
         6. `POSSESSION_CBA_CHK_06` (`BOOLEAN_DECLARATION` w/ `"machine_verified": true, "fact_key": "is_form_iii_cleared"`): Award Published & Form-III 21-Day Grievance Window Cleared
         7. `POSSESSION_CBA_CHK_07` (`DOCUMENT_UPLOAD` / attestation w/ treasury/payroll ref): PAF Compensation / R&R Disbursement Readiness Verified
         8. `POSSESSION_CBA_CHK_08` (`BOOLEAN_DECLARATION`): Site Handover Team, Survey Instruments & Notices Mobilized
       - Upsert `milestone_definition` for `POSSESSION_TAKEN` on `(module_code = 'LAND_SCHEDULE', entity_type = 'acq_land_schedule')` and ensure `(module_code = 'POSSESSION', entity_type = 'possession_record')` has `POSSESSION_VERIFIED` and `POSSESSION_INCOMPLETE`, removing any unconditional `AWARD_PUBLICATION` `milestone_dependency` edge that would block Direct Purchase (Mode 6) milestone recording.
       - Include a final idempotent DO $$ verification block asserting 8 active `POSSESSION_CBA_CHK_*` rows, `possession.possession_proposal` exists, and `possession.check_unlock_gate` / `disbursement.check_convergence` exist.
    2. Update `prisma/seed/statutory_compliance_checklist.seed.ts`: replace lines 1145-1255 (`POSSESSION_*` M94 items) with the exact same 8 `POSSESSION_CBA_CHK_01..08` definitions using `MODULE_CODES.POSSESSION` so DB seed parity is 100%.
    3. Update `src/core/config/milestone.config.ts` and `prisma/seed/milestone_definition.seed.ts`: include `MODULE_CODES.POSSESSION` in `appModules` + register `POSSESSION_TAKEN` (`LAND_SCHEDULE` / `ACQ_LAND_SCHEDULE`, empty `requires` so CBA/RFCTLARR/DP unlock gates govern readiness instead of failing DP) and `POSSESSION_VERIFIED` / `POSSESSION_INCOMPLETE` (`POSSESSION` / `POSSESSION_RECORD`).

    AVOID: Leaving old M94 rate-proof items active under `MODULE_CODES.POSSESSION` (would force CBA users to complete M2 rate proofs during M5 possession).
    USE: Exported `MODULE_CODES` and `CHECKABLE_ENTITY_TYPES` constants from `@/core/config/module-codes.config`.
  </action>
  <verify>
    Run `npx vitest run tests/unit/config` or check TypeScript compilation on edited seed/config files (`npx tsc --noEmit`). Confirm 8 `POSSESSION_CBA_CHK_*` definitions exist in both SQL and TypeScript seed.
  </verify>
  <done>
    SQL migration M101, `statutory_compliance_checklist.seed.ts`, `milestone_definition.seed.ts`, and `milestone.config.ts` match 1:1 with zero `MODULE_CODES` raw literals and zero orphan `POSSESSION_TAKEN` milestone errors.
  </done>
</task>

<task type="checkpoint:human-verify">
  <name>Execute M101 manually & regenerate Prisma client + schema memory</name>
  <files>
    prisma/schema.prisma
    .agent-memory/schema-map.md
  </files>
  <action>
    Per DEC-1 in AGENTS.md ("do NOT auto-run prisma migrate dev"):
    Pause and ask the user to:
    1. Review and execute `db/migrations/M101_m5_possession_production_remediation.sql` manually against PostgreSQL (`psql` / pgAdmin).
    2. After execution confirms `M101 verification passed`, run:
       `npx prisma db pull && npx prisma generate`
       `npx tsx scripts/audit/generate-schema-memory.ts`
       `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts`
  </action>
  <verify>
    npx vitest run tests/unit/memory/schema-memory-fresh.test.ts
  </verify>
  <done>
    `prisma/schema.prisma` contains `model possession_proposal` and all 10 new `possession.record` columns, and `schema-memory-fresh.test.ts` exits with 0 errors and zero PHANTOM/FK_NAME mismatches.
  </done>
</task>

</tasks>

<verification>
- SQL migration M101 passes idempotent manual execution with 0 constraint/FK errors.
- `npx vitest run tests/unit/memory/schema-memory-fresh.test.ts` passes cleanly.
- `npx tsc --noEmit` compiles cleanly after `prisma generate`.
</verification>

<success_criteria>
- `db/migrations/M101_m5_possession_production_remediation.sql` created and registered in `db/migrations/README.md`.
- Prisma schema & `.agent-memory/schema-map.md` synchronized with live PostgreSQL catalog (`PRISMA_ONLY = 0`, zero BR-19 FK violations).
- Seed files (`statutory_compliance_checklist.seed.ts`, `milestone_definition.seed.ts`, `milestone.config.ts`) updated in lockstep.
</success_criteria>

<output>
After completion, create `.gsd/phases/14/01-SUMMARY.md` documenting executed SQL verification, Prisma pull confirmation, and schema checksum update.
</output>
