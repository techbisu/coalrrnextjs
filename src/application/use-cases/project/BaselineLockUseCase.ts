import { IUseCase, Result, Fail, Ok } from '@/core'
import { IProjectRepository } from '@/domain/entities/project/ProjectRepository.interface'
import { ProjectApproval } from '@/domain/entities/project/ProjectApproval'
import { ProjectApprovalLocation } from '@/domain/entities/project/ProjectApprovalLocation'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES } from '@/core/config/module-codes.config'

export interface BaselineLockRequest {
  projectId: string
  approvedAreaAcres: string | number
  approvedBudgetINR: string | number
  approvedJobs: number
  approvalDate: Date
  approvalRefNo: string
  docId?: string
  mouzaLgds?: bigint[]
  userId: string
}

export class BaselineLockUseCase implements IUseCase<BaselineLockRequest, void> {
  constructor(
    private readonly projectRepository: IProjectRepository
  ) {}

  async execute(request: BaselineLockRequest): Promise<Result<void>> {
    const project = await this.projectRepository.findById(request.projectId)
    if (!project) return Fail('Project not found')

    if (project.isLocked()) {
      return Fail('Project is already baseline-locked.')
    }

    // 1. Create INITIAL_BASELINE approval
    const approvalResult = ProjectApproval.create({
      projCd: project.id,
      aprvArea: request.approvedAreaAcres,
      empSanc: request.approvedJobs,
      aprvDt: request.approvalDate,
      aprvRefNo: request.approvalRefNo,
      aprvDocId: request.docId,
      aprvType: 'INITIAL_PR',
      aprvLevel: 'BOARD_OF_DIRECTORS'
    })

    if (approvalResult.isFailure) return Fail(approvalResult.error)
    const approval = approvalResult.value

    const locations: ProjectApprovalLocation[] = []
    if (request.mouzaLgds && request.mouzaLgds.length > 0) {
      for (const mouza of request.mouzaLgds) {
        const locResult = ProjectApprovalLocation.create({
          aprvCd: approval.id,
          mouzaLgd: mouza
        })
        if (locResult.isFailure) return Fail(locResult.error)
        locations.push(locResult.value)
      }
    }

    // 2. Perform DB Transaction
    try {
      if (this.projectRepository.saveBaselineLock) {
        await this.projectRepository.saveBaselineLock(project, approval, locations, {
          approvedAreaAcres: request.approvedAreaAcres,
          approvedBudgetINR: request.approvedBudgetINR,
          approvedJobs: request.approvedJobs,
          userId: request.userId,
        })
      }
      // Publish both canonical and alias events
      await EventBus.publish({
        event_name: 'PROJECT_BASELINE_LOCKED',
        module: MODULE_CODES.PROJECT,
        user_id: request.userId,
        entity_id: project.id,
        data: {
          aprvId: approval.id,
          aprvRefNo: request.approvalRefNo,
          name: project.name,
          mine_cd: project.mineCds.join(', ')
        }
      })
      // Canonical PROJECT_LOCKED event for cross-module consumers
      await EventBus.publish({
        event_name: 'PROJECT_LOCKED',
        module: MODULE_CODES.PROJECT,
        user_id: request.userId,
        entity_id: project.id,
        data: {
          aprvId: approval.id,
          aprvRefNo: request.approvalRefNo,
          name: project.name,
          mine_cd: project.mineCds.join(', '),
          locked_at: new Date().toISOString()
        }
      })

      return Result.ok(undefined)
    } catch (err: any) {
      return Fail(`Transaction failed: ${err.message}`)
    }
  }
}
