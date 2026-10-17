import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, notFound, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { SectionRegistry } from '@/core/workflow/sections/SectionRegistry'
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState'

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
          where: { acq_status: { not: 'CANCELLED' } },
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
      plots_updated_at: proposal.updt_ts,
      checklist_submissions: checklistSubmissions,
      allowsEdit,
      allowsPlotEdit,
    }

    const sectionKeys = [
      'PLOT_SCHEDULE',
      'CALCULATION_SHEET',
      'RATES',
      'ADJACENT_MINES',
    ]

    // If Mode has a specific checklist (e.g. CL-1 for Mode 1)
    const modeNum = Number(proposal.acq_mode_id)
    const checklistCode = modeNum === 1 ? 'CL-1' : (modeNum === 2 ? 'CL-2' : 'CL-4')
    sectionKeys.push(`CL_CHECKLIST:${checklistCode}`)

    const sections = sectionKeys.map((key) => {
      const evaluator = SectionRegistry.get(key)
      const isComplete = evaluator ? evaluator.isComplete(entity) : false
      const summary = evaluator ? evaluator.summary(entity) : ''
      const errors = evaluator?.errors ? evaluator.errors(entity) : (isComplete ? [] : [`Section ${key} incomplete`])
      const lastModifiedAt = evaluator?.lastModifiedAt ? evaluator.lastModifiedAt(entity) : null
      const label = evaluator?.label || key

      return {
        key,
        label,
        isComplete,
        summary,
        errors,
        lastModifiedAt,
        isEditable: allowsEdit,
      }
    })

    const incomplete = sections.filter((s) => !s.isComplete)
    const incompleteSectionNames = incomplete.map((s) => s.label)
    const canForward = incomplete.length === 0

    return ok({
      data: {
        allowsEdit,
        allowsPlotEdit,
        plotsCount,
        totalAcres,
        sections,
        gate: {
          canForward,
          incompleteSectionNames,
        },
      },
    })
  } catch (e: any) {
    console.error('[GET /api/proposals/[id]/sections] error:', e)
    return serverError(e.message ?? 'Failed to evaluate proposal sections')
  }
}
