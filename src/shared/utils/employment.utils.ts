/**
 * Shared domain helpers for employment nominee pools and applications.
 */

/**
 * Normalizes `employment.nominee_pool.application` across Prisma 1:1 relations
 * (`application?` -> single object or null) and legacy/mocked 1:N array shapes.
 */
export function normalizePoolApplications<T = Record<string, any>>(
  application: T | readonly T[] | null | undefined
): T[] {
  if (!application) return []
  if (Array.isArray(application)) {
    return application.filter((item): item is T => item != null)
  }
  return [application as T]
}
