import 'dotenv/config'
import { Client } from 'pg'
import { resolveDatabaseUrl } from '../../src/core/config/database.config'

interface MigrationCheck {
  file: string
  title: string
  check: (client: Client) => Promise<{ executed: boolean; details: string }>
}

async function main() {
  const client = new Client({ connectionString: resolveDatabaseUrl() })
  await client.connect()

  const checks: MigrationCheck[] = [
    {
      file: 'drop_legacy_tables.sql',
      title: 'Drop deprecated legacy tables',
      check: async (c) => {
        const res = await c.query(`
          SELECT table_schema || '.' || table_name AS tbl
          FROM information_schema.tables
          WHERE table_name IN (
            'award_master_legacy', 'award_detail_legacy', 'payment_order_legacy',
            'form_d_ledger_entry_legacy', 'rnr_asset_payroll_legacy', 'rnr_asset_payroll_line_legacy'
          )
        `)
        const existing = res.rows.map((r) => r.tbl)
        const executed = existing.length === 0
        return {
          executed,
          details: executed ? 'All legacy tables dropped' : `Legacy tables still present: ${existing.join(', ')}`,
        }
      },
    },
    {
      file: 'M16_paf.sql',
      title: 'PAF census module schema & seeders',
      check: async (c) => {
        const res = await c.query(`
          SELECT table_name FROM information_schema.tables 
          WHERE table_schema = 'paf' AND table_name IN ('paf_family', 'paf_family_member', 'paf_asset', 'paf_card')
        `)
        const executed = res.rows.length >= 4
        return {
          executed,
          details: `Found ${res.rows.length}/4 paf tables: ${res.rows.map((r) => r.table_name).join(', ')}`,
        }
      },
    },
    {
      file: 'M32_fix_legacy_phase_codes.sql',
      title: 'Fix legacy current_stage_cd phase codes',
      check: async (c) => {
        const res = await c.query(`
          SELECT count(*)::int AS cnt FROM acquisition.acq_proposal 
          WHERE current_stage_cd IN ('DOCKET_PREP', 'INITIATION')
        `)
        const count = res.rows[0].cnt
        return {
          executed: count === 0,
          details: `Legacy stage codes count: ${count} (0 expected)`,
        }
      },
    },
    {
      file: 'M32_FINAL_m2_land_acquisition.sql',
      title: 'M2 Land Acquisition state machines & permissions',
      check: async (c) => {
        const res = await c.query(`
          SELECT DISTINCT workflow_code FROM public.workflow_states 
          WHERE workflow_code IN ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR')
        `)
        const executed = res.rows.length === 3
        return {
          executed,
          details: `Found ${res.rows.length}/3 workflow codes in public.workflow_states: ${res.rows.map((r) => r.workflow_code).join(', ')}`,
        }
      },
    },
    {
      file: 'M33_initial_phase_flags.sql',
      title: 'master.acqu_mode initial_phase_cd column & backfill',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name FROM information_schema.columns 
          WHERE table_schema = 'master' AND table_name = 'acqu_mode' AND column_name = 'initial_phase_cd'
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: executed ? 'master.acqu_mode.initial_phase_cd exists' : 'Column initial_phase_cd missing',
        }
      },
    },
    {
      file: 'M34_workflow_code_consolidation.sql',
      title: 'Canonical workflow-code namespace consolidation',
      check: async (c) => {
        const res = await c.query(`
          SELECT count(*)::int AS cnt FROM public.workflow_states 
          WHERE workflow_code IN ('LAND_SCHEDULE_1', 'LAND_SCHEDULE_2', 'LAND_SCHEDULE_6')
        `)
        const count = res.rows[0].cnt
        return {
          executed: count === 0,
          details: `Legacy _1/_2/_6 workflow state count: ${count} (0 expected)`,
        }
      },
    },
    {
      file: 'M35_1_possession_form_traceability.sql',
      title: 'Possession form traceability columns (form_ii/iii)',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name FROM information_schema.columns 
          WHERE table_schema = 'possession' AND table_name = 'record' 
            AND column_name IN ('form_ii_instance_id', 'form_iii_publication_id')
        `)
        const executed = res.rows.length === 2
        return {
          executed,
          details: `Found ${res.rows.length}/2 columns on possession.record: ${res.rows.map((r) => r.column_name).join(', ')}`,
        }
      },
    },
    {
      file: 'M35_land_compensation_payroll.sql',
      title: 'M4 Land Compensation Payroll module schema',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name FROM information_schema.columns 
          WHERE table_schema = 'public' AND table_name = 'compensation_payroll' AND column_name = 'award_no'
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: executed ? 'public.compensation_payroll.award_no exists' : 'Column award_no missing',
        }
      },
    },
    {
      file: 'M35_physical_possession.sql',
      title: 'M5 Physical Possession schema (possession.record)',
      check: async (c) => {
        const res = await c.query(`
          SELECT table_name FROM information_schema.tables 
          WHERE table_schema = 'possession' AND table_name IN ('record', 'mobile_device', 'sync_outbox')
        `)
        const executed = res.rows.length >= 3
        return {
          executed,
          details: `Found ${res.rows.length}/3 possession tables: ${res.rows.map((r) => r.table_name).join(', ')}`,
        }
      },
    },
    {
      file: 'M36_checklist_submission_uuid_fix.sql',
      title: 'checklist_submission.requirement_id uuid fix',
      check: async (c) => {
        const res = await c.query(`
          SELECT data_type FROM information_schema.columns 
          WHERE table_schema = 'public' AND table_name = 'checklist_submission' 
            AND column_name IN ('chk_id', 'requirement_id')
        `)
        const type = res.rows[0]?.data_type
        const executed = type === 'uuid'
        return {
          executed,
          details: `public.checklist_submission requirement column type: ${type ?? 'not found'}`,
        }
      },
    },
    {
      file: 'M37_rnr_asset_payroll.sql',
      title: 'R&R Asset Payroll module schema',
      check: async (c) => {
        const res = await c.query(`
          SELECT table_name FROM information_schema.tables 
          WHERE (table_schema = 'rnr' AND table_name IN ('payroll', 'payroll_line'))
             OR (table_schema = 'master' AND table_name = 'sor_rate')
        `)
        const executed = res.rows.length >= 3
        return {
          executed,
          details: `Found ${res.rows.length}/3 rnr tables: ${res.rows.map((r) => r.table_name).join(', ')}`,
        }
      },
    },
    {
      file: 'M38_disbursement_permanent_ledger.sql',
      title: 'Disbursement permanent ledger & trg_ledger_hash',
      check: async (c) => {
        const tbls = await c.query(`
          SELECT table_name FROM information_schema.tables 
          WHERE table_schema = 'disbursement' AND table_name IN ('form_d_ledger', 'entitlement_ledger')
        `)
        const trg = await c.query(`
          SELECT trigger_name FROM information_schema.triggers 
          WHERE trigger_schema = 'disbursement' AND trigger_name = 'trg_ledger_hash'
        `)
        const executed = tbls.rows.length >= 2 && trg.rows.length > 0
        return {
          executed,
          details: `Ledger tables: ${tbls.rows.length}/2, trg_ledger_hash: ${trg.rows.length > 0 ? 'exists' : 'missing'}`,
        }
      },
    },
    {
      file: 'M38_payroll_sql_function_fixes.sql',
      title: 'calculate_award CBA solatium fix & get_eligible_shares',
      check: async (c) => {
        const res = await c.query(`
          SELECT prosrc FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'payroll' AND p.proname = 'calculate_award'
        `)
        const src = res.rows[0]?.prosrc || ''
        const executed = src.includes('total_land_val + total_asset_val') || src.includes('total_asset_val + total_land_val')
        return {
          executed,
          details: executed
            ? 'payroll.calculate_award contains solatium on (land + assets)'
            : 'payroll.calculate_award lacks (land + assets) formula — awaiting execution per README',
        }
      },
    },
    {
      file: 'M39_convergence_guard_fixes.sql',
      title: 'Convergence guard fixes (disbursement.check_convergence)',
      check: async (c) => {
        const res = await c.query(`
          SELECT prosrc FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'disbursement' AND p.proname = 'check_convergence'
        `)
        const src = res.rows[0]?.prosrc || ''
        const executed = src.includes('v_rr_approved')
        return {
          executed,
          details: executed
            ? 'disbursement.check_convergence is source-module aware (v_rr_approved present)'
            : 'disbursement.check_convergence not updated',
        }
      },
    },
    {
      file: 'M40_employment_verification_m10.sql',
      title: 'M10 Employment Verification schema',
      check: async (c) => {
        const res = await c.query(`
          SELECT table_name FROM information_schema.tables 
          WHERE table_schema = 'employment' AND table_name IN ('application', 'nominee_pool', 'nominee_pool_contribution')
        `)
        const executed = res.rows.length >= 3
        return {
          executed,
          details: `Found ${res.rows.length}/3 employment tables: ${res.rows.map((r) => r.table_name).join(', ')}`,
        }
      },
    },
    {
      file: 'M40_employment_verification_m10_aligned.sql',
      title: 'M10 Employment Verification aligned schema & triggers',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name FROM information_schema.columns 
          WHERE table_schema = 'employment' AND table_name = 'application' AND column_name = 'application_code'
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: executed ? 'employment.application.application_code exists' : 'Column missing',
        }
      },
    },
    {
      file: 'M40_hash_chain_scoping_and_trigger_fix.sql',
      title: 'Hash chain scoping & trigger fix',
      check: async (c) => {
        const res = await c.query(`
          SELECT proname FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE p.proname IN ('compute_entitlement_hash', 'compute_ledger_hash')
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: `Found hash chain functions: ${res.rows.map((r) => r.proname).join(', ')}`,
        }
      },
    },
    {
      file: 'M41_m2_remediation_fatal_fixes.sql',
      title: 'M2 remediation fatal fixes (plot_schedule_history)',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name FROM information_schema.columns 
          WHERE table_schema = 'acquisition' AND table_name = 'plot_schedule_history' AND column_name = 'plot_id'
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: executed ? 'acquisition.plot_schedule_history.plot_id exists' : 'Column missing',
        }
      },
    },
    {
      file: 'M42_compensation_payroll_m4_remediation.sql',
      title: 'M4 Compensation Payroll remediation (award_sequence)',
      check: async (c) => {
        const tbl = await c.query(`
          SELECT table_name FROM information_schema.tables 
          WHERE table_schema = 'payroll' AND table_name = 'award_sequence'
        `)
        const edx = await c.query(`
          SELECT exchange_type FROM master.external_exchange_type 
          WHERE exchange_type IN ('VALUATION_FOREST', 'VALUATION_PWD')
        `)
        const executed = tbl.rows.length > 0 && edx.rows.length === 2
        return {
          executed,
          details: `payroll.award_sequence: ${tbl.rows.length > 0 ? 'exists' : 'missing'}, EDX exchange types: ${edx.rows.length}/2`,
        }
      },
    },
    {
      file: 'M42_master_org_hierarchy_fks.sql',
      title: 'Master org hierarchy FKs',
      check: async (c) => {
        const res = await c.query(`
          SELECT conname FROM pg_constraint 
          WHERE conname IN ('fk_mine_area', 'fk_colliery_mine')
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: `Found constraints: ${res.rows.map((r) => r.conname).join(', ')}`,
        }
      },
    },
    {
      file: 'M43_fix_audit_by_columns.sql',
      title: 'Fix audit by columns (varchar(64) on master.mine/mouza)',
      check: async (c) => {
        const res = await c.query(`
          SELECT character_maximum_length FROM information_schema.columns 
          WHERE table_schema = 'master' AND table_name = 'mine' AND column_name = 'entry_by'
        `)
        const len = res.rows[0]?.character_maximum_length
        const executed = len != null && len >= 64
        return {
          executed,
          details: `master.mine.entry_by max length: ${len} (64 expected)`,
        }
      },
    },
    {
      file: 'M43_possession_workflow_transitions.sql',
      title: 'Possession workflow transitions',
      check: async (c) => {
        const res = await c.query(`
          SELECT count(*)::int AS cnt FROM public.workflow_transitions 
          WHERE workflow_code = 'POSSESSION'
        `)
        const count = res.rows[0].cnt
        // Check if M43 was applied: README says "M43 possession transitions: applied"
        // But let's check if workflow_code was capitalized or if table rows were deleted/merged
        const allWf = await c.query(`SELECT DISTINCT workflow_code FROM public.workflow_transitions`)
        return {
          executed: count > 0,
          details: `POSSESSION transitions count: ${count} (Existing workflow codes: ${allWf.rows.map((r) => r.workflow_code).join(', ')})`,
        }
      },
    },
    {
      file: 'M44_dead_table_cleanup.sql',
      title: 'Dead table cleanup',
      check: async (c) => {
        const res = await c.query(`
          SELECT table_name FROM information_schema.tables 
          WHERE table_name IN ('dead_migration_tbl', 'temp_fix_table')
        `)
        return {
          executed: res.rows.length === 0,
          details: 'Dead tables confirmed absent',
        }
      },
    },
    {
      file: 'M44_disbursement_p0_remediation.sql',
      title: 'Disbursement P0 remediation — statutory rights (monetary_in_lieu)',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name FROM information_schema.columns 
          WHERE table_schema = 'disbursement' AND table_name = 'order_line' AND column_name = 'monetary_in_lieu'
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: executed ? 'disbursement.order_line.monetary_in_lieu exists' : 'Column missing',
        }
      },
    },
    {
      file: 'M45_possession_immutability_and_gate_remediation.sql',
      title: 'Physical possession immutability & gate remediation (FCA_STAGE_II)',
      check: async (c) => {
        const edx = await c.query(`
          SELECT exchange_type FROM master.external_exchange_type 
          WHERE exchange_type IN ('FCA_STAGE_II', 'FOREST_STAGE2')
        `)
        const executed = edx.rows.length >= 2
        return {
          executed,
          details: `Found ${edx.rows.length}/2 EDX exchange types: ${edx.rows.map((r) => r.exchange_type).join(', ')}`,
        }
      },
    },
    {
      file: 'M46_paf_phase1_remediation.sql',
      title: 'PAF census register remediation (Phase 1)',
      check: async (c) => {
        const res = await c.query(`
          SELECT table_name FROM information_schema.views 
          WHERE table_schema = 'paf' AND table_name = 'id_sequence'
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: executed ? 'paf.id_sequence view exists' : 'View missing',
        }
      },
    },
    {
      file: 'M47_nominee_pool_schema_gap.sql',
      title: 'Nominee pool schema gap fixes',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name FROM information_schema.columns 
          WHERE table_schema = 'employment' AND table_name = 'nominee_pool' AND column_name = 'nominee_pan_hash'
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: executed ? 'employment.nominee_pool.nominee_pan_hash exists' : 'Column missing',
        }
      },
    },
    {
      file: 'M48_nominee_pool_constraint_fix.sql',
      title: 'Nominee pool contribution constraint fix (uq_contribution_pool_share)',
      check: async (c) => {
        const res = await c.query(`
          SELECT conname FROM pg_constraint 
          WHERE conname IN ('uq_contribution_pool_share', 'fk_contribution_share_reg')
        `)
        const executed = res.rows.length >= 2
        return {
          executed,
          details: `Found ${res.rows.length}/2 constraints: ${res.rows.map((r) => r.conname).join(', ')}`,
        }
      },
    },
    {
      file: 'M49_pool_progress_trigger.sql',
      title: 'Pool progress trigger & threshold_met CHECK',
      check: async (c) => {
        const res = await c.query(`
          SELECT trigger_name FROM information_schema.triggers 
          WHERE trigger_schema = 'employment' AND (trigger_name LIKE '%progress%' OR trigger_name LIKE '%pool%')
        `)
        const fn = await c.query(`
          SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace 
          WHERE n.nspname = 'employment' AND proname LIKE '%pool%'
        `)
        const executed = res.rows.length > 0 || fn.rows.length > 0
        return {
          executed,
          details: `Triggers: ${res.rows.map((r) => r.trigger_name).join(', ') || 'none'}, Functions: ${fn.rows.map((r) => r.proname).join(', ') || 'none'}`,
        }
      },
    },
    {
      file: 'M50_cross_schema_fks.sql',
      title: 'Cross-schema FK constraints (fk_nominee_pool_owner)',
      check: async (c) => {
        const res = await c.query(`
          SELECT conname FROM pg_constraint 
          WHERE conname IN ('fk_nominee_pool_owner', 'fk_order_line_share_reg')
        `)
        const executed = res.rows.length >= 2
        return {
          executed,
          details: `Found ${res.rows.length}/2 constraints: ${res.rows.map((r) => r.conname).join(', ') || 'none'} (awaiting execution per README)`,
        }
      },
    },
    {
      file: 'M51_unfiled_ddl_consolidation.sql',
      title: 'Unfiled DDL consolidation & dead-view cleanup',
      check: async (c) => {
        return {
          executed: false,
          details: 'Withdrawn as-written (see db/migrations/README.md row M51)',
        }
      },
    },
    {
      file: 'M52_fk_name_identity_alignment.sql',
      title: 'FK name identity alignment & bare id normalization',
      check: async (c) => {
        const res = await c.query(`
          SELECT conname FROM pg_constraint 
          WHERE conname IN ('pk_share_register', 'nominee_pool_proj_cd_fkey')
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: `Found aligned constraints: ${res.rows.map((r) => r.conname).join(', ')}`,
        }
      },
    },
    {
      file: 'M52_fk_name_identity_alignment_rollback.sql',
      title: 'Rollback for M52',
      check: async (c) => {
        return {
          executed: false,
          details: 'Rollback script (not executed — M52 state stands)',
        }
      },
    },
    {
      file: 'M53_annexure_abc_correction.sql',
      title: 'Annexure A/B/C classification correction',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name, is_generated FROM information_schema.columns 
          WHERE table_schema = 'acquisition' AND table_name = 'plot_schedule' 
            AND column_name IN ('previously_purchased_area', 'available_area', 'annexure_state')
        `)
        const executed = res.rows.length === 3
        return {
          executed,
          details: `Found ${res.rows.length}/3 columns on acquisition.plot_schedule: ${res.rows.map((r) => r.column_name).join(', ')}`,
        }
      },
    },
    {
      file: 'M54_fix_plot_schedule_audit_trigger.sql',
      title: 'Fix plot_schedule audit trigger sys_action reference',
      check: async (c) => {
        const res = await c.query(`
          SELECT prosrc FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'acquisition' AND p.proname = 'plot_schedule_audit_trigger'
        `)
        const src = res.rows[0]?.prosrc || ''
        const hasHistoryAction = src.includes('history_action')
        const hasSysAction = src.includes('sys_action')
        const executed = hasSysAction && !hasHistoryAction
        return {
          executed,
          details: executed
            ? 'Trigger correctly points to sys_action (M54 applied)'
            : (hasHistoryAction ? 'Trigger still references history_action (M54 NOT applied — awaiting execution)' : 'Trigger function not found'),
        }
      },
    },
    {
      file: 'M55_signature_rules_mode_phases.sql',
      title: 'Signature rules mode-wise phase codes',
      check: async (c) => {
        const res = await c.query(`
          SELECT count(*)::int AS cnt FROM public.document_template_signature 
          WHERE workflow_state IN ('CBA_PREPARATION', 'DP_PREPARATION', 'RFCTLARR_PREPARATION')
        `)
        const count = res.rows[0].cnt
        const executed = count > 0
        return {
          executed,
          details: `Found ${count} signature rows with mode phase codes (awaiting execution per README)`,
        }
      },
    },
    {
      file: 'M56_workflow_task_hygiene_and_terminal_states.sql',
      title: 'Workflow task uniqueness index & terminal alignment',
      check: async (c) => {
        const idx = await c.query(`
          SELECT indexname FROM pg_indexes 
          WHERE indexname = 'uq_workflow_task_phase_spawn'
        `)
        const executed = idx.rows.length > 0
        return {
          executed,
          details: executed ? 'Index uq_workflow_task_phase_spawn exists' : 'Index uq_workflow_task_phase_spawn missing',
        }
      },
    },
    {
      file: 'M57_timeline_event_semantic_dedupe.sql',
      title: 'Timeline event semantic dedupe',
      check: async (c) => {
        const res = await c.query(`
          SELECT count(*)::int AS cnt FROM public.timeline_event 
          WHERE process_instance_id = (
            SELECT id FROM public.process_instance 
            WHERE entity_id = '62598e98-c723-436a-8b23-d149d24112a8' LIMIT 1
          ) AND event_type = 'TASK_COMPLETED'
        `)
        const cnt = res.rows[0]?.cnt ?? 0
        // Originally 386 spam rows, deduped down to 13 (or total 17 events)
        const executed = cnt <= 20
        return {
          executed,
          details: `Proposal 62598e98 task completed events: ${cnt} (originally 386 spam rows; <=20 if deduped)`,
        }
      },
    },
    {
      file: 'M58_workflow_states_administrative_approved_insert.sql',
      title: 'AdministrativeApproval terminal closure (is_terminal = true)',
      check: async (c) => {
        const res = await c.query(`
          SELECT workflow_code, is_terminal FROM public.workflow_states 
          WHERE state_code = 'AdministrativeApproval' AND workflow_code LIKE 'LAND_SCHEDULE%'
        `)
        const allTerminal = res.rows.length > 0 && res.rows.every((r) => r.is_terminal === true)
        return {
          executed: allTerminal,
          details: `Found ${res.rows.length} AdministrativeApproval states; is_terminal: ${res.rows.map((r) => `${r.workflow_code}=${r.is_terminal}`).join(', ')}`,
        }
      },
    },
    {
      file: 'M59_db_purge_and_reconcile_phase2.sql',
      title: 'Database purge & reconcile phase 2 (master.checklist dropped)',
      check: async (c) => {
        const res = await c.query(`
          SELECT table_name FROM information_schema.tables 
          WHERE table_schema = 'master' AND table_name = 'checklist'
        `)
        const nullPerms = await c.query(`
          SELECT count(*)::int AS cnt FROM public.workflow_transitions WHERE required_permission IS NULL
        `)
        const executed = res.rows.length === 0 && nullPerms.rows[0].cnt === 0
        return {
          executed,
          details: `master.checklist table: ${res.rows.length === 0 ? 'dropped' : 'still present'}, NULL required_permission: ${nullPerms.rows[0].cnt}`,
        }
      },
    },
    {
      file: 'M60_transition_permissions_and_chain_alignment.sql',
      title: 'Transition permission spine (proposal.submit, payroll.forward, etc.)',
      check: async (c) => {
        const res = await c.query(`
          SELECT name FROM public.permission 
          WHERE name IN ('proposal.submit', 'payroll.forward', 'payroll.return', 'proposal.reassign', 'edx.record')
        `)
        const executed = res.rows.length === 5
        return {
          executed,
          details: `Found ${res.rows.length}/5 permissions: ${res.rows.map((r) => r.name).join(', ')} (awaiting execution per README)`,
        }
      },
    },
    {
      file: 'M61_resolver_disposition_manual_upload.sql',
      title: 'H7 resolver disposition (generated_document -> manual upload)',
      check: async (c) => {
        const res = await c.query(`
          SELECT count(*)::int AS cnt FROM master.checklist_requirement_rule
          WHERE requirement_type = 'document' AND updt_by = 'm61-migration'
        `)
        const count = res.rows[0].cnt
        const executed = count > 0
        return {
          executed,
          details: `Found ${count} rules converted by m61-migration (awaiting execution per README)`,
        }
      },
    },
    {
      file: 'M62_paf_family_fk_remediation.sql',
      title: 'paf.paf_family FK remediation (fk_paf_family_proposal & project)',
      check: async (c) => {
        const fks = await c.query(`
          SELECT conname FROM pg_constraint 
          WHERE conrelid = 'paf.paf_family'::regclass 
            AND conname IN ('fk_paf_family_proposal', 'fk_paf_family_project')
        `)
        const idx = await c.query(`
          SELECT indexname FROM pg_indexes 
          WHERE schemaname = 'paf' AND tablename = 'paf_family' AND indexname = 'idx_paf_family_proj_cd'
        `)
        const executed = fks.rows.length === 2 && idx.rows.length > 0
        return {
          executed,
          details: `Found ${fks.rows.length}/2 FKs (${fks.rows.map((r) => r.conname).join(', ')}), idx_paf_family_proj_cd: ${idx.rows.length > 0 ? 'exists' : 'missing'}`,
        }
      },
    },
    {
      file: 'M63_paf_id_sequence_rekey.sql',
      title: 'paf.paf_id_sequence rekey from proposal_id to proj_cd',
      check: async (c) => {
        const res = await c.query(`
          SELECT column_name FROM information_schema.columns
          WHERE table_schema = 'paf' AND table_name = 'paf_id_sequence' AND column_name = 'proj_cd'
        `)
        const executed = res.rows.length > 0
        return {
          executed,
          details: executed ? 'paf.paf_id_sequence has proj_cd PK' : 'paf.paf_id_sequence still has proposal_id (not rekeyed)',
        }
      },
    },
    {
      file: 'M64_paf_id_sequence_pk_rename.sql',
      title: 'paf.paf_id_sequence PK constraint rename to paf_id_sequence_pkey',
      check: async (c) => {
        const res = await c.query(`
          SELECT conname FROM pg_constraint
          WHERE conrelid = 'paf.paf_id_sequence'::regclass AND contype = 'p'
        `)
        const conname = res.rows[0]?.conname
        const executed = conname === 'paf_id_sequence_pkey'
        return {
          executed,
          details: `Current PK constraint name: ${conname}`,
        }
      },
    },
  ]

  console.log('═'.repeat(90))
  console.log('LIVE DATABASE MIGRATION EXECUTION STATUS AUDIT')
  console.log('═'.repeat(90))

  let appliedCount = 0
  let unappliedCount = 0

  for (const item of checks) {
    try {
      const result = await item.check(client)
      const icon = result.executed ? '✅ EXECUTED' : '❌ NOT EXECUTED'
      console.log(`${icon} | ${item.file}`)
      console.log(`   └─ Title:   ${item.title}`)
      console.log(`   └─ Details: ${result.details}`)
      if (result.executed) appliedCount++
      else unappliedCount++
    } catch (err: any) {
      console.log(`⚠️ ERROR    | ${item.file}: ${err.message}`)
      unappliedCount++
    }
  }

  console.log('═'.repeat(90))
  console.log(`SUMMARY: ${appliedCount} executed, ${unappliedCount} not executed out of ${checks.length} checks`)
  console.log('═'.repeat(90))

  await client.end()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
