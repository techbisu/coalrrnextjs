/**
 * src/application/use-cases/workflow/spine/CheckReadinessUseCase.ts
 *
 * Clean Architecture Use Case: Evaluate Statutory Readiness Gates (DEC-40).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, getAllowedTransitions } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { normalizeModuleCode } from '@/core/config/module-codes.config'
import { isForwardTransition } from '@/shared/utils/workflow-action.utils'
import type { ProcessDTO, GuardContext } from '@/core/workflow/spine/types'

export interface CheckReadinessRequest {
  processId?: string
  entityType?: string
  entityId?: string
  flowCode?: string
  actorId?: number
  actorRoles?: string[]
}

export interface GateEvaluationResult {
  gate: string
  name: string
  passed: boolean
  reason?: string
  metadata?: Record<string, unknown>
}

export interface CheckReadinessResponse {
  processId: string
  flowCode: string
  state: string
  isReady: boolean
  forwardTargetState?: string
  gates: GateEvaluationResult[]
}

export class CheckReadinessUseCase
  implements IUseCase<CheckReadinessRequest, CheckReadinessResponse>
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

  async execute(request: CheckReadinessRequest): Promise<Result<CheckReadinessResponse>> {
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
            let initialState: string | undefined = undefined

            try {
              const client =
                (this.engine as any).prismaClient ??
                (this.engine as any).getSharedClient?.() ??
                (await import('@/lib/db')).db
              const normFlow = (targetFlow || '').toUpperCase()
              const normType = (request.entityType || '').toLowerCase()

              if (
                normFlow === 'EMPLOYMENT_APP' ||
                normType === 'employment_application' ||
                normType === 'employment_app'
              ) {
                if (client?.application?.findUnique) {
                  let app = await client.application.findUnique({
                    where: { application_id: request.entityId },
                    select: { state: true },
                  })
                  if (!app) {
                    app = await client.application.findUnique({
                      where: { application_code: request.entityId },
                      select: { state: true },
                    })
                  }
                  if (app?.state) {
                    initialState = app.state
                  }
                }
              } else if (normFlow.includes('PAYROLL') || normType.includes('payroll')) {
                if (client?.compensation_payroll?.findUnique) {
                  const payroll = await client.compensation_payroll.findUnique({
                    where: { id: request.entityId },
                    select: { state: true },
                  })
                  if (payroll?.state) {
                    initialState = payroll.state
                  }
                }
              } else if (normFlow === 'FORM_I_CLAIM' || normType === 'form_i_claim') {
                if (client?.form_i_claim?.findUnique) {
                  const claim = await client.form_i_claim.findUnique({
                    where: { claim_id: request.entityId },
                    select: { status: true },
                  })
                  if (claim?.status) {
                    initialState = claim.status
                  }
                }
              }
            } catch {
              // Non-blocking fallback to default flow.initialState
            }

            processResult = await this.engine.createProcess({
              entityType: request.entityType,
              entityId: request.entityId,
              flowCode: targetFlow,
              initialState,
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
      const flow = FLOWS[proc.flowCode]
      if (!flow) {
        return Fail(`FLOW_NOT_FOUND: Flow "${proc.flowCode}" not registered`)
      }

      // 3. Find candidate forward transitions (exclude returns, rejections, escalations, and advisory edges)
      const forwardEdges = getAllowedTransitions(flow, proc.state).filter((t) =>
        isForwardTransition(t)
      )

      const targetState = forwardEdges[0]?.to
      const guardNames = new Set<string>()

      for (const edge of forwardEdges) {
        if (edge.guards) {
          for (const g of edge.guards) {
            guardNames.add(g)
          }
        }
      }

      // If no specific guards were explicitly attached to the edge, evaluate standard statutory gates
      if (guardNames.size === 0) {
        guardNames.add('checklistComplete')
        guardNames.add('documentsSigned')
      }

      const guardCtx: GuardContext = {
        entityType: proc.entityType,
        entityId: proc.entityId,
        flowCode: proc.flowCode,
        fromState: proc.state,
        toState: targetState ?? proc.state,
        actorId: request.actorId ?? 0,
        actorRoles: request.actorRoles ?? [],
        edge: forwardEdges[0],
      }

      const gates: GateEvaluationResult[] = []
      let allPassed = true

      for (const guardName of guardNames) {
        const guardFn = GUARDS[guardName]
        if (!guardFn) {
          allPassed = false
          gates.push({
            gate: guardName,
            name: guardName,
            passed: false,
            reason: `Guard "${guardName}" is not registered in GUARDS registry`,
          })
          continue
        }

        try {
          const res = await guardFn(guardCtx)
          if (!res.passed) {
            allPassed = false
          }
          gates.push({
            gate: guardName,
            name: guardName,
            passed: res.passed,
            reason: res.reason,
            metadata: res.metadata,
          })
        } catch (err: any) {
          allPassed = false
          gates.push({
            gate: guardName,
            name: guardName,
            passed: false,
            reason: `Guard evaluation error: ${err.message}`,
          })
        }
      }

      return Ok({
        processId: proc.id,
        flowCode: proc.flowCode,
        state: proc.state,
        isReady: allPassed,
        forwardTargetState: targetState,
        gates,
      })
    } catch (err: any) {
      return Fail(`CHECK_READINESS_FAILED: ${err.message}`)
    }
  }
}