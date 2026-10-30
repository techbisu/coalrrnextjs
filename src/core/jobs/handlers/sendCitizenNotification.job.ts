/**
 * sendCitizenNotification Job Handler
 *
 * Dispatches multi-channel statutory notifications (SMS, WhatsApp, Email)
 * to citizens in response to land acquisition, claim, award, and disbursement events.
 *
 * Dev: Executes immediately in-process (Option C).
 * Prod: Processed asynchronously via BullMQ worker (Option B).
 *
 * Per .agents/rules/background-jobs.md & DEC-5.
 */

export const sendCitizenNotificationJob = async (payload: any): Promise<any> => {
  const { Container } = await import('@/infrastructure/di/Container')
  const dispatcher = Container.citizenNotificationDispatcher

  if (!dispatcher) {
    throw new Error('[sendCitizenNotificationJob] CitizenNotificationDispatcher is not registered in Container')
  }

  // If payload is already a structured CitizenNotificationRequest
  if (payload?.eventType && payload?.target) {
    return dispatcher.dispatch(payload)
  }

  // Otherwise, handle as a domain event payload
  return dispatcher.handleDomainEvent(payload)
}
