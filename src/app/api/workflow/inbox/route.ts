import 'server-only'
import { NextResponse, type NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { WorkflowInboxQuerySchema } from '@/shared/schemas/workflow-inbox.schema'
import { getWorkflowInboxUseCase } from '@/infrastructure/di/Container'

export async function GET(request: NextRequest) {
  const auth = await authorizeApi([
    'workflow.view',
    'proposal.view',
    'payroll.view',
    'project.view',
    'claim.view',
    'employment.view',
    'dashboard.view',
    '*',
  ])
  if (!auth.success) return auth.response

  try {
    const { searchParams } = new URL(request.url)
    const rawQuery = {
      status: searchParams.get('status') ?? undefined,
      task_type: searchParams.get('task_type') ?? undefined,
      taskType: searchParams.get('taskType') ?? undefined,
      search: searchParams.get('search') ?? undefined,
      page: searchParams.get('page') ?? undefined,
      page_size: searchParams.get('page_size') ?? undefined,
      pageSize: searchParams.get('pageSize') ?? undefined,
      sort_by: searchParams.get('sort_by') ?? undefined,
      sortBy: searchParams.get('sortBy') ?? undefined,
      sort_order: searchParams.get('sort_order') ?? undefined,
      sortOrder: searchParams.get('sortOrder') ?? undefined,
      scope: searchParams.get('scope') ?? undefined,
    }

    const parsed = WorkflowInboxQuerySchema.safeParse(rawQuery)
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'validation.invalid_input', details: parsed.error.format() },
        { status: 400 }
      )
    }

    const { status, taskType, search, page, pageSize, sortBy, sortOrder, scope } = parsed.data

    const userId = auth.user.id ? parseInt(auth.user.id, 10) : undefined
    const roles = auth.user.roles || []

    const result = await getWorkflowInboxUseCase.execute({
      userId: !isNaN(userId as number) ? userId : undefined,
      userRoles: roles,
      state: status,
      claimedOnly: scope === 'my',
      page,
      pageSize,
    })

    if (result.isFailure) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: 500 }
      )
    }

    return NextResponse.json({
      ok: true,
      data: result.value,
    })
  } catch (error: any) {
    console.error('GET /api/workflow/inbox error:', error)
    return NextResponse.json(
      { ok: false, error: error.message ?? 'Internal Server Error' },
      { status: 500 }
    )
  }
}
