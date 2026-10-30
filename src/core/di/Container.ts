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
}

export * from '@/infrastructure/di/Container'
export default Container
