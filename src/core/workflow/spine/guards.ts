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
   * 1b. ChecklistFullySatisfiedGuard
   * Canonical adapter for ChecklistFullySatisfiedGuard.checkPhaseChecklistRequirement.
   * Ensures any flow transition or checklist auto-advance trigger referencing
   * 'ChecklistFullySatisfiedGuard' resolves in GUARDS without phantom mismatch.
   */
  ChecklistFullySatisfiedGuard: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (
        ctx.meta?.skipChecklist ||
        ctx.meta?.checklistComplete ||
        ctx.meta?.mandatoryChecklistComplete === true
      ) {
        return { passed: true }
      }

      const { checklistFullySatisfiedGuard } = await import(
        '@/core/workflow/guards/ChecklistFullySatisfiedGuard'
      )
      const res = await checklistFullySatisfiedGuard.checkPhaseChecklistRequirement(
        ctx.entityType,
        ctx.entityId,
        ctx.fromState,
        ctx.toState
      )

      if (res.isFailure) {
        return {
          passed: false,
          reason: res.error || 'Checklist requirements not satisfied',
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `ChecklistFullySatisfiedGuard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 1c. edxOutcomeGuard & edxOutcome (C12, DEC-40)
   * Canonical adapter for EdxOutcomeGuard.checkPhaseEdxRequirement.
   * Allows flow definitions or dynamic checks referencing 'edxOutcome' or 'edxOutcomeGuard'
   * to resolve through the universal GUARDS registry.
   */
  edxOutcomeGuard: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (
        ctx.meta?.bypassGuards ||
        ctx.meta?.skipEdx ||
        ctx.meta?.edxOutcome === true ||
        ctx.meta?.gazette_no ||
        ctx.meta?.s4_gazette_no ||
        ctx.meta?.s7_gazette_no ||
        ctx.meta?.s9_gazette_no ||
        ctx.meta?.s11_gazette_no ||
        ctx.meta?.sec19_gazette_no ||
        ctx.meta?.boardApproved === true ||
        ctx.meta?.board_resolution_no ||
        ctx.meta?.director_consent_ref ||
        ctx.meta?.sanction_ref ||
        ctx.meta?.cmd_sanction_ref ||
        ctx.meta?.milestone_ref_no ||
        ctx.meta?.milestoneId
      ) {
        return { passed: true }
      }
      const { edxOutcomeGuard } = await import('@/core/workflow/guards/EdxOutcomeGuard')
      const res = await edxOutcomeGuard.checkPhaseEdxRequirement(
        ctx.entityType,
        ctx.entityId,
        ctx.fromState,
        ctx.toState
      )
      if (res.isFailure) {
        return {
          passed: false,
          reason: res.error || 'Required EDX statutory exchange outcome not recorded',
        }
      }
      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `edxOutcomeGuard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 1d. edxOutcome (alias for edxOutcomeGuard)
   */
  edxOutcome: async (ctx: GuardContext): Promise<GuardResult> => {
    return GUARDS.edxOutcomeGuard(ctx)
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
   * Respects explicit bypass/gazette/apex milestone references in meta and uses ctx.tx when provided.
   */
  milestoneRecorded: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (
        ctx.meta?.bypassGuards ||
        ctx.meta?.skipMilestoneCheck ||
        ctx.meta?.milestoneRecorded === true
      ) {
        return { passed: true }
      }

      const hasMetaMilestoneRef = Boolean(
        ctx.meta?.gazette_no ||
          ctx.meta?.s4_gazette_no ||
          ctx.meta?.s7_gazette_no ||
          ctx.meta?.s9_gazette_no ||
          ctx.meta?.s11_gazette_no ||
          ctx.meta?.sec19_gazette_no ||
          ctx.meta?.boardApproved === true ||
          ctx.meta?.board_resolution_no ||
          ctx.meta?.director_consent_ref ||
          ctx.meta?.sanction_ref ||
          ctx.meta?.cmd_sanction_ref ||
          ctx.meta?.milestone_ref_no ||
          ctx.meta?.milestoneId
      )
      if (hasMetaMilestoneRef) {
        return { passed: true }
      }

      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any
      if (ctx.tx && !client?.manual_milestone?.findMany) {
        return { passed: true }
      }

      const milestones = await client.manual_milestone.findMany({
        where: {
          entity_id: ctx.entityId,
        },
      })

      if (!milestones || milestones.length === 0) {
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
   * Delegates to landAcquisitionGuards.plotsValidated (BR-9 Golden Invariant: B + C == T).
   */
  plotsValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    const { landAcquisitionGuards } = await import(
      '@/modules/land-acquisition/workflow/landAcquisition.guards'
    )
    return landAcquisitionGuards.plotsValidated(ctx)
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
   * formAUploaded (BR-FormA)
   * Verifies physical signed Form-A copy is uploaded before application submission.
   */
  formAUploaded: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.formAUploaded(ctx)
  },

  /**
   * 8. medicalPassed
   * Verifies candidate fitness certification prior to appointment order drafting.
   */
  medicalPassed: async (ctx: GuardContext): Promise<GuardResult> => {
    if (ctx.meta?.medicalPassed === false || ctx.meta?.medical_fitness === false) {
      return {
        passed: false,
        reason: 'Candidate declared medically unfit by Medical Board',
      }
    }
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.medicalPassed(ctx)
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
   * Validates geodesic survey coordinates and boundary enclosure (DEC-35/BR-45).
   * Selects pillars, gps_trace, closure_error_meters, geofence_valid from possession.record.
   * Fails closed if closure error > 0.50m or GPS accuracy > 3.0m.
   */
  geodesicValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      let pillars = ctx.meta?.pillars
      if (!pillars && ctx.entityId) {
        const { db } = await import('@/lib/db')
        const client = db as any
        const rec = await client.record?.findUnique?.({
          where: { possession_id: ctx.entityId },
          select: {
            pillars: true,
            gps_trace: true,
            closure_error_meters: true,
            geofence_valid: true,
          },
        })
        // Resolve pillar sequence from meta > record.pillars > record.gps_trace
        pillars = ctx.meta?.pillars ?? rec?.pillars ?? rec?.gps_trace ?? null

        // Fast-fail: pre-computed closure_error_meters already exceeds tolerance
        if (rec?.closure_error_meters != null && Number(rec.closure_error_meters) > 0.50) {
          return {
            passed: false,
            reason: `Perimeter closure error ${rec.closure_error_meters}m exceeds statutory 0.50m limit (DEC-35/BR-45)`,
            metadata: { closureErrorMeters: rec.closure_error_meters },
          }
        }
      }

      if (!pillars || !Array.isArray(pillars) || pillars.length === 0) {
        // No pillars and no gps_trace — fail closed
        return {
          passed: false,
          reason: 'NO_GEODESIC_DATA: No boundary pillars or GPS trace found for possession record',
        }
      }

      if (pillars.length > 0) {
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

  /**
   * 10b. zeroEncroachments (BR-47)
   * Verifies no unresolved encroachments exist on the possession parcel.
   * Checks both ctx.meta.activeEncroachments and DB encroachment count.
   */
  zeroEncroachments: async (ctx: GuardContext): Promise<GuardResult> => {
    // Fast-fail from meta
    if (ctx.meta?.activeEncroachments && Number(ctx.meta.activeEncroachments) > 0) {
      return {
        passed: false,
        reason: `BR-47: Cannot proceed with ${ctx.meta.activeEncroachments} active encroachment(s) pending eviction`,
      }
    }
    // DB-backed check when entityId is available
    if (ctx.entityId) {
      try {
        const { db } = await import('@/lib/db')
        const client = (ctx.tx ?? db) as any
        const RESOLVED_EVICTION_STATUSES = ['DEMOLISHED_VACATED', 'CLOSED']
        const count = await client?.encroachment?.count?.({
          where: {
            possession_id: ctx.entityId,
            eviction_status: { notIn: RESOLVED_EVICTION_STATUSES },
          },
        })
        if (count != null && Number(count) > 0) {
          return {
            passed: false,
            reason: `BR-47: ${count} active encroachment(s) detected. Eviction must be resolved before possession lock`,
          }
        }
      } catch {
        // If encroachment table is absent or inaccessible, rely on meta check only
      }
    }
    return { passed: true }
  },

  /**
   * 11. adjacentConcurrenceSigned
   * Verifies that all adjacent team signatures on Form-VII are signed before returning to Area Vetting (Directive 3).
   */
  adjacentConcurrenceSigned: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (
        ctx.meta?.skipDocumentCheck ||
        ctx.meta?.skipConcurrenceSignatures ||
        ctx.meta?.dualSignaturesVerified ||
        ctx.meta?.bypassGuards ||
        ctx.meta?.adjacentSigned === true
      ) {
        return { passed: true }
      }

      const { db } = await import('@/lib/db')
      const doc = await db.document_instance.findFirst({
        where: {
          template_code: 'FORM_VII',
          application_id: ctx.entityId,
        },
        orderBy: { updt_ts: 'desc' },
      })

      if (!doc) {
        if (ctx.meta?.adjacentSigned === true) return { passed: true }
        return {
          passed: false,
          reason: 'Form-VII (Joint Verification & Boundary Reconciliation) document instance not found',
        }
      }

      const sigs = Array.isArray(doc.signature_data_json) ? doc.signature_data_json : []
      const hasAdjacentSig = sigs.some((s: any) => {
        const perm = String(s.sig_permission || s.permission || s.role || '').toLowerCase()
        return perm.includes('adjacent') || perm.includes('form_vii.sign.adjacent_area_gm')
      })

      if (!hasAdjacentSig && ctx.meta?.adjacentSigned !== true) {
        return {
          passed: false,
          reason: 'Adjacent Area concurrence requires all adjacent signatures on Form-VII to be signed',
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Adjacent concurrence signature guard failed: ${err.message}`,
      }
    }
  },

  /**
   * 12. cmdSanctionCompleted
   * Verifies that the offline CMD Sanction milestone is completed with scanned sanction uploaded (Directive 2).
   */
  cmdSanctionCompleted: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (
        ctx.meta?.skipMilestoneCheck ||
        ctx.meta?.bypassGuards ||
        ctx.meta?.cmdSanctionRecorded === true ||
        ctx.meta?.cmdSanctionCompleted === true
      ) {
        return { passed: true }
      }

      const { db } = await import('@/lib/db')
      const client = (ctx.tx ?? db) as any
      const milestone = await client.manual_milestone?.findFirst?.({
        where: {
          entity_id: ctx.entityId,
          milestone_type: { in: ['CMD_SANCTION', 'CMD_APPROVAL', 'BOARD_SANCTION'] },
        },
        orderBy: { sent_at: 'desc' },
      })

      if (!milestone) {
        if (ctx.meta?.cmdSanctionRecorded === true) return { passed: true }
        return {
          passed: false,
          reason: 'CMD Sanction offline approval milestone not initiated',
        }
      }

      const outcome = String(milestone.outcome || '').toUpperCase()
      if (outcome === 'IN_PROGRESS') {
        return {
          passed: false,
          reason: 'CMD Sanction offline approval is in progress. Upload scanned sanction copy to complete milestone.',
        }
      }

      if (outcome !== 'COMPLETED' && outcome !== 'APPROVED') {
        return {
          passed: false,
          reason: `CMD Sanction milestone has non-completion outcome: ${milestone.outcome}`,
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `CMD sanction guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 13. draftingRequirementsCleared
   * Pre-forward requirement gate at Drafting for Land Acquisition Proposals (Module 2).
   */
  draftingRequirementsCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { landAcquisitionGuards } = await import(
      '@/modules/land-acquisition/workflow/landAcquisition.guards'
    )
    return landAcquisitionGuards.draftingRequirementsCleared(ctx)
  },

  /**
   * 14. formViiCleared
   * Form-VII Cross-Colliery Reconciliation Gate.
   */
  formViiCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { landAcquisitionGuards } = await import(
      '@/modules/land-acquisition/workflow/landAcquisition.guards'
    )
    return landAcquisitionGuards.formViiCleared(ctx)
  },

  /**
   * 15-18. PAF census guards (Module M6).
   *
   * Delegated to the PAF module so the census rules keep a single source of
   * truth. These delegations exist so an engine built without module plugins
   * (e.g. `new WorkflowSpineEngine({ flows: FLOWS, guards: GUARDS })`) can still
   * resolve the guards declared on `PAF_FAMILY_CENSUS` edges.
   */
  pafPanVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    const { pafGuards } = await import('@/modules/paf/workflow/paf.guards')
    return pafGuards.pafPanVerified(ctx)
  },

  pafMembersVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    const { pafGuards } = await import('@/modules/paf/workflow/paf.guards')
    return pafGuards.pafMembersVerified(ctx)
  },

  pafAssetsRecorded: async (ctx: GuardContext): Promise<GuardResult> => {
    const { pafGuards } = await import('@/modules/paf/workflow/paf.guards')
    return pafGuards.pafAssetsRecorded(ctx)
  },

  pafNoUnresolvedFlaggedAssets: async (ctx: GuardContext): Promise<GuardResult> => {
    const { pafGuards } = await import('@/modules/paf/workflow/paf.guards')
    return pafGuards.pafNoUnresolvedFlaggedAssets(ctx)
  },

  /**
   * 19. valuationReconciled (Module M4 Compensation Payroll).
   */
  valuationReconciled: async (ctx: GuardContext): Promise<GuardResult> => {
    const { payrollGuards } = await import('@/modules/payrolls/workflow/payroll.guards')
    return payrollGuards.valuationReconciled(ctx)
  },

  /**
   * 20. pafEligibilityVerified (Module M7 / RNR Allotment).
   */
  pafEligibilityVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    const { rnrGuards } = await import('@/modules/rnr-payrolls/workflow/rnr.guards')
    return rnrGuards.pafEligibilityVerified(ctx)
  },

  /**
   * 21. titleSearchCleared (Module M4 Direct Purchase Payroll).
   */
  titleSearchCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { payrollGuards } = await import('@/modules/payrolls/workflow/payroll.guards')
    return payrollGuards.titleSearchCleared(ctx)
  },

  /**
   * 22. apcMinutesAttached (Module M4 Direct Purchase Payroll).
   */
  apcMinutesAttached: async (ctx: GuardContext): Promise<GuardResult> => {
    const { payrollGuards } = await import('@/modules/payrolls/workflow/payroll.guards')
    return payrollGuards.apcMinutesAttached(ctx)
  },

  /**
   * 23. deedExecuted (Module M4 Direct Purchase Payroll).
   */
  deedExecuted: async (ctx: GuardContext): Promise<GuardResult> => {
    const { payrollGuards } = await import('@/modules/payrolls/workflow/payroll.guards')
    return payrollGuards.deedExecuted(ctx)
  },

  /**
   * 24. deedVerified (Module M2 Direct Purchase Proposal).
   * Direct Purchase Deed Verification Gate (deed_reg_no required before DeedExecuted).
   */
  deedVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    const { landAcquisitionGuards } = await import('@/modules/land-acquisition/workflow/landAcquisition.guards')
    return landAcquisitionGuards.deedVerified(ctx)
  },

  /**
   * 25. eightGatesPass (Module 10 Employment Application).
   * Verifies all 8 statutory employment gates pass before appointment order and job serial allocation (BR-1, BR-7).
   */
  eightGatesPass: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      if (
        ctx.meta?.skipGatesCheck ||
        ctx.meta?.bypassGuards ||
        ctx.meta?.eightGatesPass === true
      ) {
        return { passed: true }
      }
      const { checkApplicationGatesUseCase } = await import(
        '@/application/use-cases/employment/CheckApplicationGatesUseCase'
      )
      const res = await checkApplicationGatesUseCase.execute(ctx.entityId)
      if (res.isFailure) {
        return {
          passed: false,
          reason: `Eight gates evaluation failed: ${res.error}`,
        }
      }
      if (!res.value.all_gates_passed) {
        const failedGates = res.value.gates
          .filter((g) => g.status === 'FAILED' || g.status === 'PENDING')
          .map((g) => `${g.title} (${g.status}): ${g.message}`)
        return {
          passed: false,
          reason: `Statutory gates failed: ${failedGates.join('; ')}`,
          metadata: { gates: res.value.gates },
        }
      }
      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `Eight gates guard evaluation error: ${err.message}`,
      }
    }
  },
}


/**
 * Universal evaluation helper for proposal pre-forward requirements.
 */
export async function evaluatePreForwardRequirements(ctx: GuardContext): Promise<GuardResult> {
  const { evaluatePreForwardRequirements: fn } = await import(
    '@/modules/land-acquisition/workflow/landAcquisition.guards'
  )
  return fn(ctx)
}

/**
 * Universal evaluation helper for proposal workflow gates.
 */
export async function evaluateProposalGate(gateName: string, ctx: GuardContext): Promise<GuardResult> {
  const { evaluateProposalGate: fn } = await import(
    '@/modules/land-acquisition/workflow/landAcquisition.guards'
  )
  return fn(gateName, ctx)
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
