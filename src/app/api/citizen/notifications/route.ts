// GET /api/citizen/notifications — Paginated in-app notifications for authenticated citizen
// PATCH /api/citizen/notifications — Mark notification as read or mark all as read
import { ok, badRequest, serverError, unauthorized } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'

export async function GET(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = citizen ? null : await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || empUser

    if (!activeCitizen) {
      return unauthorized('Citizen authentication required to view notifications')
    }

    const { searchParams } = new URL(req.url)
    const countOnlyParam = searchParams.get('countOnly')
    const countOnly = countOnlyParam === '1' || countOnlyParam === 'true'
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10))
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)))
    const skip = (page - 1) * limit

    const citizenId = activeCitizen.id
    const panHash = (activeCitizen as any).pan_hash || ''

    // Query notifications directed to citizen ID, pan_hash, or mobile
    const orConditions: any[] = [{ recipient_id: citizenId }]
    if (panHash) {
      orConditions.push({ recipient_contact: panHash })
    }
    if ((activeCitizen as any).mobile) {
      orConditions.push({ recipient_contact: (activeCitizen as any).mobile })
    }

    if (countOnly) {
      const unreadCount = await db.notification_log.count({
        where: {
          OR: orConditions,
          status: { not: 'READ' },
        },
      })
      return ok({
        success: true,
        unread_count: unreadCount,
      })
    }

    const [notifications, total, unreadCount] = await Promise.all([
      db.notification_log.findMany({
        where: {
          OR: orConditions,
        },
        orderBy: { entry_ts: 'desc' },
        skip,
        take: limit,
      }),
      db.notification_log.count({
        where: {
          OR: orConditions,
        },
      }),
      db.notification_log.count({
        where: {
          OR: orConditions,
          status: { not: 'READ' },
        },
      }),
    ])

    const mapped = notifications.map((n) => {
      let parsedPayload: any = {}
      try {
        parsedPayload = JSON.parse(n.payload)
      } catch {
        parsedPayload = { message: n.payload }
      }

      return {
        id: n.id,
        channel: n.channel,
        title: parsedPayload.title || parsedPayload.subject || 'Statutory Notification',
        message: parsedPayload.message || parsedPayload.body || n.payload,
        status: n.status,
        priority: n.priority,
        created_at: n.entry_ts ? n.entry_ts.toISOString() : new Date().toISOString(),
        read_at: n.read_at ? n.read_at.toISOString() : null,
      }
    })

    return ok({
      success: true,
      notifications: mapped,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
      unread_count: unreadCount,
    })
  } catch (err: any) {
    console.error('[GET /api/citizen/notifications] Error:', err)
    return serverError('Failed to fetch citizen notifications', err.message)
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const citizen = await getCurrentCitizen().catch(() => null)
    const empUser = citizen ? null : await getCurrentUser().catch(() => null)
    const activeCitizen = citizen || empUser

    if (!activeCitizen) {
      return unauthorized('Citizen authentication required to update notifications')
    }

    const body = await req.json().catch(() => ({}))
    const { id, action } = body || {}

    const citizenId = activeCitizen.id
    const panHash = (activeCitizen as any).pan_hash || ''

    const orConditions: any[] = [{ recipient_id: citizenId }]
    if (panHash) {
      orConditions.push({ recipient_contact: panHash })
    }

    if (action === 'mark_read') {
      if (!id) return badRequest('Notification ID required for mark_read')

      await db.notification_log.updateMany({
        where: {
          id,
          OR: orConditions,
        },
        data: {
          status: 'READ',
          read_at: new Date(),
        },
      })

      return ok({ success: true, message: 'Notification marked as read' })
    }

    if (action === 'mark_all_read') {
      await db.notification_log.updateMany({
        where: {
          OR: orConditions,
          status: { not: 'READ' },
        },
        data: {
          status: 'READ',
          read_at: new Date(),
        },
      })

      return ok({ success: true, message: 'All notifications marked as read' })
    }

    return badRequest('Invalid action specified (must be mark_read or mark_all_read)')
  } catch (err: any) {
    console.error('[PATCH /api/citizen/notifications] Error:', err)
    return serverError('Failed to update notification', err.message)
  }
}
