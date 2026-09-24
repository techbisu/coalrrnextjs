import { EventBus } from '@/core/notifications/EventBus';
import { NextResponse, NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, serverError, badRequest } from '@/app/api/_lib'
import { Container } from '@/infrastructure/di/Container'
import { workflowTargetResolverRegistry } from '@/core/workflow/resolvers/WorkflowTargetResolverRegistry'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { isPrivileged } from '@/core/authorization/privilege'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi([
    'document.sign',
    'proposal.sign',
    'proposal.view',
    'acquisition.view',
    'project.view',
    'claim.view',
    'claim.create',
    'dashboard.view',
    '*',
  ])
  if ('error' in auth) {
    // auth.error is already a typed Response (401 no-session / 403 no-permission)
    return auth.error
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
    const userPerms = auth.user.permissions || []

    const isAuthorized =
      // Exact semantics: the specific signature permission, the generic sign
      // permission, or wildcard privilege — never a role-name heuristic.
      userPerms.includes(targetPerm) ||
      userPerms.includes('document.sign') ||
      isPrivileged({ permissions: userPerms })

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

    const targetRuleNorm = targetPerm.includes('.')
      ? targetPerm.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
      : targetPerm.replace(/[-_]/g, '').toLowerCase()

    // 4. Validate that the requested signature is configured on the template
    const isValidRule = sigReq.allRules.some(rule => {
      const ruleNorm = rule.sig_permission.includes('.')
        ? rule.sig_permission.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
        : rule.sig_permission.replace(/[-_]/g, '').toLowerCase()
      return rule.sig_permission === targetPerm || ruleNorm === targetRuleNorm
    })

    if (!isValidRule) {
      return badRequest(`Signature '${targetPerm}' is not configured for this document template`)
    }

    // 5. Sequential Step Validation — enforce display_order ordering
    const targetRuleIndex = sortedRules.findIndex(r => {
      const rNorm = r.sig_permission.includes('.')
        ? r.sig_permission.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
        : r.sig_permission.replace(/[-_]/g, '').toLowerCase()
      return r.sig_permission === targetPerm || rNorm === targetRuleNorm
    })

    if (targetRuleIndex > 0) {
      for (let k = 0; k < targetRuleIndex; k++) {
        const prev = sortedRules[k]
        const prevNorm = prev.sig_permission.includes('.')
          ? prev.sig_permission.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
          : prev.sig_permission.replace(/[-_]/g, '').toLowerCase()
        const isPrevSigned = existingSigs.some(s => {
          const sPerm = s.sig_permission || s.role || ''
          const sNorm = sPerm.includes('.')
            ? sPerm.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
            : sPerm.replace(/[-_]/g, '').toLowerCase()
          return sPerm === prev.sig_permission || sNorm === prevNorm
        })
        if (prev.is_required && !isPrevSigned) {
          return badRequest(`Sequential error: Step ${k + 1} (${prev.sig_permission}) must be signed before step ${targetRuleIndex + 1}`)
        }
      }
    }

    const userName = auth.user.name || auth.user.email || 'Authorized Signee'
    const designation = auth.user.designation || (auth.user.roles?.[0] ? auth.user.roles[0].replace(/_/g, ' ') : 'Officer')
    const signedAtIso = new Date().toISOString()
    const dateStr = new Date(signedAtIso).toLocaleDateString('en-IN')
    const formattedSignatureText = `[ DIGITALLY SIGNED &\nVERIFIED ]\nSignee: ${userName}\nDate: ${dateStr}\nRef: SEAL-${instanceId.slice(0, 8).toUpperCase()}`

    const updatedSigs = [
      ...existingSigs.filter((s: any) => {
        const sPerm = s.sig_permission || s.role || ''
        const sNorm = sPerm.includes('.')
          ? sPerm.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
          : sPerm.replace(/[-_]/g, '').toLowerCase()
        return sPerm !== targetPerm && sNorm !== targetRuleNorm
      }),
      {
        role: targetPerm,
        sig_permission: targetPerm,
        signatureText: formattedSignatureText,
        signedAt: signedAtIso,
        userId: auth.user.id,
        userName,
        userDesignation: designation,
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
