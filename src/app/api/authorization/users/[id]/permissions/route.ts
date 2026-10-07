import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { syncPermissionsSchema } from '@/authorization/validators'
import { permissionRepository } from '@/infrastructure/di/Container'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('permission.manage')
  if (!auth.success) {
    const authRole = await authorizeApi('role.manage')
    if (!authRole.success) return authRole.response
  }

  try {
    const { id } = await params
    const permissions = await permissionRepository.findByUser(id)
    return ok(permissions)
  } catch (error: any) {
    return serverError(error.message)
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('permission.manage')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const body = await readJson(req)
    const result = syncPermissionsSchema.safeParse(body)
    if (!result.success) {
      return badRequest('Invalid payload', result.error.format())
    }

    const { permissionIds } = result.data
    await permissionRepository.syncUserPermissions(id, permissionIds)

    return ok({ success: true })
  } catch (error: any) {
    return serverError(error.message)
  }
}
