import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

async function main() {
  const db = createRawPrismaClient()
  try {
    console.log('=== 1. ROLES AND PERMISSIONS IN DB ===')
    const roles = await db.$queryRawUnsafe<any[]>(`SELECT role_id, name, guard_name FROM public.role ORDER BY name;`)
    console.log('Roles in DB count:', roles.length)
    console.table(roles)

    const permissions = await db.$queryRawUnsafe<any[]>(`SELECT permission_id, name, guard_name FROM public.permission ORDER BY name;`)
    console.log('Permissions in DB count:', permissions.length)

    console.log('=== 2. process_step_definition REQUIRED ROLES ===')
    const stepDefs = await db.$queryRawUnsafe<any[]>(`
      SELECT psd.id, psd.group_id, psg.group_code, psg.process_code, psd.step_key, psd.step_label, psd.required_role, psd.show_if
      FROM public.process_step_definition psd
      JOIN public.process_step_group psg ON psd.group_id = psg.id
      ORDER BY psg.process_code, psg.group_code, psd.step_order;
    `)
    console.log('Total step defs:', stepDefs.length)
    const distinctRolesInSteps = [...new Set(stepDefs.map(s => s.required_role))]
    console.log('Distinct required_role in step definitions:', distinctRolesInSteps)

    const roleNamesSet = new Set(roles.map(r => r.name))
    const invalidStepRoles = stepDefs.filter(s => s.required_role && !roleNamesSet.has(s.required_role))
    console.log(`Violating required_role rows (A8 tripwire): ${invalidStepRoles.length} / ${stepDefs.length}`)
    console.table(invalidStepRoles.map(s => ({
      id: s.id,
      process_code: s.process_code,
      group_code: s.group_code,
      step_key: s.step_key,
      required_role: s.required_role
    })))

    console.log('=== 3. document_template_signature AUDIT ===')
    const docSigs = await db.$queryRawUnsafe<any[]>(`
      SELECT id, template_code, sig_permission, workflow_state, display_order, placeholders
      FROM public.document_template_signature
      ORDER BY template_code, display_order;
    `)
    console.log('Total document_template_signature rows:', docSigs.length)
    console.table(docSigs.map(s => ({
      id: s.id,
      template_code: s.template_code,
      sig_permission: s.sig_permission,
      workflow_state: s.workflow_state,
      display_order: s.display_order
    })))

    const permNamesSet = new Set(permissions.map(p => p.name))
    const docSigPermViolations = docSigs.filter(s => s.sig_permission && !permNamesSet.has(s.sig_permission))
    console.log('Doc sig perm violations count:', docSigPermViolations.length)
    console.table(docSigPermViolations.map(s => ({
      id: s.id,
      template_code: s.template_code,
      sig_permission: s.sig_permission,
      workflow_state: s.workflow_state
    })))

    // Check workflow_states
    const allWorkflowStates = await db.$queryRawUnsafe<any[]>(`
      SELECT workflow_code, state_code FROM public.workflow_states;
    `)
    const wfStateCodesSet = new Set(allWorkflowStates.map(s => s.state_code))
    const docSigStateViolations = docSigs.filter(s => s.workflow_state && !wfStateCodesSet.has(s.workflow_state))
    console.log('Doc sig state violations count (against workflow_states.state_code):', docSigStateViolations.length)
    console.table(docSigStateViolations.map(s => ({
      id: s.id,
      template_code: s.template_code,
      workflow_state: s.workflow_state
    })))

    console.log('=== 4. PROPOSALS IN ACQUISITION.ACQ_PROPOSAL ===')
    const proposals = await db.$queryRawUnsafe<any[]>(`
      SELECT proposal_id, proposal_no, acq_mode_id, workflow_code, current_stage_cd, overall_status
      FROM acquisition.acq_proposal
      ORDER BY proposal_id;
    `)
    console.table(proposals)

    console.log('=== 5. CHECKLIST REQUIREMENT RULES AUDIT ===')
    const rules = await db.$queryRawUnsafe<any[]>(`
      SELECT id, module_code, rule_code, requirement_name, show_if
      FROM master.checklist_requirement_rule
      ORDER BY module_code, rule_code;
    `)
    console.log('Total checklist rules:', rules.length)

    // Check module codes against app_modules and process_definition
    const appModules = await db.$queryRawUnsafe<any[]>(`SELECT module_code, name FROM master.app_modules;`)
    console.log('app_modules in DB:', appModules)
    const pDefs = await db.$queryRawUnsafe<any[]>(`SELECT process_code, module_code FROM public.process_definition;`)
    console.log('process_definition in DB:', pDefs)

    const distinctRuleModules = [...new Set(rules.map(r => r.module_code))]
    console.log('Distinct checklist rule modules:', distinctRuleModules)

    console.log('=== 6. MILESTONE DEFINITIONS & DEPENDENCIES ===')
    const milestones = await db.$queryRawUnsafe<any[]>(`
      SELECT milestone_id, milestone_code, module_code, milestone_name, sequence_no
      FROM public.milestone_definition
      ORDER BY module_code, sequence_no;
    `)
    console.log('Total milestones:', milestones.length)
    const distinctMilestoneModules = [...new Set(milestones.map(m => m.module_code))]
    console.log('Distinct milestone modules:', distinctMilestoneModules)

    const dependencies = await db.$queryRawUnsafe<any[]>(`
      SELECT dependency_id, milestone_id, depends_on_milestone_id, dependency_type
      FROM public.milestone_dependency;
    `)
    console.log('Total milestone dependencies:', dependencies.length)

  } catch (e) {
    console.error('Error during deep analysis:', e)
  } finally {
    await db.$disconnect()
  }
}

main()
