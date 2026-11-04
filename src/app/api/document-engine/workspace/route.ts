import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import {
  startDocumentWorkspaceUseCase,
  documentInstanceRepository,
  documentTemplateRepository,
  documentQueryService,
} from '@/infrastructure/di/modules/document-engine.di';

const ok = (data: any) => NextResponse.json(data, { status: 200 });
const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });
const serverError = (error: string) => NextResponse.json({ error }, { status: 500 });

function formatInstance(instance: any) {
  if (!instance) return null;
  return {
    id: (instance as any).document_instance_id || instance.id,
    template_code: instance.template_code,
    application_id: instance.application_id,
    generated_docx_path: instance.generated_docx_path || null,
    generated_pdf_path: (instance as any).generated_pdf_path || null,
    pdf_file_id: (instance as any).pdf_file_id || null,
    pdf_status: (instance as any).pdf_status || null,
    pdf_error_details: (instance as any).pdf_error_details || null,
    form_data: instance.form_data ?? {},
    signature_data_json: instance.signature_data_json ?? [],
    signature_data: instance.signature_data_json ?? [],
    review_data_json: (instance as any).review_data_json ?? [],
    review_data: (instance as any).review_data_json ?? [],
    final_fields: (instance as any).final_fields_json ?? {},
    status: instance.status,
  };
}

async function buildWorkspacePayload(
  templateCode: string,
  applicationId: string,
  instance: any,
  user: any
) {
  // 1. Fetch template with fields via repository
  const template = templateCode ? await documentTemplateRepository.findByCode(templateCode) : null;

  // 2. Process template fields
  const fields = template?.fields || [];

  let parsedFields = fields.map((f: any) => ({
    id: f.id,
    field_key: f.field_key,
    field_type: f.field_type,
    label: f.label,
    options: f.options ? f.options : undefined,
    show_if: f.show_if ? f.show_if : undefined,
    is_required: f.is_required,
    display_order: f.display_order,
  }));

  // Fetch dynamic options (collieries / areas) via Clean Query Service
  const [mines, areas] = await Promise.all([
    documentQueryService.getAllMines(),
    documentQueryService.getAllAreas(),
  ]);

  const mineOptions = mines.map((m: any) => m.mine_en || m.mine_cd).filter(Boolean);
  const areaOptions = areas.map((a: any) => a.area_en || a.area_cd).filter(Boolean);

  // Fallback default form fields if not yet seeded in document_template_field
  if (parsedFields.length === 0 && templateCode === 'FORM_VII') {
    parsedFields = [
      { id: 'f7_1', field_key: 'AdjacentCollieryName', field_type: 'select', label: 'Adjacent Colliery Name (Sharing Common Boundary)', options: mineOptions, show_if: null, is_required: true, display_order: 1 },
      { id: 'f7_2', field_key: 'AdjacentAreaName', field_type: 'select', label: 'Adjacent Area Name', options: areaOptions, show_if: null, is_required: false, display_order: 2 },
    ];
  } else if (parsedFields.length === 0 && templateCode === 'FORM_XXII') {
    parsedFields = [
      { id: 'f22_1', field_key: 'SchemeApprovalRef', field_type: 'text', label: 'Reference of Project / Scheme Approval', options: null, show_if: null, is_required: false, display_order: 1 },
      { id: 'f22_2', field_key: 'CompensationRate', field_type: 'text', label: 'Rate of Proposed Land Compensation', options: null, show_if: null, is_required: false, display_order: 2 },
      { id: 'f22_3', field_key: 'RelaxationRequired', field_type: 'text', label: 'Details of R&R Relaxation Required (if any)', options: null, show_if: null, is_required: false, display_order: 3 },
      { id: 'f22_4', field_key: 'MeetingsHeld', field_type: 'text', label: 'Meetings with Landowners / Villagers Held?', options: null, show_if: null, is_required: false, display_order: 4 },
      { id: 'f22_5', field_key: 'LandownersReady', field_type: 'text', label: 'Landowners Ready to Accept Proposed Rate?', options: null, show_if: null, is_required: false, display_order: 5 },
    ];
  } else if (parsedFields.length === 0 && templateCode === 'FORM_II') {
    parsedFields = [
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
    ];
  } else if (parsedFields.length === 0 && templateCode === 'FORM_III') {
    parsedFields = [];
  } else {
    // Remove Question 3 (PurposeOfPossession) for Form II from user input form since it is auto-derived dynamically from plot schedule
    if (templateCode === 'FORM_II') {
      parsedFields = parsedFields.filter((f: any) => f.field_key !== 'PurposeOfPossession' && f.field_key !== 'Q3_PurposeOfPossession');
    }
    // Inject dynamic options for AdjacentCollieryName & AdjacentAreaName if present
    parsedFields = parsedFields.map((f: any) => {
      if (f.field_key === 'AdjacentCollieryName') {
        return { ...f, field_type: 'select', options: mineOptions.length > 0 ? mineOptions : f.options };
      }
      if (f.field_key === 'AdjacentAreaName') {
        return { ...f, field_type: 'select', options: areaOptions.length > 0 ? areaOptions : f.options };
      }
      return f;
    });
  }

  // 3. Fetch & Deduplicate signature rules for template via repository
  const rawSigRules = (!templateCode || templateCode === 'FORM_III')
    ? [] 
    : (await documentTemplateRepository.findSignatureRules(templateCode)).filter((r: any) => r.is_required);

  // 3b. Resolve current workflow state BEFORE signature selection — signature rules
  // are keyed by process phase codes (e.g. DP_PREPARATION), so the mode-aware dedup
  // below must rank candidates against the entity's current phase.
  let currentState = 'Drafting';
  if (applicationId) {
    try {
      const { workflowTargetResolverRegistry } = await import('@/core/workflow/resolvers/WorkflowTargetResolverRegistry');
      const { MODULE_CODES, CHECKABLE_ENTITY_TYPES } = await import('@/core/config/module-codes.config');
      const targetStatus = await workflowTargetResolverRegistry.resolveStatus(
        MODULE_CODES.LAND_SCHEDULE,
        CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        applicationId
      );
      if (targetStatus?.currentStateCode) {
        currentState = targetStatus.currentStateCode;
      }
    } catch (err) {
      console.warn('[WorkspaceRoute] Could not resolve current workflow state:', err);
    }
  }

  // 3c. Mode-aware dedup
  const stateMode = (state: string | null | undefined): string | null => {
    if (!state) return null;
    return state.trim().toLowerCase().split('_')[0] || null;
  };
  const currentMode = stateMode(currentState);
  const stateRank = (state: string | null | undefined): number => {
    if (!state) return 2;
    const normalized = state.trim().toLowerCase();
    if (normalized === currentState.trim().toLowerCase()) return 0;
    const mode = stateMode(state);
    if (currentMode && mode === currentMode) return 1;
    return 3;
  };

  const candidatesByPerm = new Map<string, typeof rawSigRules>();
  for (const rule of rawSigRules) {
    const permKey = rule.sig_permission ? String(rule.sig_permission).trim().toLowerCase() : '';
    if (!permKey) continue;
    const list = candidatesByPerm.get(permKey) || [];
    list.push(rule);
    candidatesByPerm.set(permKey, list);
  }

  const sigRules: typeof rawSigRules = [];
  for (const candidates of candidatesByPerm.values()) {
    let best = candidates[0];
    let bestRank = stateRank(best.workflow_state);
    for (const candidate of candidates.slice(1)) {
      const rank = stateRank(candidate.workflow_state);
      if (rank < bestRank || (rank === bestRank && (candidate.display_order ?? 0) < (best.display_order ?? 0))) {
        best = candidate;
        bestRank = rank;
      }
    }
    sigRules.push(best);
  }
  sigRules.sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));

  const pendingSignatures = sigRules.map((s: any) => ({
    id: s.id,
    sig_permission: s.sig_permission || s.role,
    role: s.sig_permission || s.role,
    workflow_state: s.workflow_state,
    is_required: s.is_required,
    placeholders: s.placeholders,
  }));

  return ok({
    success: true,
    currentState,
    instance: formatInstance(instance),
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
  });
}

export async function GET(req: NextRequest) {
  const auth = await authorizeApi(['project.view', 'claim.view', 'claim.create', 'dashboard.view', '*']);
  if (!auth.success) {
    return auth.response;
  }

  const { searchParams } = new URL(req.url);
  const rawTemplateCode = searchParams.get('templateCode') || searchParams.get('template_code') || '';
  const templateCode = rawTemplateCode === 'FORM_I_LAND_APPLICATION' ? 'FORM_I' : rawTemplateCode;
  const applicationId = searchParams.get('applicationId') || searchParams.get('application_id') || searchParams.get('scheduleId') || searchParams.get('entityId') || searchParams.get('entity_id') || '';
  const contextId = searchParams.get('contextId') || searchParams.get('context_id') || undefined;
  const instanceId = searchParams.get('instanceId') || searchParams.get('instance_id') || undefined;

  if (!templateCode && !instanceId) {
    return badRequest('templateCode or instanceId is required');
  }

  try {
    let instance = instanceId
      ? await documentInstanceRepository.findById(instanceId)
      : null;

    if (!instance && templateCode && applicationId) {
      instance = await documentInstanceRepository.findLatestByTemplateAndApplication(templateCode, applicationId, contextId);
    }

    const effectiveTemplateCode = templateCode || instance?.template_code || '';
    const effectiveAppId = applicationId || instance?.application_id || '';

    return await buildWorkspacePayload(effectiveTemplateCode, effectiveAppId, instance, auth.user);
  } catch (err: any) {
    console.error('[DocumentWorkspaceAPI GET] Error:', err);
    return serverError(err.message || 'Failed to fetch document workspace');
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorizeApi(['project.view', 'claim.view', 'claim.create', 'dashboard.view', '*']);
  if (!auth.success) {
    return auth.response;
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { searchParams } = new URL(req.url);

    const rawTemplateCode = body.templateCode || body.template_code || searchParams.get('templateCode') || searchParams.get('template_code') || '';
    const templateCode = rawTemplateCode === 'FORM_I_LAND_APPLICATION' ? 'FORM_I' : rawTemplateCode;
    const applicationId = body.applicationId || body.application_id || searchParams.get('applicationId') || searchParams.get('application_id') || searchParams.get('scheduleId') || searchParams.get('entityId') || searchParams.get('entity_id') || '';
    const contextId = body.contextId || body.context_id || searchParams.get('contextId') || searchParams.get('context_id') || undefined;
    const extraData = body.extraData || body.extra_data || {};

    if (!templateCode || !applicationId) {
      return badRequest('templateCode and applicationId are required');
    }

    // 1. Execute Clean Architecture Use Case for starting/initiating workspace
    const result = await startDocumentWorkspaceUseCase.execute({
      templateCode,
      applicationId,
      extraData,
      userId: auth.user?.id || 'system',
      contextId,
    });

    if (result.isFailure) {
      return serverError(result.error as string);
    }

    const instance = result.value;
    return await buildWorkspacePayload(templateCode, applicationId, instance, auth.user);
  } catch (err: any) {
    console.error('[DocumentWorkspaceAPI POST] Error:', err);
    return serverError(err.message || 'Failed to process document workspace');
  }
}
