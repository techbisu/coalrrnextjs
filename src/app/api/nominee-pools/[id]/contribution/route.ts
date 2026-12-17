import { ok, badRequest, serverError, readJson } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { submitFormAUseCase, revokeContributionUseCase } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasRole, hasPermission } from '@/core/authorization/utils/auth-user-guards'
import { AddContributionSchema, RevokeContributionSchema } from '@/shared/schemas/nominee-pool.schema'
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['pool.contribute', 'citizen.formA.submit'])
    if (!auth.success) return auth.response

    const { id } = await params
    const body = (await readJson<Record<string, any>>(req)) || {}
    
    const parsed = AddContributionSchema.safeParse({ ...(typeof body === 'object' && body !== null ? body : {}), pool_id: id })
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message || 'validation.invalid_input')
    }

    const result = await submitFormAUseCase.execute({ ...parsed.data, pool_id: id, actor_id: auth.user.id })
    if (!result.isSuccess) {
      return badRequest(String(result.error))
    }

    return ok(result.value, { status: 201 })
  } catch (e) {
    return serverError('Failed to create contribution', e instanceof Error ? e.message : String(e))
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi('pool.revoke_contribution')
    if (!auth.success) return auth.response

    // BR-23: staff project/unit/area org-scope authorization
    const userRoles = auth.user?.roles ?? []
    const userPerms = auth.user?.permissions ?? []
    const isStaffPrivileged = hasRole(auth.user, 'GM_LRE') || hasRole(auth.user, 'LAND_OFFICER_LRE') || hasPermission(auth.user, 'pool.revoke_contribution')
    if (!isStaffPrivileged && !RoleHierarchyResolver.satisfiesAnyRole(userRoles, ['GM_LRE', 'LAND_OFFICER_LRE', 'AREA_LAND_OFFICER'], userPerms)) {
      return badRequest('UNAUTHORIZED_ROLE: GM_LRE, LAND_OFFICER_LRE, AREA_LAND_OFFICER, or pool.revoke_contribution permission required')
    }

    const { id } = await params
    const body = await readJson(req)
    const parsed = RevokeContributionSchema.safeParse(body)
    
    if (!parsed.success) {
      return badRequest(parsed.error.issues[0]?.message || 'validation.invalid_input')
    }

    const result = await revokeContributionUseCase.execute({ 
      contribution_id: parsed.data.contribution_id, 
      reason: parsed.data.reason, 
      actor_id: auth.user.id,
      pool_id: id,
    })
    
    if (!result.isSuccess) {
      return badRequest(String(result.error))
    }

    return ok({ message: 'Contribution revoked' })
  } catch (e) {
    return serverError('Failed to revoke contribution', e instanceof Error ? e.message : String(e))
  }
}
