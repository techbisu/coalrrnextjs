/**
 * PAF Census DI Module
 *
 * Wires all PAF use cases with PrismaPafFamilyRepository.
 * Registers PafFamilyFactAdapter with FactAdapterRegistry.
 *
 * Usage: exported singletons are consumed by API routes directly.
 */
import { PrismaPafFamilyRepository } from '@/infrastructure/persistence/repositories/PrismaPafFamilyRepository'
import { RegisterPafFamilyUseCase } from '@/application/use-cases/paf/RegisterPafFamilyUseCase'
import { RegisterPafCensusUseCase } from '@/application/use-cases/paf/RegisterPafCensusUseCase'
import { IntakePAFUseCase } from '@/application/use-cases/paf/IntakePAFUseCase'
import { SavePafDraftUseCase } from '@/application/use-cases/paf/SavePafDraftUseCase'
import { CheckPanDuplicateUseCase } from '@/application/use-cases/paf/CheckPanDuplicateUseCase'
import { GetPafFamilyUseCase } from '@/application/use-cases/paf/GetPafFamilyUseCase'
import { ListPafFamiliesUseCase } from '@/application/use-cases/paf/ListPafFamiliesUseCase'
import { AddPafMemberUseCase } from '@/application/use-cases/paf/AddPafMemberUseCase'
import { UpdatePafMemberUseCase } from '@/application/use-cases/paf/UpdatePafMemberUseCase'
import { RemovePafMemberUseCase } from '@/application/use-cases/paf/RemovePafMemberUseCase'
import { AddPafAssetUseCase } from '@/application/use-cases/paf/AddPafAssetUseCase'
import { UpdatePafAssetUseCase } from '@/application/use-cases/paf/UpdatePafAssetUseCase'
import { RemovePafAssetUseCase } from '@/application/use-cases/paf/RemovePafAssetUseCase'
import { SubmitPafForVerificationUseCase } from '@/application/use-cases/paf/SubmitPafForVerificationUseCase'
import { VerifyPafUseCase } from '@/application/use-cases/paf/VerifyPafUseCase'
import { LockPafCensusUseCase } from '@/application/use-cases/paf/LockPafCensusUseCase'
import { RemovePafFamilyUseCase } from '@/application/use-cases/paf/RemovePafFamilyUseCase'
import { GeneratePafCardUseCase } from '@/application/use-cases/paf/GeneratePafCardUseCase'
import { PromoteVerifiedClaimantUseCase } from '@/application/use-cases/paf/PromoteVerifiedClaimantUseCase'
import { MergeCensusIntoPafUseCase } from '@/application/use-cases/paf/MergeCensusIntoPafUseCase'
import { OnClaimPaymentEligibleHandler } from '@/modules/paf/handlers/OnClaimPaymentEligibleHandler'
import { claimRepository } from '@/infrastructure/di/modules/land.di'
import { PafFamilyFactAdapter } from '@/core/flags/adapters/PafFamilyFactAdapter'
import { PanVerificationAdapterStub } from '@/modules/paf/interfaces/IPanVerificationAdapter'
import { transactionManager } from './transaction.di'

// ============================================================
// Singleton pattern (prevent multiple instances in Next.js hot reload)
// ============================================================

const globalForPafDI = globalThis as unknown as {
  pafRepository: PrismaPafFamilyRepository | undefined
  pafFamilyRepository: PrismaPafFamilyRepository | undefined
  registerPafFamilyUseCase: RegisterPafFamilyUseCase | undefined
  registerPafCensusUseCase: RegisterPafCensusUseCase | undefined
  intakePAFUseCase: IntakePAFUseCase | undefined
  savePafDraftUseCase: SavePafDraftUseCase | undefined
  checkPanDuplicateUseCase: CheckPanDuplicateUseCase | undefined
  getPafFamilyUseCase: GetPafFamilyUseCase | undefined
  listPafFamiliesUseCase: ListPafFamiliesUseCase | undefined
  addPafAssetUseCase: AddPafAssetUseCase | undefined
  updatePafAssetUseCase: UpdatePafAssetUseCase | undefined
  removePafAssetUseCase: RemovePafAssetUseCase | undefined
  addPafMemberUseCase: AddPafMemberUseCase | undefined
  updatePafMemberUseCase: UpdatePafMemberUseCase | undefined
  removePafMemberUseCase: RemovePafMemberUseCase | undefined
  submitPafForVerificationUseCase: SubmitPafForVerificationUseCase | undefined
  verifyPafUseCase: VerifyPafUseCase | undefined
  lockPafCensusUseCase: LockPafCensusUseCase | undefined
  removePafFamilyUseCase: RemovePafFamilyUseCase | undefined
  generatePafCardUseCase: GeneratePafCardUseCase | undefined
  promoteVerifiedClaimantUseCase: PromoteVerifiedClaimantUseCase | undefined
  mergeCensusIntoPafUseCase: MergeCensusIntoPafUseCase | undefined
  onClaimPaymentEligibleHandler: OnClaimPaymentEligibleHandler | undefined
  pafFamilyFactAdapter: PafFamilyFactAdapter | undefined
  panVerificationAdapter: PanVerificationAdapterStub | undefined
}

// Repository (with hot-reload self-healing if a stale globalThis instance lacks new methods)
const cachedPafRepo = globalForPafDI.pafFamilyRepository ?? globalForPafDI.pafRepository
export const pafFamilyRepository =
  cachedPafRepo && typeof (cachedPafRepo as any).findByCitizen === 'function'
    ? cachedPafRepo
    : new PrismaPafFamilyRepository(transactionManager)

export const pafRepository = pafFamilyRepository

// Adapters
export const pafFamilyFactAdapter =
  globalForPafDI.pafFamilyFactAdapter ?? new PafFamilyFactAdapter()

export const panVerificationAdapter =
  globalForPafDI.panVerificationAdapter ?? new PanVerificationAdapterStub()

// Use Cases
export const registerPafFamilyUseCase =
  globalForPafDI.registerPafFamilyUseCase ?? new RegisterPafFamilyUseCase(pafRepository)

export const registerPafCensusUseCase =
  globalForPafDI.registerPafCensusUseCase ?? new RegisterPafCensusUseCase()

export const intakePAFUseCase =
  globalForPafDI.intakePAFUseCase ?? new IntakePAFUseCase(registerPafCensusUseCase)

export const savePafDraftUseCase =
  globalForPafDI.savePafDraftUseCase ?? new SavePafDraftUseCase(pafRepository)

export const checkPanDuplicateUseCase =
  globalForPafDI.checkPanDuplicateUseCase ?? new CheckPanDuplicateUseCase(pafRepository)

export const getPafFamilyUseCase =
  globalForPafDI.getPafFamilyUseCase ?? new GetPafFamilyUseCase(pafRepository)

export const listPafFamiliesUseCase =
  globalForPafDI.listPafFamiliesUseCase ?? new ListPafFamiliesUseCase(pafRepository)

export const addPafAssetUseCase =
  globalForPafDI.addPafAssetUseCase ?? new AddPafAssetUseCase(pafRepository)

export const updatePafAssetUseCase =
  globalForPafDI.updatePafAssetUseCase ?? new UpdatePafAssetUseCase(pafRepository)

export const removePafAssetUseCase =
  globalForPafDI.removePafAssetUseCase ?? new RemovePafAssetUseCase(pafRepository)

export const addPafMemberUseCase =
  globalForPafDI.addPafMemberUseCase ?? new AddPafMemberUseCase(pafRepository)

export const updatePafMemberUseCase =
  globalForPafDI.updatePafMemberUseCase ?? new UpdatePafMemberUseCase(pafRepository)

export const removePafMemberUseCase =
  globalForPafDI.removePafMemberUseCase ?? new RemovePafMemberUseCase(pafRepository)

export const submitPafForVerificationUseCase =
  globalForPafDI.submitPafForVerificationUseCase ?? new SubmitPafForVerificationUseCase(pafRepository)

export const verifyPafUseCase =
  globalForPafDI.verifyPafUseCase ?? new VerifyPafUseCase(pafRepository)

export const generatePafCardUseCase =
  globalForPafDI.generatePafCardUseCase ?? new GeneratePafCardUseCase(pafRepository)

export const promoteVerifiedClaimantUseCase =
  globalForPafDI.promoteVerifiedClaimantUseCase ??
  new PromoteVerifiedClaimantUseCase(claimRepository, pafRepository, generatePafCardUseCase)

export const mergeCensusIntoPafUseCase =
  globalForPafDI.mergeCensusIntoPafUseCase ?? new MergeCensusIntoPafUseCase(pafRepository)

export const onClaimPaymentEligibleHandler =
  globalForPafDI.onClaimPaymentEligibleHandler ??
  new OnClaimPaymentEligibleHandler(promoteVerifiedClaimantUseCase)

export const lockPafCensusUseCase =
  globalForPafDI.lockPafCensusUseCase ?? new LockPafCensusUseCase(pafRepository, generatePafCardUseCase)

export const removePafFamilyUseCase =
  globalForPafDI.removePafFamilyUseCase ?? new RemovePafFamilyUseCase(pafRepository)

export { importAgencyCensusJob, importAgencyCensusHandler } from '@/core/jobs/handlers/importAgencyCensus.job'

// Freeze singletons in dev to prevent hot reload duplication
if (process.env.NODE_ENV !== 'production') {
  globalForPafDI.pafRepository = pafRepository
  globalForPafDI.pafFamilyRepository = pafFamilyRepository
  globalForPafDI.pafFamilyFactAdapter = pafFamilyFactAdapter
  globalForPafDI.panVerificationAdapter = panVerificationAdapter
  globalForPafDI.registerPafFamilyUseCase = registerPafFamilyUseCase
  globalForPafDI.registerPafCensusUseCase = registerPafCensusUseCase
  globalForPafDI.intakePAFUseCase = intakePAFUseCase
  globalForPafDI.savePafDraftUseCase = savePafDraftUseCase
  globalForPafDI.checkPanDuplicateUseCase = checkPanDuplicateUseCase
  globalForPafDI.getPafFamilyUseCase = getPafFamilyUseCase
  globalForPafDI.listPafFamiliesUseCase = listPafFamiliesUseCase
  globalForPafDI.addPafAssetUseCase = addPafAssetUseCase
  globalForPafDI.updatePafAssetUseCase = updatePafAssetUseCase
  globalForPafDI.removePafAssetUseCase = removePafAssetUseCase
  globalForPafDI.addPafMemberUseCase = addPafMemberUseCase
  globalForPafDI.updatePafMemberUseCase = updatePafMemberUseCase
  globalForPafDI.removePafMemberUseCase = removePafMemberUseCase
  globalForPafDI.submitPafForVerificationUseCase = submitPafForVerificationUseCase
  globalForPafDI.verifyPafUseCase = verifyPafUseCase
  globalForPafDI.generatePafCardUseCase = generatePafCardUseCase
  globalForPafDI.promoteVerifiedClaimantUseCase = promoteVerifiedClaimantUseCase
  globalForPafDI.mergeCensusIntoPafUseCase = mergeCensusIntoPafUseCase
  globalForPafDI.onClaimPaymentEligibleHandler = onClaimPaymentEligibleHandler
  globalForPafDI.lockPafCensusUseCase = lockPafCensusUseCase
  globalForPafDI.removePafFamilyUseCase = removePafFamilyUseCase
}
