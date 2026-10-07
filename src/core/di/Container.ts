import { workflowTaskRepository, getWorkflowInboxUseCase } from '@/infrastructure/di/modules/workflow.di'
import * as InfraContainer from '@/infrastructure/di/Container'

export { workflowTaskRepository, getWorkflowInboxUseCase }

export const Container = {
  ...InfraContainer.Container,
  workflowTaskRepository,
  getWorkflowInboxUseCase,
}

export * from '@/infrastructure/di/Container'
export default Container
