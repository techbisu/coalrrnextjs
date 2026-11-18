import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { lockPlotScheduleUseCase } from '@/infrastructure/di/Container'
import { z } from 'zod'

const LockPlotScheduleSchema = z.object({}).optional()

/**
 * POST /api/proposals/[id]/plots/lock
 *
 * Locks the plot schedule for a proposal. Once locked:
 * - No more plots can be added or removed (enforced in UI + guard).
 * - `ADD_PLOT_SCHEDULE` is considered COMPLETED in the workflow snapshot.
 *
 * Only callable from Drafting state by the unit_office role.
 * Requires at least 1 plot to be added before locking.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('proposal.edit')
  if (!auth.success) return auth.response

  const { id: proposalId } = await params

  // Body-safeParse (empty body expected)
  const body = await _req.json().catch(() => ({}))
  const parsed = LockPlotScheduleSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  try {
    const result = await lockPlotScheduleUseCase.execute({ proposalId })

    if (result.isFailure) {
      const err = result.error
      if (err.code === 'NOT_FOUND') {
        return NextResponse.json({ error: err.message }, { status: 404 })
      }
      return NextResponse.json({ error: err.message }, { status: 400 })
    }

    return NextResponse.json({ ok: true, plots_locked: true })
  } catch (err: any) {
    console.error('[plots/lock] Error:', err)
    return NextResponse.json(
      { error: 'Internal server error', message: err.message },
      { status: 500 }
    )
  }
}
