import { ok, serverError } from '@/app/api/_lib'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { permissionService } from '@/infrastructure/di/Container'

export async function GET() {
  const auth = await authorizeApi(['role.manage', 'permission.manage'])
  if (!auth.success) {
    return auth.response
  }

  try {
    const matrix = await permissionService.getMatrix()
    return ok(matrix)
  } catch (error: any) {
    return serverError(error.message)
  }
}
