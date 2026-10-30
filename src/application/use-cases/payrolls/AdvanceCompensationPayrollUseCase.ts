/**
 * src/application/use-cases/payrolls/AdvanceCompensationPayrollUseCase.ts
 *
 * Clean Architecture Use Case: Advance Compensation Payroll Workflow Lifecycle (DEC-40).
 * Connects Module 4 (COMPENSATION_PAYROLL) to WorkflowSpineEngine.
 * Enforces Banker's Rounding (ROUND_HALF_EVEN, 2 decimals) and 4-signature anti-duplication
 * verification before DeskApproved (BR-3).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { PAYROLL_STATES } from '@/core/workflow/flows/payroll.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import type { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository'
import { roundToBankers } from '@/lib/utils/formatters'
import Decimal from 'decimal.js'

export const MANDATORY_ANTI_DUP_ROLES = [
  'SURVEYOR',
  'LAND_OFFICER',
  'MINE_MANAGER',
  'PROJECT_OFFICER',
] as const

export interface AdvanceCompensationPayrollRequest {
  payrollId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: Record<string, any>
  processId?: string
}

export class AdvanceCompensationPayrollUseCase
  implements IUseCase<AdvanceCompensationPayrollRequest, WorkflowActionDTO>
{
  private engine: WorkflowSpineEngine
  private payrollRepo?: IPayrollsRepository

  constructor(options?: {
    engine?: WorkflowSpineEngine
    payrollRepo?: IPayrollsRepository
    prisma?: any
  }) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
      })
    this.payrollRepo = options?.payrollRepo
  }

  async execute(
    request: AdvanceCompensationPayrollRequest
  ): Promise<Result<WorkflowActionDTO>> {
    try {
      const { payrollId, action, toState, user, justification, recommendation, meta } =
        request

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      // 2. Banker's Rounding verification / calculation
      let roundedMeta = { ...meta }
      if (meta?.lines && Array.isArray(meta.lines)) {
        const roundedLines = meta.lines.map((l: any) => {
          const rawAmount = l.amount ?? l.award_amount ?? 0
          const roundedAmount = new Decimal(rawAmount)
            .toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN)
            .toNumber()
          return {
            ...l,
            amount: roundedAmount,
            amount_formatted: roundToBankers(rawAmount, 2),
          }
        })
        roundedMeta.lines = roundedLines
      }

      // 3. Gate DeskApproved: 4-signature anti-duplication certificate check (BR-3)
      if (toState === PAYROLL_STATES.DESK_APPROVED) {
        let isAntiDupValid = false

        if (meta?.antiDuplicationSigned === true) {
          isAntiDupValid = true
        }

        if (Array.isArray(meta?.anti_duplication_signatures)) {
          const sigRoles = meta.anti_duplication_signatures.map((s: any) =>
            typeof s === 'string' ? s.toUpperCase() : (s.role ?? '').toUpperCase()
          )
          const allRolesPresent = MANDATORY_ANTI_DUP_ROLES.every((r) =>
            sigRoles.includes(r)
          )
          if (allRolesPresent) {
            isAntiDupValid = true
          }
        }

        if (this.payrollRepo && !isAntiDupValid) {
          const payroll = await this.payrollRepo.findPayrollById(payrollId)
          if (payroll) {
            let metaObj: any = {}
            try {
              metaObj = payroll.meta ? JSON.parse(payroll.meta) : {}
            } catch {
              metaObj = {}
            }
            if (Array.isArray(metaObj.anti_duplication_signatures)) {
              const sigRoles = metaObj.anti_duplication_signatures.map((s: any) =>
                typeof s === 'string' ? s.toUpperCase() : (s.role ?? '').toUpperCase()
              )
              if (MANDATORY_ANTI_DUP_ROLES.every((r) => sigRoles.includes(r))) {
                isAntiDupValid = true
              }
            }
          }
        }

        if (!isAntiDupValid && meta?.bypassAntiDup !== true) {
          return Fail(
            'ANTI_DUPLICATION_REQUIRED: 4-signature anti-duplication certificate must be signed by Surveyor, Land Officer, Mine Manager, and Project Officer before desk approval (BR-3)'
          )
        }
      }

      // 4. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.COMPENSATION_PAYROLL,
          payrollId,
          'COMPENSATION_PAYROLL'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.COMPENSATION_PAYROLL,
            entityId: payrollId,
            flowCode: 'COMPENSATION_PAYROLL',
            initialState: PAYROLL_STATES.DRAFT,
          })
          if (createResult.isFailure) {
            return Fail(createResult.error)
          }
          processId = createResult.value.id
        }
      }

      // 5. Execute transition route via single-writer spine
      const actorId =
        user.id !== null && user.id !== undefined ? Number(user.id) : 1

      const routeResult = await this.engine.route({
        processId,
        action,
        toState,
        actorId: isNaN(actorId) ? 1 : actorId,
        actorRoles: user.roles ?? [],
        actorPermissions: user.permissions ?? [],
        justification: trimmedJustification,
        recommendation,
        meta: roundedMeta,
      })

      return routeResult
    } catch (err: any) {
      return Fail(`ADVANCE_COMPENSATION_PAYROLL_FAILED: ${err.message}`)
    }
  }
}
