import { PrismaLedgerEntryRepository } from '@/infrastructure/persistence/repositories/PrismaLedgerEntryRepository'
import { PrismaRnrPayrollRepository } from '@/infrastructure/persistence/repositories/PrismaRnrPayrollRepository'
import { PrismaPayrollsRepository } from '@/infrastructure/persistence/repositories/PrismaPayrollsRepository'
import { PrismaColonyPlotRepository } from '@/infrastructure/persistence/repositories/PrismaColonyPlotRepository'
import { db } from '@/lib/db'

import { ListLedgerEntriesUseCase } from '@/application/use-cases/ledger/ListLedgerEntriesUseCase'
import { AppendLedgerEntryUseCase } from '@/application/use-cases/ledger/AppendLedgerEntryUseCase'

import { CreateRnrPayrollUseCase } from '@/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase'
import { UpdateRnrPayrollStateUseCase } from '@/application/use-cases/rnr-payrolls/UpdateRnrPayrollStateUseCase'
import { DeleteRnrPayrollUseCase } from '@/application/use-cases/rnr-payrolls/DeleteRnrPayrollUseCase'
import { AddRnrPayrollLineUseCase } from '@/application/use-cases/rnr-payrolls/AddRnrPayrollLineUseCase'
import { UpdateRnrPayrollLineUseCase } from '@/application/use-cases/rnr-payrolls/UpdateRnrPayrollLineUseCase'
import { DeleteRnrPayrollLineUseCase } from '@/application/use-cases/rnr-payrolls/DeleteRnrPayrollLineUseCase'
import { GenerateVulnerabilityLinesUseCase } from '@/application/use-cases/rnr-payrolls/GenerateVulnerabilityLinesUseCase'
import { PublishRnrAwardUseCase } from '@/application/use-cases/rnr-payrolls/PublishRnrAwardUseCase'
import { AllotColonyPlotUseCase } from '@/application/use-cases/rnr-payrolls/AllotColonyPlotUseCase'
import { PopulateRnrPayrollLinesUseCase } from '@/application/use-cases/rnr-payrolls/PopulateRnrPayrollLinesUseCase'

import { CreatePayrollUseCase } from '@/application/use-cases/payrolls/CreatePayrollUseCase'
import { UpdatePayrollFactorUseCase } from '@/application/use-cases/payrolls/UpdatePayrollFactorUseCase'
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase'
import { DeletePayrollLineUseCase } from '@/application/use-cases/payrolls/DeletePayrollLineUseCase'
import { SignAntiDuplicationCertUseCase } from '@/application/use-cases/payrolls/SignAntiDuplicationCertUseCase'
import { PublishAwardUseCase } from '@/application/use-cases/payrolls/PublishAwardUseCase'
import { CalculateProposalCompensationUseCase } from '@/application/use-cases/payrolls/CalculateProposalCompensationUseCase'
import { GenerateFormXXIIAwardUseCase } from '@/application/use-cases/payrolls/GenerateFormXXIIAwardUseCase'
import { uploadFileUseCase } from './file.di'

import { RnrPayrollQueryService } from '@/application/services/RnrPayrollQueryService'
import { PayrollQueryService } from '@/application/services/PayrollQueryService'

const globalForFinanceDI = globalThis as unknown as {
  ledgerEntryRepository: PrismaLedgerEntryRepository | undefined
  rnrPayrollRepository: PrismaRnrPayrollRepository | undefined
  payrollsRepository: PrismaPayrollsRepository | undefined
  colonyPlotRepository: PrismaColonyPlotRepository | undefined
  listLedgerEntriesUseCase: ListLedgerEntriesUseCase | undefined
  appendLedgerEntryUseCase: AppendLedgerEntryUseCase | undefined
  rnrPayrollQueryService: RnrPayrollQueryService | undefined
  payrollQueryService: PayrollQueryService | undefined
  createRnrPayrollUseCase: CreateRnrPayrollUseCase | undefined
  updateRnrPayrollStateUseCase: UpdateRnrPayrollStateUseCase | undefined
  deleteRnrPayrollUseCase: DeleteRnrPayrollUseCase | undefined
  addRnrPayrollLineUseCase: AddRnrPayrollLineUseCase | undefined
  updateRnrPayrollLineUseCase: UpdateRnrPayrollLineUseCase | undefined
  deleteRnrPayrollLineUseCase: DeleteRnrPayrollLineUseCase | undefined
  generateVulnerabilityLinesUseCase: GenerateVulnerabilityLinesUseCase | undefined
  publishRnrAwardUseCase: PublishRnrAwardUseCase | undefined
  allotColonyPlotUseCase: AllotColonyPlotUseCase | undefined
  populateRnrPayrollLinesUseCase: PopulateRnrPayrollLinesUseCase | undefined
  createPayrollUseCase: CreatePayrollUseCase | undefined
  updatePayrollFactorUseCase: UpdatePayrollFactorUseCase | undefined
  addPayrollLineUseCase: AddPayrollLineUseCase | undefined
  deletePayrollLineUseCase: DeletePayrollLineUseCase | undefined
  signAntiDuplicationCertUseCase: SignAntiDuplicationCertUseCase | undefined
  publishAwardUseCase: PublishAwardUseCase | undefined
  calculateProposalCompensationUseCase: CalculateProposalCompensationUseCase | undefined
  generateFormXXIIAwardUseCase: GenerateFormXXIIAwardUseCase | undefined
}

export const ledgerEntryRepository = globalForFinanceDI.ledgerEntryRepository ?? new PrismaLedgerEntryRepository()
export const rnrPayrollRepository = globalForFinanceDI.rnrPayrollRepository ?? new PrismaRnrPayrollRepository()
export const payrollsRepository = globalForFinanceDI.payrollsRepository ?? new PrismaPayrollsRepository()
export const colonyPlotRepository = globalForFinanceDI.colonyPlotRepository ?? new PrismaColonyPlotRepository(db)

export const listLedgerEntriesUseCase = globalForFinanceDI.listLedgerEntriesUseCase ?? new ListLedgerEntriesUseCase(ledgerEntryRepository)
export const appendLedgerEntryUseCase = globalForFinanceDI.appendLedgerEntryUseCase ?? new AppendLedgerEntryUseCase(ledgerEntryRepository)

export const rnrPayrollQueryService = globalForFinanceDI.rnrPayrollQueryService ?? new RnrPayrollQueryService(rnrPayrollRepository)
export const payrollQueryService = globalForFinanceDI.payrollQueryService ?? new PayrollQueryService(payrollsRepository)

export const createRnrPayrollUseCase = globalForFinanceDI.createRnrPayrollUseCase ?? new CreateRnrPayrollUseCase(rnrPayrollRepository)
export const updateRnrPayrollStateUseCase = globalForFinanceDI.updateRnrPayrollStateUseCase ?? new UpdateRnrPayrollStateUseCase(rnrPayrollRepository)
export const deleteRnrPayrollUseCase = globalForFinanceDI.deleteRnrPayrollUseCase ?? new DeleteRnrPayrollUseCase(rnrPayrollRepository)
export const addRnrPayrollLineUseCase = globalForFinanceDI.addRnrPayrollLineUseCase ?? new AddRnrPayrollLineUseCase(rnrPayrollRepository)
export const updateRnrPayrollLineUseCase = globalForFinanceDI.updateRnrPayrollLineUseCase ?? new UpdateRnrPayrollLineUseCase(rnrPayrollRepository)
export const deleteRnrPayrollLineUseCase = globalForFinanceDI.deleteRnrPayrollLineUseCase ?? new DeleteRnrPayrollLineUseCase(rnrPayrollRepository)
export const generateVulnerabilityLinesUseCase = globalForFinanceDI.generateVulnerabilityLinesUseCase ?? new GenerateVulnerabilityLinesUseCase(rnrPayrollRepository)
export const publishRnrAwardUseCase = globalForFinanceDI.publishRnrAwardUseCase ?? new PublishRnrAwardUseCase(rnrPayrollRepository)
export const allotColonyPlotUseCase = globalForFinanceDI.allotColonyPlotUseCase ?? new AllotColonyPlotUseCase(colonyPlotRepository)
export const populateRnrPayrollLinesUseCase = globalForFinanceDI.populateRnrPayrollLinesUseCase ?? new PopulateRnrPayrollLinesUseCase(rnrPayrollRepository)

export const createPayrollUseCase = globalForFinanceDI.createPayrollUseCase ?? new CreatePayrollUseCase(payrollsRepository)
export const updatePayrollFactorUseCase = globalForFinanceDI.updatePayrollFactorUseCase ?? new UpdatePayrollFactorUseCase(payrollsRepository)
export const addPayrollLineUseCase = globalForFinanceDI.addPayrollLineUseCase ?? new AddPayrollLineUseCase(payrollsRepository)
export const deletePayrollLineUseCase = globalForFinanceDI.deletePayrollLineUseCase ?? new DeletePayrollLineUseCase(payrollsRepository)
export const signAntiDuplicationCertUseCase = globalForFinanceDI.signAntiDuplicationCertUseCase ?? new SignAntiDuplicationCertUseCase(payrollsRepository)
export const publishAwardUseCase = globalForFinanceDI.publishAwardUseCase ?? new PublishAwardUseCase(payrollsRepository)
export const calculateProposalCompensationUseCase = globalForFinanceDI.calculateProposalCompensationUseCase ?? new CalculateProposalCompensationUseCase(payrollsRepository)
export const generateFormXXIIAwardUseCase = globalForFinanceDI.generateFormXXIIAwardUseCase ?? new GenerateFormXXIIAwardUseCase(payrollsRepository, uploadFileUseCase, calculateProposalCompensationUseCase)

if (process.env.NODE_ENV !== 'production') {
  globalForFinanceDI.ledgerEntryRepository = ledgerEntryRepository
  globalForFinanceDI.rnrPayrollRepository = rnrPayrollRepository
  globalForFinanceDI.payrollsRepository = payrollsRepository
  globalForFinanceDI.colonyPlotRepository = colonyPlotRepository
  globalForFinanceDI.listLedgerEntriesUseCase = listLedgerEntriesUseCase
  globalForFinanceDI.appendLedgerEntryUseCase = appendLedgerEntryUseCase
  globalForFinanceDI.rnrPayrollQueryService = rnrPayrollQueryService
  globalForFinanceDI.payrollQueryService = payrollQueryService
  globalForFinanceDI.createRnrPayrollUseCase = createRnrPayrollUseCase
  globalForFinanceDI.updateRnrPayrollStateUseCase = updateRnrPayrollStateUseCase
  globalForFinanceDI.deleteRnrPayrollUseCase = deleteRnrPayrollUseCase
  globalForFinanceDI.addRnrPayrollLineUseCase = addRnrPayrollLineUseCase
  globalForFinanceDI.updateRnrPayrollLineUseCase = updateRnrPayrollLineUseCase
  globalForFinanceDI.deleteRnrPayrollLineUseCase = deleteRnrPayrollLineUseCase
  globalForFinanceDI.generateVulnerabilityLinesUseCase = generateVulnerabilityLinesUseCase
  globalForFinanceDI.publishRnrAwardUseCase = publishRnrAwardUseCase
  globalForFinanceDI.allotColonyPlotUseCase = allotColonyPlotUseCase
  globalForFinanceDI.populateRnrPayrollLinesUseCase = populateRnrPayrollLinesUseCase
  globalForFinanceDI.createPayrollUseCase = createPayrollUseCase
  globalForFinanceDI.updatePayrollFactorUseCase = updatePayrollFactorUseCase
  globalForFinanceDI.addPayrollLineUseCase = addPayrollLineUseCase
  globalForFinanceDI.deletePayrollLineUseCase = deletePayrollLineUseCase
  globalForFinanceDI.signAntiDuplicationCertUseCase = signAntiDuplicationCertUseCase
  globalForFinanceDI.publishAwardUseCase = publishAwardUseCase
  globalForFinanceDI.calculateProposalCompensationUseCase = calculateProposalCompensationUseCase
  globalForFinanceDI.generateFormXXIIAwardUseCase = generateFormXXIIAwardUseCase
}
