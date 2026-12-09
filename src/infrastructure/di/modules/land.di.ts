import { PrismaClaimRepository } from '@/infrastructure/persistence/repositories/PrismaClaimRepository'
import { PrismaPlotRepository } from '@/infrastructure/persistence/repositories/PrismaPlotRepository'
import { PrismaLandOwnerRepository } from '@/infrastructure/persistence/repositories/PrismaLandOwnerRepository'
import { transactionManager } from './transaction.di'
import { PrismaKhatianRepository } from '@/infrastructure/persistence/repositories/PrismaKhatianRepository'
import { PrismaKhatianPlotRepository } from '@/infrastructure/persistence/repositories/PrismaKhatianPlotRepository'
import { PrismaKhatianShareRepository } from '@/infrastructure/persistence/repositories/PrismaKhatianShareRepository'
import { PrismaShareRegisterRepository } from '@/infrastructure/persistence/repositories/PrismaShareRegisterRepository'
import { PrismaLandPurchaseTallyRepository } from '@/infrastructure/persistence/repositories/PrismaLandPurchaseTallyRepository'
import { GetLandPurchaseTallyReportUseCase } from '@/application/use-cases/land-acquisition/GetLandPurchaseTallyReportUseCase'

import { GetClaimsUseCase } from '@/application/use-cases/land-acquisition/claims/GetClaimsUseCase'
import { SubmitClaimUseCase } from '@/application/use-cases/land-acquisition/claims/SubmitClaimUseCase'
import { EventBus } from '@/core/notifications/EventBus'
import { UpdateDraftClaimUseCase } from '@/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase'
import { Audit } from '@/core/audit/services/AuditService'
// (GetPlotsUseCase consolidated into PlotQueryService)
import { PlotSchedulePrerequisitePlugin } from '@/modules/land-acquisition/plugins/PlotSchedulePrerequisitePlugin'
import { entityPrerequisiteRegistry } from '@/core/workflow/plugins/EntityPrerequisiteRegistry'

import { TransitionClaimStateUseCase } from '@/application/use-cases/land-acquisition/claims/TransitionClaimStateUseCase'
import { ApproveClaimUseCase } from '@/application/use-cases/land-acquisition/claims/ApproveClaimUseCase'
import { SyncVerifiedLandOwnerUseCase } from '@/application/use-cases/land-acquisition/claims/SyncVerifiedLandOwnerUseCase'
import { CertifyClaimPlotUseCase } from '@/application/use-cases/land-acquisition/claims/CertifyClaimPlotUseCase'
import { LookupLandLoserProfileUseCase } from '@/application/use-cases/land-acquisition/claims/LookupLandLoserProfileUseCase'
import { MaterializeClaimUseCase } from '@/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase'
import { RejectClaimUseCase } from '@/application/use-cases/land-acquisition/claims/RejectClaimUseCase'
import { AdjudicateUnverifiedClaimUseCase } from '@/application/use-cases/land-acquisition/claims/AdjudicateUnverifiedClaimUseCase'
import { PopulateShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase'
import { LockShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase'
import { ImportRorScheduleUseCase } from '@/application/use-cases/land-acquisition/ImportRorScheduleUseCase'
import { TriggerM3ClaimsUseCase } from '@/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase'

export const claimRepository = new PrismaClaimRepository(transactionManager)
export const plotRepository = new PrismaPlotRepository(transactionManager)
export const landOwnerRepository = new PrismaLandOwnerRepository(transactionManager)
export const khatianRepository = new PrismaKhatianRepository()
export const khatianPlotRepository = new PrismaKhatianPlotRepository()
export const khatianShareRepository = new PrismaKhatianShareRepository()
export const shareRegisterRepository = new PrismaShareRegisterRepository()
export const landPurchaseTallyRepository = new PrismaLandPurchaseTallyRepository()
export const getLandPurchaseTallyReportUseCase = new GetLandPurchaseTallyReportUseCase(landPurchaseTallyRepository)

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

export const triggerM3ClaimsUseCase = new TriggerM3ClaimsUseCase({
  transactionManager,
})

const globalForLandDI = globalThis as unknown as {
  getClaimsUseCase: GetClaimsUseCase | undefined
  submitClaimUseCase: SubmitClaimUseCase | undefined
  updateDraftClaimUseCase: UpdateDraftClaimUseCase | undefined

  transitionClaimStateUseCase: TransitionClaimStateUseCase | undefined
  approveClaimUseCase: ApproveClaimUseCase | undefined
  rejectClaimUseCase: RejectClaimUseCase | undefined
  adjudicateUnverifiedClaimUseCase: AdjudicateUnverifiedClaimUseCase | undefined
  plotPrerequisiteRegistered: boolean | undefined
}

export const getClaimsUseCase = new GetClaimsUseCase(claimRepository)
export const submitClaimUseCase = globalForLandDI.submitClaimUseCase ?? new SubmitClaimUseCase(claimRepository, plotRepository, EventBus)
export const updateDraftClaimUseCase = globalForLandDI.updateDraftClaimUseCase ?? new UpdateDraftClaimUseCase(claimRepository, Audit)

export const transitionClaimStateUseCase = globalForLandDI.transitionClaimStateUseCase ?? new TransitionClaimStateUseCase(claimRepository)
export const approveClaimUseCase = globalForLandDI.approveClaimUseCase ?? new ApproveClaimUseCase(transactionManager, materializeClaimUseCase)
export const rejectClaimUseCase =
  globalForLandDI.rejectClaimUseCase ?? new RejectClaimUseCase(claimRepository)
export const adjudicateUnverifiedClaimUseCase =
  globalForLandDI.adjudicateUnverifiedClaimUseCase ??
  new AdjudicateUnverifiedClaimUseCase(claimRepository, approveClaimUseCase)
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

  globalForLandDI.transitionClaimStateUseCase = undefined
  globalForLandDI.approveClaimUseCase = undefined
  globalForLandDI.rejectClaimUseCase = undefined
  globalForLandDI.adjudicateUnverifiedClaimUseCase = undefined
} else if (process.env.NODE_ENV !== 'production') {
  globalForLandDI.submitClaimUseCase = submitClaimUseCase
  globalForLandDI.updateDraftClaimUseCase = updateDraftClaimUseCase

  globalForLandDI.transitionClaimStateUseCase = transitionClaimStateUseCase
  globalForLandDI.approveClaimUseCase = approveClaimUseCase
  globalForLandDI.rejectClaimUseCase = rejectClaimUseCase
  globalForLandDI.adjudicateUnverifiedClaimUseCase = adjudicateUnverifiedClaimUseCase
}
