import { IChecklistContextResolver } from '@/core/checklist/interfaces/IChecklistContextResolver'
import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'

/**
 * RnrPayrollChecklistResolver
 *
 * Resolves context facts for checklist evaluation on R&R Asset Payrolls (MODULE_CODES.RNR_PAYROLL).
 * Delegates to ConditionContextBuilder with DB query fallbacks.
 */
export class RnrPayrollChecklistResolver implements IChecklistContextResolver {
  constructor(private contextBuilder?: ConditionContextBuilder) {}

  async resolve(entityId: string): Promise<Record<string, any>> {
    let factContext: Record<string, any> = {}

    if (this.contextBuilder) {
      try {
        const conditionContext = await this.contextBuilder.buildContext(
          CHECKABLE_ENTITY_TYPES.RNR_PAYROLL,
          entityId
        )
        factContext = conditionContext.toDictionary()
      } catch (err: any) {
        console.warn(`[RnrPayrollChecklistResolver] Failed to resolve ConditionContext for ${entityId}:`, err.message)
      }
    }

    // If factContext was successfully resolved, return it
    if (Object.keys(factContext).length > 0) {
      return factContext
    }

    // Direct fallback from DB if fact adapter didn't return facts
    // First try raw query on rnr.payroll
    const rawRows = typeof (db as any)?.$queryRaw === 'function'
      ? await db.$queryRaw<any[]>`
          SELECT 
            p.id, p.payroll_code, p.proposal_id, ap.proj_cd, p.acq_mode_id,
            p.rr_award_no, p.state, p.family_count, p.total_award, p.is_rfctlarr_mode, p.meta
          FROM rnr.payroll p
          LEFT JOIN acquisition.acq_proposal ap ON ap.proposal_id = p.proposal_id
          WHERE p.id = ${entityId}
        `.catch(() => [] as any[])
      : []

    if (rawRows.length > 0) {
      const p = rawRows[0]
      let metaObj: Record<string, any> = {}
      if (p.meta) {
        try {
          metaObj = typeof p.meta === 'string' ? JSON.parse(p.meta) : (p.meta as Record<string, any>)
        } catch {
          metaObj = {}
        }
      }
      const isRfctlarr = Boolean(p.is_rfctlarr_mode || Number(p.acq_mode_id) === ACQ_MODE_ID.RFCTLARR)
      return {
        payroll_id: p.id,
        payroll_code: p.payroll_code,
        proj_cd: p.proj_cd,
        proposal_id: p.proposal_id,
        state: p.state,
        stage: p.state,
        current_state: p.state,
        // Legacy show_if compatibility key backed by rnr.payroll.state
        current_stage_cd: p.state,
        status: p.state,
        is_approved: dbValueToWorkflowStage(p.state) === WORKFLOW_STAGE.RNR_AWARD_APPROVED || dbValueToWorkflowStage(p.state) === WORKFLOW_STAGE.APPROVED,
        has_award_no: Boolean(p.rr_award_no),
        award_no: p.rr_award_no,
        rr_award_no: p.rr_award_no,
        total_award: Number(p.total_award || 0),
        total_award_amount: Number(p.total_award || 0),
        family_count: Number(p.family_count || 0),
        acq_mode_id: p.acq_mode_id ? Number(p.acq_mode_id) : (isRfctlarr ? ACQ_MODE_ID.RFCTLARR : 0),
        is_rfctlarr_mode: isRfctlarr,
        ...metaObj,
      }
    }

    // Fallback to typed Prisma model rnr.payroll (`payroll`).
    const prismaPayroll = typeof (db as any)?.payroll?.findUnique === 'function'
      ? await db.payroll.findUnique({
          where: { id: entityId },
          include: { acq_proposal: { select: { proj_cd: true } } },
        }).catch(() => null)
      : null

    if (!prismaPayroll) {
      throw new Error(`R&R Payroll ${entityId} not found`)
    }

    let metaObj: Record<string, any> = {}
    if (prismaPayroll.meta) {
      try {
        metaObj = typeof prismaPayroll.meta === 'string' ? JSON.parse(prismaPayroll.meta) : prismaPayroll.meta
      } catch {
        metaObj = {}
      }
    }

    const isRfctlarr = Boolean((prismaPayroll as any).is_rfctlarr_mode || Number((prismaPayroll as any).acq_mode_id) === ACQ_MODE_ID.RFCTLARR)

    return {
      payroll_id: prismaPayroll.id,
      payroll_code: prismaPayroll.payroll_code,
      proj_cd: prismaPayroll.acq_proposal?.proj_cd || undefined,
      proposal_id: (prismaPayroll as any).proposal_id,
      state: prismaPayroll.state,
      stage: prismaPayroll.state,
      current_state: prismaPayroll.state,
      // Legacy show_if compatibility key backed by rnr.payroll.state
      current_stage_cd: prismaPayroll.state,
      status: prismaPayroll.state,
      is_approved: dbValueToWorkflowStage(prismaPayroll.state) === WORKFLOW_STAGE.RNR_AWARD_APPROVED || dbValueToWorkflowStage(prismaPayroll.state) === WORKFLOW_STAGE.APPROVED,
      has_award_no: Boolean(prismaPayroll.rr_award_no),
      award_no: prismaPayroll.rr_award_no,
      rr_award_no: prismaPayroll.rr_award_no,
      total_award: Number(prismaPayroll.total_award || 0),
      total_award_amount: Number(prismaPayroll.total_award || 0),
      family_count: Number(prismaPayroll.family_count || 0),
      acq_mode_id: prismaPayroll.acq_mode_id ? Number(prismaPayroll.acq_mode_id) : (isRfctlarr ? ACQ_MODE_ID.RFCTLARR : 0),
      is_rfctlarr_mode: isRfctlarr,
      ...metaObj,
    }
  }
}
