/**
 * src/application/use-cases/workflow/spine/GetInboxUseCase.ts
 *
 * Clean Architecture Use Case: Paged Workflow Spine Inbox (DEC-40).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import type { ProcessDTO } from '@/core/workflow/spine/types'
import { resolveFlow } from '@/core/workflow/spine/registry'
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'
import { isPrivileged } from '@/core/authorization/privilege'

export interface GetInboxRequest {
  userId?: number
  userRoles?: string[]
  userPermissions?: string[]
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

function isRoleAllowedForProcess(
  proc: any,
  userRoles: string[],
  userPermissions: string[] = []
): boolean {
  if (isPrivileged({ roles: userRoles, permissions: userPermissions })) return true
  const roles = (userRoles || []).filter(Boolean).map(String)
  if (roles.length === 0 && userPermissions.length === 0) return true

  let flow: any = null
  try { flow = resolveFlow(proc.flow_code) } catch { return true }
  if (!flow) return true

  const stateDef = flow.states?.[proc.state]
  if (
    stateDef?.assignedRole &&
    RoleHierarchyResolver.satisfiesAnyRole(roles, [String(stateDef.assignedRole)], userPermissions)
  ) {
    return true
  }

  const outgoing = (flow.transitions || []).filter((t: any) => t.from === proc.state)
  if (outgoing.length === 0) return false
  return outgoing.some((t: any) =>
    RoleHierarchyResolver.satisfiesAnyRole(roles, t.requiredRoles ?? [], userPermissions)
  )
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
        // DB-level prefix filter (mock-compatible); refined to exact-ish in-memory below
        where.flow_code = { startsWith: request.moduleCode }
      }

      if (request.state) {
        where.state = request.state
      }

      if (request.claimedOnly && request.userId) {
        where.claimed_by = request.userId
      } else if (request.userId) {
        where.OR = where.OR
          ? [...where.OR, { claimed_by: request.userId }, { claimed_by: null }]
          : [{ claimed_by: request.userId }, { claimed_by: null }]
      }

      const [rows, total] = await Promise.all([
        client.process.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: { state_entered_at: 'desc' },
          include: { claimed_by_user: { select: { user_id: true, name: true, email: true } } },
        }),
        client.process.count({ where }),
      ])

      // Exact-ish module matching: == moduleCode OR startsWith moduleCode_ (avoids prefix collisions)
      let moduleFilteredRows = rows
      if (request.moduleCode) {
        const mc = String(request.moduleCode)
        moduleFilteredRows = rows.filter((r: any) => {
          const fc = String(r.flow_code)
          return fc === mc || fc.startsWith(mc + '_')
        })
      }

      let filteredRows = moduleFilteredRows
      const userRoles = request.userRoles || []
      const userPermissions = request.userPermissions || []
      const isDeskTasks = !request.claimedOnly && request.userId !== undefined

      // Role-aware filtering for the unclaimed desk queue
      if (isDeskTasks) {
        filteredRows = moduleFilteredRows.filter((r: any) => {
          if (r.claimed_by !== null && r.claimed_by !== undefined) {
            // claimed items: only show if claimed by me
            return Number(r.claimed_by) === Number(request.userId)
          }
          return isRoleAllowedForProcess(r, userRoles, userPermissions)
        })
      }

      const items: ProcessDTO[] = filteredRows.map((r: any) => {
        const entityType = String(r.entity_type)
        const entityId = String(r.entity_id)
        const flowCode = String(r.flow_code)
        const state = String(r.state)
        const flow = resolveFlow(flowCode)
        const stateDef = flow?.states?.[state]

        const isTerminal = Boolean(stateDef?.isTerminal)

        return {
          id: String(r.id),
          entityType,
          entityId,
          flowCode,
          state,
          claimedBy: r.claimed_by !== null && r.claimed_by !== undefined ? Number(r.claimed_by) : null,
          claimedByName: r.claimed_by_user?.name ?? null,
          claimedByEmail: r.claimed_by_user?.email ?? null,
          isTerminal,
          pendingReview: r.pending_review
            ? typeof r.pending_review === 'string'
              ? JSON.parse(r.pending_review)
              : r.pending_review
            : null,
          stateEnteredAt: r.state_entered_at instanceof Date ? r.state_entered_at : new Date(r.state_entered_at),
          createdAt: r.created_at instanceof Date ? r.created_at : new Date(r.created_at),
          // Enriched fields (best-effort; fall back to raw codes)
          businessCode: null,
          entityTypeLabel: entityType,
          flowLabel: flow?.flowCode ?? flowCode,
          stateLabel: stateDef?.label ?? state,
        }
      })

      const effectiveTotal = (request.moduleCode && !isDeskTasks) ? moduleFilteredRows.length : (isDeskTasks ? filteredRows.length : total)
      return Ok({
        items,
        total: effectiveTotal,
        page,
        pageSize,
        totalPages: Math.ceil(effectiveTotal / pageSize) || 1,
      })
    } catch (err: any) {
      return Fail(`GET_INBOX_FAILED: ${err.message}`)
    }
  }
}
