/**
 * src/application/use-cases/workflow/spine/GetInboxUseCase.ts
 *
 * Clean Architecture Use Case: Paged Workflow Spine Inbox (DEC-40).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import type { ProcessDTO } from '@/core/workflow/spine/types'

export interface GetInboxRequest {
  userId?: number
  userRoles?: string[]
  moduleCode?: string
  state?: string
  claimedOnly?: boolean
  page?: number
  pageSize?: number
}

export interface GetInboxResponse {
  items: ProcessDTO[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export class GetInboxUseCase implements IUseCase<GetInboxRequest, GetInboxResponse> {
  private prisma: any

  constructor(prisma?: any) {
    this.prisma = prisma
  }

  private async getPrisma(): Promise<any> {
    if (this.prisma) return this.prisma
    const { db } = await import('@/lib/db')
    this.prisma = db
    return this.prisma
  }

  async execute(request: GetInboxRequest): Promise<Result<GetInboxResponse>> {
    try {
      const client = await this.getPrisma()
      const page = Math.max(1, request.page ?? 1)
      const pageSize = Math.min(100, Math.max(1, request.pageSize ?? 20))
      const skip = (page - 1) * pageSize

      const where: any = {}

      if (request.moduleCode) {
        where.flow_code = { startsWith: request.moduleCode }
      }

      if (request.state) {
        where.state = request.state
      }

      if (request.claimedOnly && request.userId) {
        where.claimed_by = request.userId
      } else if (request.userId) {
        where.OR = [{ claimed_by: request.userId }, { claimed_by: null }]
      }

      const [rows, total] = await Promise.all([
        client.process.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: { state_entered_at: 'desc' },
        }),
        client.process.count({ where }),
      ])

      const items: ProcessDTO[] = rows.map((r: any) => ({
        id: String(r.id),
        entityType: String(r.entity_type),
        entityId: String(r.entity_id),
        flowCode: String(r.flow_code),
        state: String(r.state),
        claimedBy: r.claimed_by !== null && r.claimed_by !== undefined ? Number(r.claimed_by) : null,
        pendingReview: r.pending_review
          ? typeof r.pending_review === 'string'
            ? JSON.parse(r.pending_review)
            : r.pending_review
          : null,
        stateEnteredAt: r.state_entered_at instanceof Date ? r.state_entered_at : new Date(r.state_entered_at),
        createdAt: r.created_at instanceof Date ? r.created_at : new Date(r.created_at),
      }))

      return Ok({
        items,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize) || 1,
      })
    } catch (err: any) {
      return Fail(`GET_INBOX_FAILED: ${err.message}`)
    }
  }
}
