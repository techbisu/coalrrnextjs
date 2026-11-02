import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError } from '@/app/api/_lib'
import { FLOWS } from '@/core/workflow/spine/registry'

export async function GET(_req: NextRequest) {
  try {
    const auth = await authorizeApi([
      'workflow.view',
      'proposal.view',
      'dashboard.view',
      '*',
    ])
    if (!auth.success) {
      return auth.response
    }

    const machines = Object.keys(FLOWS)

    const states: Array<{
      state_code: string
      label: string
      state_name: string
      phase_category: string
      allows_edit: boolean
      allows_plot_edit: boolean
      requires_review: boolean
      is_active: boolean
    }> = []

    const transitions: Array<{
      transition_id: string
      from_state: string
      to_state: string
      required_role: string | null
      required_permission: string | null
      routing_type: string
      is_active: boolean
    }> = []

    for (const [flowCode, flow] of Object.entries(FLOWS)) {
      for (const [stateCode, stateDef] of Object.entries(flow.states)) {
        if (!states.some((s) => s.state_code === stateCode)) {
          states.push({
            state_code: stateCode,
            label: stateDef.label || stateCode,
            state_name: stateDef.label || stateCode,
            phase_category: (stateDef as any).phase_category ?? 'EXECUTION',
            allows_edit: (stateDef.metadata as any)?.allowsEdit ?? !!stateDef.isInitial,
            allows_plot_edit: (stateDef.metadata as any)?.allowsEdit ?? !!stateDef.isInitial,
            requires_review: stateCode.toLowerCase().includes('review') || stateCode.toLowerCase().includes('vetting'),
            is_active: true,
          })
        }
      }

      for (const edge of flow.transitions) {
        transitions.push({
          transition_id: `${flowCode}:${edge.from}->${edge.to}`,
          from_state: edge.from,
          to_state: edge.to,
          required_role: edge.requiredRoles?.[0] ?? null,
          required_permission: edge.requiredPermissions?.[0] ?? null,
          routing_type: 'FORWARD',
          is_active: true,
        })
      }
    }

    return ok({
      data: {
        machines,
        states,
        transitions,
        groups: [],
        recipes: [],
      },
    })
  } catch (e: any) {
    console.error('[GET /api/workflow/config] error:', e)
    return serverError(e.message ?? 'Failed to retrieve workflow configuration')
  }
}
