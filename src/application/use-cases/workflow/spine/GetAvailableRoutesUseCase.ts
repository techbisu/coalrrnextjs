/**
 * src/application/use-cases/workflow/spine/GetAvailableRoutesUseCase.ts
 *
 * Clean Architecture Use Case: Evaluate Available Transitions & Desk Readiness (DEC-40).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, getAllowedTransitions } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { normalizeModuleCode } from '@/core/config/module-codes.config'
import { RoleHierarchyResolver } from '@/core/authorization/services/RoleHierarchyResolver'
import { isPrivileged } from '@/core/authorization/privilege'
import type { ProcessDTO, StateDefinition, GuardContext } from '@/core/workflow/spine/types'

export interface GetAvailableRoutesRequest {
  processId?: string
  entityType?: string
  entityId?: string
  flowCode?: string
  actorRoles: string[]
  actorPermissions?: string[]
  actorId?: number
}

export interface RouteOptionDTO {
  action: string
  from: string
  to: string
  targetStateLabel: string
  requiredRoles?: string[]
  requiredPermissions?: string[]
  allowed: boolean
  blockedReason?: string
  guardsStatus?: Record<string, { passed: boolean; reason?: string }>
  metadata?: Record<string, unknown>
}

export interface GetAvailableRoutesResponse {
  process: ProcessDTO
  currentState: StateDefinition
  routes: RouteOptionDTO[]
  claim?: {
    isClaimed: boolean
    claimedBy: number | null
    isClaimedByMe: boolean
  }
}

export class GetAvailableRoutesUseCase
  implements IUseCase<GetAvailableRoutesRequest, GetAvailableRoutesResponse>
{
  private engine: WorkflowSpineEngine

  constructor(engine?: WorkflowSpineEngine) {
    this.engine =
      engine ??
      new WorkflowSpineEngine({
        flows: FLOWS as any,
        guards: GUARDS,
      })
  }

  async execute(
    request: GetAvailableRoutesRequest
  ): Promise<Result<GetAvailableRoutesResponse>> {
    try {
      // 1. Resolve Process instance
      let processResult: Result<ProcessDTO>
      if (request.processId) {
        processResult = await this.engine.getProcess(request.processId)
      } else if (request.entityType && request.entityId) {
        processResult = await this.engine.getProcessByEntity(
          request.entityType,
          request.entityId,
          request.flowCode
        )
        if (processResult.isFailure) {
          let targetFlow = request.flowCode
          if (!targetFlow && request.entityType) {
            try {
              targetFlow = normalizeModuleCode(request.entityType)
            } catch {
              // ignore
            }
          }
          if (targetFlow && (FLOWS[targetFlow] || this.engine.getFlow?.(targetFlow))) {
            processResult = await this.engine.createProcess({
              entityType: request.entityType,
              entityId: request.entityId,
              flowCode: targetFlow,
            })
          }
        }
      } else {
        return Fail('INVALID_REQUEST: Either processId or (entityType and entityId) is required')
      }

      if (processResult.isFailure || !processResult.value) {
        return Fail(processResult.error ?? 'Process not found')
      }

      const proc = processResult.value

      // 2. Resolve Flow Definition
      const flow = FLOWS[proc.flowCode] || this.engine.getFlow(proc.flowCode)
      if (!flow) {
        return Fail(`FLOW_NOT_FOUND: Flow "${proc.flowCode}" not registered`)
      }

      const currentStateNode = flow.states[proc.state] ?? {
        code: proc.state,
        label: proc.state,
      }

      // 3. Find outbound edges from current state
      const edges = getAllowedTransitions(flow, proc.state)
      const actorRoles = request.actorRoles ?? []
      const actorPerms = request.actorPermissions ?? []
      const actorId = request.actorId ?? 0
      const privileged = isPrivileged({ permissions: actorPerms, roles: actorRoles })

      // Working Desk Claim Exclusivity check
      const isClaimedByAnother = proc.claimedBy !== null && proc.claimedBy !== actorId && !privileged

      const routes: RouteOptionDTO[] = []

      for (const edge of edges) {
        let allowed = !isClaimedByAnother
        let blockedReason: string | undefined = isClaimedByAnother
          ? `Process is currently claimed by officer #${proc.claimedBy}. Only the claimant can take forward/return/review actions.`
          : undefined
        const guardsStatus: Record<string, { passed: boolean; reason?: string }> = {}

        // Assert Roles
        if (allowed && edge.requiredRoles && edge.requiredRoles.length > 0 && !privileged) {
          const hasRole = RoleHierarchyResolver.satisfiesAnyRole(
            actorRoles,
            edge.requiredRoles,
            actorPerms
          )
          if (!hasRole) {
            allowed = false
            blockedReason = `Actor lacks required role [${edge.requiredRoles.join(', ')}]`
          }
        }

        // Assert Permissions
        if (allowed && edge.requiredPermissions && edge.requiredPermissions.length > 0) {
          const hasPerm =
            isPrivileged({ permissions: actorPerms, roles: actorRoles }) ||
            actorPerms.some((p) => edge.requiredPermissions!.includes(p))
          if (!hasPerm) {
            allowed = false
            blockedReason = `Actor lacks required permission [${edge.requiredPermissions.join(', ')}]`
          }
        }

        // Assert Guards
        if (edge.guards && edge.guards.length > 0) {
          const ctx: GuardContext = {
            entityType: proc.entityType,
            entityId: proc.entityId,
            flowCode: proc.flowCode,
            fromState: proc.state,
            toState: edge.to,
            actorId: request.actorId ?? 0,
            actorRoles,
            actorPermissions: actorPerms,
            edge,
          }

          for (const guardName of edge.guards) {
            const guardFn = GUARDS[guardName]
            if (!guardFn) {
              allowed = false
              blockedReason = `Guard "${guardName}" not implemented in GUARDS`
              guardsStatus[guardName] = { passed: false, reason: blockedReason }
              break
            }

            try {
              const res = await guardFn(ctx)
              guardsStatus[guardName] = { passed: res.passed, reason: res.reason }
              if (!res.passed && allowed) {
                allowed = false
                blockedReason = res.reason ?? `Prerequisite guard "${guardName}" unsatisfied`
              }
            } catch (err: any) {
              allowed = false
              blockedReason = `Guard evaluation error: ${err.message}`
              guardsStatus[guardName] = { passed: false, reason: blockedReason }
            }
          }
        }

        const targetNode = flow.states[edge.to]
        routes.push({
          action: edge.action,
          from: edge.from,
          to: edge.to,
          targetStateLabel: targetNode?.label ?? edge.to,
          requiredRoles: edge.requiredRoles,
          requiredPermissions: edge.requiredPermissions,
          allowed,
          blockedReason,
          guardsStatus: Object.keys(guardsStatus).length > 0 ? guardsStatus : undefined,
          metadata: (edge.metadata ?? {}) as Record<string, unknown>,
        })
      }

      return Ok({
        process: proc,
        currentState: currentStateNode,
        routes,
        claim: {
          isClaimed: proc.claimedBy !== null,
          claimedBy: proc.claimedBy,
          isClaimedByMe: proc.claimedBy !== null && proc.claimedBy === actorId,
        },
      })
    } catch (err: any) {
      return Fail(`GET_AVAILABLE_ROUTES_FAILED: ${err.message}`)
    }
  }
}