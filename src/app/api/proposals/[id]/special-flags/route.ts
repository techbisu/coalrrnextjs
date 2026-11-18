import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { runWithRequestContext } from '@/core/context/RequestContext'
import { updateSpecialFlagsUseCase } from '@/infrastructure/di/modules/proposal.di'
import { z } from 'zod'

type Ctx = { params: Promise<{ id: string }> }

const SpecialFlagsSchema = z.object({
  has_debottar_land: z.boolean().optional(),
  has_tribal_land: z.boolean().optional(),
  has_forest_land: z.boolean().optional(),
  has_disputed_land: z.boolean().optional(),
  has_formal_negotiation: z.boolean().optional(),
})

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('proposal.edit')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    const body = await req.json()
    const parsed = SpecialFlagsSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request body', details: parsed.error.format() },
        { status: 400 }
      )
    }

    return runWithRequestContext(
      { userId: auth.user.id, tenantId: auth.user.tenant_id ?? undefined, accessMode: 'user' },
      async () => {
      const result = await updateSpecialFlagsUseCase.execute({
        proposalId: id,
        actor: String(auth.user.id),
        ...parsed.data,
      })

      if (result.isFailure) {
        return NextResponse.json({ error: String(result.error) }, { status: 400 })
      }

      return NextResponse.json({ success: true, data: result.value })
    })
  } catch (e) {
    return NextResponse.json(
      { error: 'Failed to update special land flags', details: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    )
  }
}