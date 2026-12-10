/**
 * src/core/workflow/spine/guards.ts
 *
 * Universal Guard Adapter Registry and Combinators for Workflow Spine.
 * Implements adapters for statutory checklist completion, document attestation,
 * milestone tracking, plot schedule balance (BR-9), and cryptographic dossier sealing (DEC-9/BR-21).
 */

import type {
  GuardFn,
  GuardResult,
  GuardContext,
  FlowDefinition,
  WorkflowStateMachine,
} from './types'
import type { TxClient } from '@/core/database/ITransactionManager'
import { getSeedMilestoneDefinitions } from '@/core/config/milestone.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import {
  STATUTORY_CHECKLIST_STAGE_CODES,
  STEP_GROUPS_CONFIG,
} from '@/core/config/step-groups.config'
import { WORKFLOW_STATE_TO_DOC_PHASE } from '@/core/config/workflow-mapping.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { PHASE_EDX_REQUIREMENTS } from '@/core/workflow/guards/EdxOutcomeGuard'

/**
 * Canonical dossier sealing verification helper (BR-21, C5).
 * Extracted as a named function so module plugins cannot trigger recursion if GUARDS is shadowed.
 */
export async function evaluateDossierSealedGuard(
  ctx: GuardContext
): Promise<GuardResult> {
  try {
    const txClient = ctx.tx as any
    const client = txClient?.manual_milestone ? txClient : ((await import('@/lib/db')).db as any)

    if (typeof client?.manual_milestone?.findFirst !== 'function') {
      return {
        passed: false,
        reason: 'DOSSIER_NOT_SEALED',
      }
    }

    const milestone = await client.manual_milestone.findFirst({
      where: {
        entity_id: ctx.entityId,
        milestone_type: 'DOSSIER_SEALED',
        outcome: 'COMPLETED',
      },
      orderBy: { entry_ts: 'desc' },
    })

    if (!milestone) {
      return {
        passed: false,
        reason: 'DOSSIER_NOT_SEALED',
      }
    }

    // When found -> verify SHA256 integrity if meta_json.manifest_sha256 is present
    let manifestSha256: string | undefined = (milestone as any).meta_json?.manifest_sha256
    if (!manifestSha256 && milestone.remarks) {
      try {
        const parsed = JSON.parse(milestone.remarks)
        manifestSha256 = parsed?.manifest_sha256
      } catch {
        // not JSON remarks
      }
    }

    if (manifestSha256) {
      const { sealDossierUseCase } = await import('@/core/workflow/services/SealDossierUseCase')
      const sealResult = await sealDossierUseCase.verifySeal({
        entityType: ctx.entityType,
        entityId: ctx.entityId,
      })
      if (!sealResult.isSuccess || !sealResult.value.intact) {
        return {
          passed: false,
          reason: `Dossier seal broken or missing: ${sealResult.error ?? 'Integrity verification failed'}`,
        }
      }
    }

    return { passed: true }
  } catch {
    return {
      passed: false,
      reason: 'DOSSIER_NOT_SEALED',
    }
  }
}

/**
 * Universal Guard Map
 */
export const GUARDS: Record<string, GuardFn> = {
  /**
   * 1. checklistComplete
   * Canonical statutory checklist completion guard.
   * Evaluates stage-specific checklist requirements against live DB state without caller metadata bypasses (B-new, B7, B9).
   */
  checklistComplete: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const { checklistFullySatisfiedGuard } = await import(
        '@/core/workflow/guards/ChecklistFullySatisfiedGuard'
      )
      const targetAction = ctx.action || ctx.edge?.action
      // GuardContext.tx is structural so guards and their tests can pass partial client
      // mocks or the extended Prisma client; the checklist use case needs a transaction
      // client for its delegate reads, so narrow it once here.
      const tx = ctx.tx as TxClient | undefined
      const res = await checklistFullySatisfiedGuard.checkPhaseChecklistRequirement(
        ctx.entityType,
        ctx.entityId,
        ctx.fromState,
        ctx.toState,
        targetAction,
        tx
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
        reason: `Checklist guard evaluation failed: ${err.message}`,
      }
    }
  },

  /**
   * 1b. ChecklistFullySatisfiedGuard
   * Canonical adapter for ChecklistFullySatisfiedGuard.checkPhaseChecklistRequirement.
   * Delegates directly to checklistComplete to maintain 100% uniformity across flow definitions.
   */
  ChecklistFullySatisfiedGuard: async (ctx: GuardContext): Promise<GuardResult> => {
    return GUARDS.checklistComplete(ctx)
  },

  /**
   * 1c. edxOutcomeGuard & edxOutcome (C12, DEC-40)
   * Canonical adapter for EdxOutcomeGuard.checkPhaseEdxRequirement.
   * Allows flow definitions or dynamic checks referencing 'edxOutcome' or 'edxOutcomeGuard'
   * to resolve through the universal GUARDS registry.
   */
  edxOutcomeGuard: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      // Always verify EDX statutory exchange outcome — never trust client-supplied meta flags
      const { edxOutcomeGuard } = await import('@/core/workflow/guards/EdxOutcomeGuard')
      const res = await edxOutcomeGuard.checkPhaseEdxRequirement(
        ctx.entityType,
        ctx.entityId,
        ctx.fromState,
        ctx.toState,
        ctx.tx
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
   * 2. documentsSigned (C1)
   * Delegates to DocumentAttestationService to verify required edge document signatures.
   * Fail-closed: reads ctx.edge?.requiredSignatures. If none declared, passes.
   * If declared, verifies all required digital attestations exist with signed_at present.
   */
  documentsSigned: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const requiredSignatures = ctx.edge?.requiredSignatures
      if (!requiredSignatures || requiredSignatures.length === 0) {
        return { passed: true }
      }

      const { documentAttestationService } = await import(
        '@/modules/document-engine/application/services/DocumentAttestationService'
      )
      const res = await documentAttestationService.verifyRequiredSignatures(
        ctx.entityId,
        requiredSignatures,
        ctx.tx
      )

      if (!res.allSigned) {
        return {
          passed: false,
          reason: res.reason || res.pendingDocuments?.[0] || 'Mandatory document signatures pending',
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
   * Queries manual_milestone truthfully to verify statutory milestone prerequisites.
   * When ctx.edge?.requiredMilestone is declared, requires that exact milestone_type
   * with outcome = 'COMPLETED'. When not declared, verifies at least one milestone exists.
   */
  milestoneRecorded: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const txClient = ctx.tx as any
      const client = txClient?.manual_milestone ? txClient : ((await import('@/lib/db')).db as any)

      if (typeof client?.manual_milestone?.findFirst !== 'function') {
        return {
          passed: false,
          reason: 'Milestone repository unavailable; cannot verify statutory milestone record',
        }
      }

      const requiredMilestone = ctx.edge?.requiredMilestone
      if (requiredMilestone) {
        const matched = await client.manual_milestone.findFirst({
          where: {
            entity_id: ctx.entityId,
            milestone_type: requiredMilestone,
            outcome: 'COMPLETED',
            ...(ctx.entityType ? { entity_type: ctx.entityType } : {}),
          },
        })

        if (!matched) {
          return {
            passed: false,
            reason: `Required statutory milestone '${requiredMilestone}' (COMPLETED) not recorded for entity ${ctx.entityId}`,
          }
        }

        return { passed: true }
      }

      const milestone = await client.manual_milestone.findFirst({
        where: {
          entity_id: ctx.entityId,
        },
      })

      if (!milestone) {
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
   * Verifies that the case docket is cryptographically sealed for apex sanction entry (BR-21, C5).
   * Fail-closed: requires a valid COMPLETED DOSSIER_SEALED milestone record in the database.
   */
  dossierSealed: async (ctx: GuardContext): Promise<GuardResult> => {
    return evaluateDossierSealedGuard(ctx)
  },

  /**
   * 6. antiDuplicationSigned
   * HARDENED: DB-backed, fail-closed, BR-12 AFM role
   */
  antiDuplicationSigned: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const client = (ctx.tx ?? (await import('@/lib/db')).db) as any

      // 1. Resolve signature rules for the anti-duplication certificate template
      const ANTI_DUPLICATION_TEMPLATE_CODE = 'ANTI_DUPLICATION_CERT'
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
          new Set(sigRules.map((r) => r.sig_permission))
        )
        for (const perm of distinctPerms) {
          const isSigned = sigs.some((s: any) => {
            const sPerm = String(s.sig_permission || s.permission || s.role || '').trim().toLowerCase()
            const hasSignedAt =
              Boolean(s.signed_at || s.signedAt || s.timestamp || s.entry_ts)
            return sPerm === perm && hasSignedAt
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

      // 4. Fallback: verify the 4 mandatory roles directly per BR-12
      const MANDATORY_ANTI_DUP_ROLES: ReadonlySet<string> = new Set([
        'COLLIERY_SURVEYOR',
        'COLLIERY_MANAGER',
        'AREA_REVENUE_OFFICER',
        'AREA_FINANCE_MANAGER',
      ])

      function normalizeRoleKey(value: string | undefined | null): string {
        if (!value) return ''
        return String(value).trim().toLowerCase().replace(/[-_]/g, '')
      }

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
   * 7. oneJobPerPanCleared
   * Enforces statutory BR-1 invariant: one employment entitlement per PAN.
   * Delegates to canonical employment module guard in employment.guards.ts.
   */
  oneJobPerPanCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.oneJobPerPanCleared(ctx)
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
   * 9. pillarsConverged (DEC-33 / DEC-37)
   * Verifies 4-way statutory convergence (Title, Possession, Award, Demarcation).
   * Delegates to canonical disbursement module guard in disbursement.guards.ts.
   */
  pillarsConverged: async (ctx: GuardContext): Promise<GuardResult> => {
    const { disbursementGuards } = await import('@/modules/disbursement/workflow/disbursement.guards')
    return disbursementGuards.pillarsConverged(ctx)
  },

  /**
   * 9b. beneficiaryAccountVerified
   * Verifies beneficiary bank account status before transmission with PFMS/NPCI.
   * Delegates to canonical disbursement module guard in disbursement.guards.ts.
   */
  beneficiaryAccountVerified: async (ctx: GuardContext): Promise<GuardResult> => {
    const { disbursementGuards } = await import('@/modules/disbursement/workflow/disbursement.guards')
    return disbursementGuards.beneficiaryAccountVerified(ctx)
  },

  /**
   * 10. geodesicValidated
   * Validates geodesic survey coordinates and boundary enclosure (DEC-35/BR-45).
   * Delegates to canonical module guard in possession.guards.ts (queries possession.record
   * via ctx.tx ?? db selecting pillars, gps_trace, closure_error_meters, geofence_valid).
   */
  geodesicValidated: async (ctx: GuardContext): Promise<GuardResult> => {
    const { possessionGuards } = await import('@/modules/possession/workflow/possession.guards')
    return possessionGuards.geodesicValidated(ctx)
  },

  /**
   * 10b. zeroEncroachments (BR-47)
   * Verifies no unresolved encroachments exist on the possession parcel.
   * Delegates to canonical module guard in possession.guards.ts.
   */
  zeroEncroachments: async (ctx: GuardContext): Promise<GuardResult> => {
    const { possessionGuards } = await import('@/modules/possession/workflow/possession.guards')
    return possessionGuards.zeroEncroachments(ctx)
  },

  /** 10c. cbaChecklistComplete — CBA §11 + checklist gate (Fix 9 part 2)
   * Delegates to canonical module guard in possession.guards.ts.
   * Verifies CBA Section 11 gazette notification and checklist completeness
   * before field team dispatch.
   */
  cbaChecklistComplete: async (ctx: GuardContext): Promise<GuardResult> => {
    const { possessionGuards } = await import('@/modules/possession/workflow/possession.guards')
    return possessionGuards.cbaChecklistComplete(ctx)
  },

  /**
   * 11. adjacentConcurrenceSigned (C3)
   * Verifies that all required adjacent team signatures on Form-VII are signed
   * by querying document_template_signature for (FORM_VII, CBA_CROSS_COLLIERY).
   */
  adjacentConcurrenceSigned: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const txClient = ctx.tx as any
      const client = txClient?.document_instance ? txClient : ((await import('@/lib/db')).db as any)

      const doc = await client.document_instance.findFirst({
        where: {
          template_code: 'FORM_VII',
          application_id: ctx.entityId,
        },
        orderBy: { updt_ts: 'desc' },
      })

      if (!doc) {
        return {
          passed: false,
          reason: 'Form-VII (Joint Verification & Boundary Reconciliation) document instance not found',
        }
      }

      // Query document_template_signature for (FORM_VII, CBA_CROSS_COLLIERY)
      let requiredRules: any[] = []
      if (client?.document_template_signature?.findMany) {
        requiredRules = await client.document_template_signature.findMany({
          where: {
            template_code: 'FORM_VII',
            workflow_state: 'CBA_CROSS_COLLIERY',
            is_required: true,
          },
          orderBy: { display_order: 'asc' },
        })
      }

      const sigs = Array.isArray(doc.signature_data_json) ? doc.signature_data_json : []

      if (requiredRules.length > 0) {
        for (const rule of requiredRules) {
          const rulePerm = String(rule.sig_permission || '').trim().toLowerCase()
          if (!rulePerm) continue

          const isSigned = sigs.some((s: any) => {
            const sPerm = String(s.sig_permission || s.permission || s.role || '').trim().toLowerCase()
            const hasSignedAt = Boolean(s.signed_at || s.signedAt || s.timestamp || s.entry_ts)
            const permMatches = sPerm === rulePerm || sPerm.endsWith(`.${rulePerm}`) || rulePerm.endsWith(`.${sPerm}`)
            return permMatches && hasSignedAt
          })

          if (!isSigned) {
            return {
              passed: false,
              reason: `Adjacent Area concurrence requires '${rule.sig_permission}' to be signed on Form-VII`,
            }
          }
        }
      } else {
        // Fallback if template signatures not seeded
        const hasAdjacentSig = sigs.some((s: any) => {
          const perm = String(s.sig_permission || s.permission || s.role || '').toLowerCase()
          const hasSignedAt = Boolean(s.signed_at || s.signedAt || s.timestamp || s.entry_ts)
          return (perm.includes('adjacent') || perm.includes('form_vii.sign.adjacent_area_gm')) && hasSignedAt
        })

        if (!hasAdjacentSig) {
          return {
            passed: false,
            reason: 'Adjacent Area concurrence requires all adjacent signatures on Form-VII to be signed',
          }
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

  /** 12b. hasAdjacentCollieries
   * Entry guard for AREA_VETTING -> CROSS_COLLIERY_VERIFICATION.
   * Passes only when the proposal declares at least one adjacent mine
   * (cross_colliery_cds non-empty). Prevents dispatching into cross-colliery
   * verification when there are no adjacent collieries to gather concurrence from.
   */
  hasAdjacentCollieries: async (ctx: GuardContext): Promise<GuardResult> => {
    try {
      const txClient = ctx.tx as any
      const client = txClient?.acq_proposal ? txClient : ((await import('@/lib/db')).db as any)

      let proposal: any = null
      if (client?.acq_proposal?.findUnique) {
        proposal = await client.acq_proposal.findUnique({
          where: { proposal_id: ctx.entityId },
          select: { cross_colliery_cds: true },
        })
      }

      let adjacentCds: string[] = []
      if (Array.isArray(proposal?.cross_colliery_cds)) {
        adjacentCds = proposal.cross_colliery_cds
      } else if (typeof proposal?.cross_colliery_cds === 'string') {
        try {
          const parsed = JSON.parse(proposal.cross_colliery_cds)
          if (Array.isArray(parsed)) adjacentCds = parsed
        } catch {
          adjacentCds = proposal.cross_colliery_cds
            .split(',')
            .map((s: string) => s.trim())
            .filter(Boolean)
        }
      }
      if (adjacentCds.length === 0 && Array.isArray(ctx.meta?.cross_colliery_cds)) {
        adjacentCds = ctx.meta.cross_colliery_cds
      }

      if (adjacentCds.length === 0) {
        return {
          passed: false,
          reason: 'No adjacent collieries declared — Cross-Colliery Verification requires cross_colliery_cds to be non-empty',
        }
      }

      return { passed: true }
    } catch (err: any) {
      return {
        passed: false,
        reason: `hasAdjacentCollieries guard failed: ${err.message}`,
      }
    }
  },

  /**
   * 12. cmdSanctionCompleted
   * @deprecated Use 'milestoneRecorded' with edge.requiredMilestone: 'CMD_SANCTION'.
   * Delegates cleanly to milestoneRecorded for backward compatibility.
   */
  cmdSanctionCompleted: async (ctx: GuardContext): Promise<GuardResult> => {
    return GUARDS.milestoneRecorded({
      ...ctx,
      edge: ctx.edge?.requiredMilestone
        ? ctx.edge
        : {
          ...(ctx.edge ?? {
            action: 'SANCTION',
            from: ctx.fromState,
            to: ctx.toState,
          }),
          requiredMilestone: 'CMD_SANCTION',
        },
    })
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
   * 20b. onePlotPerPafCleared (Module M7 / RNR Allotment - BR-46).
   */
  onePlotPerPafCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { rnrGuards } = await import('@/modules/rnr-payrolls/workflow/rnr.guards')
    return rnrGuards.onePlotPerPafCleared(ctx)
  },

  /**
   * 20c. plotVacant (Module M7 / RNR Allotment).
   */
  plotVacant: async (ctx: GuardContext): Promise<GuardResult> => {
    const { rnrGuards } = await import('@/modules/rnr-payrolls/workflow/rnr.guards')
    return rnrGuards.plotVacant(ctx)
  },

  /**
   * 20d. civicAmenitiesCertified (Module M7 / RNR Allotment).
   */
  civicAmenitiesCertified: async (ctx: GuardContext): Promise<GuardResult> => {
    const { rnrGuards } = await import('@/modules/rnr-payrolls/workflow/rnr.guards')
    return rnrGuards.civicAmenitiesCertified(ctx)
  },

  /**
   * 20e. boardMilestoneIfRelaxation (Module M10 / RNR Colony).
   */
  boardMilestoneIfRelaxation: async (ctx: GuardContext): Promise<GuardResult> => {
    const { rnrGuards } = await import('@/modules/rnr-payrolls/workflow/rnr.guards')
    return rnrGuards.boardMilestoneIfRelaxation(ctx)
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
   * Verifies all 9 statutory employment gates (including BR-02 XOR) pass before appointment order and job serial allocation (BR-1, BR-7).
   * Delegates to canonical employment module guard in employment.guards.ts.
   */
  eightGatesPass: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.eightGatesPass(ctx)
  },

  /** 26. br02XorCleared (Module 10 Employment Application - BR-02 XOR). */
  br02XorCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.br02XorCleared(ctx)
  },

  /** 27. pattaPossession (Module 10 Employment Application - Patta Land Possession). */
  pattaPossession: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.pattaPossession(ctx)
  },

  /** 28. noticeWindowCleared (Module 10 Employment Application - 21-Day Notice). */
  noticeWindowCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.noticeWindowCleared(ctx)
  },

  /** 29. policeCleared (Module 10 Employment Application - Offline Milestone). */
  policeCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.policeCleared(ctx)
  },

  /** 30. gazettePublished (Module 10 Employment Application - Offline Milestone). */
  gazettePublished: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.gazettePublished(ctx)
  },

  /** 31. screeningCommitteeCleared (Module 10 Employment Application - Offline Milestone). */
  screeningCommitteeCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.screeningCommitteeCleared(ctx)
  },

  /** 32. boardSanctionsCleared (Module 10 Employment Application - Offline Milestone). */
  boardSanctionsCleared: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.boardSanctionsCleared(ctx)
  },

  /** 33. proposalDraftValid (Module 10 Employment Application - SOP Step 7.F). */
  proposalDraftValid: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.proposalDraftValid(ctx)
  },

  /**
   * 26. jobSerialAllocated (Module 10 Employment Application - BR-07).
   * Verifies atomic job_serial_no / job_serial_code allocation via employment.appoint_nominee
   * and matching JOB_CONSUMED entry in disbursement.entitlement_ledger.
   */
  jobSerialAllocated: async (ctx: GuardContext): Promise<GuardResult> => {
    const { employmentGuards } = await import('@/modules/employment/workflow/employment.guards')
    return employmentGuards.jobSerialAllocated(ctx)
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
  flows: FlowDefinition[] | Record<string, FlowDefinition>,
  registeredGuards: Record<string, GuardFn> = GUARDS
): void {
  const flowList = Array.isArray(flows) ? flows : Object.values(flows)
  const missingGuards: Array<{ flowCode: string; guardName: string }> = []

  for (const flow of flowList) {
    for (const transition of flow.transitions) {
      if (transition.guards && transition.guards.length > 0) {
        for (const guardName of transition.guards) {
          if (!registeredGuards[guardName]) {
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

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function buildKnownEdgeDomains(): {
  milestones: Set<string>
  templates: Set<string>
  signatureStagesLower: Set<string>
  checklistStages: Set<string>
} {
  const milestones = new Set<string>(
    getSeedMilestoneDefinitions().map((def) => def.milestoneCode)
  )
  for (const rule of Object.values(PHASE_EDX_REQUIREMENTS)) {
    milestones.add(rule.exchangeType)
    for (const code of rule.milestoneCodes ?? []) {
      milestones.add(code)
    }
  }

  const templates = new Set<string>(Object.values(DOCUMENT_TEMPLATES))

  const signatureStagesLower = new Set<string>()
  for (const phaseMap of Object.values(WORKFLOW_STATE_TO_DOC_PHASE)) {
    for (const phase of Object.values(phaseMap)) {
      signatureStagesLower.add(phase.toLowerCase())
    }
  }
  for (const machineStates of Object.values(WORKFLOW_STATES)) {
    for (const stateCode of Object.values(machineStates)) {
      signatureStagesLower.add(stateCode.toLowerCase())
    }
  }

  const checklistStages = new Set<string>(STATUTORY_CHECKLIST_STAGE_CODES)
  for (const moduleGroups of Object.values(STEP_GROUPS_CONFIG)) {
    for (const [groupKey, groupConfig] of Object.entries(moduleGroups)) {
      checklistStages.add(groupKey)
      checklistStages.add(groupConfig.groupCode)
    }
  }

  return { milestones, templates, signatureStagesLower, checklistStages }
}

/**
 * Boot-time validator that verifies declared edge requirements
 * (`requiredMilestone`, `requiredSignatures`, `requiredChecklistStage`)
 * conform to registered domain milestone codes, document templates, and stages.
 */
export function validateEdgeDeclarations(
  flows: WorkflowStateMachine[] | Record<string, WorkflowStateMachine>
): void {
  const flowList = Array.isArray(flows) ? flows : Object.values(flows)
  if (flowList.length === 0) return

  const known = buildKnownEdgeDomains()
  const errors: string[] = []

  for (const flow of flowList) {
    const flowStatesLower = new Set(
      Object.keys(flow.states).map((s) => s.toLowerCase())
    )

    for (const edge of flow.transitions) {
      const ctxLabel = `${flow.flowCode}: ${edge.from} -> ${edge.to} (${edge.action})`

      if (edge.requiredMilestone !== undefined) {
        if (!isNonEmptyString(edge.requiredMilestone)) {
          errors.push(`[${ctxLabel}] requiredMilestone must be a non-empty string`)
        } else if (!known.milestones.has(edge.requiredMilestone.trim())) {
          errors.push(`[${ctxLabel}] unknown requiredMilestone "${edge.requiredMilestone}"`)
        }
      }

      if (edge.requiredSignatures !== undefined) {
        if (!Array.isArray(edge.requiredSignatures) || edge.requiredSignatures.length === 0) {
          errors.push(`[${ctxLabel}] requiredSignatures must be a non-empty array`)
        } else {
          edge.requiredSignatures.forEach((sig, index) => {
            if (!sig || typeof sig !== 'object') {
              errors.push(`[${ctxLabel}] requiredSignatures[${index}] must be an object`)
              return
            }
            if (!isNonEmptyString(sig.templateCode)) {
              errors.push(
                `[${ctxLabel}] requiredSignatures[${index}].templateCode must be a non-empty string`
              )
            } else if (!known.templates.has(sig.templateCode.trim())) {
              errors.push(
                `[${ctxLabel}] unknown requiredSignatures[${index}].templateCode "${sig.templateCode}"`
              )
            }

            if (!isNonEmptyString(sig.stage)) {
              errors.push(
                `[${ctxLabel}] requiredSignatures[${index}].stage must be a non-empty string`
              )
            } else {
              const stageLower = sig.stage.trim().toLowerCase()
              if (!known.signatureStagesLower.has(stageLower) && !flowStatesLower.has(stageLower)) {
                errors.push(
                  `[${ctxLabel}] unknown requiredSignatures[${index}].stage "${sig.stage}"`
                )
              }
            }
          })
        }
      }

      if (edge.requiredChecklistStage !== undefined) {
        if (!isNonEmptyString(edge.requiredChecklistStage)) {
          errors.push(`[${ctxLabel}] requiredChecklistStage must be a non-empty string`)
        } else if (!known.checklistStages.has(edge.requiredChecklistStage.trim())) {
          errors.push(
            `[${ctxLabel}] unknown requiredChecklistStage "${edge.requiredChecklistStage}"`
          )
        }
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `[WorkflowSpine] Boot-time edge declaration validation failed! Invalid declarations: ${errors.join('; ')}`
    )
  }
}
