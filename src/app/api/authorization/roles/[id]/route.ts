import { ok, badRequest, serverError, notFound, readJson } from '@/app/api/_lib'
import { authorizeApi } from '@/authorization/middleware/authorize'
import { roleSchema } from '@/authorization/validators'
import { roleService } from '@/infrastructure/di/Container'
import { db } from '@/lib/db'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const role = await db.role.findUnique({
      where: { role_id: id },
      include: {
        role_has_permission: {
          include: { permission: true },
        },
      },
    })
    if (!role) return notFound('role not found')
    return ok(role)
  } catch (error: any) {
    return serverError(error.message)
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    const body = await readJson(req)
    const result = roleSchema.partial().safeParse(body)
    if (!result.success) {
      return badRequest('Invalid payload', result.error.format())
    }

    const role = await roleService.update(id, result.data)
    return ok(role)
  } catch (error: any) {
    return serverError(error.message)
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi('role.manage')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    await roleService.delete(id)
    return ok({ success: true })
  } catch (error: any) {
    return serverError(error.message)
  }
}
