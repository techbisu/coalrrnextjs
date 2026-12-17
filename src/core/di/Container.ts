import { workflowTaskRepository, getWorkflowInboxUseCase } from '@/infrastructure/di/modules/workflow.di'
import * as InfraContainer from '@/infrastructure/di/Container'

export { workflowTaskRepository, getWorkflowInboxUseCase }

export const Container = {
  ...InfraContainer.Container,
  workflowTaskRepository,
  getWorkflowInboxUseCase,
  sequenceService: InfraContainer.sequenceService,
  encroachmentRepository: InfraContainer.encroachmentRepository,
  possessionRepository: InfraContainer.possessionRepository,
  recordEncroachmentUseCase: InfraContainer.recordEncroachmentUseCase,
  issueEvictionNoticeUseCase: InfraContainer.issueEvictionNoticeUseCase,
  resolveEncroachmentUseCase: InfraContainer.resolveEncroachmentUseCase,
  citizenNotificationDispatcher: InfraContainer.citizenNotificationDispatcher,
  applyEmploymentUseCase: InfraContainer.applyEmploymentUseCase,
  employmentRepository: InfraContainer.employmentRepository,
  appointNomineeUseCase: InfraContainer.appointNomineeUseCase,
  publishEmploymentApplicationUseCase: InfraContainer.publishEmploymentApplicationUseCase,
  attachSignedFormAUseCase: InfraContainer.attachSignedFormAUseCase,
  revokeContributionUseCase: InfraContainer.revokeContributionUseCase,
  advanceEmploymentWorkflowUseCase: InfraContainer.advanceEmploymentWorkflowUseCase,
  checkApplicationGatesUseCase: InfraContainer.checkApplicationGatesUseCase,
}

export * from '@/infrastructure/di/Container'
export default Container
