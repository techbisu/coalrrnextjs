import { ok, badRequest, serverError, unauthorized, readJson } from '@/app/api/_lib'
import { getCurrentUser } from '@/lib/auth'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { adminUserRepository } from '@/infrastructure/di/Container'
import { z } from 'zod'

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
    const profile = await adminUserRepository.getUserProfile(parseInt(user.id, 10))
    if (!profile) return unauthorized()

    return ok({
      user: profile.user,
      scope: profile.scope,
      roles: profile.roles,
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

    const updated = await adminUserRepository.updateProfile(parseInt(user.id, 10), result.data)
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

    const res = await adminUserRepository.changePassword(
      parseInt(user.id, 10),
      result.data.current_password,
      result.data.new_password
    )

    if (!res.success) {
      return badRequest(res.error || 'Failed to update password')
    }

    return ok({ success: true })
  } catch (error: any) {
    return serverError(error.message)
  }
}
