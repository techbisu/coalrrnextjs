import { PrismaNomineePoolRepository } from '@/infrastructure/persistence/repositories/PrismaNomineePoolRepository'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { GetNomineePoolsUseCase } from '@/application/use-cases/employment/GetNomineePoolsUseCase'
import { GetNomineePoolDetailUseCase } from '@/application/use-cases/employment/GetNomineePoolDetailUseCase'
import { GetPoolDashboardUseCase } from '@/application/use-cases/employment/GetPoolDashboardUseCase'
import { SubmitFormAUseCase } from '@/application/use-cases/employment/SubmitFormAUseCase'
import { CheckNominationEligibilityUseCase } from '@/application/use-cases/employment/CheckNominationEligibilityUseCase'
import { RevokeContributionUseCase } from '@/application/use-cases/employment/RevokeContributionUseCase'
import { InternalNominateUseCase } from '@/application/use-cases/employment/InternalNominateUseCase'
import { NominateEmploymentUseCase } from '@/application/use-cases/employment/NominateEmploymentUseCase'
import { CreateNomineePoolUseCase } from '@/application/use-cases/employment/CreateNomineePoolUseCase'
import { VerifyNomineePoolUseCase } from '@/application/use-cases/employment/VerifyNomineePoolUseCase'

import { PrismaDocumentTemplateRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentTemplateRepository'
import { PrismaDocumentInstanceRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository'
import { fileRepository, uploadFileUseCase, storageProvider } from './file.di'
import { citizenRepository } from './auth.di'
import { colonyPlotRepository } from './finance.di'

import { PrismaNotificationStorage } from '@/infrastructure/persistence/repositories/PrismaNotificationStorage'
import { PrismaOutboxRepository } from '@/infrastructure/persistence/repositories/PrismaOutboxRepository'
import { NotificationConfig } from '@/core/notifications/NotificationConfig'
import { Audit } from '@/core/audit/services/AuditService'
import { CitizenNotificationDispatcher } from '@/infrastructure/services/CitizenNotificationDispatcher'

import { ChecklistContextRegistry } from '@/core/checklist/registry/ChecklistContextRegistry'
import { PrismaChecklistRepository } from '@/infrastructure/persistence/repositories/PrismaChecklistRepository'
import { GeneratedDocumentChecklistAdapter } from '@/core/checklist/services/GeneratedDocumentChecklistAdapter'
import { GetChecklistStatusUseCase } from '@/core/checklist/usecases/GetChecklistStatusUseCase'
import { UpdateChecklistSubmissionUseCase } from '@/core/checklist/usecases/UpdateChecklistSubmissionUseCase'

import { ProjectChecklistResolver } from '@/modules/project-master/services/ProjectChecklistResolver'
import { PrismaProjectRepository } from '@/infrastructure/persistence/repositories/PrismaProjectRepository'
import { ProposalChecklistResolver } from '@/core/proposal/checklist/ProposalChecklistResolver'
import { PayrollChecklistResolver } from '@/modules/payrolls/services/PayrollChecklistResolver'
import { PrismaAcqProposalRepository } from '@/infrastructure/persistence/repositories/PrismaAcqProposalRepository'
import { ManualMilestoneService } from '@/core/workflow/services/ManualMilestoneService'
import { PrismaEntityFlagRepository } from '@/core/flags/infrastructure/persistence/PrismaEntityFlagRepository'
import { EntityFlagService } from '@/core/flags/services/EntityFlagService'
import { FactResolver } from '@/core/flags/services/FactResolver'
import { AcqLandScheduleFactAdapter } from '@/core/flags/adapters/AcqLandScheduleFactAdapter'
import { ProjectFactAdapter } from '@/core/flags/adapters/ProjectFactAdapter'
import { CompensationPayrollFactAdapter } from '@/core/flags/adapters/CompensationPayrollFactAdapter'
import { PossessionFactAdapter } from '@/core/flags/adapters/PossessionFactAdapter'
import { RnrPayrollFactAdapter } from '@/core/flags/adapters/RnrPayrollFactAdapter'
import { RnrPayrollChecklistResolver } from '@/modules/rnr-payrolls/services/RnrPayrollChecklistResolver'
import { EmploymentChecklistResolver } from '@/modules/employment/services/EmploymentChecklistResolver'
import { PossessionChecklistContextResolver } from '@/core/checklist/services/PossessionChecklistContextResolver'
import { NomineePoolFactAdapter } from '@/core/flags/adapters/NomineePoolFactAdapter'
import { DisbursementFactAdapter } from '@/core/flags/adapters/DisbursementFactAdapter'
import { PafFamilyFactAdapter } from '@/core/flags/adapters/PafFamilyFactAdapter'
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder'

// Removed PrismaWorkflowStateRepository
import { DocumentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'


import { jobDispatcher as coreJobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { PrismaHealthCheckRepository } from '@/infrastructure/persistence/repositories/PrismaHealthCheckRepository'
import { HealthService } from '@/core/health/services/HealthService'
import { PrismaMasterLookupRepository } from '@/infrastructure/persistence/repositories/PrismaMasterLookupRepository'
import { transactionManager } from './transaction.di'
import { sequenceService as coreSequenceService, SequenceService } from '@/core/sequence/SequenceService'

const globalForCoreDI = globalThis as unknown as {
  healthCheckRepository: PrismaHealthCheckRepository | undefined
  healthService: HealthService | undefined
  masterLookupRepository: PrismaMasterLookupRepository | undefined
  getNomineePoolsUseCase: GetNomineePoolsUseCase | undefined
  getNomineePoolDetailUseCase: GetNomineePoolDetailUseCase | undefined
  getPoolDashboardUseCase: GetPoolDashboardUseCase | undefined
  submitFormAUseCase: SubmitFormAUseCase | undefined
  checkNominationEligibilityUseCase: CheckNominationEligibilityUseCase | undefined
  revokeContributionUseCase: RevokeContributionUseCase | undefined
  internalNominateUseCase: InternalNominateUseCase | undefined
  nominateEmploymentUseCase: NominateEmploymentUseCase | undefined
  createNomineePoolUseCase: CreateNomineePoolUseCase | undefined
  verifyNomineePoolUseCase: VerifyNomineePoolUseCase | undefined
  documentTemplateRepository: PrismaDocumentTemplateRepository | undefined
  documentInstanceRepository: PrismaDocumentInstanceRepository | undefined
  jobDispatcher: import('@/core/jobs/services/JobDispatcherService').JobDispatcherService | undefined
  checklistRegistry: ChecklistContextRegistry | undefined
  getChecklistStatusUseCase: GetChecklistStatusUseCase | undefined
  updateChecklistSubmissionUseCase: UpdateChecklistSubmissionUseCase | undefined
  manualMilestoneService: ManualMilestoneService | undefined
  documentSignatureRequirementResolver: DocumentSignatureRequirementResolver | undefined
  outboxRepository: PrismaOutboxRepository | undefined
  sequenceService: SequenceService | undefined
  citizenNotificationDispatcher: CitizenNotificationDispatcher | undefined
}

export const nomineePoolRepository = new PrismaNomineePoolRepository(transactionManager)
const documentTemplateRepository = new PrismaDocumentTemplateRepository()
const documentInstanceRepository = new PrismaDocumentInstanceRepository()
const notificationStorage = new PrismaNotificationStorage()
export const outboxRepository = globalForCoreDI.outboxRepository ?? new PrismaOutboxRepository()

// Initialize Global Configs
NotificationConfig.initialize(notificationStorage)

export const entityFlagRepository = new PrismaEntityFlagRepository()
export const entityFlagService = new EntityFlagService(entityFlagRepository)

export const factResolver = new FactResolver(entityFlagRepository)
factResolver.registerAdapter(new AcqLandScheduleFactAdapter())
factResolver.registerAdapter(new ProjectFactAdapter())
factResolver.registerAdapter(new CompensationPayrollFactAdapter())
factResolver.registerAdapter(new PossessionFactAdapter())
factResolver.registerAdapter(new RnrPayrollFactAdapter())
factResolver.registerAdapter(new NomineePoolFactAdapter())
factResolver.registerAdapter(new DisbursementFactAdapter())
factResolver.registerAdapter(new PafFamilyFactAdapter())

export const conditionContextBuilder = new ConditionContextBuilder(factResolver)

const checklistRegistry = globalForCoreDI.checklistRegistry ?? new ChecklistContextRegistry(conditionContextBuilder)
checklistRegistry.setConditionContextBuilder(conditionContextBuilder)

checklistRegistry.register('PROJECT', new ProjectChecklistResolver(new PrismaProjectRepository()))
checklistRegistry.register(MODULE_CODES.LAND_SCHEDULE, new ProposalChecklistResolver(new PrismaAcqProposalRepository(), conditionContextBuilder))
checklistRegistry.register(MODULE_CODES.COMPENSATION_PAYROLL, new PayrollChecklistResolver(conditionContextBuilder))
checklistRegistry.register(MODULE_CODES.EMPLOYMENT_APP, new EmploymentChecklistResolver(conditionContextBuilder))
checklistRegistry.register(MODULE_CODES.RNR_PAYROLL, new RnrPayrollChecklistResolver(conditionContextBuilder))
checklistRegistry.register(MODULE_CODES.POSSESSION, new PossessionChecklistContextResolver(conditionContextBuilder))
checklistRegistry.register(CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD, new PossessionChecklistContextResolver(conditionContextBuilder))

export const checklistRepository = new PrismaChecklistRepository()
const documentAdapter = new GeneratedDocumentChecklistAdapter(documentInstanceRepository, checklistRepository)
export const generatedDocumentChecklistAdapter = documentAdapter

// DocumentSignatureRequirementResolver — injected with the template repository, not using global db
const documentSignatureRequirementResolver = globalForCoreDI.documentSignatureRequirementResolver ?? new DocumentSignatureRequirementResolver(documentTemplateRepository)

export const getNomineePoolsUseCase = globalForCoreDI.getNomineePoolsUseCase ?? new GetNomineePoolsUseCase(nomineePoolRepository)
export const getNomineePoolDetailUseCase = globalForCoreDI.getNomineePoolDetailUseCase ?? new GetNomineePoolDetailUseCase(nomineePoolRepository)
export const getPoolDashboardUseCase = globalForCoreDI.getPoolDashboardUseCase ?? new GetPoolDashboardUseCase(nomineePoolRepository)
export const submitFormAUseCase = globalForCoreDI.submitFormAUseCase ?? new SubmitFormAUseCase(nomineePoolRepository)
export const checkNominationEligibilityUseCase = globalForCoreDI.checkNominationEligibilityUseCase ?? new CheckNominationEligibilityUseCase(nomineePoolRepository)
export const revokeContributionUseCase = globalForCoreDI.revokeContributionUseCase ?? new RevokeContributionUseCase(nomineePoolRepository, transactionManager)
export const internalNominateUseCase = globalForCoreDI.internalNominateUseCase ?? new InternalNominateUseCase(nomineePoolRepository)
export const nominateEmploymentUseCase = globalForCoreDI.nominateEmploymentUseCase ?? new NominateEmploymentUseCase(nomineePoolRepository)
export const createNomineePoolUseCase = globalForCoreDI.createNomineePoolUseCase ?? new CreateNomineePoolUseCase(nomineePoolRepository)
export const verifyNomineePoolUseCase = globalForCoreDI.verifyNomineePoolUseCase ?? new VerifyNomineePoolUseCase(nomineePoolRepository)

export const getChecklistStatusUseCase = globalForCoreDI.getChecklistStatusUseCase ?? new GetChecklistStatusUseCase(checklistRepository, checklistRegistry, documentAdapter)
export const updateChecklistSubmissionUseCase = globalForCoreDI.updateChecklistSubmissionUseCase ?? new UpdateChecklistSubmissionUseCase(checklistRepository, checklistRegistry, getChecklistStatusUseCase, transactionManager)
export const manualMilestoneService = globalForCoreDI.manualMilestoneService ?? new ManualMilestoneService()

export const documentTemplateRepositoryExport = globalForCoreDI.documentTemplateRepository ?? documentTemplateRepository
export const documentInstanceRepositoryExport = globalForCoreDI.documentInstanceRepository ?? documentInstanceRepository

export const auditQueue = {
  push: (payload: any) => {
    const action = payload.event_type || payload.action || 'UNKNOWN'
    const entityInfo = payload.entity_name ? ` on ${payload.entity_name} (${payload.entity_id || 'unknown'})` : ''
    const remarks = payload.remarks ? ` | Remarks: ${payload.remarks}` : ''

    Audit.logCustomAction({
      activity: `[${action}]${entityInfo}${remarks}`,
      userId: payload.user_id || 'system'
    }).catch(console.error);
  }
}

export { transactionManager }
export const healthCheckRepository = new PrismaHealthCheckRepository()
export const healthService = globalForCoreDI.healthService ?? new HealthService(healthCheckRepository)
export const masterLookupRepository = globalForCoreDI.masterLookupRepository ?? new PrismaMasterLookupRepository()

export const jobDispatcher = globalForCoreDI.jobDispatcher ?? coreJobDispatcher
export const sequenceService = globalForCoreDI.sequenceService ?? coreSequenceService
export const citizenNotificationDispatcher = globalForCoreDI.citizenNotificationDispatcher ?? new CitizenNotificationDispatcher(citizenRepository, Audit)
export const auditService = Audit
export const Container = {
  transactionManager,
  healthCheckRepository,
  healthService,
  masterLookupRepository,
  jobDispatcher,
  sequenceService,
  checklistRegistry,
  getChecklistStatusUseCase,
  updateChecklistSubmissionUseCase,

  entityFlagRepository,
  entityFlagService,
  factResolver,
  conditionContextBuilder,
  auditQueue,
  auditService: Audit,
  getNomineePoolsUseCase,
  getNomineePoolDetailUseCase,
  getPoolDashboardUseCase,
  submitFormAUseCase,
  checkNominationEligibilityUseCase,
  revokeContributionUseCase,
  internalNominateUseCase,
  nominateEmploymentUseCase,
  uploadFileUseCase,
  /** Repositories — inject into services instead of using db directly */
  fileRepository,
  storageProvider,
  documentInstanceRepository,
  documentTemplateRepository,
  documentSignatureRequirementResolver,
  outboxRepository,
  citizenRepository,
  colonyPlotRepository,
  citizenNotificationDispatcher,
}

if (process.env.NODE_ENV !== 'production') {
  globalForCoreDI.getNomineePoolsUseCase = getNomineePoolsUseCase
  globalForCoreDI.getNomineePoolDetailUseCase = getNomineePoolDetailUseCase
  globalForCoreDI.getPoolDashboardUseCase = getPoolDashboardUseCase
  globalForCoreDI.submitFormAUseCase = submitFormAUseCase
  globalForCoreDI.checkNominationEligibilityUseCase = checkNominationEligibilityUseCase
  globalForCoreDI.revokeContributionUseCase = revokeContributionUseCase
  globalForCoreDI.internalNominateUseCase = internalNominateUseCase
  globalForCoreDI.nominateEmploymentUseCase = nominateEmploymentUseCase
  globalForCoreDI.createNomineePoolUseCase = createNomineePoolUseCase
  globalForCoreDI.verifyNomineePoolUseCase = verifyNomineePoolUseCase
  globalForCoreDI.documentTemplateRepository = documentTemplateRepositoryExport
  globalForCoreDI.documentInstanceRepository = documentInstanceRepositoryExport
  globalForCoreDI.jobDispatcher = jobDispatcher
  globalForCoreDI.sequenceService = sequenceService
  globalForCoreDI.checklistRegistry = checklistRegistry
  globalForCoreDI.getChecklistStatusUseCase = getChecklistStatusUseCase
  globalForCoreDI.updateChecklistSubmissionUseCase = updateChecklistSubmissionUseCase
  globalForCoreDI.manualMilestoneService = manualMilestoneService
  globalForCoreDI.documentSignatureRequirementResolver = documentSignatureRequirementResolver
  globalForCoreDI.healthCheckRepository = healthCheckRepository
  globalForCoreDI.healthService = healthService
  globalForCoreDI.masterLookupRepository = masterLookupRepository
  globalForCoreDI.outboxRepository = outboxRepository
  globalForCoreDI.citizenNotificationDispatcher = citizenNotificationDispatcher
}
