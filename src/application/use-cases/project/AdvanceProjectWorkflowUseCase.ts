/**
 * src/application/use-cases/project/AdvanceProjectWorkflowUseCase.ts
 *
 * Clean Architecture Use Case: Advance Project Master Workflow Lifecycle (DEC-40).
 * Connects Module 1 (PROJECT_MASTER) to WorkflowSpineEngine.
 * Enforces role/tier permissions and gates transition to Approved on baseline validation.
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { PROJECT_MASTER_STATES } from '@/core/workflow/flows/projectMaster.flow'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { WorkflowActionDTO } from '@/core/workflow/spine/types'
import {
  hasAnyRole,
  hasAnyPermission,
  isPrivileged,
  type AuthUserSubject,
} from '@/core/authorization/utils/auth-user-guards'
import { ROLE_NAMES, TIER_PERMISSION_CODES } from '@/core/config/rbac.config'
import type { IProjectRepository } from '@/domain/entities/project/ProjectRepository.interface'

export interface AdvanceProjectWorkflowRequest {
  projectId: string
  action: string
  toState: string
  user: AuthUserSubject
  justification: string
  recommendation?: string
  meta?: Record<string, any>
  processId?: string
}

export class AdvanceProjectWorkflowUseCase
  implements IUseCase<AdvanceProjectWorkflowRequest, WorkflowActionDTO> {
  private engine: WorkflowSpineEngine
  private projectRepo?: IProjectRepository

  constructor(options?: {
    engine?: WorkflowSpineEngine
    projectRepo?: IProjectRepository
    prisma?: any
  }) {
    this.engine =
      options?.engine ??
      new WorkflowSpineEngine({
        prisma: options?.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      })
    this.projectRepo = options?.projectRepo
  }

  async execute(
    request: AdvanceProjectWorkflowRequest
  ): Promise<Result<WorkflowActionDTO>> {
    try {
      const { projectId, action, toState, user, justification, recommendation, meta } =
        request

      // 1. Minimum 20-character justification check (BR-29)
      const trimmedJustification = (justification ?? '').trim()
      if (trimmedJustification.length < 20) {
        return Fail(
          `JUSTIFICATION_TOO_SHORT: Justification must contain at least 20 non-whitespace characters (received ${trimmedJustification.length})`
        )
      }

      // 2. Gate transition to Approved on project baseline validation & role/tier authorization
      if (toState === PROJECT_MASTER_STATES.APPROVED) {
        // Enforce user authorization: AREA_GENERAL_MANAGER, GM_LRE, SUPER_ADMINISTRATOR, or tier permissions
        const isAuthorizedForApproval =
          hasAnyRole(user, [
            ROLE_NAMES.AREA_GENERAL_MANAGER,
            ROLE_NAMES.GM_LRE,
            ROLE_NAMES.SUPER_ADMINISTRATOR,
          ]) ||
          hasAnyPermission(user, [
            TIER_PERMISSION_CODES.AREA_OFFICE,
            TIER_PERMISSION_CODES.HQ_OFFICE,
          ]) ||
          isPrivileged(user)

        if (!isAuthorizedForApproval) {
          return Fail(
            'UNAUTHORIZED_ROLE: Requires Area General Manager, GM (L&RE), or tier permissions (tier.area_office/tier.hq_office) to approve project baseline'
          )
        }

        // Gate transition to Approved on project baseline validation (area and financial caps locked)
        if (this.projectRepo) {
          const project = await this.projectRepo.findById(projectId)
          if (!project) {
            return Fail(`PROJECT_NOT_FOUND: Project with ID "${projectId}" not found`)
          }
          if (!project.isLocked()) {
            return Fail(
              'BASELINE_NOT_VALIDATED: Project baseline caps (area and financial budget) must be locked before approval'
            )
          }
        } else if (meta?.isBaselineLocked === false) {
          return Fail(
            'BASELINE_NOT_VALIDATED: Project baseline caps (area and financial budget) must be locked before approval'
          )
        }
      }

      // 3. Locate or create Process in WorkflowSpineEngine
      let processId = request.processId
      if (!processId) {
        const procResult = await this.engine.getProcessByEntity(
          MODULE_CODES.PROJECT_MASTER,
          projectId,
          'PROJECT_MASTER'
        )

        if (procResult.isSuccess) {
          processId = procResult.value.id
        } else {
          const createResult = await this.engine.createProcess({
            entityType: MODULE_CODES.PROJECT_MASTER,
            entityId: projectId,
            flowCode: 'PROJECT_MASTER',
            initialState: PROJECT_MASTER_STATES.DRAFT,
          })
          if (createResult.isFailure) {
            return Fail(createResult.error)
          }
          processId = createResult.value.id
        }
      }

      // 4. Execute transition route via single-writer spine
      const actorId =
        user.id !== null && user.id !== undefined ? Number(user.id) : 1

      const routeResult = await this.engine.route({
        processId,
        action,
        toState,
        actorId: isNaN(actorId) ? 1 : actorId,
        actorRoles: user.roles ?? [],
        actorPermissions: user.permissions ?? [],
        justification: trimmedJustification,
        recommendation,
        meta,
      })

      return routeResult
    } catch (err: any) {
      return Fail(`ADVANCE_PROJECT_FAILED: ${err.message}`)
    }
  }
}
