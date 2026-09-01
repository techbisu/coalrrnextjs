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
import { SavePafDraftUseCase } from '@/application/use-cases/paf/SavePafDraftUseCase'
import { CheckPanDuplicateUseCase } from '@/application/use-cases/paf/CheckPanDuplicateUseCase'
import { GetPafFamilyUseCase } from '@/application/use-cases/paf/GetPafFamilyUseCase'
import { ListPafFamiliesUseCase } from '@/application/use-cases/paf/ListPafFamiliesUseCase'
import { AddPafAssetUseCase } from '@/application/use-cases/paf/AddPafAssetUseCase'
import { RemovePafAssetUseCase } from '@/application/use-cases/paf/RemovePafAssetUseCase'
import { AddPafMemberUseCase } from '@/application/use-cases/paf/AddPafMemberUseCase'
import { SubmitPafForVerificationUseCase } from '@/application/use-cases/paf/SubmitPafForVerificationUseCase'
import { VerifyPafUseCase } from '@/application/use-cases/paf/VerifyPafUseCase'
import { LockPafCensusUseCase } from '@/application/use-cases/paf/LockPafCensusUseCase'
import { RemovePafFamilyUseCase } from '@/application/use-cases/paf/RemovePafFamilyUseCase'
import { PafFamilyFactAdapter } from '@/core/flags/adapters/PafFamilyFactAdapter'
import { PanVerificationAdapterStub } from '@/modules/paf/interfaces/IPanVerificationAdapter'

// ============================================================
// Singleton pattern (prevent multiple instances in Next.js hot reload)
// ============================================================

const globalForPafDI = globalThis as unknown as {
  pafRepository: PrismaPafFamilyRepository | undefined
  registerPafFamilyUseCase: RegisterPafFamilyUseCase | undefined
  savePafDraftUseCase: SavePafDraftUseCase | undefined
  checkPanDuplicateUseCase: CheckPanDuplicateUseCase | undefined
  getPafFamilyUseCase: GetPafFamilyUseCase | undefined
  listPafFamiliesUseCase: ListPafFamiliesUseCase | undefined
  addPafAssetUseCase: AddPafAssetUseCase | undefined
  removePafAssetUseCase: RemovePafAssetUseCase | undefined
  addPafMemberUseCase: AddPafMemberUseCase | undefined
  submitPafForVerificationUseCase: SubmitPafForVerificationUseCase | undefined
  verifyPafUseCase: VerifyPafUseCase | undefined
  lockPafCensusUseCase: LockPafCensusUseCase | undefined
  removePafFamilyUseCase: RemovePafFamilyUseCase | undefined
  pafFamilyFactAdapter: PafFamilyFactAdapter | undefined
  panVerificationAdapter: PanVerificationAdapterStub | undefined
}

// Repository
export const pafRepository =
  globalForPafDI.pafRepository ?? new PrismaPafFamilyRepository()

// Adapters
export const pafFamilyFactAdapter =
  globalForPafDI.pafFamilyFactAdapter ?? new PafFamilyFactAdapter()

export const panVerificationAdapter =
  globalForPafDI.panVerificationAdapter ?? new PanVerificationAdapterStub()

// Use Cases
export const registerPafFamilyUseCase =
  globalForPafDI.registerPafFamilyUseCase ?? new RegisterPafFamilyUseCase(pafRepository)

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

export const removePafAssetUseCase =
  globalForPafDI.removePafAssetUseCase ?? new RemovePafAssetUseCase(pafRepository)

export const addPafMemberUseCase =
  globalForPafDI.addPafMemberUseCase ?? new AddPafMemberUseCase(pafRepository)

export const submitPafForVerificationUseCase =
  globalForPafDI.submitPafForVerificationUseCase ?? new SubmitPafForVerificationUseCase(pafRepository)

export const verifyPafUseCase =
  globalForPafDI.verifyPafUseCase ?? new VerifyPafUseCase(pafRepository)

export const lockPafCensusUseCase =
  globalForPafDI.lockPafCensusUseCase ?? new LockPafCensusUseCase(pafRepository)

export const removePafFamilyUseCase =
  globalForPafDI.removePafFamilyUseCase ?? new RemovePafFamilyUseCase(pafRepository)

// Freeze singletons in dev to prevent hot reload duplication
if (process.env.NODE_ENV !== 'production') {
  globalForPafDI.pafRepository = pafRepository
  globalForPafDI.pafFamilyFactAdapter = pafFamilyFactAdapter
  globalForPafDI.panVerificationAdapter = panVerificationAdapter
  globalForPafDI.registerPafFamilyUseCase = registerPafFamilyUseCase
  globalForPafDI.savePafDraftUseCase = savePafDraftUseCase
  globalForPafDI.checkPanDuplicateUseCase = checkPanDuplicateUseCase
  globalForPafDI.getPafFamilyUseCase = getPafFamilyUseCase
  globalForPafDI.listPafFamiliesUseCase = listPafFamiliesUseCase
  globalForPafDI.addPafAssetUseCase = addPafAssetUseCase
  globalForPafDI.removePafAssetUseCase = removePafAssetUseCase
  globalForPafDI.addPafMemberUseCase = addPafMemberUseCase
  globalForPafDI.submitPafForVerificationUseCase = submitPafForVerificationUseCase
  globalForPafDI.verifyPafUseCase = verifyPafUseCase
  globalForPafDI.lockPafCensusUseCase = lockPafCensusUseCase
  globalForPafDI.removePafFamilyUseCase = removePafFamilyUseCase
}
