import { db } from '@/lib/db'
import { EventBus } from '@/core/notifications/EventBus'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import { PrismaWorkflowFreezeRepository } from '@/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository'
import { WorkflowFreezeService } from '@/core/workflow/services/WorkflowFreezeService'
import {
  GetProcessUseCase,
  GetAvailableRoutesUseCase,
  CheckReadinessUseCase,
  ClaimProcessUseCase,
  GetWorkflowHistoryUseCase,
  GetInboxUseCase,
} from '@/application/use-cases/workflow/spine'

export const workflowFreezeRepository = new PrismaWorkflowFreezeRepository()
export const workflowFreezeService = new WorkflowFreezeService(workflowFreezeRepository)

// Universal Spine Engine Singletons (DEC-40)
export const workflowSpineEngine = new WorkflowSpineEngine({
  prisma: db,
  flows: FLOWS as any,
  guards: GUARDS,
  plugins: [...MODULE_PLUGINS],
  eventBus: EventBus as any,
  freezeService: workflowFreezeService,
})

export const workflowFlowRegistry = FLOWS

import { PrismaWorkflowTaskRepository } from '@/infrastructure/persistence/repositories/PrismaWorkflowTaskRepository'

// Universal Spine Application Use Cases
export const getProcessUseCase = new GetProcessUseCase(workflowSpineEngine)
export const getAvailableRoutesUseCase = new GetAvailableRoutesUseCase(workflowSpineEngine)
export const checkReadinessUseCase = new CheckReadinessUseCase(workflowSpineEngine)
export const claimProcessUseCase = new ClaimProcessUseCase(workflowSpineEngine)
export const getWorkflowHistoryUseCase = new GetWorkflowHistoryUseCase({ prisma: db, engine: workflowSpineEngine })
export const getInboxUseCase = new GetInboxUseCase(db)
export const getWorkflowInboxUseCase = getInboxUseCase

// Repositories & Domain Services
export const workflowTaskRepository = new PrismaWorkflowTaskRepository()
export { sectionRegistry, SectionRegistry } from '@/core/workflow/sections/SectionRegistry'
export { workflowReturnInvalidationService, WorkflowReturnInvalidationService } from '@/core/workflow/services/WorkflowReturnInvalidationService'

