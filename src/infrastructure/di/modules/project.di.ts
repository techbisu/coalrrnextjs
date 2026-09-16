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

// Repositories (singletons)
export const projectRepository =
  globalForProjectDI.projectRepository ?? new PrismaProjectRepository()
export const locationRepository =
  globalForProjectDI.locationRepository ?? new PrismaProjectApprovalLocationRepository()

// Services
export const complianceService =
  globalForProjectDI.complianceService ?? new ComplianceMonitorService(projectRepository, locationRepository)

// Use Cases (singletons sharing the same repository)
export const createProjectUseCase =
  globalForProjectDI.createProjectUseCase ?? new CreateProjectUseCase(projectRepository)
export const updateProjectUseCase =
  globalForProjectDI.updateProjectUseCase ?? new UpdateProjectUseCase(projectRepository)
export const getProjectDashboardUseCase =
  globalForProjectDI.getProjectDashboardUseCase ?? new GetProjectDashboardUseCase(projectRepository)
export const getProjectDetailUseCase =
  globalForProjectDI.getProjectDetailUseCase ?? new GetProjectDetailUseCase(projectRepository)
export const deleteProjectUseCase =
  globalForProjectDI.deleteProjectUseCase ?? new DeleteProjectUseCase(projectRepository)
export const baselineLockUseCase =
  globalForProjectDI.baselineLockUseCase ?? new BaselineLockUseCase(projectRepository)
export const approveFormXXIIUseCase =
  globalForProjectDI.approveFormXXIIUseCase ?? new ApproveFormXXIIUseCase(projectRepository)
export const generateFormXXIIUseCase =
  globalForProjectDI.generateFormXXIIUseCase ?? new GenerateFormXXIIUseCase(projectRepository, complianceService)
export const projectChecklistResolver =
  globalForProjectDI.projectChecklistResolver ?? new ProjectChecklistResolver(projectRepository)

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
