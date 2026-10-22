import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, notFound, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { SectionRegistry } from '@/core/workflow/sections/SectionRegistry'
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState'
import { proposalConfig } from '@/core/config/proposal.config'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authorizeApi('proposal.view')
    if (!auth.success) {
      return auth.response
    }

    const { id } = await params
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: id },
      include: {
        plot_schedule: {
          where: { acq_status: { notIn: [...proposalConfig.inactivePlotStatuses] } },
          select: {
            schedule_id: true,
            to_be_acquired_area: true,
            acq_status: true,
          },
        },
      },
    })

    if (!proposal) {
      return notFound(`Proposal '${id}' not found.`)
    }

    // Check workflow state capability for editing
    let currentState = 'Drafting'
    try {
      currentState = await resolveCurrentState(id)
    } catch {
      currentState = proposal.overall_status || 'Drafting'
    }

    const stateRow = await db.workflow_states.findFirst({
      where: { state_code: currentState },
      select: { allows_edit: true },
    })

    const allowsEdit = stateRow?.allows_edit ?? (currentState === 'Drafting')
    const allowsPlotEdit = allowsEdit

    // Prepare entity for SectionRegistry
    const plotsCount = proposal.plot_schedule.length
    const totalAcres = proposal.plot_schedule.reduce((acc, p) => acc + (Number(p.to_be_acquired_area) || 0), 0)

    // Check checklist submissions
    const rawSubmissions = await db.checklist_submission.findMany({
      where: { checkable_id: id },
      include: {
        checklist_requirement_rule: {
          select: { chk_code: true },
        },
      },
    })

    const checklistSubmissions = rawSubmissions.map((s) => ({
      checklist_code: s.checklist_requirement_rule?.chk_code || s.chk_id,
      status: s.status,
    }))

    const entity = {
      ...proposal,
      plotsCount,
      plots: proposal.plot_schedule,
      plots_updated_at: proposal.updt_ts ? Number(proposal.updt_ts) : null,
      checklist_submissions: checklistSubmissions,
      allowsEdit,
      allowsPlotEdit,
    }

    const gateResult = SectionRegistry.evaluateProposalGate(entity, proposal.acq_mode_id)

    return ok({
      data: {
        allowsEdit,
        allowsPlotEdit,
        plotsCount,
        totalAcres,
        sections: gateResult.sections,
        gate: {
          canForward: gateResult.canForward,
          incompleteSectionNames: gateResult.incompleteSectionNames,
        },
      },
    })
  } catch (e: any) {
    console.error('[GET /api/proposals/[id]/sections] error:', e)
    return serverError(e.message ?? 'Failed to evaluate proposal sections')
  }
}
