import { PrismaClaimRepository } from '@/infrastructure/persistence/repositories/PrismaClaimRepository'
import { PrismaPlotRepository } from '@/infrastructure/persistence/repositories/PrismaPlotRepository'
import { PrismaLandOwnerRepository } from '@/infrastructure/persistence/repositories/PrismaLandOwnerRepository'
import { transactionManager } from './transaction.di'
import { PrismaKhatianRepository } from '@/infrastructure/persistence/repositories/PrismaKhatianRepository'
import { PrismaKhatianPlotRepository } from '@/infrastructure/persistence/repositories/PrismaKhatianPlotRepository'
import { PrismaKhatianShareRepository } from '@/infrastructure/persistence/repositories/PrismaKhatianShareRepository'
import { PrismaShareRegisterRepository } from '@/infrastructure/persistence/repositories/PrismaShareRegisterRepository'

import { GetClaimsUseCase } from '@/application/use-cases/land-acquisition/claims/GetClaimsUseCase'
import { SubmitClaimUseCase } from '@/application/use-cases/land-acquisition/claims/SubmitClaimUseCase'
import { UpdateDraftClaimUseCase } from '@/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase'
import { GetPlotsUseCase } from '@/application/use-cases/land-acquisition/GetPlotsUseCase'
import { PlotSchedulePrerequisitePlugin } from '@/modules/land-acquisition/plugins/PlotSchedulePrerequisitePlugin'
import { entityPrerequisiteRegistry } from '@/core/workflow/plugins/EntityPrerequisiteRegistry'

import { TransitionClaimStateUseCase } from '@/application/use-cases/land-acquisition/claims/TransitionClaimStateUseCase'
import { ApproveClaimUseCase } from '@/application/use-cases/land-acquisition/claims/ApproveClaimUseCase'
import { SyncVerifiedLandOwnerUseCase } from '@/application/use-cases/land-acquisition/claims/SyncVerifiedLandOwnerUseCase'
import { CertifyClaimPlotUseCase } from '@/application/use-cases/land-acquisition/claims/CertifyClaimPlotUseCase'
import { LookupLandLoserProfileUseCase } from '@/application/use-cases/land-acquisition/claims/LookupLandLoserProfileUseCase'
import { MaterializeClaimUseCase } from '@/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase'
import { PopulateShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase'
import { LockShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase'
import { ImportRorScheduleUseCase } from '@/application/use-cases/land-acquisition/ImportRorScheduleUseCase'

export const claimRepository = new PrismaClaimRepository()
export const plotRepository = new PrismaPlotRepository()
export const landOwnerRepository = new PrismaLandOwnerRepository()
export const khatianRepository = new PrismaKhatianRepository()
export const khatianPlotRepository = new PrismaKhatianPlotRepository()
export const khatianShareRepository = new PrismaKhatianShareRepository()
export const shareRegisterRepository = new PrismaShareRegisterRepository()

export const materializeClaimUseCase = new MaterializeClaimUseCase(
  transactionManager,
  khatianRepository,
  khatianPlotRepository,
  khatianShareRepository,
  shareRegisterRepository
)

export const populateShareRegisterUseCase = new PopulateShareRegisterUseCase(
  transactionManager,
  shareRegisterRepository,
  khatianPlotRepository
)

export const lockShareRegisterUseCase = new LockShareRegisterUseCase(
  transactionManager,
  shareRegisterRepository
)

export const importRorScheduleUseCase = new ImportRorScheduleUseCase(
  transactionManager,
  khatianRepository,
  khatianPlotRepository,
  khatianShareRepository
)

const globalForLandDI = globalThis as unknown as {
  getClaimsUseCase: GetClaimsUseCase | undefined
  submitClaimUseCase: SubmitClaimUseCase | undefined
  updateDraftClaimUseCase: UpdateDraftClaimUseCase | undefined
  getPlotsUseCase: GetPlotsUseCase | undefined
  transitionClaimStateUseCase: TransitionClaimStateUseCase | undefined
  approveClaimUseCase: ApproveClaimUseCase | undefined
  plotPrerequisiteRegistered: boolean | undefined
}

export const getClaimsUseCase = new GetClaimsUseCase(claimRepository)
export const submitClaimUseCase = globalForLandDI.submitClaimUseCase ?? new SubmitClaimUseCase(claimRepository, plotRepository)
export const updateDraftClaimUseCase = globalForLandDI.updateDraftClaimUseCase ?? new UpdateDraftClaimUseCase(claimRepository)
export const getPlotsUseCase = globalForLandDI.getPlotsUseCase ?? new GetPlotsUseCase(plotRepository)
export const transitionClaimStateUseCase = globalForLandDI.transitionClaimStateUseCase ?? new TransitionClaimStateUseCase(claimRepository)
export const approveClaimUseCase = globalForLandDI.approveClaimUseCase ?? new ApproveClaimUseCase(transactionManager, materializeClaimUseCase)
export const syncVerifiedLandOwnerUseCase = new SyncVerifiedLandOwnerUseCase(landOwnerRepository)
export const certifyClaimPlotUseCase = new CertifyClaimPlotUseCase(claimRepository, syncVerifiedLandOwnerUseCase)
export const lookupLandLoserProfileUseCase = new LookupLandLoserProfileUseCase(landOwnerRepository)

// Register the Land Acquisition prerequisite plugin once at startup.
if (!globalForLandDI.plotPrerequisiteRegistered) {
  entityPrerequisiteRegistry.register(new PlotSchedulePrerequisitePlugin(plotRepository))
  globalForLandDI.plotPrerequisiteRegistered = true
}

if (process.env.NODE_ENV === 'development') {
  globalForLandDI.submitClaimUseCase = undefined
  globalForLandDI.updateDraftClaimUseCase = undefined
  globalForLandDI.getPlotsUseCase = undefined
  globalForLandDI.transitionClaimStateUseCase = undefined
  globalForLandDI.approveClaimUseCase = undefined
} else if (process.env.NODE_ENV !== 'production') {
  globalForLandDI.submitClaimUseCase = submitClaimUseCase
  globalForLandDI.updateDraftClaimUseCase = updateDraftClaimUseCase
  globalForLandDI.getPlotsUseCase = getPlotsUseCase
  globalForLandDI.transitionClaimStateUseCase = transitionClaimStateUseCase
  globalForLandDI.approveClaimUseCase = approveClaimUseCase
}
