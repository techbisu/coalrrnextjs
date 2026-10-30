import { PrismaWorkflowTaskRepository } from '@/infrastructure/persistence/repositories/PrismaWorkflowTaskRepository'
import { GetWorkflowInboxUseCase } from '@/application/use-cases/workflow/GetWorkflowInboxUseCase'

export const workflowTaskRepository = new PrismaWorkflowTaskRepository()
export const getWorkflowInboxUseCase = new GetWorkflowInboxUseCase(workflowTaskRepository)

export { workflowEngineServer, workflowService } from '@/core/workflow/WorkflowEngineServer'
export { workflowStateService } from '@/core/workflow/services/WorkflowStateService'
export { sectionRegistry, SectionRegistry } from '@/core/workflow/sections/SectionRegistry'
export { workflowReturnInvalidationService, WorkflowReturnInvalidationService } from '@/core/workflow/services/WorkflowReturnInvalidationService'

