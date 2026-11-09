import { db } from '@/lib/db'
import type { Prisma } from '@/lib/generated/prisma/client'
import { EventBus } from '@/core/notifications/EventBus'

export interface GenerateDocumentJobPayload {
  instanceId: string
}

export const generateDocumentJob = async (payload: GenerateDocumentJobPayload): Promise<void> => {
  const { instanceId } = payload
  if (!instanceId) {
    console.warn('[generateDocumentJob] Missing instanceId in payload')
    return
  }

  console.log(`[generateDocumentJob] Starting generation for instanceId: ${instanceId}`)

  // 1. Fetch document_instance
  const instance = await db.document_instance.findUnique({
    where: { document_instance_id: instanceId },
  })

  if (!instance) {
    console.warn(`[generateDocumentJob] Document instance not found: ${instanceId}`)
    return
  }

  // 2. Verify status is QUEUED or GENERATING (eligible for execution)
  if (instance.status !== 'QUEUED' && instance.status !== 'GENERATING') {
    console.warn(`[generateDocumentJob] Instance ${instanceId} in status '${instance.status}' is not eligible for generation`)
    return
  }

  // 3. Atomically transition state from QUEUED -> GENERATING
  if (instance.status === 'QUEUED') {
    await db.document_instance.update({
      where: { document_instance_id: instanceId },
      data: { status: 'GENERATING' },
    })
  }

  try {
    // 4. Delegate execution to GenerateDocumentUseCase (pure domain business logic)
    const { generateDocumentUseCase } = await import('@/infrastructure/di/Container')
    const result = await generateDocumentUseCase.execute({ instanceId })

    if (result.isFailure) {
      console.error(`[generateDocumentJob] Generation failed for ${instanceId}:`, result.error)
      await db.document_instance.update({
        where: { document_instance_id: instanceId },
        data: { status: 'FAILED' },
      })
      return
    }

    // 5. Success -> Update status to DRAFT or COMPLETED
    const existingSigs = Array.isArray(instance.signature_data_json) ? (instance.signature_data_json as any[]) : []
    const sigRules = await db.document_template_signature.findMany({
      where: { template_code: instance.template_code, is_required: true },
    })
    const noSigsRequired = sigRules.length === 0
    const hasSigs = existingSigs.length > 0
    const finalStatus = result.value?.status || (hasSigs || noSigsRequired ? 'COMPLETED' : 'DRAFT')

    await db.$transaction(async (tx) => {
      await tx.document_instance.update({
        where: { document_instance_id: instanceId },
        data: { status: finalStatus },
      })

      // 6. Emit Outbox Event for Realtime SSE & TanStack Query auto-invalidation
      await EventBus.publish({
        event_name: 'DOCUMENT_GENERATED',
        module: 'DOCUMENT_ENGINE',
        entity_id: instance.application_id,
        data: {
          checkable_id: instance.application_id,
          instanceId,
          templateCode: instance.template_code,
          applicationId: instance.application_id,
          fileId: result.value?.fileId,
          status: finalStatus,
        },
      }, tx as Prisma.TransactionClient)
    })

    // 7. AUTO-COMPLETE workflow task if completion_rule = DOCUMENT_GENERATED (no signature needed)
    // For tasks that require both generation + signature (DOCUMENT_GENERATED_AND_SIGNED),
    // the sign route handles completion. Here we only handle generate-only tasks.
    try {
      const checklist = await db.checklist_requirement_rule.findFirst({
        where: { 
          module_code: { not: '' },
          input_schema: { path: ['template_code'], equals: instance.template_code }
        }
      })
      // Decommissioned: workflow_task dropped in M81; document generation status tracked via checklist submission
    } catch (autoCompleteErr: any) {
      console.warn(`[generateDocumentJob] Auto-complete task check failed (non-fatal):`, autoCompleteErr.message)
    }

    console.log(`[generateDocumentJob] Successfully generated document for ${instanceId} (FileId: ${result.value?.fileId})`)
  } catch (err: any) {
    console.error(`[generateDocumentJob] Execution error for ${instanceId}:`, err)
    try {
      await db.document_instance.update({
        where: { document_instance_id: instanceId },
        data: { status: 'FAILED' },
      })
    } catch (dbErr) {
      console.error('[generateDocumentJob] Failed to set status FAILED:', dbErr)
    }
  }
}
