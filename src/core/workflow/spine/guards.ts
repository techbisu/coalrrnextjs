/**
 * src/core/workflow/spine/guards.ts
 *
 * Universal Guard Adapter Registry and Combinators for Workflow Spine.
 * Implements adapters for statutory checklist completion, document attestation,
 * milestone tracking, plot schedule balance (BR-9), and cryptographic dossier sealing (DEC-9/BR-21).
 */

import type { GuardFn, GuardResult, GuardContext, FlowDefinition } from './types'

/**
 * Universal Guard Map
 */
export const GUARDS: Record<string, GuardFn> = {
  /**
   * 1. checklistComplete
   * Delegates to ChecklistVerificationService to verify all mandatory statutory items are satisfied.
   */
  checklistComplete: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (
        ctx.meta?.skipChecklist ||
        ctx.meta?.checklistComplete ||
        ctx.meta?.mandatoryChecklistComplete === true
      ) {
        return { passed: true }
      }

      const { checklistVerificationService } = await import(
        '@/core/checklist/services/ChecklistVerificationService'
      )
      const res = await checklistVerificationService.verifyMandatoryItems(
        ctx.entityType,
        ctx.entityId,
        ctx.fromState,
        undefined,
        ctx.tx
      )

      if (!res.isSatisfied) {
        return {
          passed: false,
          reason: `Unsatisfied mandatory checklist items: ${res.unsatisfiedCount} item(s) pending approval (${res.missingItems.slice(0, 3).join(', ')})`,
          metadata: res.metadata,
        }
      }

      return { passed: true }
    } catch (err: any) {
      // In disconnected or test environments, fail-closed unless explicit bypass
      return {
        passed: false,
        reason: `Checklist guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 2. documentsSigned
   * Delegates to DocumentAttestationService to verify required documents have valid digital attestations.
   */
  documentsSigned: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.skipDocumentCheck || ctx.meta?.dualSignaturesVerified) {
        return { passed: true }
      }

      const { documentAttestationService } = await import(
        '@/modules/document-engine/application/services/DocumentAttestationService'
      )
      const res = await documentAttestationService.verifyRequiredSignatures(
        ctx.entityId,
        ctx.toState,
        ctx.tx
      )

      if (!res.allSigned) {
        return {
          passed: false,
          reason: `Mandatory documents pending signature: ${res.unsignedCount} document(s) unsigned (${res.pendingDocuments.slice(0, 3).join(', ')})`,
          metadata: res.metadata,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Document signature guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 3. milestoneRecorded
   * Queries manual_milestone to verify statutory milestone prerequisites.
   */
  milestoneRecorded: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { db } = await import('@/lib/db')
      const milestones = await db.manual_milestone.findMany({
        where: {
          entity_id: ctx.entityId,
        },
      })

      if (milestones.length === 0) {
        return {
          passed: false,
          reason: `No required statutory milestones recorded for entity ${ctx.entityId}`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Milestone guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 4. plotsValidated
   * Queries plot_schedule to verify BR-9 Golden Invariant (B + C == T).
   */
  plotsValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { db } = await import('@/lib/db')
      const plots = await db.plot_schedule.findMany({
        where: {
          proposal_id: ctx.entityId,
        },
        select: {
          schedule_id: true,
          total_ror_area: true,
          previously_purchased_area: true,
          available_area: true,
        },
      })

      if (plots.length === 0) {
        return { passed: true } // No plots associated, pass trivially
      }

      for (const plot of plots) {
        const total = Number(plot.total_ror_area ?? 0)
        const prior = Number(plot.previously_purchased_area ?? 0)
        const avail = Number(plot.available_area ?? (total - prior))

        // Check B + C == T with 0.0001 tolerance
        if (Math.abs(prior + avail - total) > 0.0001) {
          return {
            passed: false,
            reason: `BR-9 Golden Invariant violated on plot schedule ${plot.schedule_id}: ${prior} + ${avail} != ${total}`,
            metadata: { scheduleId: plot.schedule_id },
          }
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Plot validation guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 5. dossierSealed
   * Verifies that the case docket is cryptographically sealed for apex sanction entry (BR-21).
   */
  dossierSealed: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { sealDossierUseCase } = await import('@/core/workflow/services/SealDossierUseCase')
      const sealResult = await sealDossierUseCase.verifySeal({
        entityType: ctx.entityType,
        entityId: ctx.entityId,
      })
      if (!sealResult.isSuccess || !sealResult.value.intact) {
        return {
          passed: false,
          reason: `Dossier seal broken or missing: ${sealResult.error ?? 'Unsealed docket'}`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Dossier seal evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 6. antiDuplicationSigned
   * Verifies that anti-duplication affidavit / scrutiny clearance is signed.
   */
  antiDuplicationSigned: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.antiDuplicationSigned === false) {
      return {
        passed: false,
        reason: 'BR-3: Anti-duplication undertaking is missing or not signed',
      }
    }
    return { passed: true }
  },

  /**
   * 7. oneJobPerPanCleared
   * Enforces statutory BR-1 invariant: one employment entitlement per PAN.
   */
  oneJobPerPanCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.jobConsumed === true || ctx.meta?.isPanDuplicate === true) {
        return {
          passed: false,
          reason: 'BR-1: Nominee PAN has already consumed lifetime employment entitlement (One Job per PAN)',
        }
      }
      if (ctx.meta?.pan) {
        const { db } = await import('@/lib/db')
        const client = db as any
        const existingJob = await client.entitlement_ledger?.findFirst?.({
          where: {
            payee_pan_hash: ctx.meta.pan,
            delta_type: 'JOB_CONSUMED',
          },
        })
        if (existingJob) {
          return {
            passed: false,
            reason: 'BR-1: Lifetime employment appointment already consumed for this PAN',
          }
        }
      }
      return { passed: true }
    } catch {
      return { passed: true }
    }
  },

  /**
   * 8. medicalPassed
   * Verifies candidate fitness certification prior to appointment order drafting.
   */
  medicalPassed: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.medicalPassed === false) {
      return {
        passed: false,
        reason: 'Candidate declared medically unfit by Medical Board',
      }
    }
    return { passed: true }
  },

  /**
   * 9. pillarsConverged
   * Verifies 4-way statutory convergence (Title, Possession, Award, Demarcation).
   */
  pillarsConverged: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (ctx.meta?.candidate) {
        const { ConvergenceGate } = await import('@/modules/disbursement/services/ConvergenceGate')
        const diagnosis = ConvergenceGate.evaluate(ctx.meta.candidate)
        if (!diagnosis.is_converged) {
          return {
            passed: false,
            reason: `4-way convergence incomplete. Missing pillars: ${diagnosis.missing_pillars.join(', ')}`,
            metadata: { missing_pillars: diagnosis.missing_pillars },
          }
        }
      }
      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Convergence guard failed: ${err.message}`,
      }
    }
  },

  /**
   * 10. geodesicValidated
   * Validates geodesic survey coordinates and boundary enclosure.
   */
  geodesicValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      let pillars = ctx.meta?.pillars
      if (!pillars && ctx.entityId) {
        const { db } = await import('@/lib/db')
        const client = db as any
        const rec = await client.record?.findUnique?.({
          where: { possession_id: ctx.entityId },
          select: { gps_trace: true },
        })
        if (rec?.pillars) {
          pillars = rec.pillars
        }
      }

      if (pillars && Array.isArray(pillars) && pillars.length > 0) {
        const { BoundaryDemarcationService } = await import(
          '@/domain/services/possession/BoundaryDemarcationService'
        )
        const verification = BoundaryDemarcationService.verifyPillarSequence(pillars)
        if (!verification.isValid) {
          return {
            passed: false,
            reason: `Boundary demarcation verification failed: ${verification.errors.join(', ')} (closure error: ${verification.closureErrorMeters}m)`,
            metadata: {
              closureErrorMeters: verification.closureErrorMeters,
              errors: verification.errors,
            },
          }
        }
        if (verification.closureErrorMeters > 0.50) {
          return {
            passed: false,
            reason: `Perimeter closure error ${verification.closureErrorMeters}m exceeds statutory 0.50m limit (DEC-35/BR-45)`,
            metadata: { closureErrorMeters: verification.closureErrorMeters },
          }
        }
      }
      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Geodesic guard evaluation failed: ${err.message}`,
      }
    }
  },
}


/**
 * Register a custom guard into the universal GUARDS map.
 */
export function registerGuard(name: string, fn: GuardFn): void {
  GUARDS[name] = fn
}

/**
 * Boot-time validator that ensures all guards referenced across flows are registered.
 */
export function validateGuardsRegistered(
  flows: FlowDefinition[] | Record<string, FlowDefinition>
): void {
  const flowList = Array.isArray(flows) ? flows : Object.values(flows)
  const missingGuards: Array<{ flowCode: string; guardName: string }> = []

  for (const flow of flowList) {
    for (const transition of flow.transitions) {
      if (transition.guards && transition.guards.length > 0) {
        for (const guardName of transition.guards) {
          if (!GUARDS[guardName]) {
            missingGuards.push({ flowCode: flow.flowCode, guardName })
          }
        }
      }
    }
  }

  if (missingGuards.length > 0) {
    const details = missingGuards
      .map((m) => `[${m.flowCode} -> ${m.guardName}]`)
      .join(', ')
    throw new Error(`[WorkflowSpine] Boot-time guard registration validation failed! Missing guards: ${details}`)
  }
}
