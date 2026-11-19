// Proposal & Land Acquisition DI Module
// Registers all proposal-related use cases into the global container singleton.
import { PrismaAcqProposalRepository } from '@/infrastructure/persistence/repositories/PrismaAcqProposalRepository'
import { MODULE_CODES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import { PrismaProjectRepository } from '@/infrastructure/persistence/repositories/PrismaProjectRepository'
import { ProjectLimitService } from '@/core/compliance/services/ProjectLimitService'
import { transactionManager } from './transaction.di'

import { GetProposalsUseCase } from '@/application/use-cases/proposal/GetProposalsUseCase'
import { CreateProposalUseCase } from '@/application/use-cases/proposal/CreateProposalUseCase'
import { GetProposalDetailsUseCase } from '@/application/use-cases/proposal/GetProposalDetailsUseCase'
import { SubmitProposalUseCase } from '@/application/use-cases/proposal/SubmitProposalUseCase'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { PrismaChecklistRepository } from '@/infrastructure/persistence/repositories/PrismaChecklistRepository'
import { ProposalChecklistResolver } from '@/core/proposal/checklist/ProposalChecklistResolver'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { PrismaDocumentInstanceRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository'
import { UpdateProposalUseCase } from '@/application/use-cases/proposal/UpdateProposalUseCase'
import { UpdateChecklistItemUseCase } from '@/application/use-cases/proposal/UpdateChecklistItemUseCase'
import { RemovePlotFromProposalUseCase } from '@/application/use-cases/proposal/RemovePlotFromProposalUseCase'
import { ReclassifyPlotUseCase } from '@/application/use-cases/proposal/ReclassifyPlotUseCase'
import { AddPlotsToProposalUseCase } from '@/application/use-cases/proposal/AddPlotsToProposalUseCase'
import { UpdatePlotUseCase } from '@/application/use-cases/proposal/UpdatePlotUseCase'
import { DeletePlotUseCase } from '@/application/use-cases/proposal/DeletePlotUseCase'
import { ApproveBoardDeviationUseCase } from '@/application/use-cases/proposal/ApproveBoardDeviationUseCase'
import { GetMouzaAbstractUseCase } from '@/application/use-cases/proposal/GetMouzaAbstractUseCase'
import { UpdateProposalCostSheetUseCase } from '@/application/use-cases/proposal/UpdateProposalCostSheetUseCase'
import { UpdateProposalRatesUseCase } from '@/application/use-cases/proposal/UpdateProposalRatesUseCase'
import { LockPlotScheduleUseCase } from '@/application/use-cases/proposal/LockPlotScheduleUseCase'
import { UpdatePlotScheduleStatusUseCase } from '@/application/use-cases/proposal/UpdatePlotScheduleStatusUseCase'
import { UpdateSpecialFlagsUseCase } from '@/application/use-cases/proposal/UpdateSpecialFlagsUseCase'
import { plotRepository } from './land.di'
import { ProposalDocumentPackageService } from '@/modules/proposal/services/ProposalDocumentPackageService'
import { PlotQueryService } from '@/application/services/PlotQueryService'

const globalForProposalDI = globalThis as unknown as {
  getProposalsUseCase: GetProposalsUseCase | undefined
  createProposalUseCase: CreateProposalUseCase | undefined
  getProposalDetailsUseCase: GetProposalDetailsUseCase | undefined
  getMouzaAbstractUseCase: GetMouzaAbstractUseCase | undefined
  updateProposalCostSheetUseCase: UpdateProposalCostSheetUseCase | undefined
  updateProposalRatesUseCase: UpdateProposalRatesUseCase | undefined
  submitProposalUseCase: SubmitProposalUseCase | undefined
  updateProposalUseCase: UpdateProposalUseCase | undefined
  updateChecklistItemUseCase: UpdateChecklistItemUseCase | undefined
  removePlotFromProposalUseCase: RemovePlotFromProposalUseCase | undefined
  reclassifyPlotUseCase: ReclassifyPlotUseCase | undefined
  addPlotsToProposalUseCase: AddPlotsToProposalUseCase | undefined
  updatePlotUseCase: UpdatePlotUseCase | undefined
  deletePlotUseCase: DeletePlotUseCase | undefined
  approveBoardDeviationUseCase: ApproveBoardDeviationUseCase | undefined
  lockPlotScheduleUseCase: LockPlotScheduleUseCase | undefined
  updatePlotScheduleStatusUseCase: UpdatePlotScheduleStatusUseCase | undefined
    updateSpecialFlagsUseCase: UpdateSpecialFlagsUseCase | undefined
    proposalDocumentPackageService: ProposalDocumentPackageService | undefined
  plotQueryService: PlotQueryService | undefined
}

export const acqProposalRepository = new PrismaAcqProposalRepository(transactionManager)
export const projectLimitService = new ProjectLimitService()
const projectRepository = new PrismaProjectRepository(transactionManager)

// Checklist dependencies for SubmitProposalUseCase gate
const proposalChecklistRegistry = new ChecklistContextRegistry()
proposalChecklistRegistry.register(MODULE_CODES.LAND_SCHEDULE, new ProposalChecklistResolver(acqProposalRepository))
const checklistRepo = new PrismaChecklistRepository()
const documentInstanceRepository = new PrismaDocumentInstanceRepository()
const documentAdapter = new GeneratedDocumentChecklistAdapter(documentInstanceRepository, checklistRepo)
const proposalChecklistStatusUseCase = new GetChecklistStatusUseCase(checklistRepo, proposalChecklistRegistry, documentAdapter)

import { workflowTargetResolverRegistry } from '@/core/workflow/resolvers/WorkflowTargetResolverRegistry'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'

// Register Module Target Resolvers in Core Registry
workflowTargetResolverRegistry.registerResolver({
  canResolve: (moduleCode, entityType) =>
    entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE || moduleCode === MODULE_CODES.LAND_SCHEDULE,
  resolveEntityStatus: async (_moduleCode, _entityType, entityId) => {
    const isUuid = entityId.length === 36 && entityId.includes('-');
    const whereClause: any = isUuid ? { proposal_id: entityId } : { proposal_no: entityId };

    const schedule = await db.acq_proposal.findUnique({
      where: whereClause,
      select: { proposal_id: true, overall_status: true, proposal_no: true, acq_mode_id: true },
    })
    if (!schedule) return null
    
    // Prefer the active process's state over the machine stage
    const activeProcess = await db.process.findFirst({
      where: { entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, entity_id: schedule.proposal_id },
      select: { state: true },
    })
    return {
      currentStateCode: activeProcess?.state || schedule.overall_status || 'Drafting',
      workflowCode: resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, schedule.acq_mode_id ? Number(schedule.acq_mode_id) : undefined),
      title: schedule.proposal_no || `Proposal:${entityId}`,
    }
  },
})

workflowTargetResolverRegistry.registerResolver({
  canResolve: (moduleCode, entityType) =>
    entityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL || moduleCode === MODULE_CODES.COMPENSATION_PAYROLL,
  resolveEntityStatus: async (_moduleCode, _entityType, entityId) => {
    const payroll = await db.compensation_payroll.findUnique({
      where: { id: entityId },
      select: { state: true, payroll_code: true },
    })
    if (!payroll) return null
    return {
      currentStateCode: payroll.state || 'Drafting',
      workflowCode: MODULE_CODES.COMPENSATION_PAYROLL,
      title: payroll.payroll_code || `Payroll:${entityId}`,
    }
  },
})

export const getProposalsUseCase =
  globalForProposalDI.getProposalsUseCase ??
  new GetProposalsUseCase(acqProposalRepository, projectRepository)

export const createProposalUseCase =
  globalForProposalDI.createProposalUseCase ??
  new CreateProposalUseCase(acqProposalRepository, projectRepository)

export const getProposalDetailsUseCase =
  globalForProposalDI.getProposalDetailsUseCase ??
  new GetProposalDetailsUseCase(acqProposalRepository)

export const getMouzaAbstractUseCase =
  globalForProposalDI.getMouzaAbstractUseCase ??
  new GetMouzaAbstractUseCase(acqProposalRepository)

export const submitProposalUseCase =
  globalForProposalDI.submitProposalUseCase ??
  new SubmitProposalUseCase(acqProposalRepository, projectRepository, projectLimitService, proposalChecklistStatusUseCase)

export const updateProposalUseCase =
  globalForProposalDI.updateProposalUseCase ??
  new UpdateProposalUseCase(acqProposalRepository)

export const updateChecklistItemUseCase =
  globalForProposalDI.updateChecklistItemUseCase ??
  new UpdateChecklistItemUseCase(acqProposalRepository)

export const removePlotFromProposalUseCase =
  globalForProposalDI.removePlotFromProposalUseCase ??
  new RemovePlotFromProposalUseCase(acqProposalRepository)

export const reclassifyPlotUseCase =
  globalForProposalDI.reclassifyPlotUseCase ??
  new ReclassifyPlotUseCase(acqProposalRepository)

export const addPlotsToProposalUseCase =
  globalForProposalDI.addPlotsToProposalUseCase ??
  new AddPlotsToProposalUseCase(acqProposalRepository)

export const updatePlotUseCase =
  globalForProposalDI.updatePlotUseCase ??
  new UpdatePlotUseCase(acqProposalRepository)

export const deletePlotUseCase =
  globalForProposalDI.deletePlotUseCase ??
  new DeletePlotUseCase(acqProposalRepository)

export const approveBoardDeviationUseCase =
  globalForProposalDI.approveBoardDeviationUseCase ??
  new ApproveBoardDeviationUseCase(acqProposalRepository, projectRepository)

export const updateProposalCostSheetUseCase =
  globalForProposalDI.updateProposalCostSheetUseCase ??
  new UpdateProposalCostSheetUseCase(acqProposalRepository)

export const updateProposalRatesUseCase =
  globalForProposalDI.updateProposalRatesUseCase ??
  new UpdateProposalRatesUseCase(acqProposalRepository)

export const lockPlotScheduleUseCase =
  globalForProposalDI.lockPlotScheduleUseCase ??
  new LockPlotScheduleUseCase(acqProposalRepository)

export const updatePlotScheduleStatusUseCase =
  globalForProposalDI.updatePlotScheduleStatusUseCase ??
  new UpdatePlotScheduleStatusUseCase(acqProposalRepository, plotRepository)

export const updateSpecialFlagsUseCase =
  globalForProposalDI.updateSpecialFlagsUseCase ??
  new UpdateSpecialFlagsUseCase(acqProposalRepository)

export const proposalDocumentPackageService =
  globalForProposalDI.proposalDocumentPackageService ??
  new ProposalDocumentPackageService()

export const plotQueryService =
  globalForProposalDI.plotQueryService ??
  new PlotQueryService(plotRepository, acqProposalRepository)

if (process.env.NODE_ENV !== 'production') {
  globalForProposalDI.getProposalsUseCase = getProposalsUseCase
  globalForProposalDI.createProposalUseCase = createProposalUseCase
  globalForProposalDI.getProposalDetailsUseCase = getProposalDetailsUseCase
  globalForProposalDI.getMouzaAbstractUseCase = getMouzaAbstractUseCase
  globalForProposalDI.updateProposalCostSheetUseCase = updateProposalCostSheetUseCase
  globalForProposalDI.updateProposalRatesUseCase = updateProposalRatesUseCase
  globalForProposalDI.submitProposalUseCase = submitProposalUseCase
  globalForProposalDI.updateProposalUseCase = updateProposalUseCase
  globalForProposalDI.updateChecklistItemUseCase = updateChecklistItemUseCase
  globalForProposalDI.removePlotFromProposalUseCase = removePlotFromProposalUseCase
  globalForProposalDI.reclassifyPlotUseCase = reclassifyPlotUseCase
  globalForProposalDI.addPlotsToProposalUseCase = addPlotsToProposalUseCase
  globalForProposalDI.updatePlotUseCase = updatePlotUseCase
  globalForProposalDI.deletePlotUseCase = deletePlotUseCase
  globalForProposalDI.approveBoardDeviationUseCase = approveBoardDeviationUseCase
  globalForProposalDI.lockPlotScheduleUseCase = lockPlotScheduleUseCase
  globalForProposalDI.updatePlotScheduleStatusUseCase = updatePlotScheduleStatusUseCase
    globalForProposalDI.updateSpecialFlagsUseCase = updateSpecialFlagsUseCase
    globalForProposalDI.proposalDocumentPackageService = proposalDocumentPackageService
  globalForProposalDI.plotQueryService = plotQueryService
}
