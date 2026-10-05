import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { cacheInvalidateSchema } from '@/core/authorization/validators'
import { PermissionCache } from '@/core/authorization/cache/PermissionCache'
import { securityConfig } from '@/core/config/security.config'

/**
 * Admin escape hatch for the in-process permission cache.
 *
 * Direct DB grant writes (seeds, manual SQL migrations) bypass the app-level
 * invalidators (RoleService / PrismaRoleRepository), so a stale deny/allow can
 * be served until the cache TTL expires. This endpoint lets a cache
 * administrator drop cached permission contexts immediately:
 *
 *   GET  /api/authorization/cache                      -> { ttl_seconds, entries }
 *   POST /api/authorization/cache { scope: 'all' }     -> invalidate every cached user
 *   POST /api/authorization/cache { scope: 'user', user_id } -> invalidate one user
 *
 * Gated on permission.manage (fallback role.manage; wildcard holders pass) —
 * same gate as the user/role admin routes.
 */

export async function GET() {
  const auth = await authorizeApi('permission.manage')
  if (!auth.success) {
    const authRole = await authorizeApi('role.manage')
    if (!authRole.success) return authRole.response
  }

  try {
    return ok({
      ttl_seconds: securityConfig.permissionCache.ttlSeconds,
      entries: PermissionCache.size,
    })
  } catch (error: any) {
    return serverError(error.message)
  }
}

export async function POST(req: Request) {
  const auth = await authorizeApi('permission.manage')
  if (!auth.success) {
    const authRole = await authorizeApi('role.manage')
    if (!authRole.success) return authRole.response
  }

  try {
    const body = await readJson(req)
    const result = cacheInvalidateSchema.safeParse(body)
    if (!result.success) {
      return badRequest('Invalid payload', result.error.format())
    }

    const { scope } = result.data
    if (scope === 'user') {
      await PermissionCache.invalidate(result.data.user_id)
      return ok({ success: true, scope, user_id: result.data.user_id })
    }

    await PermissionCache.invalidateAll()
    return ok({ success: true, scope })
  } catch (error: any) {
    return serverError(error.message)
  }
}
