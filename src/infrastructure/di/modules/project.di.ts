import { PrismaProjectRepository } from '@/infrastructure/persistence/repositories/PrismaProjectRepository'

import { CreateProjectUseCase } from '@/application/use-cases/project/CreateProjectUseCase'
import { UpdateProjectUseCase } from '@/application/use-cases/project/UpdateProjectUseCase'
import { GetProjectDashboardUseCase } from '@/application/use-cases/project/GetProjectDashboardUseCase'
import { GetProjectDetailUseCase } from '@/application/use-cases/project/GetProjectDetailUseCase'
import { DeleteProjectUseCase } from '@/application/use-cases/project/DeleteProjectUseCase'
import { BaselineLockUseCase } from '@/application/use-cases/project/BaselineLockUseCase'
import { ApproveFormXXIIUseCase } from '@/application/use-cases/project/ApproveFormXXIIUseCase'
import { GenerateFormXXIIUseCase } from '@/application/use-cases/project/GenerateFormXXIIUseCase'
import { ComplianceMonitorService } from '@/core/compliance/services/ComplianceMonitorService'
import { PrismaProjectApprovalLocationRepository } from '@/infrastructure/persistence/repositories/PrismaProjectApprovalLocationRepository'
import { ProjectChecklistResolver } from '@/modules/project-master/services/ProjectChecklistResolver'

const globalForProjectDI = globalThis as unknown as {
  projectRepository: PrismaProjectRepository | undefined
  locationRepository: PrismaProjectApprovalLocationRepository | undefined
  complianceService: ComplianceMonitorService | undefined
  createProjectUseCase: CreateProjectUseCase | undefined
  updateProjectUseCase: UpdateProjectUseCase | undefined
  getProjectDashboardUseCase: GetProjectDashboardUseCase | undefined
  getProjectDetailUseCase: GetProjectDetailUseCase | undefined
  deleteProjectUseCase: DeleteProjectUseCase | undefined
  baselineLockUseCase: BaselineLockUseCase | undefined
  approveFormXXIIUseCase: ApproveFormXXIIUseCase | undefined
  generateFormXXIIUseCase: GenerateFormXXIIUseCase | undefined
  projectChecklistResolver: ProjectChecklistResolver | undefined
}

// Repositories (singletons — refresh automatically across Turbopack HMR if class definition changes)
const cachedProjectRepo = globalForProjectDI.projectRepository
export const projectRepository =
  cachedProjectRepo &&
  cachedProjectRepo instanceof PrismaProjectRepository &&
  typeof cachedProjectRepo.previewProjectCodes === 'function'
    ? cachedProjectRepo
    : new PrismaProjectRepository()

const cachedLocationRepo = globalForProjectDI.locationRepository
export const locationRepository =
  cachedLocationRepo && cachedLocationRepo instanceof PrismaProjectApprovalLocationRepository
    ? cachedLocationRepo
    : new PrismaProjectApprovalLocationRepository()

// Services
const cachedComplianceService = globalForProjectDI.complianceService
export const complianceService =
  cachedComplianceService &&
  cachedComplianceService instanceof ComplianceMonitorService &&
  cachedProjectRepo === projectRepository
    ? cachedComplianceService
    : new ComplianceMonitorService(projectRepository, locationRepository)

// Use Cases (singletons sharing the same repository — refresh on HMR if repo or use case class changes)
export const createProjectUseCase =
  globalForProjectDI.createProjectUseCase &&
  globalForProjectDI.createProjectUseCase instanceof CreateProjectUseCase &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.createProjectUseCase
    : new CreateProjectUseCase(projectRepository)
export const updateProjectUseCase =
  globalForProjectDI.updateProjectUseCase &&
  globalForProjectDI.updateProjectUseCase instanceof UpdateProjectUseCase &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.updateProjectUseCase
    : new UpdateProjectUseCase(projectRepository)
export const getProjectDashboardUseCase =
  globalForProjectDI.getProjectDashboardUseCase &&
  globalForProjectDI.getProjectDashboardUseCase instanceof GetProjectDashboardUseCase &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.getProjectDashboardUseCase
    : new GetProjectDashboardUseCase(projectRepository)
export const getProjectDetailUseCase =
  globalForProjectDI.getProjectDetailUseCase &&
  globalForProjectDI.getProjectDetailUseCase instanceof GetProjectDetailUseCase &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.getProjectDetailUseCase
    : new GetProjectDetailUseCase(projectRepository)
export const deleteProjectUseCase =
  globalForProjectDI.deleteProjectUseCase &&
  globalForProjectDI.deleteProjectUseCase instanceof DeleteProjectUseCase &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.deleteProjectUseCase
    : new DeleteProjectUseCase(projectRepository)
export const baselineLockUseCase =
  globalForProjectDI.baselineLockUseCase &&
  globalForProjectDI.baselineLockUseCase instanceof BaselineLockUseCase &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.baselineLockUseCase
    : new BaselineLockUseCase(projectRepository)
export const approveFormXXIIUseCase =
  globalForProjectDI.approveFormXXIIUseCase &&
  globalForProjectDI.approveFormXXIIUseCase instanceof ApproveFormXXIIUseCase &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.approveFormXXIIUseCase
    : new ApproveFormXXIIUseCase(projectRepository)
export const generateFormXXIIUseCase =
  globalForProjectDI.generateFormXXIIUseCase &&
  globalForProjectDI.generateFormXXIIUseCase instanceof GenerateFormXXIIUseCase &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.generateFormXXIIUseCase
    : new GenerateFormXXIIUseCase(projectRepository, complianceService)
export const projectChecklistResolver =
  globalForProjectDI.projectChecklistResolver &&
  globalForProjectDI.projectChecklistResolver instanceof ProjectChecklistResolver &&
  cachedProjectRepo === projectRepository
    ? globalForProjectDI.projectChecklistResolver
    : new ProjectChecklistResolver(projectRepository)

if (process.env.NODE_ENV !== 'production') {
  globalForProjectDI.projectRepository = projectRepository
  globalForProjectDI.locationRepository = locationRepository
  globalForProjectDI.complianceService = complianceService
  globalForProjectDI.createProjectUseCase = createProjectUseCase
  globalForProjectDI.updateProjectUseCase = updateProjectUseCase
  globalForProjectDI.getProjectDashboardUseCase = getProjectDashboardUseCase
  globalForProjectDI.getProjectDetailUseCase = getProjectDetailUseCase
  globalForProjectDI.deleteProjectUseCase = deleteProjectUseCase
  globalForProjectDI.baselineLockUseCase = baselineLockUseCase
  globalForProjectDI.approveFormXXIIUseCase = approveFormXXIIUseCase
  globalForProjectDI.generateFormXXIIUseCase = generateFormXXIIUseCase
  globalForProjectDI.projectChecklistResolver = projectChecklistResolver
}
