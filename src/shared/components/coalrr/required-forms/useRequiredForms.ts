import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import type { DocumentInstanceSummaryDTO } from '@/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase'

export interface SignatureRule {
  sig_permission: string
  workflow_state: string | null
  display_order: number
  is_required: boolean
}

export interface DocumentSignatureRequirement {
  hasSignatureRules: boolean
  allRules: SignatureRule[]
  currentStageRequiredRules: SignatureRule[]
  downstreamStageRules?: SignatureRule[]
  completedCount: number
  totalRequired: number
  allCurrentStageSatisfied: boolean
  fullyCompleted: boolean
  nextPendingRule: SignatureRule | null
  appliedSignatures: { permission: string; applied: boolean }[]
  segmentedRules: {
    currentStagePending: SignatureRule[]
    downstreamPending: SignatureRule[]
    applied: SignatureRule[]
    myPendingSignatures: SignatureRule[]
    otherPendingSignatures: SignatureRule[]
  }
  currentUserCanSign: (userPermissions: string[], userRoles: string[]) => boolean
}

export interface RequiredFormTemplate {
  templateCode: string
  templateName: string
  description?: string
  workflowState: string | null
  moduleCode: string
  canGenerate: boolean
  generateAction?: () => Promise<void>
}

export interface RequiredFormInstance {
  instance: DocumentInstanceSummaryDTO
  requirement: DocumentSignatureRequirement
  templateCode: string
}

export interface UseRequiredFormsResult {
  generateable: RequiredFormTemplate[]
  signable: RequiredFormInstance[]
  waitingForOthers: RequiredFormInstance[]
  completed: RequiredFormInstance[]
  isLoading: boolean
  error: Error | null
  refetch: () => void
}

export interface UseRequiredFormsOptions {
  proposalId: string
  currentState: string
  moduleCode: string
  userPermissions: string[]
  userRoles: string[]
  acqModeId?: number
  onGenerate?: (templateCode: string) => Promise<void>
}

function extractModePrefix(state: string): string | null {
  const match = state.match(/^(cba|dp|rfctlarr)_/i)
  return match ? match[1].toLowerCase() : null
}

function normalizePerm(p: string | undefined | null): string {
  if (!p) return ''
  const str = String(p).trim().toLowerCase()
  const parts = str.split('.')
  return parts[parts.length - 1].replace(/[-_]/g, '')
}

function userHasPerm(userPermissions: string[], _userRoles: string[], perm: string): boolean {
  if (userPermissions.includes('*')) return true
  if (userPermissions.includes(perm)) return true
  const norm = normalizePerm(perm)
  return userPermissions.some(p => normalizePerm(p) === norm)
}

function buildSignatureRequirement(
  instance: DocumentInstanceSummaryDTO,
  currentState: string,
  modePrefix: string | null,
  userPermissions: string[],
  userRoles: string[]
): DocumentSignatureRequirement {
  const sigInfo = instance.signatureInfo || {
    signed: false,
    isFullySigned: false,
    signedCount: 0,
    totalSignatures: 0,
    pendingRole: null,
    role: null,
    signeeName: null,
    signedAt: null,
  }

  const rawRules = sigInfo.rules && sigInfo.rules.length > 0
    ? sigInfo.rules
    : sigInfo.pendingRole
      ? [{ sig_permission: sigInfo.pendingRole, display_order: 1, is_required: true, workflow_state: currentState }]
      : []

  const currentLower = (currentState || '').trim().toLowerCase()

  const allRules: SignatureRule[] = rawRules.map((r, idx) => ({
    sig_permission: r.sig_permission,
    workflow_state: r.workflow_state ?? null,
    display_order: r.display_order ?? idx + 1,
    is_required: r.is_required !== false,
  }))

  const appliedList = sigInfo.applied || []
  const appliedSignatures = allRules.map(rule => {
    const ruleNorm = normalizePerm(rule.sig_permission)
    const applied = appliedList.some(a => normalizePerm(a.permission || a.role) === ruleNorm)
    return { permission: rule.sig_permission, applied }
  })

  const currentStageRequiredRules = allRules.filter(rule => {
    if (!rule.workflow_state) return true
    const ruleLower = rule.workflow_state.trim().toLowerCase()
    if (ruleLower === currentLower) return true
    if (currentLower === 'drafting' && modePrefix && ruleLower === `${modePrefix}_preparation`) return true
    if (ruleLower.includes(currentLower)) return true
    return false
  })

  const isFullySigned = sigInfo.isFullySigned || (allRules.length > 0 && appliedSignatures.every(a => a.applied))
  const completedCount = sigInfo.signedCount || appliedSignatures.filter(a => a.applied).length
  const totalRequired = currentStageRequiredRules.length > 0 ? currentStageRequiredRules.length : (sigInfo.totalSignatures || 1)

  const appliedRules = allRules.filter(r => {
    const rNorm = normalizePerm(r.sig_permission)
    return appliedList.some(a => normalizePerm(a.permission || a.role) === rNorm)
  })

  const currentStagePending = currentStageRequiredRules.filter(r => {
    const rNorm = normalizePerm(r.sig_permission)
    return !appliedList.some(a => normalizePerm(a.permission || a.role) === rNorm)
  })

  const downstreamPending = allRules.filter(r => {
    const rNorm = normalizePerm(r.sig_permission)
    const isApplied = appliedList.some(a => normalizePerm(a.permission || a.role) === rNorm)
    const inCurrent = currentStageRequiredRules.some(c => normalizePerm(c.sig_permission) === rNorm)
    return !isApplied && !inCurrent
  })

  const myPendingSignatures = isFullySigned
    ? []
    : currentStagePending.filter(rule => userHasPerm(userPermissions, userRoles, rule.sig_permission))

  const otherPendingSignatures = isFullySigned
    ? []
    : currentStagePending.filter(rule => !userHasPerm(userPermissions, userRoles, rule.sig_permission))

  return {
    hasSignatureRules: allRules.length > 0,
    allRules,
    currentStageRequiredRules,
    downstreamStageRules: downstreamPending,
    completedCount,
    totalRequired,
    allCurrentStageSatisfied: isFullySigned || currentStagePending.length === 0,
    fullyCompleted: isFullySigned,
    nextPendingRule: currentStagePending[0] || null,
    appliedSignatures,
    segmentedRules: {
      currentStagePending,
      downstreamPending,
      applied: appliedRules,
      myPendingSignatures,
      otherPendingSignatures,
    },
    currentUserCanSign: (perms: string[], roles: string[]) => {
      if (isFullySigned) return false
      return currentStagePending.some(rule => userHasPerm(perms, roles, rule.sig_permission))
    },
  }
}

interface InstanceWithRequirement {
  instance: DocumentInstanceSummaryDTO
  requirement: DocumentSignatureRequirement
  templateCode: string
}

export function useRequiredForms(options: UseRequiredFormsOptions): UseRequiredFormsResult {
  const {
    proposalId,
    currentState,
    moduleCode,
    userPermissions,
    userRoles,
    acqModeId,
    onGenerate,
  } = options

  const queryClient = useQueryClient()
  const modePrefix = extractModePrefix(currentState) || (acqModeId === 1 ? 'cba' : acqModeId === 2 ? 'dp' : 'rfctlarr')

  // 1. Fetch all document instances for this proposal via client API fetch
  const { data: allInstances = [], isLoading: instancesLoading } = useQuery({
    queryKey: ['document-instances', proposalId],
    queryFn: async () => {
      const templateCodes = ['FORM_XXII', 'FORM_VII', 'FORM_XVI', 'FORM_XVII', 'FORM_XVIII']
      const results: DocumentInstanceSummaryDTO[] = []

      const responses = await Promise.allSettled(
        templateCodes.map(async (code) => {
          const res = await fetch(`/api/document-engine/instances?template_code=${encodeURIComponent(code)}&application_id=${encodeURIComponent(proposalId)}`)
          if (!res.ok) return []
          const json = await res.json()
          return (json.success && Array.isArray(json.data)) ? json.data : []
        })
      )

      for (const res of responses) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          results.push(...res.value)
        }
      }
      return results
    },
    enabled: !!proposalId,
    staleTime: 30_000,
  })

  // 2. Fetch available templates for this module + workflow state
  const { data: availableTemplates = [], isLoading: templatesLoading } = useQuery({
    queryKey: ['document-templates', moduleCode, currentState],
    queryFn: async () => {
      const templates = [
        { templateCode: 'FORM_XXII', templateName: 'Form XXII - Board Deviation', workflowState: 'BoardEscalation', moduleCode: 'LAND_SCHEDULE', description: 'Board sanction for limit breach / special land deviation' },
        { templateCode: 'FORM_VII', templateName: 'Form VII - Cross-Colliery', workflowState: 'CrossCollieryVerification', moduleCode: 'LAND_SCHEDULE', description: 'Adjacent colliery verification certificate' },
        { templateCode: 'FORM_XVI', templateName: 'Form XVI - Five Point Certificate', workflowState: 'UnitSubmitted', moduleCode: 'LAND_SCHEDULE', description: 'Five-point certificate (surveyor, area officer, GM area)' },
        { templateCode: 'FORM_XVII', templateName: 'Form XVII - Land Schedule', workflowState: 'AreaVetting', moduleCode: 'LAND_SCHEDULE', description: 'Land schedule verification certificate' },
        { templateCode: 'FORM_XVIII', templateName: 'Form XVIII - Possession Certificate', workflowState: 'PossessionTaken', moduleCode: 'LAND_SCHEDULE', description: 'Possession handover certificate' },
      ]
      return templates
    },
    enabled: !!moduleCode,
    staleTime: 60_000,
  })

  // 3. Resolve signature requirements for each instance (synchronously via useMemo)
  const instancesWithRequirements = useMemo((): InstanceWithRequirement[] => {
    if (allInstances.length === 0) return []

    return allInstances.map((instance) => {
      const requirement = buildSignatureRequirement(
        instance,
        currentState,
        modePrefix,
        userPermissions,
        userRoles
      )
      return { instance, requirement, templateCode: instance.templateCode }
    })
  }, [allInstances, currentState, modePrefix, userPermissions, userRoles])

  // 4. Categorize forms
  const generateable = useMemo((): RequiredFormTemplate[] => {
    if (templatesLoading) return []

    const existingTemplateCodes = new Set(allInstances.map(i => i.templateCode))

    return availableTemplates
      .filter(t => !existingTemplateCodes.has(t.templateCode))
      .filter(t => {
        if (!t.workflowState) return true
        const stateMatch = t.workflowState.toLowerCase() === currentState.toLowerCase() ||
                          t.workflowState.toLowerCase() === `${modePrefix}_preparation` ||
                          (currentState === 'Drafting' && t.workflowState.toLowerCase() === 'preparation')
        return stateMatch
      })
      .map(t => ({
        ...t,
        canGenerate: true,
        generateAction: onGenerate ? () => onGenerate(t.templateCode) : undefined,
      }))
  }, [availableTemplates, templatesLoading, allInstances, currentState, modePrefix, onGenerate])

  const signable = useMemo((): RequiredFormInstance[] => {
    return instancesWithRequirements.filter(r =>
      r.requirement.segmentedRules.myPendingSignatures.length > 0
    )
  }, [instancesWithRequirements])

  const waitingForOthers = useMemo((): RequiredFormInstance[] => {
    return instancesWithRequirements.filter(r =>
      r.requirement.segmentedRules.myPendingSignatures.length === 0 &&
      r.requirement.segmentedRules.otherPendingSignatures.length > 0
    )
  }, [instancesWithRequirements])

  const completed = useMemo((): RequiredFormInstance[] => {
    return instancesWithRequirements.filter(r => r.requirement.fullyCompleted)
  }, [instancesWithRequirements])

  const isLoading = instancesLoading || templatesLoading
  const error = null

  const refetch = () => {
    queryClient.invalidateQueries({ queryKey: ['document-instances', proposalId] })
    queryClient.invalidateQueries({ queryKey: ['document-templates', moduleCode, currentState] })
  }

  return {
    generateable,
    signable,
    waitingForOthers,
    completed,
    isLoading,
    error,
    refetch,
  }
}
