import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'

export async function GET(_req: NextRequest) {
  try {
    const auth = await authorizeApi('workflow.view')
    if (!auth.success) {
      return auth.response
    }

    // 1. Fetch States with capability flags
    const rawStates = await db.workflow_states.findMany({
      where: { is_active: true },
      orderBy: { state_code: 'asc' },
      select: {
        state_code: true,
        label: true,
        phase_category: true,
        allows_edit: true,
        is_active: true,
      },
    })
    const states = rawStates.map((s) => ({
      ...s,
      state_name: s.label,
      allows_plot_edit: s.allows_edit,
      requires_review:
        s.phase_category?.toLowerCase().includes('review') ||
        s.phase_category?.toLowerCase().includes('vett'),
    }))

    // 2. Fetch Transitions with permissions and routing types
    const transitions = await db.workflow_transitions.findMany({
      where: { is_active: true },
      orderBy: { from_state: 'asc' },
      select: {
        transition_id: true,
        from_state: true,
        to_state: true,
        required_role: true,
        required_permission: true,
        routing_type: true,
        is_active: true,
      },
    })

    // 3. Fetch Step Groups
    const rawGroups = await db.process_step_group.findMany({
      where: { is_active: true },
      orderBy: [{ process_code: 'asc' }, { display_order: 'asc' }],
      select: {
        id: true,
        group_code: true,
        group_label: true,
        display_order: true,
        workflow_state_code: true,
        required_for_transition: true,
        process_code: true,
      },
    })
    const groups = rawGroups.map((g) => ({
      ...g,
      group_name: g.group_label,
    }))

    // 4. Fetch Step Definitions (Phase-3 Recipes)
    const stepDefinitions = await (db as any).process_step_definition.findMany({
      orderBy: [{ process_step_group_id: 'asc' }, { step_order: 'asc' }],
      select: {
        id: true,
        step_key: true,
        step_order: true,
        required_role: true,
        task_type: true,
        completion_source: true,
        completion_key: true,
        section_key: true,
        is_blocking: true,
        metadata_json: true,
        process_step_group: {
          select: {
            group_code: true,
            group_label: true,
            process_code: true,
            workflow_state_code: true,
          },
        },
      },
    })

    // Distinct Machines
    const machines = Array.from(new Set(groups.map((g) => g.process_code))).filter(Boolean)

    return ok({
      data: {
        machines,
        states,
        transitions,
        groups,
        recipes: stepDefinitions.map((d: any) => ({
          id: d.id,
          stepKey: d.step_key,
          stepOrder: d.step_order,
          requiredRole: d.required_role,
          taskType: d.task_type,
          completionSource: d.completion_source || 'MANUAL',
          completionKey: d.completion_key,
          sectionKey: d.section_key,
          isBlocking: d.is_blocking ?? true,
          groupCode: d.process_step_group?.group_code,
          groupName: d.process_step_group?.group_label,
          processCode: d.process_step_group?.process_code,
          workflowStateCode: d.process_step_group?.workflow_state_code,
        })),
      },
    })
  } catch (e: any) {
    console.error('[GET /api/workflow/config] error:', e)
    return serverError(e.message ?? 'Failed to retrieve workflow configuration')
  }
}
