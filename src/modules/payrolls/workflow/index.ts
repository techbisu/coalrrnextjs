/**
 * src/modules/payrolls/workflow/index.ts
 *
 * Module 4 (Compensation Payroll) Workflow Plugin Export.
 * Synchronizes domain projection table (`compensation_payroll.state`) with
 * the single-writer workflow spine on every transition.
 */

import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin, WorkflowActionDTO } from '@/core/workflow/spine/types'
import { payrollFlow, PAYROLL_STATES } from '@/core/workflow/flows/payroll.flow'
import { payrollDpFlow, PAYROLL_DP_STATES } from '@/core/workflow/flows/payrollDp.flow'
import { payrollGuards } from './payroll.guards'
import { db } from '@/lib/db'

export * from './payroll.guards'

/**
 * Universal transition handler for Compensation Payroll (Statutory & Direct Purchase).
 * Synchronizes `compensation_payroll.state` and terminal metadata/milestones
 * whether routed via AdvanceCompensationPayrollUseCase or universal WorkflowSpineEngine.route().
 */
export async function handlePayrollTransition(
  actionDTO: WorkflowActionDTO,
  tx: unknown
): Promise<void> {
  const client = (tx as any) || db

  let payrollId = String(
    actionDTO.meta?.payroll_id ||
    actionDTO.meta?.entity_id ||
    ''
  )

  if (!payrollId && client.process?.findUnique) {
    try {
      const proc = await client.process.findUnique({
        where: { id: actionDTO.processId },
        select: { entity_id: true },
      })
      if (proc?.entity_id) {
        payrollId = proc.entity_id
      }
    } catch {}
  }

  if (!payrollId) {
    payrollId = actionDTO.processId
  }

  if (!payrollId) return

  const toState = actionDTO.toState
  const actor = String(actionDTO.actorId || 'system')
  const now = new Date()

  // 1. Terminal State: Statutory Award Published
  if (toState === PAYROLL_STATES.AWARD_PUBLISHED) {
    try {
      const payroll = client.compensation_payroll?.findUnique
        ? await client.compensation_payroll.findUnique({ where: { id: payrollId } })
        : null

      if (payroll) {
        let awardNo = payroll.award_no
        if (!awardNo) {
          try {
            const rows = await client.$queryRaw<any[]>`SELECT payroll.allocate_award_no(${payroll.proj_cd || payrollId}) as award_no`
            awardNo = rows?.[0]?.award_no
          } catch {
            awardNo = `AWD-${payroll.proj_cd || 'M4'}-${Date.now().toString().slice(-6)}`
          }
        }

        let metaObj: any = {}
        try {
          metaObj = payroll.meta
            ? typeof payroll.meta === 'string'
              ? JSON.parse(payroll.meta)
              : payroll.meta
            : {}
        } catch {
          metaObj = {}
        }
        if (typeof metaObj !== 'object' || metaObj === null || Array.isArray(metaObj)) {
          metaObj = {}
        }

        if (!metaObj.award_publication) {
          metaObj.award_publication = {
            award_no: awardNo,
            published_at: now.toISOString(),
            published_by: actor,
            claim_window_expires_at: new Date(Date.now() + 60 * 86400 * 1000).toISOString(),
          }
        }

        await client.compensation_payroll.update({
          where: { id: payrollId },
          data: {
            state: toState,
            award_no: awardNo,
            meta: JSON.stringify(metaObj),
            updt_ts: now,
            updt_by: actor,
          },
        })

        // Milestone audit entry
        try {
          if (client.manual_milestone?.create) {
            await client.manual_milestone.create({
              data: {
                entity_type: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
                entity_id: payrollId,
                milestone_type: 'AWARD_PUBLISHED',
                outcome: 'ACHIEVED',
                reference_no: awardNo,
                entry_by: actor,
              },
            })
          }
        } catch {}

        // Emit domain notification event (fire-and-forget in transaction)
        try {
          const { EventBus } = await import('@/core/notifications/EventBus')
          EventBus.publish(
            {
              event_name: 'COMPENSATION_AWARD_PUBLISHED',
              module: MODULE_CODES.COMPENSATION_PAYROLL,
              entity_id: payrollId,
              user_id: actor,
              data: {
                payroll_id: payrollId,
                award_no: awardNo,
                proj_cd: payroll.proj_cd,
              },
            },
            tx as any
          ).catch(() => {})
        } catch {}
      } else if (client.compensation_payroll?.update) {
        await client.compensation_payroll.update({
          where: { id: payrollId },
          data: {
            state: toState,
            updt_ts: now,
            updt_by: actor,
          },
        })
      }
    } catch (err) {
      console.warn('[payrollPlugin] onTransition AWARD_PUBLISHED warning:', err)
    }
  } else if (toState === PAYROLL_DP_STATES.PAYMENT_READY) {
    // 2. Direct Purchase Terminal State: PaymentReady
    try {
      const payroll = client.compensation_payroll?.findUnique
        ? await client.compensation_payroll.findUnique({ where: { id: payrollId } })
        : null

      if (payroll) {
        let metaObj: any = {}
        try {
          metaObj = payroll.meta
            ? typeof payroll.meta === 'string'
              ? JSON.parse(payroll.meta)
              : payroll.meta
            : {}
        } catch {
          metaObj = {}
        }
        if (typeof metaObj !== 'object' || metaObj === null || Array.isArray(metaObj)) {
          metaObj = {}
        }
        metaObj.payment_ready = {
          ready_at: now.toISOString(),
          authorized_by: actor,
        }

        await client.compensation_payroll.update({
          where: { id: payrollId },
          data: {
            state: toState,
            meta: JSON.stringify(metaObj),
            updt_ts: now,
            updt_by: actor,
          },
        })

        try {
          if (client.manual_milestone?.create) {
            await client.manual_milestone.create({
              data: {
                entity_type: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
                entity_id: payrollId,
                milestone_type: 'PAYMENT_READY',
                outcome: 'ACHIEVED',
                entry_by: actor,
              },
            })
          }
        } catch {}
      } else if (client.compensation_payroll?.update) {
        await client.compensation_payroll.update({
          where: { id: payrollId },
          data: {
            state: toState,
            updt_ts: now,
            updt_by: actor,
          },
        })
      }
    } catch (err) {
      console.warn('[payrollPlugin] onTransition PAYMENT_READY warning:', err)
    }
  } else if (toState === PAYROLL_STATES.REJECTED || toState === PAYROLL_DP_STATES.REJECTED) {
    // 3. Terminal State: Rejected
    try {
      const payroll = client.compensation_payroll?.findUnique
        ? await client.compensation_payroll.findUnique({ where: { id: payrollId } })
        : null

      let metaObj: any = {}
      try {
        metaObj = payroll?.meta
          ? typeof payroll.meta === 'string'
            ? JSON.parse(payroll.meta)
            : payroll.meta
          : {}
      } catch {
        metaObj = {}
      }
      if (typeof metaObj !== 'object' || metaObj === null || Array.isArray(metaObj)) {
        metaObj = {}
      }
      metaObj.rejection = {
        rejected_at: now.toISOString(),
        rejected_by: actor,
        justification: actionDTO.justification || 'Rejected',
      }

      if (client.compensation_payroll?.update) {
        await client.compensation_payroll.update({
          where: { id: payrollId },
          data: {
            state: toState,
            meta: JSON.stringify(metaObj),
            updt_ts: now,
            updt_by: actor,
          },
        })
      }

      try {
        if (client.manual_milestone?.create) {
          await client.manual_milestone.create({
            data: {
              entity_type: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
              entity_id: payrollId,
              milestone_type: 'REJECTED',
              outcome: 'ACHIEVED',
              entry_by: actor,
            },
          })
        }
      } catch {}
    } catch (err) {
      console.warn('[payrollPlugin] onTransition REJECTED warning:', err)
    }
  } else {
    // 4. Intermediate Lifecycle States: UnitSubmitted, AreaVetting, HqVetting, ApcVetting, SanctionApproved, etc.
    try {
      if (client.compensation_payroll?.update) {
        await client.compensation_payroll.update({
          where: { id: payrollId },
          data: {
            state: toState,
            updt_ts: now,
            updt_by: actor,
          },
        })
      }
    } catch (err) {
      console.warn('[payrollPlugin] onTransition intermediate state warning:', err)
    }
  }
}

export const payrollPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
  flowCode: 'COMPENSATION_PAYROLL',
  flow: payrollFlow,
  guards: payrollGuards,
  onTransition: handlePayrollTransition,
}

export const payrollDpPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.COMPENSATION_PAYROLL_DP,
  flowCode: 'COMPENSATION_PAYROLL_DP',
  flow: payrollDpFlow,
  guards: payrollGuards,
  onTransition: handlePayrollTransition,
}
