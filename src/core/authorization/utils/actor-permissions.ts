import { db } from '@/lib/db'

/**
 * Resolve the set of permission NAMES held by a user (through their roles).
 * Cached per-request via in-memory memo keyed by user id — transitions and
 * permission checks are low-frequency events so a short-lived memo is safe
 * and avoids repeat joins.
 */
const permissionMemo = new Map<string, { at: number; names: Set<string> }>()
const PERMISSION_MEMO_TTL_MS = 5_000

export async function resolveActorPermissionNames(actorUserId: number | string | null | undefined): Promise<Set<string>> {
  if (actorUserId === null || actorUserId === undefined || actorUserId === '') {
    return new Set()
  }
  const key = String(actorUserId)
  const cached = permissionMemo.get(key)
  if (cached && Date.now() - cached.at < PERMISSION_MEMO_TTL_MS) {
    return cached.names
  }

  const [roleRows, directRows] = await Promise.all([
    db.role_has_permission.findMany({
      where: {
        role: {
          model_has_role: {
            some: { model_type: 'user', model_id: key },
          },
        },
      },
      select: { permission: { select: { name: true } } },
    }),
    db.model_has_permission.findMany({
      where: { model_type: 'user', model_id: key },
      select: { permission: { select: { name: true } } },
    }),
  ])
  const names = new Set([
    ...roleRows.map(r => r.permission.name),
    ...directRows.map(d => d.permission.name),
  ])
  permissionMemo.set(key, { at: Date.now(), names })
  return names
}

/** Test helper: clear the permission memo between tests. */
export function clearActorPermissionMemo(): void {
  permissionMemo.clear()
}
