import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { ILedgerEntryRepository } from '@/modules/ledger/interfaces/ILedgerEntryRepository'
import { createHash } from 'crypto'
import { Prisma } from '@/lib/generated/prisma/client'

export interface AppendLedgerEntryRequest {
  project_id?: string
  plot_id?: string
  amount_land?: string
  amount_rnr?: string
  payee_name?: string
  rtgs_utr_reference?: string
}

export interface AppendLedgerEntryResponse {
  id: string
  row_hash: string | null
  previous_hash: string | null
  isImmutable: boolean
  message: string
}

export class AppendLedgerEntryUseCase implements IUseCase<AppendLedgerEntryRequest, AppendLedgerEntryResponse> {
  constructor(private readonly ledgerEntryRepository: ILedgerEntryRepository) {}

  async execute(_request: AppendLedgerEntryRequest): Promise<Result<AppendLedgerEntryResponse>> {
    return Fail(
      'Legacy ledger append is disabled; use the disbursement release flow backed by disbursement.append_ledger_entry'
    )
  }
}
