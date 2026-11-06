import { NextRequest, NextResponse } from 'next/server'
import {
  encroachmentRepository,
  recordEncroachmentUseCase,
} from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { isActiveEncroachmentStatus } from '@/shared/schemas/encroachment.schema'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['possession.view', 'proposal.view', 'acquisition.view'])
    if (!auth.success) {
      return auth.response
    }

    const { searchParams } = new URL(req.url)
    const proposalId = searchParams.get('proposal_id')
    const plotId = searchParams.get('plot_id')
    const activeOnly = searchParams.get('active_only') === 'true'

    if (plotId) {
      if (activeOnly) {
        const records = await encroachmentRepository.findActiveByPlotIds([plotId])
        return NextResponse.json({ data: records })
      }
      const records = await encroachmentRepository.findByPlotId(plotId)
      return NextResponse.json({ data: records })
    }

    if (proposalId) {
      const records = await encroachmentRepository.findByProposalId(proposalId)
      const data = activeOnly
        ? records.filter((r) => isActiveEncroachmentStatus(r.eviction_status))
        : records
      return NextResponse.json({ data })
    }

    return NextResponse.json(
      { error: 'proposal_id or plot_id query parameter is required' },
      { status: 400 }
    )
  } catch (error: any) {
    console.error('[GET /api/possession/encroachments Error]:', error)
    return NextResponse.json(
      { error: 'Internal server error while retrieving encroachment records' },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi([
      'possession.dispatch',
      'possession.admin',
      'possession.edit',
      'possession.view',
    ])
    if (!auth.success) {
      return auth.response
    }

    const body = await req.json()
    const result = await recordEncroachmentUseCase.execute(body)

    if (!result.isSuccess) {
      return NextResponse.json(
        { error: result.error.message, code: result.error.code, details: result.error.details },
        { status: 400 }
      )
    }

    return NextResponse.json({ data: result.value }, { status: 201 })
  } catch (error: any) {
    console.error('[POST /api/possession/encroachments Error]:', error)
    return NextResponse.json(
      { error: 'Internal server error while recording encroachment' },
      { status: 500 }
    )
  }
}
