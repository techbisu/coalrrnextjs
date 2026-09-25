import { ok, badRequest, serverError, unauthorized, readJson } from '@/app/api/_lib'
import { getCurrentUser } from '@/lib/auth'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { db } from '@/lib/db'
import { z } from 'zod'
import bcrypt from 'bcrypt'

const updateProfileSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  designation: z.string().optional().or(z.literal('')),
  mobile: z.string().optional().or(z.literal('')),
  email: z.string().email().optional().or(z.literal('')),
})

const changePasswordSchema = z.object({
  current_password: z.string().min(1, 'Current password is required'),
  new_password: z.string().min(8, 'Password must be at least 8 characters'),
})

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12)
}

export async function GET() {
  const user = await getCurrentUser()
  if (!user) {
    const citizen = await getCurrentCitizen()
    if (citizen) {
      return ok({
        user: {
          id: citizen.id,
          name: citizen.full_name,
          full_name: citizen.full_name,
          pan_number: citizen.pan_number,
          pan_last4: citizen.pan_last4,
          pan_hash: citizen.pan_hash,
          owner_id: citizen.owner_id,
          father_husband_name: citizen.father_husband_name,
          gender: citizen.gender,
          date_of_birth: citizen.date_of_birth,
          mobile: citizen.mobile,
          kyc_status: citizen.kyc_status,
          is_citizen: true,
        },
        roles: [{ role_id: 999, name: 'citizen', display_name: 'Citizen' }],
      })
    }
    return unauthorized()
  }

  try {
    const fullUser = await db.user.findUnique({
      where: { user_id: parseInt(user.id, 10) },
      select: {
        user_id: true, name: true, email: true, mobile: true,
        designation: true, tenant_id: true,
        entry_ts: true,
      }
    })

    // Load active scope
    const activeScope = await db.user_org_scope.findFirst({
      where: { user_id: parseInt(user.id, 10), effective_to: null },
      include: {
        area: { select: { area_cd: true, area_en: true } },
        mine: { select: { mine_cd: true, mine_en: true } },
      },
      orderBy: { effective_from: 'desc' }
    })

    // Load assigned roles
    const assignedRoles = await db.model_has_role.findMany({
      where: { model_id: user.id.toString(), model_type: 'user' },
      include: { role: { select: { role_id: true, name: true, display_name: true } } }
    })

    return ok({
      user: fullUser,
      scope: activeScope,
      roles: assignedRoles.map(r => r.role),
    })
  } catch (error: any) {
    return serverError(error.message)
  }
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser()
  if (!user) return ok({ error: 'Unauthorized' })

  try {
    const body = await readJson(req)
    const result = updateProfileSchema.safeParse(body)
    if (!result.success) return badRequest('Validation failed', result.error.format())

    const updated = await db.user.update({
      where: { user_id: parseInt(user.id, 10) },
      data: {
        name: result.data.name,
        designation: result.data.designation || null,
        mobile: result.data.mobile || null,
        email: result.data.email || null,
        updt_ts: new Date(),
      },
      select: { user_id: true, name: true, email: true, mobile: true, designation: true }
    })

    return ok({ user: updated })
  } catch (error: any) {
    return serverError(error.message)
  }
}

export async function PUT(req: Request) {
  const user = await getCurrentUser()
  if (!user) return ok({ error: 'Unauthorized' })

  try {
    const body = await readJson(req)
    const result = changePasswordSchema.safeParse(body)
    if (!result.success) return badRequest('Validation failed', result.error.format())

    // Verify current password
    const dbUser = await db.user.findUnique({ where: { user_id: parseInt(user.id, 10) }, select: { password_hash: true } })
    if (!dbUser || !dbUser.password_hash) return badRequest('User not found or password not set')

    const isValid = await bcrypt.compare(result.data.current_password, dbUser.password_hash)
    if (!isValid) {
      return badRequest('Current password is incorrect')
    }

    const newPasswordHash = await hashPassword(result.data.new_password)
    await db.user.update({
      where: { user_id: parseInt(user.id, 10) },
      data: { password_hash: newPasswordHash, updt_ts: new Date() }
    })

    return ok({ success: true })
  } catch (error: any) {
    return serverError(error.message)
  }
}
