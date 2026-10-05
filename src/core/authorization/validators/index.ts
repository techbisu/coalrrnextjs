import { z } from 'zod'

export const roleSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  display_name: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  guard_name: z.string().default('web'),
})

export const permissionSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  display_name: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  module: z.string().nullable().optional(),
  group: z.string().nullable().optional(),
  guard_name: z.string().default('web'),
})

export const syncRolesSchema = z.object({
  roleIds: z.array(z.string()),
})

export const syncPermissionsSchema = z.object({
  permissionIds: z.array(z.string()),
})

/** POST /api/authorization/cache — invalidate the permission cache for one user or everyone. */
export const cacheInvalidateSchema = z.discriminatedUnion('scope', [
  z.object({
    scope: z.literal('user'),
    user_id: z.string().min(1, 'user_id is required for scope "user"'),
  }),
  z.object({
    scope: z.literal('all'),
  }),
])
