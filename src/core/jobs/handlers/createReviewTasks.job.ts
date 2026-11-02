export interface CreateReviewTasksPayload {
  reviewableType: string
  reviewableId: string
  roles: string[]
}

/**
 * createReviewTasksHandler (Decommissioned)
 *
 * The legacy public.workflow_review_task table has been dropped in M81 (DEC-40).
 * Multi-desk review actions and recommendations are now tracked via public.workflow_action
 * and public.process.pending_review single-writer spine mechanism.
 */
export const createReviewTasksHandler = async (payload: CreateReviewTasksPayload): Promise<void> => {
  const { reviewableType, reviewableId, roles } = payload

  if (!roles || roles.length === 0) {
    return
  }

  // No-op: review tasks table dropped in M81
}
