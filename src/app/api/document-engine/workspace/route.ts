import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi, type AuthorizedApiUser } from '@/core/authorization/middleware/authorize'
import {
  getDocumentInstanceStatusUseCase,
  startDocumentWorkspaceUseCase,
  documentTemplateRepository,
  documentQueryService,
} from '@/infrastructure/di/modules/document-engine.di'
import { claimRepository } from '@/infrastructure/di/modules/land.di'
import { getDocumentInstanceStatusQuerySchema } from '@/shared/schemas/document-instance.schema'
import { runWithRequestContext } from '@/core/context/RequestContext'
import {
  resolveModeFromWorkflowCode,
  resolveModeFromAcqModeId,
  extractModePrefix,
} from '@/core/config/workflow-mapping.config'
import { isCitizenPermittedTemplate } from '@/core/config/document-engine.config'
import { buildCitizenClaimActor, isCitizenClaimOwner } from '@/shared/utils/claim.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

const ok = (data: any) => NextResponse.json(data, { status: 200 })
const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 })
const forbidden = (error: string) => NextResponse.json({ error }, { status: 403 })
const serverError = (error: string) => NextResponse.json({ error }, { status: 500 })

async function verifyCitizenClaimOwnership(
  user: AuthorizedApiUser,
  applicationId: string
): Promise<boolean> {
  const claim =
    (await claimRepository.findById(applicationId)) ||
    (typeof claimRepository.findClaimByIdOrCode === 'function'
      ? await claimRepository.findClaimByIdOrCode(applicationId)
      : null)
  if (!claim) return false
  const actor = buildCitizenClaimActor(user, (pan) => IdentityCryptoService.hashPAN(pan))
  return isCitizenClaimOwner(claim, actor)
}

async function handleWorkspace(
  templateCode: string,
  applicationId: string,
  extraData: any,
  user: AuthorizedApiUser,
  contextId?: string,
  entityType?: string,
  moduleCode?: string
) {
  if (!templateCode || !applicationId) {
    return badRequest('templateCode and applicationId are required')
  }

  const tenantId = user?.tenant_id || user?.scope?.tenant_id || 'DEFAULT_TENANT'
  const userId = user?.id ? String(user.id) : 'system'
  const tenantContext = {
    tenant_id: tenantId,
    user_id: userId,
    access_mode: 'user' as const,
  }

  return runWithRequestContext(
    {
      userId,
      tenantId,
      accessMode: 'user',
    },
    async () => {
      // 1. Execute Clean Architecture Use Case
      const result = await startDocumentWorkspaceUseCase.execute({
        templateCode,
        applicationId,
        extraData: extraData || {},
        userId,
        contextId,
        entityType,
        moduleCode,
        tenantId,
        tenantContext,
      })

      if (result.isFailure) {
        const err = String(result.error || '')
        if (err.includes('ENTITY_FROZEN')) {
          return forbidden(err)
        }
        return serverError(err)
      }

      const instance = result.value

      // 2. Fetch template with fields via repository
      const template = await documentTemplateRepository.findByCode(templateCode)

      // 3. Process template fields
      const fields = template?.fields || []

      let parsedFields = fields.map((f: any) => ({
        id: f.id,
        field_key: f.field_key,
        field_type: f.field_type,
        label: f.label,
        options: f.options ? f.options : undefined,
        show_if: f.show_if ? f.show_if : undefined,
        is_required: f.is_required,
        display_order: f.display_order,
      }))

      // Fetch dynamic options (collieries / areas) via Clean Query Service
      const [mines, areas] = await Promise.all([
        documentQueryService.getAllMines(),
        documentQueryService.getAllAreas(),
      ])

      const mineOptions = mines.map((m: any) => m.mine_en || m.mine_cd).filter(Boolean)
      const areaOptions = areas.map((a: any) => a.area_en || a.area_cd).filter(Boolean)

      // Fallback default form fields if not yet seeded in document_template_field
      if (parsedFields.length === 0 && templateCode === 'FORM_VII') {
        parsedFields = [
          { id: 'f7_1', field_key: 'AdjacentCollieryName', field_type: 'select', label: 'Adjacent Colliery Name (Sharing Common Boundary)', options: mineOptions, show_if: null, is_required: true, display_order: 1 },
          { id: 'f7_2', field_key: 'AdjacentAreaName', field_type: 'select', label: 'Adjacent Area Name', options: areaOptions, show_if: null, is_required: false, display_order: 2 },
        ]
      } else if (parsedFields.length === 0 && templateCode === 'FORM_XXII') {
        parsedFields = [
          { id: 'f22_1', field_key: 'SchemeApprovalRef', field_type: 'text', label: 'Reference of Project / Scheme Approval', options: null, show_if: null, is_required: false, display_order: 1 },
          { id: 'f22_2', field_key: 'CompensationRate', field_type: 'text', label: 'Rate of Proposed Land Compensation', options: null, show_if: null, is_required: false, display_order: 2 },
          { id: 'f22_3', field_key: 'RelaxationRequired', field_type: 'text', label: 'Details of R&R Relaxation Required (if any)', options: null, show_if: null, is_required: false, display_order: 3 },
          { id: 'f22_4', field_key: 'MeetingsHeld', field_type: 'text', label: 'Meetings with Landowners / Villagers Held?', options: null, show_if: null, is_required: false, display_order: 4 },
          { id: 'f22_5', field_key: 'LandownersReady', field_type: 'text', label: 'Landowners Ready to Accept Proposed Rate?', options: null, show_if: null, is_required: false, display_order: 5 },
        ]
      } else if (parsedFields.length === 0 && templateCode === 'FORM_II') {
        parsedFields = [
          { id: 'f2_3', field_key: 'PurposeOfPossession', field_type: 'text', label: '3. *Purpose for which possession of land is taken by the Company:', options: null, show_if: null, is_required: false, display_order: 0 },
          { id: 'f2_4', field_key: 'OwnershipBeforeUse', field_type: 'select', label: '4. *Whether the Date of ownership gained by the concerned landowner is prior to the date of use of the same by the Company?', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 1 },
          { id: 'f2_5', field_key: 'WithinApprovedWorkingArea', field_type: 'select', label: '5. *Whether the said lands lie in/ over the authorized working area/ approved Project Area?', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 2 },
          { id: 'f2_6', field_key: 'CompetentApprovalStatus', field_type: 'select', label: '6. *Whether the said lands are included in schedule of land approved by Competent Authority of the Company?', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 3 },
          { id: 'f2_6_doc', field_key: 'CompetentApprovalDocId', field_type: 'file', label: '6(a). *Attach Approval Copy (Browse File):', options: null, show_if: { CompetentApprovalStatus: { '$eq': 'Yes' } }, is_required: true, display_order: 4 },
          { id: 'f2_6_ref', field_key: 'CompetentApprovalRefNo', field_type: 'text', label: '6(b). *If Yes, enter Approval Reference Number:', options: null, show_if: { CompetentApprovalStatus: { '$eq': 'Yes' } }, is_required: true, display_order: 5 },
          { id: 'f2_7', field_key: 'PreviouslyAcquiredStatus', field_type: 'select', label: '7. *Whether the said land has never been acquired/purchased by ECL before or it belongs to ECL by any means:', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 6 },
          { id: 'f2_8', field_key: 'ErstwhileManagementStatus', field_type: 'select', label: '8. *Whether the said lands was/were acquired/purchased by erstwhile management before Nationalization of mine:', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 7 },
          { id: 'f2_9', field_key: 'PreNationalizationDamageStatus', field_type: 'select', label: '9. *Whether the said lands have been affected/damaged before nationalization:', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 8 },
          { id: 'f2_10', field_key: 'GovernmentLandStatus', field_type: 'select', label: '10. *Whether the said lands are vested in the State Govt/ Forest Department or any other Govt. entity:', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 9 },
          { id: 'f2_11', field_key: 'PreviousCompensationStatus', field_type: 'select', label: '11. *Whether any compensation or benefit has been provided earlier against the scheduled land:', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 10 },
          { id: 'f2_12', field_key: 'MasterPlanStatus', field_type: 'select', label: '12. *Whether these plots are included in \u2018Raniganj Master Plan\u2019 or any such prevalent plan approved by the Central/ State Government:', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 11 },
          { id: 'f2_13', field_key: 'RevenuePlanAttachment', field_type: 'select', label: '13. *A revenue plan showing scheduled plots, year wise program of use mentioning purpose is attached:', options: ['Yes', 'No'], show_if: null, is_required: true, display_order: 12 },
          { id: 'f2_13_doc', field_key: 'RevenuePlanDocId', field_type: 'file', label: '13(a). *Attach Revenue Plan Map / Drawing (Browse File):', options: null, show_if: { RevenuePlanAttachment: { '$eq': 'Yes' } }, is_required: true, display_order: 13 },
        ]
      } else if (parsedFields.length === 0 && templateCode === 'FORM_III') {
        parsedFields = [
          { id: 'f3_1', field_key: 'ProposalRefNo', field_type: 'text', label: 'Reference of Proposal / Allotment:', options: null, show_if: null, is_required: true, display_order: 1 },
          { id: 'f3_2', field_key: 'BoardSanctionNo', field_type: 'text', label: 'ECL Board Sanction Number:', options: null, show_if: null, is_required: true, display_order: 2 },
          { id: 'f3_3', field_key: 'EmploymentCategory', field_type: 'select', label: 'Employment Allotment Category:', options: ['Group C / Group D Employment', 'Group C Only', 'Group D Only', 'Cash Compensation Only (XOR)'], show_if: null, is_required: true, display_order: 3 },
          { id: 'f3_4', field_key: 'NomineeName', field_type: 'text', label: 'Nominee Name (Land Loser / Family Member):', options: null, show_if: null, is_required: false, display_order: 4 },
          { id: 'f3_5', field_key: 'NomineeRelation', field_type: 'select', label: 'Nominee Relationship with Land Loser:', options: ['Self (Land Loser)', 'Son', 'Daughter', 'Wife', 'Brother', 'Other Dependent'], show_if: null, is_required: false, display_order: 5 },
          { id: 'f3_6', field_key: 'TotalCompensationAmount', field_type: 'text', label: 'Sanctioned Compensation Amount (Rs.):', options: null, show_if: null, is_required: false, display_order: 6 },
          { id: 'f3_7', field_key: 'Remarks', field_type: 'text', label: 'Board / Area Sanction Recommendations & Remarks:', options: null, show_if: null, is_required: false, display_order: 7 },
        ]
      } else {
        // Inject dynamic options for AdjacentCollieryName & AdjacentAreaName if present
        parsedFields = parsedFields.map((f: any) => {
          if (f.field_key === 'AdjacentCollieryName') {
            return { ...f, field_type: 'select', options: mineOptions.length > 0 ? mineOptions : f.options }
          }
          if (f.field_key === 'AdjacentAreaName') {
            return { ...f, field_type: 'select', options: areaOptions.length > 0 ? areaOptions : f.options }
          }
          return f
        })
      }

      // 4. Fetch & Deduplicate signature rules for template via repository
      const rawSigRules = (await documentTemplateRepository.findSignatureRules(templateCode)).filter((r: any) => r.is_required)

      // 4b. Resolve current workflow state BEFORE signature selection
      let currentState = 'DRAFTING'
      let modeCode: string | null = null
      try {
        const { workflowTargetResolverRegistry } = await import('@/core/workflow/resolvers/WorkflowTargetResolverRegistry')
        const { MODULE_CODES, CHECKABLE_ENTITY_TYPES } = await import('@/core/config/module-codes.config')
        const targetStatus = await workflowTargetResolverRegistry.resolveStatus(
          MODULE_CODES.LAND_SCHEDULE,
          CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          applicationId
        )
        if (targetStatus?.currentStateCode) {
          currentState = targetStatus.currentStateCode
        }
        if (targetStatus?.workflowCode) {
          modeCode = resolveModeFromWorkflowCode(targetStatus.workflowCode)
        }
      } catch (err) {
        console.warn('[WorkspaceRoute] Could not resolve current workflow state:', err)
      }

      // Fallback mode resolution via proposal metadata if not determined from workflowCode
      if (!modeCode) {
        try {
          const proposal = await documentQueryService.getProposal(applicationId, false)
          if (proposal) {
            if (proposal.workflow_code) {
              modeCode = resolveModeFromWorkflowCode(proposal.workflow_code)
            }
            if (!modeCode && proposal.acq_mode_id) {
              modeCode = resolveModeFromAcqModeId(proposal.acq_mode_id)
            }
          }
        } catch (err) {
          console.warn('[WorkspaceRoute] Could not resolve proposal acquisition mode:', err)
        }
      }

      // 4c. Mode-aware dedup
      const stateMode = (state: string | null | undefined): string | null => {
        if (!state) return null
        const norm = state.trim().toLowerCase()
        if (norm === 'drafting') return modeCode
        return extractModePrefix(state)?.replace(/[-_]/g, '') || null
      }
      const currentMode = stateMode(currentState) || modeCode
      const stateRank = (state: string | null | undefined): number => {
        if (!state) return 2
        const normalized = state.trim().toLowerCase()
        if (normalized === currentState.trim().toLowerCase()) return 0
        if (currentState.trim().toLowerCase() === 'drafting' && currentMode && normalized === `${currentMode}_preparation`) {
          return 0
        }
        const mode = stateMode(state)
        if (currentMode && mode === currentMode) return 1
        return 3
      }

      const candidatesByPerm = new Map<string, typeof rawSigRules>()
      for (const rule of rawSigRules) {
        const permKey = rule.sig_permission ? String(rule.sig_permission).trim().toLowerCase() : ''
        if (!permKey) continue
        const list = candidatesByPerm.get(permKey) || []
        list.push(rule)
        candidatesByPerm.set(permKey, list)
      }

      const sigRules: typeof rawSigRules = []
      for (const candidates of candidatesByPerm.values()) {
        let best = candidates[0]
        let bestRank = stateRank(best.workflow_state)
        for (const candidate of candidates.slice(1)) {
          const rank = stateRank(candidate.workflow_state)
          if (rank < bestRank || (rank === bestRank && (candidate.display_order ?? 0) < (best.display_order ?? 0))) {
            best = candidate
            bestRank = rank
          }
        }
        if (currentMode && bestRank === 3 && stateMode(best.workflow_state) && stateMode(best.workflow_state) !== currentMode) {
          continue
        }
        sigRules.push(best)
      }
      sigRules.sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))

      const pendingSignatures = sigRules.map((s: any) => ({
        id: s.id,
        sig_permission: s.sig_permission || s.role,
        role: s.sig_permission || s.role,
        workflow_state: s.workflow_state,
        is_required: s.is_required,
        placeholders: s.placeholders,
      }))

      const activeGeneratedFileId: string | null = instance.generated_docx_path || null
      const isFrozen = Boolean((instance as any).isFrozen)
      const freezeReason = (instance as any).freezeReason ?? null

      return ok({
        success: true,
        currentState,
        isFrozen,
        freezeReason,
        instance: {
          id: (instance as any).document_instance_id || instance.id,
          template_code: instance.template_code,
          application_id: instance.application_id,
          generated_docx_path: activeGeneratedFileId,
          pdf_file_id: (instance as any).pdf_file_id || null,
          isFrozen,
          freezeReason,
          form_data: {
            ...(instance.resolver_fields_json && typeof instance.resolver_fields_json === 'object' ? {
              AdjacentCollieryName: (instance.resolver_fields_json as any).AdjacentCollieryName !== '[Adjacent Colliery Name]'
                ? (instance.resolver_fields_json as any).AdjacentCollieryName
                : undefined,
              AdjacentAreaName: (instance.resolver_fields_json as any).AdjacentAreaName !== '[Adjacent Area Name]'
                ? (instance.resolver_fields_json as any).AdjacentAreaName
                : undefined,
            } : {}),
            ...(instance.form_data ?? {}),
          },
          signature_data: instance.signature_data_json ?? [],
          review_data_json: (instance as any).review_data_json ?? [],
          review_data: (instance as any).review_data_json ?? [],
          final_fields: instance.final_fields_json ?? {},
          status: instance.status,
          form_submitted_at: (instance as any).form_submitted_at ?? null,
        },
        template: {
          template_code: template?.template_code || templateCode,
          template_name: template?.template_name || templateCode,
          description: template?.description,
          fields: parsedFields,
          signatureRules: pendingSignatures,
        },
        fields: parsedFields,
        signatures: pendingSignatures,
        userRoles: user?.roles || [],
        userPermissions: user?.permissions || [],
        userName: user?.name || 'Authorized Signee',
      })
    }
  )
}

export async function GET(req: NextRequest) {
  const auth = await authorizeApi(
    ['claim.view', 'document.view', 'document.generate', 'project.view'],
    { allowCitizen: true }
  )
  if (!auth.success) {
    return auth.response
  }

  const { searchParams } = new URL(req.url)
  const parseResult = getDocumentInstanceStatusQuerySchema.safeParse(Object.fromEntries(searchParams.entries()))
  if (!parseResult.success) {
    return badRequest('validation.invalid_input')
  }

  try {
    if (auth.user.is_citizen === true) {
      const isOwner = await verifyCitizenClaimOwnership(auth.user, parseResult.data.application_id)
      if (!isOwner) {
        return forbidden('Access denied: you do not own this claim workspace')
      }
    }

    const tenantId = auth.user?.tenant_id || auth.user?.scope?.tenant_id || 'DEFAULT_TENANT'
    const userId = auth.user?.id ? String(auth.user.id) : 'system'
    const result = await runWithRequestContext(
      { userId, tenantId, accessMode: 'user' },
      () => getDocumentInstanceStatusUseCase.execute(parseResult.data)
    )
    if (result.isFailure) {
      if (result.error === 'error.document_instance_not_found') {
        return NextResponse.json({ error: result.error }, { status: 404 })
      }
      return serverError('error.failed_to_fetch_document_status')
    }

    if (auth.user.is_citizen === true && !isCitizenPermittedTemplate(result.value.template_code)) {
      return forbidden('Citizens may only access Form-I document workspaces')
    }

    return ok({
      success: true,
      instance: {
        id: result.value.document_instance_id,
        document_instance_id: result.value.document_instance_id,
        template_code: result.value.template_code,
        status: result.value.status,
        generated_docx_path: result.value.generated_docx_path,
        pdf_file_id: result.value.pdf_file_id,
        pdf_status: result.value.pdf_status,
        signature_data: result.value.signature_data_json ?? [],
        form_submitted_at: result.value.form_submitted_at,
      },
    })
  } catch (err: any) {
    console.error('[DocumentWorkspaceAPI GET] Status lookup failed:', err)
    return serverError('error.failed_to_fetch_document_status')
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorizeApi(
    ['claim.view', 'document.view', 'document.generate', 'project.view'],
    { allowCitizen: true }
  )
  if (!auth.success) {
    return auth.response
  }

  try {
    const body = await req.json().catch(() => ({}))
    const { searchParams } = new URL(req.url)

    const templateCode = String(body.templateCode || body.template_code || searchParams.get('templateCode') || '').trim()
    const applicationId = String(body.applicationId || body.application_id || searchParams.get('applicationId') || searchParams.get('scheduleId') || '').trim()
    const contextId = body.contextId || body.context_id || searchParams.get('contextId') || searchParams.get('context_id') || undefined
    const entityType = body.entityType || body.entity_type || searchParams.get('entityType') || searchParams.get('entity_type') || undefined
    const moduleCode = body.moduleCode || body.module_code || searchParams.get('moduleCode') || searchParams.get('module_code') || undefined
    const extraData = body.extraData || body.extra_data || {}

    if (!templateCode || !applicationId) {
      return badRequest('templateCode and applicationId are required')
    }

    if (auth.user.is_citizen === true) {
      if (!isCitizenPermittedTemplate(templateCode)) {
        return forbidden('Citizens may only access Form-I document workspaces')
      }
      const isOwner = await verifyCitizenClaimOwnership(auth.user, applicationId)
      if (!isOwner) {
        return forbidden('Access denied: you do not own this claim')
      }
    }

    return await handleWorkspace(templateCode, applicationId, extraData, auth.user, contextId, entityType, moduleCode)
  } catch (err: any) {
    console.error('[DocumentWorkspaceAPI POST] Error:', err)
    return serverError(err.message || 'Failed to process document workspace')
  }
}
