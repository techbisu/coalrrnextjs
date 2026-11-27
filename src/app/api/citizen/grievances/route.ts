import { NextRequest } from 'next/server'
import { ok, unauthorized, badRequest, serverError } from '@/app/api/_lib'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { hasRole } from '@/core/authorization/utils/auth-user-guards'
import { submitGrievanceSchema } from '@/shared/schemas/citizen-grievance.schema'
import { submitGrievanceUseCase, getCitizenGrievancesUseCase } from '@/infrastructure/di/modules/citizen.di'

export async function GET() {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || (empUser && (empUser.tenant_id === 'public' || hasRole(empUser, 'citizen')) ? empUser : null)

    if (!activeCitizen?.id) {
      return unauthorized('Authentication required to view grievances')
    }

    const result = await getCitizenGrievancesUseCase.execute(activeCitizen.id)
    if (!result.isSuccess) {
      return serverError(result.error)
    }

    return ok(result.value)
  } catch (err: any) {
    return serverError(err.message || 'Internal server error')
  }
}

export async function POST(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || (empUser && (empUser.tenant_id === 'public' || hasRole(empUser, 'citizen')) ? empUser : null)

    if (!activeCitizen?.id) {
      return unauthorized('Authentication required to submit grievance')
    }

    const body = await req.json().catch(() => ({}))
    const parsed = submitGrievanceSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Validation failed', parsed.error.format())
    }

    const citizenName =
      (activeCitizen as any).full_name ||
      (activeCitizen as any).name ||
      (activeCitizen as any).username ||
      'Citizen Claimant'

    const result = await submitGrievanceUseCase.execute(parsed.data, {
      citizenId: activeCitizen.id,
      citizenName,
    })

    if (!result.isSuccess) {
      return badRequest(result.error)
    }

    return ok(result.value)
  } catch (err: any) {
    return serverError(err.message || 'Internal server error')
  }
}
