import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { AppointNomineeUseCase } from '@/application/use-cases/employment/AppointNomineeUseCase'

type Ctx = { params: Promise<{ id: string }> }

const appointNomineeUseCase = new AppointNomineeUseCase()

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['employment.appoint', 'employment.approve'])
    if (!auth.success) return auth.response

    if (!auth.user?.id) {
      return badRequest('Authenticated user ID is required')
    }

    const { id } = await ctx.params
    const body = await readJson<{
      post_title?: string
      unit_cd?: string
      joining_date?: string
    }>(req)

    if (!body?.post_title || !body?.unit_cd || !body?.joining_date) {
      return badRequest('post_title, unit_cd, and joining_date are required')
    }

    return withRequestContext(req, async () => {
      const actor = String(auth.user?.id)

      const result = await appointNomineeUseCase.execute({
        application_id: id,
        actor,
        post_title: body.post_title!,
        unit_cd: body.unit_cd!,
        joining_date: body.joining_date!,
      })

      if (result.isFailure) {
        return badRequest(String(result.error))
      }

      return ok(result.value)
    })
  } catch (e) {
    return serverError('Failed to appoint nominee', e instanceof Error ? e.message : String(e))
  }
}
