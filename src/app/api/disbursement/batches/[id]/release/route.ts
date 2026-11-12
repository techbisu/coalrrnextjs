// POST /api/disbursement/batches/[id]/release — Authorize and release batch, generating Form-D ledger and RTGS file
import { ok, badRequest, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { releaseDisbursementBatchUseCase, Container } from '@/infrastructure/di/Container'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const ReleaseBatchSchema = z.object({
  remarks: z.string().optional(),
})

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('disbursement.release')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    // Body-safeParse
    const body = await req.json()
    const parsed = ReleaseBatchSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body')
    }

    return withRequestContext(req, async () => {
      const result = await releaseDisbursementBatchUseCase.execute({
        batch_id: id,
        remarks: parsed.data?.remarks,
        actor: String(auth.user.id),
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      await Container.auditService.logCustomAction({
        activity: `Released disbursement batch ${id} with SHA-256 hash ${result.value.batch_hash}`,
        userId: auth.user.id,
      })

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to release disbursement batch', e instanceof Error ? e.message : String(e))
  }
}
