// GET  /api/disbursement/orders         — list orders (optionally filtered by proposal_id)
// POST /api/disbursement/orders         — create a new payment order
import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import {
  createDisbursementOrderUseCase,
  disbursementRepository,
  Container,
} from '@/infrastructure/di/Container'
import { CreateDisbursementOrderSchema } from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.view', { allowCitizen: false })
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const proposalId = searchParams.get('proposal_id')
    const status = searchParams.get('status') ?? undefined

    if (!proposalId) {
      return badRequest('proposal_id query parameter is required')
    }

    const orders = await disbursementRepository.findOrdersByProposal(proposalId, status)
    return ok(orders)
  } catch (e) {
    return serverError('Failed to load disbursement orders', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('disbursement.create', { allowCitizen: false })
    if (!auth.success) return auth.response

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid request body')

    const parsed = CreateDisbursementOrderSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const result = await createDisbursementOrderUseCase.execute({
      ...parsed.data,
      entry_by: String(auth.user.id),
    })

    if (result.isFailure) {
      return badRequest(String(result.error))
    }

    await Container.auditService.logCustomAction({
      activity: `Created disbursement order ${result.value.order_id} (proposal: ${result.value.proposal_id}, type: ${result.value.order_type})`,
      userId: auth.user.id,
    })

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to create disbursement order', e instanceof Error ? e.message : String(e))
  }
}
