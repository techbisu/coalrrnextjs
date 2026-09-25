import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { db } from '@/lib/db';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

async function handleWorkspaceRequest(
  templateCode: string | null,
  applicationId: string | null,
  scheduleId: string | null,
  user: any,
  contextId: string | null | undefined = null
) {
  if (!templateCode) {
    return NextResponse.json({ error: 'templateCode parameter is required' }, { status: 400 });
  }

  // 1. Fetch document template
  const template = await db.document_template.findFirst({
    where: {
      template_code: {
        in: [templateCode, templateCode.toUpperCase(), templateCode.toLowerCase()],
      },
    },
  });

  if (!template) {
    return NextResponse.json({ error: `Document template '${templateCode}' not found` }, { status: 404 });
  }

  // 2. Fetch or initialize document instance
  const effectiveAppId = applicationId || scheduleId || 'default-draft-app';
  let instance = await db.document_instance.findFirst({
    where: {
      template_code: template.template_code,
      application_id: effectiveAppId,
      context_id: contextId || null
    },
  });

  if (!instance) {
    // Auto-create instance if not existing
    instance = await db.document_instance.create({
      data: {
        document_instance_id: randomUUID(),
        template_code: template.template_code,
        application_id: effectiveAppId,
        status: 'DRAFT',
        form_data: {},
        signature_data_json: [],
        review_data_json: [],
        final_fields_json: {},
        context_id: contextId || null,
        context_type: contextId ? 'proposal' : null,
        entry_ts: new Date(),
        updt_ts: new Date(),
      },
    });
  }

  // 3. Fetch template fields
  const fields = await db.document_template_field.findMany({
    where: { template_code: template.template_code, is_active: true },
    orderBy: { display_order: 'asc' },
  });

  let parsedFields = fields.map((f: any) => ({
    ...f,
    options: f.options_json ? f.options_json : undefined,
  }));

  // Fetch dynamic options (collieries / areas)
  const [mines, areas] = await Promise.all([
    db.mine.findMany({
      select: { mine_cd: true, mine_en: true },
      where: { is_active: true },
    }).catch(() => []),
    db.area.findMany({
      select: { area_cd: true, area_en: true },
      where: { is_active: true },
    }).catch(() => []),
  ]);

  const mineOptions = mines.map((m: any) => ({ label: `${m.mine_en} (${m.mine_cd})`, value: m.mine_en }));
  const areaOptions = areas.map((a: any) => ({ label: `${a.area_en} (${a.area_cd})`, value: a.area_en }));

  parsedFields = parsedFields.map((f: any) => {
    if (f.field_key === 'AdjacentCollieryName') {
      return { ...f, field_type: 'select', options: mineOptions.length > 0 ? mineOptions : f.options };
    }
    if (f.field_key === 'AdjacentAreaName') {
      return { ...f, field_type: 'select', options: areaOptions.length > 0 ? areaOptions : f.options };
    }
    return f;
  });

  // 4. Fetch & Deduplicate signature rules for template
  const rawSigRules = await db.document_template_signature.findMany({
    where: {
      template_code: {
        in: [template.template_code, templateCode, templateCode.toUpperCase(), templateCode.toLowerCase()],
      },
      is_required: true,
    },
    orderBy: { display_order: 'asc' },
  });

  // 4b. Resolve current workflow state BEFORE signature selection — signature rules
  // are keyed by process phase codes (e.g. DP_PREPARATION), so the mode-aware dedup
  // below must rank candidates against the entity's current phase.
  let currentState = 'Drafting';
  try {
    const { workflowTargetResolverRegistry } = await import('@/core/workflow/resolvers/WorkflowTargetResolverRegistry');
    const targetStatus = await workflowTargetResolverRegistry.resolveStatus(
      MODULE_CODES.LAND_SCHEDULE,
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      effectiveAppId
    );
    if (targetStatus?.currentStateCode) {
      currentState = targetStatus.currentStateCode;
    }
  } catch (err) {
    console.warn('[WorkspaceRoute] Could not resolve current workflow state:', err);
  }

  // 4c. Mode-aware dedup: document_template_signature intentionally stores one row
  // per (sig_permission, workflow_state) — acquisition modes share permission keys
  // but are keyed by different phase codes. First-wins-by-permission would hand a
  // DP proposal the RFCTLARR surveyor row. Rank candidates by phase affinity:
  //   0 = exact current phase, 1 = same acquisition mode prefix,
  //   2 = universal (null state), 3 = foreign mode. Ties -> lower display_order.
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

  const pendingSignatures = (sigRules || []).map((s: any) => ({
    id: s.id,
    sig_permission: s.sig_permission || s.role,
    role: s.sig_permission || s.role,
    workflow_state: s.workflow_state,
    is_required: s.is_required,
    placeholders: s.placeholders,
  }));

  // currentState was resolved in §4b, before signature selection.

  return NextResponse.json({
    success: true,
    currentState,
    instance: {
      id: instance.document_instance_id,
      template_code: instance.template_code,
      application_id: instance.application_id,
      generated_docx_path: instance.generated_docx_path || null,
      form_data: instance.form_data || {},
      signature_data_json: instance.signature_data_json || [],
      signature_data: instance.signature_data_json || [],
      review_data: instance.review_data_json || [],
    },
    template: {
      template_code: template.template_code,
      template_name: template.template_name,
      description: template.description,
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
  try {
    const auth = await authorizeApi('project.view');
    if ('error' in auth) {
      return auth.error;
    }

    const { searchParams } = new URL(req.url);
    const templateCode = searchParams.get('templateCode');
    const applicationId = searchParams.get('applicationId');
    const scheduleId = searchParams.get('scheduleId');
    const contextId = searchParams.get('contextId');

    return await handleWorkspaceRequest(templateCode, applicationId, scheduleId, auth.user, contextId);
  } catch (err: any) {
    console.error('[DocumentWorkspaceAPI GET] Error fetching workspace:', err);
    return NextResponse.json({ error: err.message || 'Failed to fetch document workspace' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi('project.view');
    if ('error' in auth) {
      return auth.error;
    }

    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));

    const templateCode = body.templateCode || searchParams.get('templateCode');
    const applicationId = body.applicationId || searchParams.get('applicationId');
    const scheduleId = body.scheduleId || searchParams.get('scheduleId');
    const contextId = body.contextId || searchParams.get('contextId');

    return await handleWorkspaceRequest(templateCode, applicationId, scheduleId, auth.user, contextId);
  } catch (err: any) {
    console.error('[DocumentWorkspaceAPI POST] Error fetching workspace:', err);
    return NextResponse.json({ error: err.message || 'Failed to fetch document workspace' }, { status: 500 });
  }
}
