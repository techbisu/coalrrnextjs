import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { syncRolesSchema } from '@/authorization/validators'
import { roleService } from '@/infrastructure/di/Container'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const roles = await roleService.getUserRoles(id)
    return ok(roles)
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
    await roleService.setUserRoles(id, roleIds)

    return ok({ success: true })
  } catch (error: any) {
    return serverError(error.message)
  }
}
