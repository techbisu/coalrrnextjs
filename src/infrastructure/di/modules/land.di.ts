import { PrismaClaimRepository } from '@/infrastructure/persistence/repositories/PrismaClaimRepository'
import { PrismaPlotRepository } from '@/infrastructure/persistence/repositories/PrismaPlotRepository'

import { GetClaimsUseCase } from '@/application/use-cases/land-acquisition/claims/GetClaimsUseCase'
import { SubmitClaimUseCase } from '@/application/use-cases/land-acquisition/claims/SubmitClaimUseCase'
import { UpdateDraftClaimUseCase } from '@/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase'
import { IssuePossessionNoticeUseCase } from '@/application/use-cases/land-acquisition/claims/IssuePossessionNoticeUseCase'
import { GetPlotsUseCase } from '@/application/use-cases/land-acquisition/GetPlotsUseCase'
import { PlotSchedulePrerequisitePlugin } from '@/modules/land-acquisition/plugins/PlotSchedulePrerequisitePlugin'
import { entityPrerequisiteRegistry } from '@/core/workflow/plugins/EntityPrerequisiteRegistry'

import { TransitionClaimStateUseCase } from '@/application/use-cases/land-acquisition/claims/TransitionClaimStateUseCase'

const globalForLandDI = globalThis as unknown as {
  getClaimsUseCase: GetClaimsUseCase | undefined
  submitClaimUseCase: SubmitClaimUseCase | undefined
  updateDraftClaimUseCase: UpdateDraftClaimUseCase | undefined
  issuePossessionNoticeUseCase: IssuePossessionNoticeUseCase | undefined
  getPlotsUseCase: GetPlotsUseCase | undefined
  transitionClaimStateUseCase: TransitionClaimStateUseCase | undefined
  plotPrerequisiteRegistered: boolean | undefined
}

export const claimRepository = new PrismaClaimRepository()
export const plotRepository = new PrismaPlotRepository()

export const getClaimsUseCase = new GetClaimsUseCase(new PrismaClaimRepository())
export const submitClaimUseCase = new SubmitClaimUseCase(new PrismaClaimRepository(), new PrismaPlotRepository())
export const updateDraftClaimUseCase = new UpdateDraftClaimUseCase(new PrismaClaimRepository())
export const issuePossessionNoticeUseCase = new IssuePossessionNoticeUseCase()
export const getPlotsUseCase = new GetPlotsUseCase(new PrismaPlotRepository())
