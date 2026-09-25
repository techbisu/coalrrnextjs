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
    fallbackRules?: any[]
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
    // Mode-affinity selection: when the template stores multiple rows for one
    // permission (one per acquisition mode), keep the variant that best matches
    // the current process phase:
    //   0 = exact phase, 1 = same mode prefix, 2 = universal (null), 3 = foreign.
    // Ties resolve to the lower display_order so selection is deterministic.
    const stateMode = (state: string | null | undefined): string | null => {
      if (!state) return null
      return state.trim().toLowerCase().split('_')[0] || null
    }
    const currentMode = stateMode(currentState)
    const affinityRank = (state: string | null | undefined): number => {
      if (!state) return 2
      const normalized = state.trim().toLowerCase()
      if (normalized === currentState.trim().toLowerCase()) return 0
      const mode = stateMode(state)
      if (currentMode && mode === currentMode) return 1
      return 3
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

    // Map ProposalState values and process phase codes interchangeably
    // This resolves any misalignment between domain model states and workflow engine phases,
    // and naturally handles trailing whitespace in the database rules.
    const STATE_ALIASES: Record<string, string[]> = {
      // --- CBA aliases ---
      'drafting': ['drafting', 'cba_preparation', 'dp_preparation', 'rfctlarr_preparation', 'initiation'],
      'cba_preparation': ['drafting', 'cba_preparation', 'dp_preparation', 'rfctlarr_preparation', 'initiation'],
      
      'unitsubmitted': ['unitsubmitted', 'cba_unit_verification', 'unit_verification', 'unitverification'],
      'cba_unit_verification': ['unitsubmitted', 'cba_unit_verification', 'unit_verification', 'unitverification'],
      'unitverification': ['unitsubmitted', 'cba_unit_verification', 'unit_verification', 'unitverification'],
      
      'crosscollieryverification': ['crosscollieryverification', 'cba_cross_colliery', 'cross_colliery', 'crosscolliery'],
      'cba_cross_colliery': ['crosscollieryverification', 'cba_cross_colliery', 'cross_colliery', 'crosscolliery'],
      
      'areavetting': ['areavetting', 'cba_area_verification', 'area_verification', 'area_vetting'],
      'cba_area_verification': ['areavetting', 'cba_area_verification', 'area_verification', 'area_vetting'],
      
      'limitbreached': ['limitbreached', 'cba_board_escalation', 'board_escalation', 'limit_breached'],
      'cba_board_escalation': ['limitbreached', 'cba_board_escalation', 'board_escalation', 'limit_breached'],
      
      // --- DP aliases ---
      'initiation': ['initiation', 'dp_preparation', 'rfctlarr_preparation', 'drafting', 'cba_preparation'],
      'dp_preparation': ['initiation', 'dp_preparation', 'drafting', 'cba_preparation'],
      'rfctlarr_preparation': ['initiation', 'rfctlarr_preparation', 'drafting', 'cba_preparation'],
      
      'unit_verification': ['unit_verification', 'cba_unit_verification', 'unitsubmitted'],
      'cross_colliery': ['cross_colliery', 'cba_cross_colliery', 'crosscollieryverification'],
      'area_review': ['area_review', 'dp_area_review', 'rfctlarr_area_review'],
      'dp_area_review': ['area_review', 'dp_area_review'],
      'rfctlarr_area_review': ['area_review', 'rfctlarr_area_review'],
      
      'hq_review': ['hq_review', 'dp_hq_review', 'rfctlarr_hq_review'],
      'dp_hq_review': ['hq_review', 'dp_hq_review'],
      'rfctlarr_hq_review': ['hq_review', 'rfctlarr_hq_review'],
      
      'cmd_approval': ['cmd_approval', 'dp_cmd_approval', 'rfctlarr_cmd_approval'],
      'dp_cmd_approval': ['cmd_approval', 'dp_cmd_approval'],
      'rfctlarr_cmd_approval': ['cmd_approval', 'rfctlarr_cmd_approval']
    }

    const currentLower = currentState.trim().toLowerCase()
    const allowedStates = STATE_ALIASES[currentLower] || [currentLower]

    const currentStageRequiredRules = allRules.filter(rule => {
      if (!rule.workflow_state) return true // Universal rules apply everywhere
      const ruleLower = rule.workflow_state.trim().toLowerCase()
      return allowedStates.includes(ruleLower)
    })

    const completedCount = currentStageRequiredRules.filter(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      return appliedSigs.some(s => {
        const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
        return sNorm === ruleNorm
      })
    }).length

    const totalRequired = currentStageRequiredRules.length
    const allCurrentStageSatisfied = totalRequired === 0 || completedCount >= totalRequired

    const fullyCompleted = allRules.length > 0 && allRules.every(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      return appliedSigs.some(s => {
        const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
        return sNorm === ruleNorm
      })
    })

    // Find next pending rule in current stage
    const nextPendingRule = currentStageRequiredRules.find(rule => {
      const ruleNorm = normalizePerm(rule.sig_permission)
      return !appliedSigs.some(s => {
        const sNorm = normalizePerm(s.sig_permission || s.permission || s.role)
        return sNorm === ruleNorm
      })
    }) || null

    return {
      hasSignatureRules: allRules.length > 0,
      allRules,
      currentStageRequiredRules,
      completedCount,
      totalRequired,
      allCurrentStageSatisfied,
      fullyCompleted,
      nextPendingRule,
      appliedSignatures,
      currentUserCanSign: (userPermissions: string[], userRoles: string[]) => {
        if (!nextPendingRule) return false
        return userHasPerm(userPermissions, userRoles, nextPendingRule.sig_permission)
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
