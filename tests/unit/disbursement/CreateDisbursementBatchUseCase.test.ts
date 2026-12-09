import { describe, it, expect, vi } from 'vitest'
import { CreateDisbursementBatchUseCase } from '@/application/use-cases/disbursement/CreateDisbursementBatchUseCase'
import type { IDisbursementRepository } from '@/modules/disbursement/interfaces/IDisbursementRepository'
import type { IConvergenceService } from '@/modules/disbursement/interfaces/IConvergenceService'
import { CONVERGENCE_PILLARS } from '@/modules/disbursement/services/ConvergenceService'
import { disbursementConfig } from '@/core/config/disbursement.config'

const PROPOSAL_ID = '11111111-1111-4111-8111-111111111111'

describe('CreateDisbursementBatchUseCase — convergence resolved from the claim record', () => {
  it('rejects an UNVERIFIED claim even when the payload claims convergence', async () => {
    const repository = {
      createOrder: vi.fn(),
      addOrderLines: vi.fn(),
    } as unknown as IDisbursementRepository

    const convergenceService = {
      checkClaim: vi.fn().mockResolvedValue({
        is_converged: false,
        missing_pillars: [CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE],
        details: { claim_unverified: true },
      }),
      checkLine: vi.fn(),
    } as unknown as IConvergenceService

    const mockTx = { runInTransaction: <T>(fn: any) => fn({} as any) } as any

    const useCase = new CreateDisbursementBatchUseCase(repository, mockTx, convergenceService)

    const result = await useCase.execute({
      proposal_id: PROPOSAL_ID,
      order_type: disbursementConfig.orderTypes.LAND,
      payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
      total_amount: 5000,
      entry_by: 'user-1',
      lines: [
        {
          source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
          payroll_id: 'pay-1',
          payroll_line_id: 'line-1',
          claim_id: 'claim-unverified',
          covers_land: true,
          amount: 5000,
          award_state: 'AWARD_PUBLISHED',
          claim_state: 'PAYMENT_ELIGIBLE',
          possession_status: 'TAKEN',
          census_state: 'LOCKED',
        },
      ],
    })

    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain(CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE)
    expect(convergenceService.checkClaim).toHaveBeenCalledWith('claim-unverified')
    expect(repository.createOrder).not.toHaveBeenCalled()
  })
})
