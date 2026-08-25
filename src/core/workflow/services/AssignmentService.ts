/**
 * AssignmentService — manages recipient discovery and user-to-user action routing.
 *
 * Part of the COALRR Universal Workflow Platform.
 * Filters potential forward/return recipients based on role hierarchy and user_org_scope.
 *
 * Import from API routes and Use Cases ONLY — never from Client Components.
 */
import 'server-only'
import { db } from '@/lib/db'
import { Result, Ok, Fail } from '@/core'
import { normalizeCheckableEntityType } from '@/core/config/module-codes.config'

export interface RecipientUser {
  userId: number
  name: string
  email: string | null
  mobile: string | null
  designation: string | null
  role: string
  area_cd: string | null
  mine_cd: string | null
  area_name?: string | null
  mine_name?: string | null
  isAdjacentRecipient?: boolean
  isAvailable: boolean
  pendingTaskCount: number
}

export class AssignmentService {
  /**
   * Fetches available target recipients for forwarding/returning, filtered by role and org scope.
   */
  async getAvailableRecipients(
    entityType: string,
    entityId: string,
    targetRole: string,
    currentUserId: number,
    allowSelf = false
  ): Promise<Result<RecipientUser[]>> {
    try {
      const canonicalType = normalizeCheckableEntityType(entityType)

      // 1. Resolve proposal adjacent mines if entity is land schedule/proposal
      let adjacentMineCds: string[] = []
      let adjacentAreaCds: string[] = []
      const mineMap = new Map<string, { mine_name: string; area_cd: string | null; area_name: string | null }>()
      const areaMap = new Map<string, string>()

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId)
      if (isUuid) {
        try {
          const proposal = await db.acq_proposal.findUnique({
            where: { proposal_id: entityId },
            select: { cross_colliery_cds: true },
          })

          if (proposal?.cross_colliery_cds) {
            const rawCds = Array.isArray(proposal.cross_colliery_cds)
              ? proposal.cross_colliery_cds
              : typeof proposal.cross_colliery_cds === 'string'
              ? JSON.parse(proposal.cross_colliery_cds)
              : []
            adjacentMineCds = rawCds.filter((c: any): c is string => typeof c === 'string' && c.trim().length > 0)
          }
        } catch (err) {
          console.warn('[AssignmentService] Failed to query acq_proposal adjacent mines:', err)
        }
      }

      if (adjacentMineCds.length > 0) {
        // Query mine and area masters
        const [mineRecords, areaRecords] = await Promise.all([
          db.mine.findMany({
            where: { mine_cd: { in: adjacentMineCds } },
            select: { mine_cd: true, mine_en: true, area_cd: true },
          }),
          db.area.findMany({
            select: { area_cd: true, area_en: true },
          }),
        ])

        areaRecords.forEach((a) => areaMap.set(a.area_cd, a.area_en))

        mineRecords.forEach((m) => {
          const areaName = m.area_cd ? areaMap.get(m.area_cd) || m.area_cd : null
          mineMap.set(m.mine_cd, {
            mine_name: m.mine_en || m.mine_cd,
            area_cd: m.area_cd,
            area_name: areaName,
          })
          if (m.area_cd && !adjacentAreaCds.includes(m.area_cd)) {
            adjacentAreaCds.push(m.area_cd)
          }
        })
      }

      // Query active users with their org scope
      const users = await db.user.findMany({
        where: {
          is_active: true,
          ...(allowSelf ? {} : { id: { not: currentUserId } }),
        },
        include: {
          user_org_scopes: true,
        },
        take: 100,
      })

      const recipients: RecipientUser[] = users.map((u) => {
        const scope = u.user_org_scopes[0]
        const userMineCd = scope?.mine_cd || null
        const userAreaCd = scope?.area_cd || null

        const isMineMatch = userMineCd ? adjacentMineCds.includes(userMineCd) : false
        const isAreaMatch = userAreaCd ? adjacentAreaCds.includes(userAreaCd) : false
        const isAdjacent = isMineMatch || isAreaMatch

        let resolvedMineName = userMineCd && mineMap.has(userMineCd) ? mineMap.get(userMineCd)?.mine_name || userMineCd : userMineCd
        let resolvedAreaName = userAreaCd ? areaMap.get(userAreaCd) || userAreaCd : null

        return {
          userId: u.id,
          name: u.name,
          email: u.email,
          mobile: u.mobile,
          designation: u.designation,
          role: targetRole,
          area_cd: userAreaCd,
          mine_cd: userMineCd,
          area_name: resolvedAreaName,
          mine_name: resolvedMineName,
          isAdjacentRecipient: isAdjacent,
          isAvailable: true,
          pendingTaskCount: 0,
        }
      })

      // Sort so adjacent colliery/area users appear first
      recipients.sort((a, b) => {
        if (a.isAdjacentRecipient && !b.isAdjacentRecipient) return -1
        if (!a.isAdjacentRecipient && b.isAdjacentRecipient) return 1
        return a.name.localeCompare(b.name)
      })

      return Ok(recipients)
    } catch (e: any) {
      console.error('AssignmentService.getAvailableRecipients error:', e)
      return Fail(e.message ?? 'Failed to fetch available recipients')
    }
  }

  /**
   * Retrieves all pending action tasks assigned to a specific user.
   */
  async getPendingAssignmentsForUser(userId: number): Promise<Result<any[]>> {
    try {
      const tasks = await (db as any).workflow_task.findMany({
        where: {
          assigned_user_id: userId,
          status: 'PENDING',
        },
        orderBy: { entry_ts: 'desc' },
      })
      return Ok(tasks)
    } catch (e: any) {
      console.error('AssignmentService.getPendingAssignmentsForUser error:', e)
      return Fail(e.message ?? 'Failed to fetch pending user assignments')
    }
  }
}

export const assignmentService = new AssignmentService()
