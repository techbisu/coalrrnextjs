// GET /api/disbursement/orders/[id] — Fetch order details with line items
import { ok, notFound, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { disbursementRepository } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    return withRequestContext(req, async () => {
      const order = await disbursementRepository.findOrderById(id)
      if (!order) {
        return notFound('Order not found')
      }
      return ok(order)
    })
  } catch (e) {
    return serverError('Failed to fetch order', e instanceof Error ? e.message : String(e))
  }
}
