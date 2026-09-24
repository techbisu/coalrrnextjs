import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { ok, serverError, badRequest, unauthorized } from '../_lib'
import { getCurrentUser } from '@/lib/auth'

export async function GET(_req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return unauthorized()
  const user_id = String(user.id)

  try {
    const notifications = await db.notification_log.findMany({
      where: { recipient_id: user_id, channel: 'IN_APP' },
      orderBy: { entry_ts: 'desc' },
      take: 50,
    })

    const unreadCount = notifications.filter(n => n.status !== 'READ').length

    const mapped = notifications.map(n => ({ ...n, entry_ts: n.entry_ts }))
    return ok({ notifications: mapped, unreadCount })
  } catch (e: any) {
    return serverError('Failed to fetch notifications', e.message)
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return unauthorized()
  const user_id = String(user.id)

  try {
    const { id, action } = await req.json()
    if (action === 'mark_read') {
      await db.notification_log.updateMany({
        where: { id, recipient_id: user_id },
        data: { status: 'READ', read_at: new Date() }
      })
      return ok({ success: true })
    }
    
    if (action === 'mark_all_read') {
      await db.notification_log.updateMany({
        where: { recipient_id: user_id, channel: 'IN_APP', status: { not: 'READ' } },
        data: { status: 'READ', read_at: new Date() }
      })
      return ok({ success: true })
    }

    return badRequest('Invalid action')
  } catch (e: any) {
    return serverError('Failed to update notification', e.message)
  }
}

