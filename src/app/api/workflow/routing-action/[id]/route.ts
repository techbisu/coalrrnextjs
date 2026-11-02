import { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, notFound, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authorizeApi([
      'workflow.view',
      'workflow.transition',
      'proposal.view',
      'proposal.edit',
      'acquisition.view',
      'project.view',
      'payroll.view',
      'claim.view',
      'paf.view',
      'possession.view',
      'dashboard.view',
      '*',
    ])
    if (!auth.success) {
      return auth.response
    }

    const { id } = await params
    const action = await db.workflow_action.findUnique({
      where: { id },
    })

    if (!action) {
      return notFound(`Routing action '${id}' not found.`)
    }

    return ok(action)
  } catch (e: any) {
    console.error('[GET /api/workflow/routing-action/[id]] error:', e)
    return serverError(e.message ?? 'Failed to retrieve routing action')
  }
}
