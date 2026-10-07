import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { updatePlotScheduleStatusUseCase } from '@/infrastructure/di/Container'

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; plot_no: string }> }
) {
  const auth = await authorizeApi('proposal.edit')
  if (!auth.success) return auth.response

  try {
    const { id, plot_no } = await params
    const body = await request.json()
    const { acq_status, total_poss_area, to_be_acquired_area, remarks, landTypeAdjustments } = body

    const result = await updatePlotScheduleStatusUseCase.execute({
      proposalId: id,
      plotIdentifier: plot_no,
      acq_status,
      total_poss_area,
      to_be_acquired_area,
      remarks,
      landTypeAdjustments,
    })

    if (result.isFailure) {
      const err = result.error
      if (err.code === 'PROPOSAL_NOT_FOUND' || err.code === 'PLOT_NOT_FOUND') {
        return NextResponse.json({ error: err.message }, { status: 404 })
      }
      if (err.code === 'PLOT_SCHEDULE_LOCKED') {
        return NextResponse.json({ error: err.message }, { status: 409 })
      }
      return NextResponse.json({ error: err.message }, { status: 400 })
    }

    return NextResponse.json({ success: true, updated: result.value.updated })
  } catch (error: any) {
    console.error('Error updating plot status:', error)
    return NextResponse.json(
      { error: 'Failed to update plot status' },
      { status: 500 }
    )
  }
}
