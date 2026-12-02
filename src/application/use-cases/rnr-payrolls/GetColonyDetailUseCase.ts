import { IUseCase, Result, Ok, Fail } from '@/core'
import { CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config'
import type { AuthUserSubject } from '@/core/authorization/utils/auth-user-guards'
import { rnrColonyFlow } from '@/core/workflow/flows/rnr.flow'
import type {
  ColonyAllotmentDocketSummary,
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

export interface GetColonyDetailRequest {
  colonyIdOrCode: string
  user?: AuthUserSubject
}

export interface ColonyDetailResponse extends ColonyRecord {
  counts: {
    total: number
    vacant: number
    reserved: number
    allotted: number
    handed_over: number
  }
  plots: ColonyPlot[]
  allotment_dockets: ColonyAllotmentDocketSummary[]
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

export class GetColonyDetailUseCase
  implements IUseCase<GetColonyDetailRequest, ColonyDetailResponse>
{
  constructor(
    private readonly colonyPlotRepo: Pick<
      IColonyPlotRepository,
      'findColonyByIdOrCode' | 'findColonyByCode' | 'findPlotsByColony' | 'findAllotmentsByColony'
    >,
    private readonly deps?: {
      getAvailableRoutesUseCase?: GetAvailableRoutesUseCase
      getWorkflowHistoryUseCase?: GetWorkflowHistoryUseCase
    }
  ) {}

  async execute(request: GetColonyDetailRequest): Promise<Result<ColonyDetailResponse>> {
    try {
      const lookup = request.colonyIdOrCode?.trim()
      if (!lookup) {
        return Fail('COLONY_CODE_REQUIRED: Colony ID or code is required')
      }

      const colony = this.colonyPlotRepo.findColonyByIdOrCode
        ? await this.colonyPlotRepo.findColonyByIdOrCode(lookup)
        : this.colonyPlotRepo.findColonyByCode
        ? await this.colonyPlotRepo.findColonyByCode(lookup)
        : null

      if (!colony) {
        return Fail(`COLONY_NOT_FOUND: Resettlement colony '${request.colonyIdOrCode}' not found`)
      }

      const [plots, dockets] = await Promise.all([
        this.colonyPlotRepo.findPlotsByColony
          ? this.colonyPlotRepo.findPlotsByColony(colony.colony_code)
          : Promise.resolve([]),
        this.colonyPlotRepo.findAllotmentsByColony
          ? this.colonyPlotRepo.findAllotmentsByColony(colony.colony_code)
          : Promise.resolve([]),
      ])

      const counts = {
        total: plots.length > 0 ? plots.length : colony.total_plots ?? 0,
        vacant: 0,
        reserved: 0,
        allotted: 0,
        handed_over: 0,
      }
      for (const p of plots) {
        const st = (p.status || '').toUpperCase()
        if (st === 'VACANT') counts.vacant += 1
        else if (st === 'RESERVED') counts.reserved += 1
        else if (st === 'ALLOTTED') counts.allotted += 1
        else if (st === 'HANDED_OVER') counts.handed_over += 1
      }
      if (plots.length === 0 && counts.total > 0) {
        counts.vacant = counts.total
      }

      const states = Object.values(rnrColonyFlow.states).map((s, idx) => ({
        state_code: s.code,
        label: s.label,
        step_order: idx + 1,
        is_terminal: Boolean(s.isTerminal),
        assignedRole: s.assignedRole,
      }))

      const fallbackState = rnrColonyFlow.states[colony.status] ?? {
        code: colony.status,
        label: colony.status,
      }

      let process: ProcessDTO | null = null
      let currentState: StateDefinition = fallbackState
      let availableTransitions: RouteOptionDTO[] = []
      let claim: { isClaimed: boolean; claimedBy: number | null; isClaimedByMe: boolean } | null =
        null
      let history: WorkflowActionWithActorDTO[] = []

      if (this.deps?.getAvailableRoutesUseCase) {
        const routesRes = await this.deps.getAvailableRoutesUseCase.execute({
          entityType: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
          entityId: colony.colony_id || colony.colony_code,
          flowCode: WORKFLOW_CODES.RNR_COLONY,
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
          entityType: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
          entityId: colony.colony_id || colony.colony_code,
          flowCode: WORKFLOW_CODES.RNR_COLONY,
        })
        if (historyRes.isSuccess) {
          history = historyRes.value
        }
      }

      return Ok({
        ...colony,
        civic_amenities_certified: Boolean(colony.civic_amenities_certified),
        counts,
        plots,
        allotment_dockets: dockets,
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
      return Fail(`GET_COLONY_DETAIL_FAILED: ${err?.message ?? String(err)}`)
    }
  }
}
