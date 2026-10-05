// POST /api/rnr-payrolls/[id]/publish — Publish R&R Award
import { ok, notFound, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, publishRnrAwardUseCase } from '@/infrastructure/di/Container'
import { PublishRnrAwardSchema } from '@/shared/schemas/rnr-payroll.schema'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['rnr.award.publish', 'workflow.approve', 'payroll.create'])
    if (!auth.success) return auth.response

    const { id } = await params
    const body = await readJson<Record<string, unknown>>(req)

    const parsed = PublishRnrAwardSchema.safeParse({
      ...(body ?? {}),
      // Server-side statutory identity — asserted AFTER the body spread so a
      // malicious client cannot override payroll_id or published_by (mirrors
      // the invariant documented in docs/payrolls.md and implemented in
      // src/app/api/payrolls/[id]/route.ts).
      payroll_id: id,
      published_by: auth.user.id.toString(),
    })

    if (!parsed.success) {
      return badRequest(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`)
    }

    const result = await publishRnrAwardUseCase.execute(parsed.data)

    if (result.isSuccess) {
      await Container.auditService.logCustomAction({
        activity: `Published R&R award for payroll ${id} (Award No: ${result.value.rr_award_no || 'N/A'})`,
        userId: auth.user.id,
      })
      return ok(result.value)
    }

    if (result.error === 'R&R payroll not found') {
      return notFound(result.error)
    }

    return badRequest(result.error as string)
  } catch (e) {
    console.error('[POST /api/rnr-payrolls/[id]/publish] Unexpected error:', e)
    return serverError('Failed to publish R&R award')
  }
}
