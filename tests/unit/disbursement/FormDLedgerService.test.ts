import { describe, expect, it, vi } from 'vitest'
import { FormDLedgerService } from '@/modules/disbursement/services/FormDLedgerService'
import type { IDisbursementRepository, AppendLedgerEntryDTO } from '@/modules/disbursement/interfaces/IDisbursementRepository'

const { queryRaw } = vi.hoisted(() => ({
  queryRaw: vi.fn((..._args: any[]) => { throw new Error('direct ledger SQL is forbidden in this unit path') }),
}))
vi.mock('@/lib/db', () => ({ db: { $queryRaw: queryRaw } }))

describe('FormDLedgerService database append path', () => {
  it('delegates ledger creation to appendLedgerEntry with the payroll source key', async () => {
    const appendLedgerEntry = vi.fn(async (data: AppendLedgerEntryDTO) => ({
      success: true,
      entry_id: 'ledger-1',
      already_paid: false,
    }))
    const repository = { appendLedgerEntry } as unknown as IDisbursementRepository
    const service = new FormDLedgerService(repository)

    const result = await service.recordTransaction({
      batch_id: '11111111-1111-4111-8111-000000000001',
      line_id: 'order-line-1',
      payroll_line_id: 'payroll-line-1',
      amount: '100.00',
      ifsc: 'SBIN0001234',
      beneficiary_name: 'Beneficiary',
      payee_type: 'INDIVIDUAL',
    }, 'user-1')

    expect(appendLedgerEntry).toHaveBeenCalledWith(expect.objectContaining({
      order_id: '11111111-1111-4111-8111-000000000001',
      payroll_line_id: 'payroll-line-1',
      entry_by: 'user-1',
    }), undefined)
    expect(queryRaw).not.toHaveBeenCalled()
    expect(result.transaction_id).toBe('ledger-1')
  })

  it('blocks the legacy ledger use case from computing application-side hash links', async () => {
    const { AppendLedgerEntryUseCase } = await import('@/application/use-cases/ledger/AppendLedgerEntryUseCase')
    const findLastEntryByProject = vi.fn()
    const repository = { findLastEntryByProject } as any
    const useCase = new AppendLedgerEntryUseCase(repository)

    const result = await useCase.execute({
      project_id: 'proposal-1',
      plot_id: '1',
      amount_land: '100',
      amount_rnr: '0',
      payee_name: 'Beneficiary',
    })

    expect(result.isFailure).toBe(true)
    expect(findLastEntryByProject).not.toHaveBeenCalled()
  })
  it('routes ledger reversals through the database reversal procedure', async () => {
    const { PrismaDisbursementRepository } = await import('@/infrastructure/persistence/repositories/PrismaDisbursementRepository')

    ;(queryRaw as any)
      .mockResolvedValueOnce([{ id: 'entry-1' }])
      .mockResolvedValueOnce([{ success: true, entry_id: 'reversal-1', already_reversed: false }])

    const repository = new PrismaDisbursementRepository()
    const result = await repository.reverseLedgerEntry({ entry_id: 'entry-1', reversal_reason: 'Correction' }, 'user-1')

    expect(result).toEqual({ success: true, entry_id: 'reversal-1', already_paid: false })
    const secondQuery = queryRaw.mock.calls[1]?.[0]
    expect(Array.isArray(secondQuery) ? secondQuery.join('') : String(secondQuery)).toContain('append_ledger_reversal')
  })

  it('does not allow the legacy disbursement repository to insert ledger rows directly', async () => {
    const { PrismaDisbursementRepository } = await import('@/infrastructure/persistence/repositories/PrismaDisbursementRepository')
    const repository = new PrismaDisbursementRepository()

    await expect(repository.createFormDLedgerRecord({
      order_id: '11111111-1111-4111-8111-000000000001',
      proposal_id: '22222222-2222-4222-8222-000000000001',
      payee_type: 'INDIVIDUAL',
      amount_land: 100,
      amount_rnr: 0,
      idempotency_key: 'legacy',
      entry_by: 'user-1',
    })).rejects.toThrow('Direct Form-D ledger inserts are disabled')
  })
})

