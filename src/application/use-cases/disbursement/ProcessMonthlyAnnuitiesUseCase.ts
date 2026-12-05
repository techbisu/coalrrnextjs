/**
 * Process Monthly Annuities Use Case (Module 8 - H.1).
 *
 * Sweeps active annuity schedules for due installments, generates annuity
 * disbursement orders, and advances installment tracking.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDisbursementRepository } from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { disbursementConfig } from '@/core/config/disbursement.config'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

export interface ProcessMonthlyAnnuitiesRequest {
  proposal_id?: string
  cutoff_date?: string
  actor: string
}

export interface ProcessMonthlyAnnuitiesResult {
  schedules_evaluated: number
  installments_processed: number
  orders_created: string[]
  total_amount_scheduled: number
}

export class ProcessMonthlyAnnuitiesUseCase
  implements IUseCase<ProcessMonthlyAnnuitiesRequest, ProcessMonthlyAnnuitiesResult> {
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly transactionManager: ITransactionManager = {
      runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),
    }
  ) {}

  async execute(request: ProcessMonthlyAnnuitiesRequest): Promise<Result<ProcessMonthlyAnnuitiesResult>> {
    try {
      const actor = request.actor || 'SYSTEM:annuity_sweep'
      const cutoff = request.cutoff_date ? new Date(request.cutoff_date) : new Date()

      const schedules = await this.disbursementRepository.findAnnuitySchedules(request.proposal_id)
      const activeSchedules = schedules.filter(
        (s) => s.status === disbursementConfig.annuityStatuses.ACTIVE
      )

      const pendingInstallments = await this.disbursementRepository.getPendingAnnuityInstallments()

      const createdOrders: string[] = []
      let processedCount = 0
      let totalAmount = 0

      for (const schedule of activeSchedules) {
        const dueForSchedule = pendingInstallments.filter((inst) => {
          if (inst.schedule_id !== schedule.schedule_id) return false
          const d = new Date(inst.due_date)
          return d <= cutoff
        })

        for (const inst of dueForSchedule) {
          const monthlyAmt = Number(schedule.monthly_amount || 0)

          const orderId = await this.transactionManager.runInTransaction(async (tx) => {
            // Claim the installment first (row-lock + already-paid check) to prevent
            // concurrent annuity sweeps from double-paying the same installment.
            const claimable = await this.disbursementRepository.claimInstallment(
              inst.installment_id,
              tx
            )
            if (!claimable) {
              return null
            }

            const order = await this.disbursementRepository.createOrder({
              proposal_id: request.proposal_id || '00000000-0000-0000-0000-000000000000',
              order_type: disbursementConfig.orderTypes.ANNUITY,
              payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
              payee_citizen: schedule.current_payee_citizen || null,
              payee_pan_hash: schedule.current_payee_pan_hash || null,
              total_amount: monthlyAmt,
              amount_rnr: monthlyAmt,
              status: disbursementConfig.orderStatuses.DRAFT,
              entry_by: actor,
            }, tx)

            await this.disbursementRepository.markInstallmentPaid(
              inst.installment_id,
              order.order_id,
              actor,
              tx
            )

            return order.order_id
          })

          // Skip installments already claimed by a concurrent sweep
          if (orderId === null) continue

          createdOrders.push(orderId)
          processedCount++
          totalAmount += monthlyAmt
        }
      }

      return Ok({
        schedules_evaluated: activeSchedules.length,
        installments_processed: processedCount,
        orders_created: createdOrders,
        total_amount_scheduled: totalAmount,
      })
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
