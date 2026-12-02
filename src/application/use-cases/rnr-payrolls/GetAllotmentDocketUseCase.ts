import { IUseCase, Result, Ok, Fail } from '@/core'
import { CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import { rnrAllotmentFlow } from '@/core/workflow/flows/rnr.flow'
import type {
  AllotmentDocketDetail,
  ColonyPlot,
  ColonyRecord,
  IColonyPlotRepository,
} from '@/modules/rnr-payrolls/interfaces/IColonyPlotRepository'
import type {
  GetAvailableRoutesUseCase,
  RouteOptionDTO,
} from '@/application/use-cases/workflow/spine/GetAvailableRoutesUseCase'
import type {
  GetWorkflowHistoryUseCase,
  WorkflowActionWithActorDTO,
} from '@/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase'
import type { ProcessDTO, StateDefinition } from '@/core/workflow/spine/types'

export interface GetAllotmentDocketRequest {
  allotmentId: string
  user?: AuthUserSubject
}

export interface AllotmentDocketDetailResponse {
  docket: {
    allotment_id: string
    allotment_ref: string
    paf_id: string
    colony_code: string
    plot_no: string
    plot_area_sqm: number
    allotted_at: string
    allotted_by?: string
    status: string
    possession_status: string
    deed_reg_no: string | null
    deed_reg_date: string | null
    remarks?: string | null
    created_at: string
  }
  paf_family: AllotmentDocketDetail['paf_family']
  colony: ColonyRecord | null
  plot: ColonyPlot | null
  available_plots: ColonyPlot[]
  civic_amenities_certified: boolean
  workflow: {
    process: ProcessDTO | null
    currentState: StateDefinition
    availableTransitions: RouteOptionDTO[]
    claim: {
      isClaimed: boolean
      claimedBy: number | null
      isClaimedByMe: boolean
    } | null
    states: Array<{
      state_code: string
      label: string
      step_order: number
      is_terminal: boolean
      assignedRole?: string
    }>
  }
  history: WorkflowActionWithActorDTO[]
}

export class GetAllotmentDocketUseCase
  implements IUseCase<GetAllotmentDocketRequest, AllotmentDocketDetailResponse>
{
  constructor(
    private readonly colonyPlotRepo: Pick<IColonyPlotRepository, 'findAllotmentDetailById'>,
    private readonly deps?: {
      getAvailableRoutesUseCase?: GetAvailableRoutesUseCase
      getWorkflowHistoryUseCase?: GetWorkflowHistoryUseCase
    }
  ) {}

  async execute(
    request: GetAllotmentDocketRequest
  ): Promise<Result<AllotmentDocketDetailResponse>> {
    try {
      const id = request.allotmentId?.trim()
      if (!id) {
        return Fail('ALLOTMENT_ID_REQUIRED: Allotment docket ID is required')
      }

      if (!this.colonyPlotRepo.findAllotmentDetailById) {
        return Fail('REPOSITORY_UNSUPPORTED: findAllotmentDetailById is not implemented')
      }

      const detail = await this.colonyPlotRepo.findAllotmentDetailById(id)
      if (!detail) {
        return Fail(`ALLOTMENT_NOT_FOUND: Allotment docket '${id}' not found`)
      }

      const states = Object.values(rnrAllotmentFlow.states).map((s, idx) => ({
        state_code: s.code,
        label: s.label,
        step_order: idx + 1,
        is_terminal: Boolean(s.isTerminal),
        assignedRole: s.assignedRole,
      }))

      const fallbackState = rnrAllotmentFlow.states[detail.status] ?? {
        code: detail.status,
        label: detail.status,
      }

      let process: ProcessDTO | null = null
      let currentState: StateDefinition = fallbackState
      let availableTransitions: RouteOptionDTO[] = []
      let claim: { isClaimed: boolean; claimedBy: number | null; isClaimedByMe: boolean } | null =
        null
      let history: WorkflowActionWithActorDTO[] = []

      if (this.deps?.getAvailableRoutesUseCase) {
        const routesRes = await this.deps.getAvailableRoutesUseCase.execute({
          entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
          entityId: detail.allotment_id,
          flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
          actorRoles: request.user?.roles ?? [],
          actorPermissions: request.user?.permissions ?? [],
          actorId: request.user?.id ? Number(request.user.id) : 0,
        })
        if (routesRes.isSuccess) {
          process = routesRes.value.process
          currentState = routesRes.value.currentState
          availableTransitions = routesRes.value.routes
          claim = routesRes.value.claim ?? null
        }
      }

      if (this.deps?.getWorkflowHistoryUseCase) {
        const historyRes = await this.deps.getWorkflowHistoryUseCase.execute({
          processId: process?.id,
          entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
          entityId: detail.allotment_id,
          flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
        })
        if (historyRes.isSuccess) {
          history = historyRes.value
        }
      }

      return Ok({
        docket: {
          allotment_id: detail.allotment_id,
          allotment_ref: detail.allotment_ref,
          paf_id: detail.paf_id,
          colony_code: detail.colony_code,
          plot_no: detail.plot_no,
          plot_area_sqm: detail.plot_area_sqm,
          allotted_at: detail.allotted_at,
          allotted_by: detail.allotted_by,
          status: process?.state || detail.status,
          possession_status: detail.possession_status || 'PENDING',
          deed_reg_no: detail.deed_reg_no ?? null,
          deed_reg_date: detail.deed_reg_date ?? null,
          remarks: detail.remarks ?? null,
          created_at: detail.created_at,
        },
        paf_family: detail.paf_family,
        colony: detail.colony,
        plot: detail.plot,
        available_plots: detail.available_plots,
        civic_amenities_certified: Boolean(detail.colony?.civic_amenities_certified),
        workflow: {
          process,
          currentState,
          availableTransitions,
          claim,
          states,
        },
        history,
      })
    } catch (err: any) {
      return Fail(`GET_ALLOTMENT_DOCKET_FAILED: ${err?.message ?? String(err)}`)
    }
  }
}
