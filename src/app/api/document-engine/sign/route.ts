import { EventBus } from '@/core/notifications/EventBus';
import { NextResponse, NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest } from '@/app/api/_lib'
import { Container, resolverRegistry } from '@/infrastructure/di/Container'
import { workflowTargetResolverRegistry } from '@/core/workflow/resolvers/WorkflowTargetResolverRegistry'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { hasAnyPermission } from '@/core/authorization/utils/auth-user-guards'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi([
    'document.sign',
    'proposal.sign',
    'proposal.view',
    'acquisition.view',
    'project.view',
  ])
  if (!auth.success) {
      return auth.response
    }

  try {
    const body = await req.json()
    const {
      instanceId,
      role: providedRole,
      sig_permission,
      signatureText,
      moduleCode,
      entityType,
    } = body
    const targetPerm = sig_permission || providedRole
    
    if (!instanceId || !targetPerm || !signatureText) {
      return badRequest('instanceId, sig_permission (or role), and signatureText are required')
    }

    const instance = await Container.documentInstanceRepository.findById(instanceId)
    if (!instance) return badRequest('Document instance not found')

    // 1. Server-side Permission Validation (Strict Security Guard)
    const isAuthorized =
      // Exact semantics: the specific signature permission, the generic sign
      // permission, or wildcard privilege — never a role-name heuristic.
      hasAnyPermission(auth.user, [targetPerm, 'document.sign'])

    if (!isAuthorized) {
      return NextResponse.json({ error: `Forbidden: Missing signature permission ${targetPerm}` }, { status: 403 })
    }

    // 2. Resolve current workflow state for the entity (generic — uses moduleCode + entityType from caller)
    const currentState = await resolveCurrentWorkflowState(
      moduleCode || MODULE_CODES.LAND_SCHEDULE,
      entityType || CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      instance.application_id
    )

    // 3. Resolve signature rules from the AUTHORITATIVE document_template_signature table
    //    (not from the stale resolver_signatures_json stored on the instance)
    const sigReq = await Container.documentSignatureRequirementResolver.resolve(
      instance.template_code,
      instance.signature_data_json,
      currentState
    )

    if (!sigReq.hasSignatureRules) {
      return badRequest('No signature rules configured for this document template')
    }

    const sortedRules = [...sigReq.allRules].sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
    const existingSigs = Array.isArray(instance.signature_data_json) ? (instance.signature_data_json as any[]) : []

    // 4. Validate that the requested signature is actually required for the current workflow state
    const isRequiredForCurrentState = sigReq.currentStageRequiredRules.some(
      rule => rule.sig_permission === targetPerm
    )
    if (!isRequiredForCurrentState && !sigReq.fullyCompleted) {
      return badRequest(`Signature '${targetPerm}' is not required for the current workflow state`)
    }

    // 5. Sequential Step Validation — enforce display_order ordering
    const targetRuleIndex = sortedRules.findIndex(r => r.sig_permission === targetPerm)
    if (targetRuleIndex > 0) {
      for (let k = 0; k < targetRuleIndex; k++) {
        const prev = sortedRules[k]
        if (prev.is_required && !existingSigs.some(s => s.sig_permission === prev.sig_permission)) {
          return badRequest(`Sequential error: Step ${k + 1} (${prev.sig_permission}) must be signed before step ${targetRuleIndex + 1}`)
        }
      }
    }

    const userName = auth.user.name || auth.user.email || 'Authorized Signee'
    const designation = auth.user.designation || (auth.user.roles?.[0] ? auth.user.roles[0].replace(/_/g, ' ') : 'Officer')
    const signedAtIso = new Date().toISOString()
    const formattedSignatureText = `Digitally Signed By\n${userName}\n${designation}, ECL\n${signedAtIso}`

    let signedPayloadHash: string | undefined = undefined;
    try {
      const resolver = resolverRegistry.getResolver(instance.template_code);
      const resolvedData = await resolver.resolve(instance.application_id!, {
        form_data: (instance.form_data as any) || {},
        context_id: instance.context_id || undefined,
      });
      const { DocumentFingerprintService } = await import('@/modules/document-engine/domain/services/DocumentFingerprintService');
      signedPayloadHash = DocumentFingerprintService.computeResolverPayloadHash(resolvedData);
    } catch (hashErr) {
      console.warn('[sign/route] Could not compute signedPayloadHash on sign:', hashErr);
    }

    const updatedSigs = [
      ...existingSigs.filter((s: any) => s.sig_permission !== targetPerm),
      {
        role: targetPerm,
        sig_permission: targetPerm,
        signatureText: formattedSignatureText,
        signedAt: signedAtIso,
        userId: auth.user.id,
        userName,
        userDesignation: designation,
        signedPayloadHash,
      }
    ]

    await Container.documentInstanceRepository.update(instanceId, {
      signature_data_json: updatedSigs,
      status: 'QUEUED',
    } as any)

    // Queue background generation job via JobDispatcherService
    try {
      await Container.jobDispatcher.dispatch('generateDocument', { instanceId })

      // AUTO-COMPLETE WORKFLOW TASK (Task-Driven Engine)
      // NOTE: entityType is optional — we look up the process_instance via entity_id only.
      // This works even when the client (DocumentWorkspaceModal) doesn't pass entityType.
      if (instance.application_id) {
        const { TaskWorkflowEngine } = await import('@/core/workflow/TaskWorkflowEngine');
        const { db } = await import('@/lib/db');
        const taskWorkflowEngine = new TaskWorkflowEngine();

        // Look up the active process_instance using only entity_id — no entity_type filter needed
        const processInstance = await db.process_instance.findFirst({
          where: { entity_id: instance.application_id, status: 'ACTIVE' }
        });

        if (processInstance) {
          // Find pending DOCUMENT_SIGNATURE task — push template_code filter to DB via JSON path
          const matchingTask = await db.workflow_task.findFirst({
            where: {
              process_instance_id: processInstance.id,
              status: 'PENDING',
              task_type: { in: ['SIGNATURE', 'DOCUMENT_SIGNATURE'] },
              metadata_json: { path: ['template_code'], equals: instance.template_code },
              // Task must be assignable to this user (by user ID or by role)
              OR: [
                { assigned_user_id: Number(auth.user.id) },
                { assigned_user_id: null, assigned_role: { not: null } }
              ]
            },
            orderBy: { entry_ts: 'asc' }
          });

          if (matchingTask) {
            await taskWorkflowEngine.completeTask({
              taskId: matchingTask.workflow_task_id,
              completedBy: Number(auth.user.id),
              justification: `${instance.template_code || 'Document'} digitally signed by ${userName}`
            });
          }
        }
      }

    } catch (dispatchErr: any) {
      console.error(`[POST /api/document-engine/sign] Dispatch failed for ${instanceId}:`, dispatchErr)
      await Container.documentInstanceRepository.update(instanceId, { status: 'DRAFT' } as any)
      throw dispatchErr
    }

    await EventBus.publish({ event_name: 'WORKFLOW_UPDATED', module: moduleCode || 'LAND_SCHEDULE', entity_id: instance.application_id, user_id: String(auth.user.id), data: { action: 'document_signed', template: instance.template_code, sig_permission: targetPerm } }).catch(() => {});
    return ok({ success: true, status: 'QUEUED', signatures: updatedSigs })
  } catch (error: any) {
    console.error('[DocumentSign] Error:', error?.message, error?.stack)
    return serverError('An internal error occurred during document signing')
  }
}

/**
 * Resolve the current workflow state for an entity.
 * Uses the generic workflowTargetResolverRegistry — no module-specific logic.
 * Falls back to 'Drafting' if resolution fails.
 */
async function resolveCurrentWorkflowState(
  moduleCode: string,
  entityType: string,
  applicationId: string
): Promise<string> {
  try {
    const status = await workflowTargetResolverRegistry.resolveStatus(
      moduleCode,
      entityType,
      applicationId
    )
    if (!status?.currentStateCode) {
      throw new Error(`No workflow state found for ${entityType}:${applicationId}`)
    }
    return status.currentStateCode
  } catch (err: any) {
    // SECURITY: Do not fall back to 'Drafting' — it allows signing in wrong states
    throw new Error(`Cannot resolve workflow state: ${err.message}`)
  }
}
