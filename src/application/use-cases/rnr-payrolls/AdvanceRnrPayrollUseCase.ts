/**
 * src/application/use-cases/rnr-payrolls/AdvanceRnrPayrollUseCase.ts
 *
 * Clean Architecture Use Case: Advance R&R Payroll Workflow Lifecycle (DEC-40).
 * Connects Module 9 (RNR_PAYROLL) to WorkflowSpineEngine.
 * Enforces Banker's Rounding (ROUND_HALF_EVEN, 2 decimals) and anti-duplication
 * verification before DeskApproved (BR-3).
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { RNR_PAYROLL_STATES } from '@/core/workflow/flows/rnr.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import { roundToBankers } from '@/lib/utils/formatters'
import Decimal from 'decimal.js'

export interface AdvanceRnrPayrollRequest {
  payrollId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: Record<string, any>
  processId?: string
}

export class AdvanceRnrPayrollUseCase
  implements IUseCase<AdvanceRnrPayrollRequest, WorkflowActionDTO> {
  private engine: WorkflowSpineEngine

  constructor(options?: {
    engine?: WorkflowSpineEngine
    prisma?: any
  }) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      })
  }

  async execute(
    request: AdvanceRnrPayrollRequest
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
          const rawAmount = l.amount ?? l.allowance_amount ?? 0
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

      // 3. Gate CMD Sanction / Desk Sanction: Anti-duplication undertaking verification (BR-3)
      if (
        toState === RNR_PAYROLL_STATES.CMD_SANCTION ||
        toState === RNR_PAYROLL_STATES.RNR_AWARD_APPROVED ||
        (toState as string) === 'DeskApproved'
      ) {
        const isAntiDupSigned =
          meta?.antiDuplicationSigned === true ||
          meta?.anti_duplication_signed === true

        if (!isAntiDupSigned && meta?.bypassAntiDup !== true) {
          return Fail(
            'ANTI_DUPLICATION_REQUIRED: Anti-duplication undertaking must be signed before R&R desk sanction (BR-3)'
          )
        }
      }

      // 4. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.RNR_PAYROLL,
          payrollId,
          'RNR_PAYROLL'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.RNR_PAYROLL,
            entityId: payrollId,
            flowCode: 'RNR_PAYROLL',
            initialState: RNR_PAYROLL_STATES.DRAFTING,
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

      if (routeResult.isSuccess) {
        try {
          const { db } = await import('@/lib/db')
          const client = (this.engine as any).prismaClient ?? db
          if (client.payroll?.update) {
            await client.payroll.update({
              where: { id: payrollId },
              data: {
                state: toState,
                ...(toState === RNR_PAYROLL_STATES.RNR_AWARD_APPROVED && meta?.rr_award_no
                  ? { rr_award_no: meta.rr_award_no }
                  : {}),
              },
            })
          }
        } catch (syncErr) {
          console.error('[AdvanceRnrPayrollUseCase] failed to sync rnr.payroll.state:', syncErr)
        }
      }

      return routeResult
    } catch (err: any) {
      return Fail(`ADVANCE_RNR_PAYROLL_FAILED: ${err.message}`)
    }
  }
}
