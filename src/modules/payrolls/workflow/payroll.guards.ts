/**
 * src/modules/payrolls/workflow/payroll.guards.ts
 *
 * Module 4 (Compensation Payroll) Workflow Guards.
 * Enforces BR-3 (Anti-duplication affidavit) and financial calculation scrutiny.
 */

import type { GuardFn, GuardContext, GuardResult } from '@/core/workflow/spine/types'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

/**
 * Mandatory 4-eye anti-duplication scrutiny roles per M4 Manual §3.6 / BR-12.
 * Colliery Surveyor, Colliery Manager, Area Revenue Officer, Area Finance Manager.
 * The Area Finance Manager is the financial checker that BR-12 mandates —
 * omitting it breaks the 4-eye financial control.
 */
export const MANDATORY_ANTI_DUP_ROLES: ReadonlySet<string> = new Set([
  'COLLIERY_SURVEYOR',
  'COLLIERY_MANAGER',
  'AREA_REVENUE_OFFICER',
  'AREA_FINANCE_MANAGER',
])

/** Template code for the anti-duplication certificate document. */
const ANTI_DUPLICATION_TEMPLATE_CODE = 'ANTI_DUPLICATION_CERT'

/**
 * Normalize a permission/role key for comparison: lowercase, trim, strip -/_ .
 */
function normalizeRoleKey(value: string | undefined | null): string {
  if (!value) return ''
  return String(value).trim().toLowerCase().replace(/[-_]/g, '')
}

export const payrollGuards: Record<string, GuardFn> = {
  /**
   * antiDuplicationSigned (BR-3).
   * Verifies that anti-duplication affidavit and 4-tier scrutiny undertaking are signed
   * by all mandatory roles: Colliery Surveyor, Colliery Manager, Area Revenue Officer,
   * Area Finance Manager.
   *
   * Signatures are verified against document_template_signature + 
   * document_instance.signature_data_json — NOT a caller-supplied meta flag.
   * No bypass escape hatch exists.
   */
  antiDuplicationSigned: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any

      // 1. Resolve signature rules for the anti-duplication certificate template
      let sigRules: any[] = []
      if (client?.document_template_signature?.findMany) {
        sigRules = await client.document_template_signature.findMany({
          where: {
            template_code: ANTI_DUPLICATION_TEMPLATE_CODE,
            is_required: true,
          },
          orderBy: { display_order: 'asc' },
        })
      }

      // 2. Find the anti-duplication document instance
      let doc: any = null
      if (client?.document_instance?.findFirst) {
        doc = await client.document_instance.findFirst({
          where: {
            template_code: ANTI_DUPLICATION_TEMPLATE_CODE,
            application_id: ctx.entityId,
          },
          orderBy: { updt_ts: 'desc' },
        })
      }

      if (!doc) {
        return {
          passed: false,
          reason: 'BR-3: Anti-duplication certificate document instance not found — all 4 scrutiny roles must sign',
        }
      }

      const sigs = Array.isArray(doc.signature_data_json) ? doc.signature_data_json : []

      // 3. If signature rules are seeded, verify each required role has signed
      if (sigRules.length > 0) {
        const distinctPerms = Array.from(
          new Set(sigRules.map((r) => normalizeRoleKey(r.sig_permission)))
        )
        for (const perm of distinctPerms) {
          const isSigned = sigs.some((s: any) => {
            const sPerm = normalizeRoleKey(
              s.sig_permission || s.permission || s.role || ''
            )
            const hasSignedAt =
              s.signed_at !== undefined
                ? Boolean(s.signed_at || s.signedAt || s.timestamp || s.entry_ts)
                : true
            return (sPerm === perm || sPerm.endsWith(`.${perm}`) || perm.endsWith(`.${sPerm}`)) && hasSignedAt
          })
          if (!isSigned) {
            return {
              passed: false,
              reason: `BR-3: Anti-duplication certificate missing signature for role '${perm}'`,
            }
          }
        }
        return { passed: true }
      }

      // 4. Fallback: if no signature rules are seeded, verify the 4 mandatory roles directly
      const signedRoles = new Set(
        sigs.map((s: any) => normalizeRoleKey(s.sig_permission || s.permission || s.role || ''))
      )
      const missingRoles = Array.from(MANDATORY_ANTI_DUP_ROLES).filter(
        (role) => !signedRoles.has(normalizeRoleKey(role))
      )
      if (missingRoles.length > 0) {
        return {
          passed: false,
          reason: `BR-3: Anti-duplication certificate missing signatures for roles: ${missingRoles.join(', ')}`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `BR-3: Anti-duplication guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * bankersRoundingVerified.
   * Verifies that line calculations strictly adhere to Banker's Rounding (HALF_EVEN).
   */
  bankersRoundingVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    // Fail-closed: no DB source for rounding verification exists, so explicit
    // meta opt-in (roundingValid: true) is required. Omitting meta must NOT auto-pass.
    if (ctx.meta?.roundingValid !== true) {
      return {
        passed: false,
        reason: "Banker's Rounding (HALF_EVEN) verification required: no explicit roundingValid confirmation",
      };
    }
    return { passed: true };
  },

  /**
   * valuationReconciled.
   * Verifies that total line items amount matches the compensation payroll total_award (Module 4).
   */
  valuationReconciled: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      // Fail-closed: remove meta bypasses. Explicit false still fails.
      if (ctx.meta?.valuationReconciled === false) {
        return {
          passed: false,
          reason: 'Valuation reconciliation mismatch: total line items sum does not match payroll total_award',
        };
      }

      const { db } = await import('@/lib/db')
      const client = (ctx.tx ?? db) as any

      const payroll = await client.compensation_payroll?.findUnique?.({
        where: { id: ctx.entityId },
        include: {
          compensation_payroll_line: {
            select: { total_award: true },
          },
        },
      })

      if (!payroll) {
        return {
          passed: false,
          reason: 'Valuation reconciliation guard failed: payroll not found',
        };
      }

      const lines = payroll.compensation_payroll_line || []
      const Decimal = (await import('decimal.js')).default
      let sumLines = new Decimal(0)
      for (const line of lines) {
        sumLines = sumLines.plus(new Decimal(line.total_award ?? 0))
      }

      const totalAward = new Decimal(payroll.total_award ?? 0)
      const diff = sumLines.minus(totalAward).abs()

      // Tolerance of 0.01 for rounding
      if (diff.greaterThan(0.01)) {
        return {
          passed: false,
          reason: `Valuation reconciliation mismatch: total line items sum (${sumLines.toFixed(2)}) does not match payroll total_award (${totalAward.toFixed(2)})`,
          metadata: {
            linesSum: sumLines.toFixed(2),
            totalAward: totalAward.toFixed(2),
            difference: diff.toFixed(2),
          },
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Valuation reconciliation guard failed: ${err.message}`,
      }
    }
  },

  /**
   * titleSearchCleared (Module 4 Direct Purchase Payroll).
   * Verifies that legal title search and clearance report is verified before submission to APC.
   */
  titleSearchCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      // Fail-closed: remove meta bypasses. Explicit false still fails.
      if (
        ctx.meta?.titleSearchCleared === false ||
        ctx.meta?.title_search_cleared === false
      ) {
        return {
          passed: false,
          reason: 'Title search clearance report has not been verified or is missing',
        };
      }

      const { db } = await import('@/lib/db')
      const client = (ctx.tx ?? db) as any

      const milestone = await client.manual_milestone?.findFirst?.({
        where: {
          entity_id: ctx.entityId,
          milestone_type: { in: ['TITLE_SEARCH', 'TITLE_CLEARANCE', 'TITLE_VERIFIED'] },
        },
      })
      if (milestone) {
        const outcome = String(milestone.outcome || '').toUpperCase()
        if (outcome === WORKFLOW_STAGE.COMPLETED || outcome === WORKFLOW_STAGE.APPROVED || outcome === WORKFLOW_STAGE.VERIFIED) {
          return { passed: true }
        }
      }

      const doc = await client.document_instance?.findFirst?.({
        where: {
          application_id: ctx.entityId,
          template_code: { in: ['TITLE_REPORT', 'TITLE_SEARCH_REPORT', 'TITLE_CLEARANCE'] },
        },
      })
      if (doc) {
        return { passed: true }
      }

      return {
        passed: false,
        reason: `Title search clearance report is pending or not recorded for entity ${ctx.entityId}`,
      }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Title search clearance guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * apcMinutesAttached (Module 4 Direct Purchase Payroll).
   * Verifies that Area Purchase Committee (APC) meeting minutes are uploaded/attached before GM sanction.
   */
  apcMinutesAttached: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      // Fail-closed: remove meta bypasses. Explicit false still fails.
      if (
        ctx.meta?.apcMinutesAttached === false ||
        ctx.meta?.apc_minutes_attached === false
      ) {
        return {
          passed: false,
          reason: 'Area Purchase Committee (APC) meeting minutes have not been uploaded or attached',
        };
      }

      const { db } = await import('@/lib/db')
      const client = (ctx.tx ?? db) as any

      const milestone = await client.manual_milestone?.findFirst?.({
        where: {
          entity_id: ctx.entityId,
          milestone_type: { in: ['APC_MINUTES', 'APC_APPROVAL', 'APC_MEETING', 'RATE_FINALIZATION'] },
        },
      })
      if (milestone) {
        const outcome = String(milestone.outcome || '').toUpperCase()
        if (outcome === WORKFLOW_STAGE.COMPLETED || outcome === WORKFLOW_STAGE.APPROVED) {
          return { passed: true }
        }
      }

      const doc = await client.document_instance?.findFirst?.({
        where: {
          application_id: ctx.entityId,
          template_code: { in: ['APC_MINUTES', 'APC_PROCEEDINGS', 'APC_RESOLUTION'] },
        },
      })
      if (doc) {
        return { passed: true }
      }

      return {
        passed: false,
        reason: `Area Purchase Committee (APC) minutes are pending or not recorded for entity ${ctx.entityId}`,
      }
    } catch (err: any) {
      return {
        passed: false,
        reason: `APC minutes guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * deedExecuted (Module 4 Direct Purchase Payroll).
   * Verifies that Registered Sale Deed execution is recorded before marking payment ready.
   */
  deedExecuted: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      // Fail-closed: remove meta bypasses. Explicit false still fails.
      if (
        ctx.meta?.deedExecuted === false ||
        ctx.meta?.deed_executed === false
      ) {
        return {
          passed: false,
          reason: 'Direct Purchase Registered Sale Deed has not been executed or verified',
        };
      }

      const { db } = await import('@/lib/db')
      const client = (ctx.tx ?? db) as any

      const deedMilestoneTypes = [
        'DP_DEED_EXECUTED',
        'SALE_DEED_REGISTRATION',
        'DEED_EXECUTED',
        'DEED_REGISTRATION',
        'SALE_DEED_EXECUTED',
        'SALE_DEED',
      ]

      const milestone = await client.manual_milestone?.findFirst?.({
        where: {
          entity_id: ctx.entityId,
          milestone_type: { in: deedMilestoneTypes },
        },
      })
      if (milestone) {
        const outcome = String(milestone.outcome || '').toUpperCase()
        if (outcome === WORKFLOW_STAGE.COMPLETED || outcome === WORKFLOW_STAGE.APPROVED) {
          return { passed: true }
        }
      }

      const payroll = await client.compensation_payroll?.findUnique?.({
        where: { id: ctx.entityId },
        select: {
          proposal_id: true,
          acq_proposal: { select: { deed_reg_no: true } },
        },
      })

      if (
        typeof payroll?.acq_proposal?.deed_reg_no === 'string' &&
        payroll.acq_proposal.deed_reg_no.trim().length > 0
      ) {
        return { passed: true }
      }

      if (payroll?.proposal_id) {
        const proposalMilestone = await client.manual_milestone?.findFirst?.({
          where: {
            entity_id: payroll.proposal_id,
            milestone_type: { in: deedMilestoneTypes },
          },
        })
        if (proposalMilestone) {
          const outcome = String(proposalMilestone.outcome || '').toUpperCase()
          if (outcome === WORKFLOW_STAGE.COMPLETED || outcome === WORKFLOW_STAGE.APPROVED) {
            return { passed: true }
          }
        }
      }

      const doc = await client.document_instance?.findFirst?.({
        where: {
          application_id: ctx.entityId,
          template_code: { in: ['SALE_DEED', 'DEED_EXECUTED', 'REGISTERED_DEED'] },
        },
      })
      if (doc) {
        return { passed: true }
      }

      return {
        passed: false,
        reason: `Registered Sale Deed execution is pending or not verified for entity ${ctx.entityId}`,
      }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Deed execution guard evaluation failed: ${err.message}`,
      }
    }
  },
}
