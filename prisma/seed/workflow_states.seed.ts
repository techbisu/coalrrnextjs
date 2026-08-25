import type { PrismaClient } from '@prisma/client'

export async function seedWorkflowStates(db: PrismaClient) {
  console.log('🌱 Seeding workflow_states synchronized from DB...')

  const states = [
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Drafting', label: 'Drafting', description: 'CBA proposal is being prepared by the Unit.', color: 'bg-slate-100 text-slate-700 border-slate-300', icon: 'FileEdit', step_order: 1, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'UnitSubmitted', label: 'Unit Submitted', description: 'CBA proposal has been submitted by the Unit.', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: 'Send', step_order: 2, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'CrossCollieryVerification', label: 'Cross-Colliery Verification', description: 'Cross-colliery plot reconciliation and Form-VII processing where required.', color: 'bg-indigo-100 text-indigo-700 border-indigo-300', icon: 'Users', step_order: 3, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'AreaVetting', label: 'Area Vetting', description: 'Area Land Cell and Area General Manager examine and recommend the proposal.', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: 'ShieldCheck', step_order: 4, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'BoardEscalation', label: 'Board Escalation', description: 'Proposal requires Board consideration because the approved project baseline is exceeded.', color: 'bg-red-100 text-red-700 border-red-300', icon: 'AlertTriangle', step_order: 4.5, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'HqParallelVetting', label: 'HQ Parallel Vetting', description: 'Planning, Safety, Finance and other applicable HQ reviews.', color: 'bg-violet-100 text-violet-700 border-violet-300', icon: 'GitBranch', step_order: 5, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'GmLreReview', label: 'GM LRE Review', description: 'GM LRE consolidates HQ examination and recommendation.', color: 'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-300', icon: 'UserCheck', step_order: 6, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'PendingAdministrativeApproval', label: 'Pending Admin Approval', description: 'Administrative approval is pending.', color: 'bg-orange-100 text-orange-700 border-orange-300', icon: 'Clock', step_order: 7, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'AdministrativeApproved', label: 'Admin Approved', description: 'Administrative approval completed. Gateway to Section 4.', color: 'bg-emerald-100 text-emerald-700 border-emerald-300', icon: 'CheckCircle2', step_order: 8, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section4Unit', label: 'Section 4 - Unit Preparation', description: 'Unit prepares the Section 4 checklist and required documents.', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: 'FileText', step_order: 9, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section4Area', label: 'Section 4 - Area Vetting', description: 'Area examines the Section 4 submission.', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: 'ShieldCheck', step_order: 10, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section4Hq', label: 'Section 4 - HQ Review', description: 'HQ processes the Section 4 statutory stage.', color: 'bg-violet-100 text-violet-700 border-violet-300', icon: 'Building2', step_order: 11, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section7Unit', label: 'Section 7 - Unit Preparation', description: 'Unit prepares the Section 7 checklist and required documents.', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: 'FileText', step_order: 12, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section7Area', label: 'Section 7 - Area Vetting', description: 'Area examines the Section 7 submission. Required Area checklist items are completed here.', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: 'ShieldCheck', step_order: 13, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section7Hq', label: 'Section 7 - HQ Review', description: 'HQ processes the Section 7 statutory stage.', color: 'bg-violet-100 text-violet-700 border-violet-300', icon: 'Building2', step_order: 14, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section9Unit', label: 'Section 9 - Unit Preparation', description: 'Unit prepares the Section 9 checklist and required documents.', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: 'FileText', step_order: 15, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section9Area', label: 'Section 9 - Area Vetting', description: 'Area examines the Section 9 submission.', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: 'ShieldCheck', step_order: 16, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section9Hq', label: 'Section 9 - HQ Review', description: 'HQ processes the Section 9 statutory stage.', color: 'bg-violet-100 text-violet-700 border-violet-300', icon: 'Building2', step_order: 17, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section11Unit', label: 'Section 11 - Unit Preparation', description: 'Unit prepares the Section 11 checklist and required documents.', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: 'FileText', step_order: 18, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section11Area', label: 'Section 11 - Area Vetting', description: 'Area examines the Section 11 submission.', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: 'ShieldCheck', step_order: 19, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'Section11Hq', label: 'Section 11 - HQ Review', description: 'HQ processes the Section 11 declaration stage.', color: 'bg-violet-100 text-violet-700 border-violet-300', icon: 'Building2', step_order: 20, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'PendingFinalApproval', label: 'Pending Final Approval', description: 'All CBA statutory stages are complete and final approval is pending.', color: 'bg-orange-100 text-orange-700 border-orange-300', icon: 'Clock', step_order: 21, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_1', state_code: 'FinalApproved', label: 'Final Approved', description: 'CBA acquisition workflow completed.', color: 'bg-emerald-100 text-emerald-700 border-emerald-300', icon: 'CheckCircle2', step_order: 22, is_terminal: true },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'Drafting', label: 'Drafting', description: 'RFCTLARR acquisition proposal is being prepared by the Unit.', color: 'bg-slate-100 text-slate-700 border-slate-300', icon: 'FileEdit', step_order: 1, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'UnitSubmitted', label: 'Unit Submitted', description: 'RFCTLARR proposal has been submitted by the Unit.', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: 'Send', step_order: 2, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'CrossCollieryVerification', label: 'Cross-Colliery Verification', description: 'Cross-colliery plot reconciliation and Form-VII processing where required.', color: 'bg-indigo-100 text-indigo-700 border-indigo-300', icon: 'Users', step_order: 3, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'AreaVetting', label: 'Area Vetting', description: 'Area Land Cell and Area General Manager examine and recommend the proposal. Form-XXII is handled through the Area checklist.', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: 'ShieldCheck', step_order: 4, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'BoardEscalation', label: 'Board Escalation', description: 'Proposal requires Board consideration because the approved project baseline is exceeded.', color: 'bg-red-100 text-red-700 border-red-300', icon: 'AlertTriangle', step_order: 4.5, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'HqParallelVetting', label: 'HQ Parallel Vetting', description: 'Planning, Safety, Finance and other applicable HQ reviews.', color: 'bg-violet-100 text-violet-700 border-violet-300', icon: 'GitBranch', step_order: 5, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'GmLreReview', label: 'GM LRE Review', description: 'GM LRE consolidates HQ examination and recommendation.', color: 'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-300', icon: 'UserCheck', step_order: 6, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'PendingFinalApproval', label: 'Pending Final Approval', description: 'RFCTLARR administrative approval is pending.', color: 'bg-orange-100 text-orange-700 border-orange-300', icon: 'Clock', step_order: 7, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_2', state_code: 'FinalApproved', label: 'Final Approved', description: 'RFCTLARR competent-authority approval completed.', color: 'bg-emerald-100 text-emerald-700 border-emerald-300', icon: 'CheckCircle2', step_order: 8, is_terminal: true },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'Drafting', label: 'Drafting', description: 'Direct Purchase proposal is being prepared by the Unit.', color: 'bg-slate-100 text-slate-700 border-slate-300', icon: 'FileEdit', step_order: 1, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'UnitSubmitted', label: 'Unit Submitted', description: 'Direct Purchase proposal has been submitted by the Unit.', color: 'bg-blue-100 text-blue-700 border-blue-300', icon: 'Send', step_order: 2, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'CrossCollieryVerification', label: 'Cross-Colliery Verification', description: 'Cross-colliery plot reconciliation and Form-VII processing where required.', color: 'bg-indigo-100 text-indigo-700 border-indigo-300', icon: 'Users', step_order: 3, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'AreaVetting', label: 'Area Vetting', description: 'Area Land Cell and Area General Manager examine and recommend the proposal. Form-XXII is handled through the Area checklist.', color: 'bg-amber-100 text-amber-700 border-amber-300', icon: 'ShieldCheck', step_order: 4, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'BoardEscalation', label: 'Board Escalation', description: 'Proposal requires Board consideration because the approved project baseline is exceeded.', color: 'bg-red-100 text-red-700 border-red-300', icon: 'AlertTriangle', step_order: 4.5, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'HqParallelVetting', label: 'HQ Parallel Vetting', description: 'Planning, Finance, Safety and other applicable HQ reviews.', color: 'bg-violet-100 text-violet-700 border-violet-300', icon: 'GitBranch', step_order: 5, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'GmLreReview', label: 'GM LRE Review', description: 'GM LRE consolidates HQ examination and recommendation.', color: 'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-300', icon: 'UserCheck', step_order: 6, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'PendingFinalApproval', label: 'Pending Final Approval', description: 'Direct Purchase administrative approval is pending.', color: 'bg-orange-100 text-orange-700 border-orange-300', icon: 'Clock', step_order: 7, is_terminal: false },
    { workflow_code: 'LAND_SCHEDULE_6', state_code: 'FinalApproved', label: 'Final Approved', description: 'Direct Purchase administrative approval completed.', color: 'bg-emerald-100 text-emerald-700 border-emerald-300', icon: 'CheckCircle2', step_order: 8, is_terminal: true },
  ]

  for (const st of states) {
    await (db as any).workflow_states.upsert({
      where: {
        workflow_code_state_code: {
          workflow_code: st.workflow_code,
          state_code: st.state_code
        }
      },
      create: {
        ...st,
        entry_by: 'system',
        updt_by: 'system'
      },
      update: {
        label: st.label,
        description: st.description,
        color: st.color,
        icon: st.icon,
        step_order: st.step_order,
        is_terminal: st.is_terminal,
        updt_by: 'system'
      }
    })
  }
}
