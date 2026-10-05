import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { syncRolesSchema } from '@/authorization/validators'
import { roleService } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const userRoles = await db.model_has_role.findMany({
      where: { model_id: id, model_type: 'user' },
      include: { role: true },
    })
    return ok(userRoles.map((ur) => ur.role))
  } catch (error: any) {
    return serverError(error.message)
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const body = await readJson(req)
    const result = syncRolesSchema.safeParse(body)
    if (!result.success) {
      return badRequest('Invalid payload', result.error.format())
    }

    const { roleIds } = result.data
    const roles = await db.role.findMany({
      where: { role_id: { in: roleIds } },
    })

    await roleService.syncUserRoles(
      id,
      roles.map((r) => r.name)
    )

    return ok({ success: true })
  } catch (error: any) {
    return serverError(error.message)
  }
}
