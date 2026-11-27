import { NextRequest } from 'next/server'
import { ok, unauthorized, badRequest, notFound, serverError } from '@/app/api/_lib'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { hasRole } from '@/core/authorization/utils/auth-user-guards'
import { grievanceRepository, withdrawGrievanceUseCase } from '@/infrastructure/di/modules/citizen.di'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || (empUser && (empUser.tenant_id === 'public' || hasRole(empUser, 'citizen')) ? empUser : null)

    if (!activeCitizen?.id) {
      return unauthorized('Authentication required to view grievance')
    }

    const grievance = await grievanceRepository.findById(id)
    if (!grievance) {
      return notFound('Grievance not found')
    }

    if (
      grievance.complainant_citizen_id !== activeCitizen.id &&
      grievance.entry_by !== activeCitizen.id
    ) {
      return unauthorized('Access denied to this grievance')
    }

    return ok(grievance)
  } catch (err: any) {
    return serverError(err.message || 'Internal server error')
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || (empUser && (empUser.tenant_id === 'public' || hasRole(empUser, 'citizen')) ? empUser : null)

    if (!activeCitizen?.id) {
      return unauthorized('Authentication required to update grievance')
    }

    const body = await req.json().catch(() => ({}))
    const { action, reason } = body

    if (action === 'WITHDRAW') {
      const result = await withdrawGrievanceUseCase.execute(id, activeCitizen.id, reason)
      if (!result.isSuccess) {
        return badRequest(result.error)
      }
      return ok(result.value)
    }

    return badRequest('Unsupported grievance action')
  } catch (err: any) {
    return serverError(err.message || 'Internal server error')
  }
}
