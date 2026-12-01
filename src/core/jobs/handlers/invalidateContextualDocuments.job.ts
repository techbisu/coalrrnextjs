import { db } from '@/lib/db'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'

export const invalidateContextualDocumentsHandler = async (
  payload: any,
  forceVoid = false
): Promise<void> => {
  const proposalId = payload?.data?.proposal_id || payload?.entity_id
  
  if (!proposalId) {
    console.warn(`[invalidateContextualDocuments.job] Missing proposal_id in payload.`, payload)
    return
  }

  console.log(`[invalidateContextualDocuments.job] Evaluating context documents for proposal ${proposalId}`)

  // Determine target state to distinguish return to Drafting vs return for review/vetting
  const targetState =
    payload?.data?.newState ||
    payload?.data?.to_state ||
    payload?.data?.targetPhase ||
    payload?.data?.toState ||
    payload?.newState ||
    payload?.to_state

  let isReturnToDrafting = dbValueToWorkflowStage(targetState) === WORKFLOW_STAGE.DRAFTING
  if (!targetState) {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      select: { overall_status: true },
    })
    isReturnToDrafting = dbValueToWorkflowStage(proposal?.overall_status) === WORKFLOW_STAGE.DRAFTING
  }

  // 1. Fetch matching contextual documents
  const candidateDocs = await db.document_instance.findMany({
    where: {
      application_id: proposalId,
      context_type: 'proposal',
      status: { in: ['DRAFT', 'GENERATED', 'PENDING_SIGNATURE'] },
      context_id: { not: null },
    },
    select: {
      document_instance_id: true,
      status: true,
      signature_data_json: true,
    },
  })

  if (candidateDocs.length === 0) {
    console.log(`[invalidateContextualDocuments.job] No contextual documents found for proposal ${proposalId}`)
    return
  }

  // 2. Protect multi-signature documents if returned for review/vetting
  // If returned to Drafting, voiding is allowed because drafting alters underlying facts.
  // If returned for vetting/review (e.g. HqVetting -> AreaVetting), DO NOT void documents in PENDING_SIGNATURE
  // that already have signatures completed (especially multi-signed 12-signature Form-VII).
  const voidableDocIds = candidateDocs
    .filter((doc) => {
      // forceVoid bypasses signature protection: prior-purchase attestation
      // changes underlying plot/area data, so all docs must be voided/regenerated.
      if (forceVoid) return true
      if (isReturnToDrafting) return true

      if (doc.status === 'PENDING_SIGNATURE') {
        const sigs = doc.signature_data_json
        const hasCompletedSigs = Array.isArray(sigs) && sigs.length > 0
        return !hasCompletedSigs
      }
      return true
    })
    .map((doc) => doc.document_instance_id)

  if (voidableDocIds.length > 0) {
    const result = await db.document_instance.updateMany({
      where: {
        document_instance_id: { in: voidableDocIds },
      },
      data: {
        status: 'VOIDED',
        updt_ts: new Date(),
      },
    })
    console.log(
      `[invalidateContextualDocuments.job] Voided ${result.count} contextual documents for proposal ${proposalId} (protected ${candidateDocs.length - voidableDocIds.length} signed docs)`
    )
  } else {
    console.log(
      `[invalidateContextualDocuments.job] All ${candidateDocs.length} candidate documents protected (signatures preserved)`
    )
  }
}
