export type GenerationLeaseClaim =
  | { status: 'CLAIMED'; token: string }
  | { status: 'BUSY' }
  | { status: 'NOT_CLAIMABLE' }

export interface GenerationLeaseEvent {
  event_name: string
  module: string
  entity_id?: string | number | null
  data?: Record<string, unknown>
}

export class GenerationLeaseBusyError extends Error {
  constructor(instanceId: string) {
    super(`Document instance ${instanceId} has an active generation lease`)
    this.name = 'GenerationLeaseBusyError'
  }
}

export class GenerationLeaseLostError extends Error {
  constructor(instanceId: string) {
    super(`Generation lease for document instance ${instanceId} is no longer owned`)
    this.name = 'GenerationLeaseLostError'
  }
}
