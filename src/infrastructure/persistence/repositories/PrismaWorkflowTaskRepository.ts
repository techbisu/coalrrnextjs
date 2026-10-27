import { db } from '@/lib/db'
import { Prisma } from '@/lib/generated/prisma/client'
import {
  IWorkflowTaskRepository,
  InboxFilterDto,
  PaginatedWorkflowTasksDto,
  InboxStatsDto,
  WorkflowTaskItemDto,
  WorkflowTaskProcessInstanceSummary,
  WorkflowTaskProposalSummary,
} from '@/domain/repositories/IWorkflowTaskRepository'
import { CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'

export class PrismaWorkflowTaskRepository implements IWorkflowTaskRepository {
  async findTasks(filter: InboxFilterDto): Promise<PaginatedWorkflowTasksDto> {
    const page = Math.max(1, filter.page ?? 1)
    const pageSize = Math.max(1, Math.min(100, filter.pageSize ?? 10))
    const skip = (page - 1) * pageSize
    const take = pageSize

    const andConditions: Prisma.workflow_taskWhereInput[] = []

    // 1. Status Filter
    if (filter.status && filter.status !== 'ALL') {
      andConditions.push({ status: filter.status.toUpperCase() })
    }

    // 2. Task Type Filter
    if (filter.taskType && filter.taskType !== 'ALL') {
      andConditions.push({ task_type: filter.taskType.toUpperCase() })
    }

    // 3. User & Role Scope
    if (filter.scope !== 'all') {
      const userConditions: Prisma.workflow_taskWhereInput[] = []
      if (filter.userId !== undefined && !isNaN(filter.userId)) {
        userConditions.push({ assigned_user_id: filter.userId })
      }
      if (filter.roles && filter.roles.length > 0) {
        if (filter.userId !== undefined && !isNaN(filter.userId)) {
          userConditions.push({
            assigned_role: { in: filter.roles },
            assigned_user_id: null,
          })
        } else {
          userConditions.push({ assigned_role: { in: filter.roles } })
        }
      }
      if (userConditions.length > 0) {
        andConditions.push({ OR: userConditions })
      }
    }

    // 4. Search Filter
    if (filter.search && filter.search.trim().length > 0) {
      const term = filter.search.trim()

      // Look up matching proposals
      const matchingProposals = await db.acq_proposal.findMany({
        where: { proposal_no: { contains: term, mode: 'insensitive' } },
        select: { proposal_id: true },
        take: 20,
      })
      const proposalIds = matchingProposals.map((p) => p.proposal_id)

      // Look up matching process definitions
      const matchingDefs = await db.process_definition.findMany({
        where: {
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { process_code: { contains: term, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
        take: 20,
      })
      const defIds = matchingDefs.map((d) => d.id)

      // Look up process instances matching either the proposal or process definition
      const matchingInstances = await db.process_instance.findMany({
        where: {
          OR: [
            ...(proposalIds.length > 0 ? [{ entity_id: { in: proposalIds } }] : []),
            ...(defIds.length > 0 ? [{ process_definition_id: { in: defIds } }] : []),
          ],
        },
        select: { id: true },
        take: 50,
      })
      const matchingInstanceIds = matchingInstances.map((i) => i.id)

      const searchConditions: Prisma.workflow_taskWhereInput[] = [
        { task_label: { contains: term, mode: 'insensitive' } },
        { phase_code: { contains: term, mode: 'insensitive' } },
        { assigned_role: { contains: term, mode: 'insensitive' } },
      ]
      if (matchingInstanceIds.length > 0) {
        searchConditions.push({ process_instance_id: { in: matchingInstanceIds } })
      }

      andConditions.push({ OR: searchConditions })
    }

    const where: Prisma.workflow_taskWhereInput = andConditions.length > 0 ? { AND: andConditions } : {}

    const sortBy = filter.sortBy ?? 'entry_ts'
    const sortOrder = filter.sortOrder ?? 'desc'
    const orderBy: Prisma.workflow_taskOrderByWithRelationInput = {
      [sortBy]: sortOrder,
    }

    const [total, tasks] = await Promise.all([
      db.workflow_task.count({ where }),
      db.workflow_task.findMany({
        where,
        orderBy,
        skip,
        take,
      }),
    ])

    // Hydrate relations: process_instance, process_definition, proposal
    const processInstanceIds = Array.from(new Set(tasks.map((t) => t.process_instance_id)))
    const instances = processInstanceIds.length > 0
      ? await db.process_instance.findMany({
          where: { id: { in: processInstanceIds } },
          include: { process_definition: true },
        })
      : []

    const instanceMap = new Map(instances.map((i) => [i.id, i]))

    // Find proposals for process instances referencing proposals
    const proposalEntityIds = Array.from(
      new Set(
        instances
          .filter((inst) => {
            try {
              const canonical = normalizeCheckableEntityType(inst.entity_type)
              return (
                canonical === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ||
                canonical === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL
              )
            } catch {
              return (
                inst.entity_type === 'acq_proposal' ||
                inst.entity_type === 'proposal' ||
                inst.entity_type === 'acq_land_schedule' ||
                inst.entity_type === 'compensation_payroll'
              )
            }
          })
          .map((inst) => inst.entity_id)
      )
    )

    const proposals = proposalEntityIds.length > 0
      ? await db.acq_proposal.findMany({
          where: { proposal_id: { in: proposalEntityIds } },
          select: {
            proposal_id: true,
            proposal_no: true,
            proj_cd: true,
            project: { select: { projNm: true } },
          },
        })
      : []

    const proposalMap = new Map(proposals.map((p) => [p.proposal_id, p]))

    const items: WorkflowTaskItemDto[] = tasks.map((t) => {
      const instance = instanceMap.get(t.process_instance_id)
      const proposal = instance ? proposalMap.get(instance.entity_id) : undefined

      const instanceSummary: WorkflowTaskProcessInstanceSummary | null = instance
        ? {
            id: instance.id,
            entity_type: instance.entity_type,
            entity_id: instance.entity_id,
            current_phase: instance.current_phase,
            status: instance.status,
            business_context: instance.business_context,
            process_definition: instance.process_definition
              ? {
                  id: instance.process_definition.id,
                  process_code: instance.process_definition.process_code,
                  name: instance.process_definition.name,
                  module_code: instance.process_definition.module_code,
                }
              : null,
          }
        : null

      const proposalSummary: WorkflowTaskProposalSummary | null = proposal
        ? {
            proposal_id: proposal.proposal_id,
            proposal_no: proposal.proposal_no,
            proj_cd: proposal.proj_cd,
            project_name: proposal.project?.projNm ?? null,
          }
        : null

      return {
        id: t.workflow_task_id,
        workflow_task_id: t.workflow_task_id,
        process_instance_id: t.process_instance_id,
        task_type: t.task_type,
        assigned_user_id: t.assigned_user_id,
        assigned_role: t.assigned_role,
        assignment_scope: t.assignment_scope,
        status: t.status,
        due_at: t.due_at ? t.due_at.toISOString() : null,
        started_at: t.started_at ? t.started_at.toISOString() : null,
        completed_at: t.completed_at ? t.completed_at.toISOString() : null,
        completed_by: t.completed_by,
        phase_code: t.phase_code,
        task_label: t.task_label,
        is_blocking: t.is_blocking,
        metadata_json: t.metadata_json,
        justification: t.justification,
        entry_ts: t.entry_ts ? t.entry_ts.toISOString() : new Date().toISOString(),
        updt_ts: t.updt_ts ? t.updt_ts.toISOString() : new Date().toISOString(),
        process_instance: instanceSummary,
        proposal: proposalSummary,
      }
    })

    const totalPages = Math.ceil(total / pageSize) || 1

    return {
      items,
      total,
      page,
      pageSize,
      totalPages,
    }
  }

  async getInboxStats(filter?: Pick<InboxFilterDto, 'userId' | 'roles' | 'scope'>): Promise<InboxStatsDto> {
    const statsWhere: Prisma.workflow_taskWhereInput = {}

    if (filter?.scope !== 'all') {
      const userConditions: Prisma.workflow_taskWhereInput[] = []
      if (filter?.userId !== undefined && !isNaN(filter.userId)) {
        userConditions.push({ assigned_user_id: filter.userId })
      }
      if (filter?.roles && filter.roles.length > 0) {
        if (filter?.userId !== undefined && !isNaN(filter.userId)) {
          userConditions.push({
            assigned_role: { in: filter.roles },
            assigned_user_id: null,
          })
        } else {
          userConditions.push({ assigned_role: { in: filter.roles } })
        }
      }
      if (userConditions.length > 0) {
        statsWhere.OR = userConditions
      }
    }

    const [byStatusRaw, byTypeRaw, totalPending, totalCompleted] = await Promise.all([
      db.workflow_task.groupBy({
        by: ['status'],
        where: statsWhere,
        _count: { workflow_task_id: true },
      }),
      db.workflow_task.groupBy({
        by: ['task_type'],
        where: statsWhere,
        _count: { workflow_task_id: true },
      }),
      db.workflow_task.count({
        where: { ...statsWhere, status: 'PENDING' },
      }),
      db.workflow_task.count({
        where: { ...statsWhere, status: 'COMPLETED' },
      }),
    ])

    const byStatus: Record<string, number> = {}
    for (const item of byStatusRaw) {
      byStatus[item.status] = item._count.workflow_task_id
    }

    const byType: Record<string, number> = {}
    for (const item of byTypeRaw) {
      byType[item.task_type] = item._count.workflow_task_id
    }

    return {
      totalPending,
      totalCompleted,
      byType,
      byStatus,
    }
  }

  async findById(taskId: string): Promise<WorkflowTaskItemDto | null> {
    const t = await db.workflow_task.findUnique({
      where: { workflow_task_id: taskId },
    })

    if (!t) return null

    const instance = await db.process_instance.findUnique({
      where: { id: t.process_instance_id },
      include: { process_definition: true },
    })

    let proposal: any = null
    if (instance && instance.entity_id) {
      proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: instance.entity_id },
        select: {
          proposal_id: true,
          proposal_no: true,
          proj_cd: true,
          project: { select: { projNm: true } },
        },
      })
    }

    return {
      id: t.workflow_task_id,
      workflow_task_id: t.workflow_task_id,
      process_instance_id: t.process_instance_id,
      task_type: t.task_type,
      assigned_user_id: t.assigned_user_id,
      assigned_role: t.assigned_role,
      assignment_scope: t.assignment_scope,
      status: t.status,
      due_at: t.due_at ? t.due_at.toISOString() : null,
      started_at: t.started_at ? t.started_at.toISOString() : null,
      completed_at: t.completed_at ? t.completed_at.toISOString() : null,
      completed_by: t.completed_by,
      phase_code: t.phase_code,
      task_label: t.task_label,
      is_blocking: t.is_blocking,
      metadata_json: t.metadata_json,
      justification: t.justification,
      entry_ts: t.entry_ts ? t.entry_ts.toISOString() : new Date().toISOString(),
      updt_ts: t.updt_ts ? t.updt_ts.toISOString() : new Date().toISOString(),
      process_instance: instance
        ? {
            id: instance.id,
            entity_type: instance.entity_type,
            entity_id: instance.entity_id,
            current_phase: instance.current_phase,
            status: instance.status,
            business_context: instance.business_context,
            process_definition: instance.process_definition
              ? {
                  id: instance.process_definition.id,
                  process_code: instance.process_definition.process_code,
                  name: instance.process_definition.name,
                  module_code: instance.process_definition.module_code,
                }
              : null,
          }
        : null,
      proposal: proposal
        ? {
            proposal_id: proposal.proposal_id,
            proposal_no: proposal.proposal_no,
            proj_cd: proposal.proj_cd,
            project_name: proposal.project?.projNm ?? null,
          }
        : null,
    }
  }

  async getDistinctRolesForPhase(processInstanceId: string, phaseCode: string): Promise<string[]> {
    const rows = await db.workflow_task.findMany({
      where: {
        process_instance_id: processInstanceId,
        phase_code: phaseCode,
        assigned_role: { not: null },
      },
      select: { assigned_role: true },
      distinct: ['assigned_role'],
    })
    return rows.map(r => r.assigned_role as string).filter(Boolean)
  }
}
