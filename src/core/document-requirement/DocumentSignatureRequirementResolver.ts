/**
 * DocumentSignatureRequirementResolver
 *
 * A single authoritative service for answering:
 * "Given a document instance, its template's signature rules, and the current
 *  workflow state — are the signature requirements satisfied?"
 *
 * Used by:
 *  - GeneratedDocumentChecklistAdapter (checklist status)
 *  - WorkflowGuardEvaluator (transition guard — delegates to checklist)
 *  - WorkflowSnapshotQueryService (pending actions)
 *
 * This service contains ZERO module-specific logic. All behaviour is driven by:
 *  - document_template_signature rows (sig_permission, workflow_state, display_order, is_required)
 *  - document_instance.signature_data_json (applied signatures)
 *  - The current workflow state string
 *
 * ARCHITECTURE:
 * All data access goes through IDocumentTemplateRepository (domain interface).
 * NO direct Prisma calls. This service is in src/core/ and must not depend on
 * infrastructure or @prisma/client directly.
 */
import type { IDocumentTemplateRepository } from '@/modules/document-engine/domain/IDocumentTemplateRepository'
import { isPrivileged } from '@/core/authorization/privilege'
import { extractModePrefix, resolveDocumentPhase, SIGNATURE_SEQUENCE_POLICY } from '@/core/config/workflow-mapping.config'

export interface SignatureRule {
  sig_permission: string
  workflow_state: string | null
  display_order: number
  is_required: boolean
  placeholders?: any
}

export interface SignatureStatus {
  /** Normalized permission key of the applied signature */
  permission: string
  /** Whether the signature is actually applied */
  applied: boolean
}

export interface DocumentSignatureRequirement {
  /** Whether ANY signature rules exist for this template */
  hasSignatureRules: boolean
  /** All signature rules for the template (ordered by display_order) */
  allRules: SignatureRule[]
  /** Rules scoped to the CURRENT workflow state (workflow_state === currentState OR workflow_state IS NULL) */
  currentStageRequiredRules: SignatureRule[]
  /** Rules scoped to DOWNSTREAM stages (not required for current stage transition) */
  downstreamStageRules?: SignatureRule[]
  /** How many of the current-stage-required rules are satisfied */
  completedCount: number
  totalRequired: number
  /** Whether ALL current-stage-required rules are satisfied */
  allCurrentStageSatisfied: boolean
  /** Whether ALL rules across ALL stages are satisfied */
  fullyCompleted: boolean
  /** The next pending signature rule in the current stage (or null) */
  nextPendingRule: SignatureRule | null
  /** Applied signatures (normalized) */
  appliedSignatures: SignatureStatus[]
  /** Segmented signature status for UI and audit */
  segmentedRules?: {
    currentStagePending: SignatureRule[]
    downstreamPending: SignatureRule[]
    applied: SignatureRule[]
    myPendingSignatures: SignatureRule[]
    otherPendingSignatures: SignatureRule[]
  }
  /** Whether the user with the given permissions can sign the next pending signature */
  currentUserCanSign: (userPermissions: string[], userRoles: string[]) => boolean
}

/** Normalize a permission key for comparison: lowercase, last segment after '.', strip -/_ */
function normalizePerm(p: string | undefined | null): string {
  if (!p) return ''
  const str = String(p).trim().toLowerCase()
  const parts = str.split('.')
  return parts[parts.length - 1].replace(/[-_]/g, '')
}

/** Check if a user has a specific permission */
function userHasPerm(userPermissions: string[], _userRoles: string[], perm: string): boolean {
  const normalized = normalizePerm(perm)
  return (
    userPermissions.includes(perm) ||
    isPrivileged({ permissions: userPermissions }) ||
    userPermissions.some(p => normalizePerm(p) === normalized)
  )
  // userRoles intentionally unused: privilege is NEVER granted by role name;
  // last-segment normalization above is the resolver's domain semantic (it
  // compares against DB-driven template rules), not substring matching.
}

export class DocumentSignatureRequirementResolver {
  private signatureRulesCache = new Map<string, { rules: SignatureRule[]; fetchedAt: number }>()
  private readonly CACHE_TTL_MS = 60_000

  constructor(
    private readonly templateRepository: IDocumentTemplateRepository
  ) {}

  /**
   * Get signature rules for a template (with short TTL cache to avoid N+1 in batch contexts).
   */
  async getSignatureRules(templateCode: string): Promise<SignatureRule[]> {
    const cached = this.signatureRulesCache.get(templateCode)
    if (cached && Date.now() - cached.fetchedAt < this.CACHE_TTL_MS) {
      return cached.rules
    }

    let rawRules: any[] = []
    try {
      rawRules = await this.templateRepository.findSignatureRules(templateCode)
    } catch {
      rawRules = []
    }

    // Deduplicate by (normalized permission, workflow_state): the template table
    // intentionally stores mode-wise rows sharing one permission key across
    // acquisition modes (e.g. form_xvi.sign.surveyor under CBA_/DP_/RFCTLARR_
    // PREPARATION). Collapsing by permission alone would drop mode variants.
    const seen = new Set<string>()
    const rules: SignatureRule[] = []
    for (const r of rawRules) {
      const norm = normalizePerm(r.sig_permission)
      if (!norm) continue
      const stateKey = (r.workflow_state || '').trim().toLowerCase()
      const key = `${norm}::${stateKey}`
      if (seen.has(key)) continue
      seen.add(key)
      rules.push(r)
    }

    if (rules.length > 0) {
      this.signatureRulesCache.set(templateCode, { rules, fetchedAt: Date.now() })
    }
    return rules
  }

  /**
   * Resolve the complete signature requirement status for a document instance
   * in the context of the current workflow state.
   *
   * This is the SINGLE authoritative method for answering:
   * "Are the signature requirements for this document satisfied for this workflow state?"
   */
  async resolve(
    templateCode: string,
    signatureDataJson: any,
    currentState: string,
    fallbackRules?: any[],
    modeOverride?: string,
    currentUser?: { permissions?: string[]; roles?: string[] }
  ): Promise<DocumentSignatureRequirement> {
    let allRules = await this.getSignatureRules(templateCode)

    // If no DB rules exist for this template, fall back to instance/step-provided rules if available
    if (allRules.length === 0 && Array.isArray(fallbackRules) && fallbackRules.length > 0) {
      allRules = fallbackRules
        .filter((r: any) => r && (r.type === 'SIGN' || r.role || r.sig_permission || r.permission))
        .map((r: any, idx: number) => ({
          sig_permission: r.sig_permission || r.permission || r.role || 'sign',
          workflow_state: r.workflow_state || null,
          display_order: r.display_order ?? idx + 1,
          is_required: r.is_required !== false,
          placeholders: r.placeholders,
        }))
    }

    const currentMode = modeOverride
      ? modeOverride.trim().toLowerCase().replace(/[-_]/g, '')
      : extractModePrefix(currentState)?.replace(/[-_]/g, '') || null
    const currentLower = currentState.trim().toLowerCase()
    const currentDocPhase = resolveDocumentPhase(currentState, currentMode)?.toLowerCase()

    const isCrossColliery = (state: string): boolean => {
      const clean = state.trim().toLowerCase().replace(/[-_]/g, '')
      return (
        clean === 'crosscollieryverification' ||
        clean === 'crosscolliery' ||
        clean === 'cbacrosscolliery' ||
        clean === 'dpcrosscolliery' ||
        clean === 'rfctlarrcrosscolliery'
      )
    }

    const affinityRank = (state: string | null | undefined): number => {
      if (!state) return 2 // universal null
      const normalized = state.trim().toLowerCase()
      if (normalized === currentLower) return 0 // exact state match
      if (currentDocPhase && normalized === currentDocPhase) return 0 // phase match (e.g. Drafting -> cba_preparation, UnitSubmitted -> cba_unit_verification)
      if (currentLower === 'drafting' && currentMode && normalized === `${currentMode}_preparation`) {
        return 0 // preparation phase matches Drafting
      }
      // Stage equivalence: mode-phased currentState matches canonical stage rule
      if (
        (currentLower.endsWith('_preparation') || currentLower.endsWith('_drafting')) &&
        normalized === 'drafting'
      ) {
        return 0
      }
      if (
        (currentLower.endsWith('_unit_verification') || currentLower.endsWith('_unit_review')) &&
        normalized === 'unitsubmitted'
      ) {
        return 0
      }
      if (
        (currentLower.endsWith('_area_verification') || currentLower.endsWith('_area_review') || currentLower.endsWith('_area_vetting')) &&
        normalized === 'areavetting'
      ) {
        return 0
      }
      if (
        (currentLower.endsWith('_hq_vetting') || currentLower.endsWith('_hq_review')) &&
        normalized === 'hqvetting'
      ) {
        return 0
      }
      if (isCrossColliery(currentLower)) {
        if (
          normalized === 'cba_cross_colliery' ||
          (currentMode && normalized === `${currentMode}_cross_colliery`) ||
          isCrossColliery(normalized)
        ) {
          return 0 // CrossCollieryVerification maps to CBA_CROSS_COLLIERY and cross-colliery variants
        }
      }
      const mode = extractModePrefix(state)?.replace(/[-_]/g, '')
      if (currentMode && mode && mode === currentMode) return 1 // same mode prefix
      return 3 // foreign mode
    }

    const byPerm = new Map<string, SignatureRule[]>()
    for (const rule of allRules) {
      const norm = normalizePerm(rule.sig_permission)
      if (!norm) continue
      const list = byPerm.get(norm) || []
      list.push(rule)
      byPerm.set(norm, list)
    }
    allRules = [...byPerm.values()]
      .map(candidates => {
        let best = candidates[0]
        let bestRank = affinityRank(best.workflow_state)
        for (const candidate of candidates.slice(1)) {
          const rank = affinityRank(candidate.workflow_state)
          if (rank < bestRank || (rank === bestRank && candidate.display_order < best.display_order)) {
            best = candidate
            bestRank = rank
          }
        }
        return best
      })
      .filter(best => {
        // Discard rules belonging to a foreign mode (e.g. CBA rules when in DP mode)
        // Exception: Form-VII adjacent signatures under CBA_CROSS_COLLIERY apply across all cross-colliery modes
        if (best.workflow_state && isCrossColliery(best.workflow_state) && isCrossColliery(currentLower)) {
          return true
        }
        if (currentMode && best.workflow_state) {
          const ruleMode = extractModePrefix(best.workflow_state)?.replace(/[-_]/g, '')
          if (ruleMode && ruleMode !== currentMode) {
            return false
          }
        }
        return true
      })
      .sort((a, b) => a.display_order - b.display_order)

    const appliedSigs: any[] = Array.isArray(signatureDataJson) ? signatureDataJson : []

    // Build applied signature status list
    const appliedSignatures: SignatureStatus[] = allRules.map(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      const isApplied = appliedSigs.some(s => {
        const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
        return sNorm === ruleNorm
      })
      return { permission: rule.sig_permission, applied: isApplied }
    })

    // DEC-21: State evaluation adheres strictly to exact canonical state_code identifiers
    // Zero fuzzy aliases: state_code matches exactly, or preparation phase matches Drafting for the active mode, or universal (workflow_state: null)
    const currentStageRequiredRules = allRules.filter(rule => {
      if (!rule.workflow_state) return true // Universal rules apply everywhere
      const ruleLower = rule.workflow_state.trim().toLowerCase()
      if (ruleLower === currentLower) return true
      if (currentDocPhase && ruleLower === currentDocPhase) return true
      if (currentLower === 'drafting' && currentMode && ruleLower === `${currentMode}_preparation`) {
        return true
      }
      // Stage equivalence: mode-phased currentState matches canonical stage rule
      if (
        (currentLower.endsWith('_preparation') || currentLower.endsWith('_drafting')) &&
        ruleLower === 'drafting'
      ) {
        return true
      }
      if (
        (currentLower.endsWith('_unit_verification') || currentLower.endsWith('_unit_review')) &&
        ruleLower === 'unitsubmitted'
      ) {
        return true
      }
      if (
        (currentLower.endsWith('_area_verification') || currentLower.endsWith('_area_review') || currentLower.endsWith('_area_vetting')) &&
        ruleLower === 'areavetting'
      ) {
        return true
      }
      if (
        (currentLower.endsWith('_hq_vetting') || currentLower.endsWith('_hq_review') || currentLower.endsWith('_hq_screening')) &&
        ruleLower === 'hqvetting'
      ) {
        return true
      }
      if (isCrossColliery(currentLower)) {
        if (
          ruleLower === 'cba_cross_colliery' ||
          (currentMode && ruleLower === `${currentMode}_cross_colliery`) ||
          isCrossColliery(ruleLower)
        ) {
          return true
        }
      }
      return false
    })

    // Upper-Level Signature Supremacy: configurable via SIGNATURE_SEQUENCE_POLICY
    // When enabled, finding maximum display_order among applied signatures allows preceding lower-level steps to become optional
    const allowSuperiorBypass = SIGNATURE_SEQUENCE_POLICY.mode === 'SUPERIOR_SUPREMACY' || SIGNATURE_SEQUENCE_POLICY.allowSuperiorBypassByDefault
    let maxAppliedOrder = -1
    if (allowSuperiorBypass) {
      for (const rule of allRules) {
        const ruleNorm = normalizePerm(rule.sig_permission)
        const isApplied = appliedSigs.some(s => {
          const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
          return sNorm === ruleNorm
        })
        if (isApplied && (rule.display_order ?? 0) > maxAppliedOrder) {
          maxAppliedOrder = rule.display_order ?? 0
        }
      }
    }

    const completedCount = currentStageRequiredRules.filter(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      const isApplied = appliedSigs.some(s => {
        const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
        return sNorm === ruleNorm
      })
      if (isApplied) return true
      // Preceding lower-level signatures become optional / satisfied when upper-level signature is submitted
      if (maxAppliedOrder >= 0 && (rule.display_order ?? 0) < maxAppliedOrder) {
        return true
      }
      return false
    }).length

    const totalRequired = currentStageRequiredRules.length
    const allCurrentStageSatisfied = totalRequired === 0 || completedCount >= totalRequired

    const fullyCompleted = allRules.length > 0 && allRules.every(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      const isApplied = appliedSigs.some(s => {
        const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
        return sNorm === ruleNorm
      })
      if (isApplied) return true
      if (maxAppliedOrder >= 0 && (rule.display_order ?? 0) < maxAppliedOrder) {
        return true
      }
      return false
    })

    // Find next pending rule in current stage
    const nextPendingRule = currentStageRequiredRules.find(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      const isApplied = appliedSigs.some(s => {
        const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
        return sNorm === ruleNorm
      })
      return !isApplied
    }) || null

    // Downstream stage rules: rules not scoped to the current stage (e.g. cross-colliery adjacent signatures)
    const downstreamStageRules = allRules.filter(
      r => !currentStageRequiredRules.some(c => normalizePerm(c.sig_permission) === normalizePerm(r.sig_permission))
    )

    const currentStagePending = currentStageRequiredRules.filter(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      return !appliedSigs.some(s => normalizePerm(s.sig_permission || s.permission || s.role) === ruleNorm)
    })

    const downstreamPending = downstreamStageRules.filter(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      return !appliedSigs.some(s => normalizePerm(s.sig_permission || s.permission || s.role) === ruleNorm)
    })

    const appliedRules = allRules.filter(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      return appliedSigs.some(s => normalizePerm(s.sig_permission || s.permission || s.role) === ruleNorm)
    })

    const myPendingSignatures = currentUser
      ? currentStagePending.filter(rule =>
          userHasPerm(currentUser.permissions || [], currentUser.roles || [], rule.sig_permission)
        )
      : []

    const otherPendingSignatures = currentUser
      ? currentStagePending.filter(
          rule => !userHasPerm(currentUser.permissions || [], currentUser.roles || [], rule.sig_permission)
        )
      : currentStagePending

    return {
      hasSignatureRules: allRules.length > 0,
      allRules,
      currentStageRequiredRules,
      downstreamStageRules,
      completedCount,
      totalRequired,
      allCurrentStageSatisfied,
      fullyCompleted,
      nextPendingRule,
      appliedSignatures,
      segmentedRules: {
        currentStagePending,
        downstreamPending,
        applied: appliedRules,
        myPendingSignatures,
        otherPendingSignatures,
      },
      currentUserCanSign: (userPermissions: string[], userRoles: string[]) => {
        // Upper-level signature supremacy: any user holding permission for ANY unapplied
        // signature rule in the current stage can sign — never blocked by lower-level rules!
        return currentStageRequiredRules.some(rule => {
          const ruleNorm = normalizePerm(rule.sig_permission)
          const isApplied = appliedSigs.some(s => {
            const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
            return sNorm === ruleNorm
          })
          if (isApplied) return false
          return userHasPerm(userPermissions, userRoles, rule.sig_permission)
        })
      },
    }
  }
}

import { PrismaDocumentTemplateRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentTemplateRepository'

/**
 * Default singleton instance for convenience.
 * DI container creates its own instance with injected repository.
 */
export const documentSignatureRequirementResolver = new DocumentSignatureRequirementResolver(
  new PrismaDocumentTemplateRepository()
)

export function getDocumentSignatureRequirementResolver(): DocumentSignatureRequirementResolver {
  return documentSignatureRequirementResolver
}
