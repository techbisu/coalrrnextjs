// POST /api/disbursement/orders/[id]/decrypt-bank — decrypt sensitive bank details for authorized viewers
import { ok, badRequest, notFound, serverError } from '../../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import {
  disbursementRepository,
  disbursementSecurityService,
  Container,
} from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

async function handleDecrypt(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.view')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    return withRequestContext(req, async () => {
      const order = await disbursementRepository.findOrderById(id)
      if (!order) {
        return notFound('Disbursement order not found')
      }

      if (!order.bank_details_enc) {
        return badRequest('No encrypted bank details found for this order')
      }

      const decrypted = disbursementSecurityService.decryptBankDetails(order.bank_details_enc)

      // Finding F.2 / K.1: Audit log PII read access
      await Container.auditService.logCustomAction({
        activity: `Decrypted bank details for disbursement order ${id} (masked acct: ${disbursementSecurityService.maskAccountNumber(decrypted.account_number)})`,
        userId: auth.user.id,
      })

      return ok(decrypted)
    })
  } catch (e) {
    return serverError('Failed to decrypt bank details', e instanceof Error ? e.message : String(e))
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  return handleDecrypt(req, ctx)
}

export async function GET(req: NextRequest, ctx: Ctx) {
  return handleDecrypt(req, ctx)
}
