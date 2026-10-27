import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { roleSchema } from '@/authorization/validators'
import { roleService } from '@/infrastructure/di/Container'

export async function GET() {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const roles = await roleService.list()
    return ok(roles)
  } catch (error: any) {
    return serverError(error.message)
  }
}

export async function POST(req: Request) {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const body = await readJson(req)
    const result = roleSchema.safeParse(body)
    if (!result.success) {
      return badRequest('Invalid payload', result.error.format())
    }

    const role = await roleService.create(result.data)
    return ok(role)
  } catch (error: any) {
    return serverError(error.message)
  }
}
