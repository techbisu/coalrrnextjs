import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { syncPermissionsSchema } from '@/authorization/validators'
import { roleRepository } from '@/infrastructure/di/Container'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const permissions = await roleRepository.getPermissionsByRoleId(id)
    return ok(permissions)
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
    const result = syncPermissionsSchema.safeParse(body)
    if (!result.success) {
      return badRequest('Invalid payload', result.error.format())
    }

    const { permissionIds } = result.data
    await roleRepository.syncPermissions(id, permissionIds)

    return ok({ success: true })
  } catch (error: any) {
    return serverError(error.message)
  }
}
