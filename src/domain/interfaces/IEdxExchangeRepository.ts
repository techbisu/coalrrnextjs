export interface UpsertExchangeOutcomeParams {
  entityType: string
  entityId: string
  exchangeType: string
  status: string
  outcomeCode: string
  outcomePayload: any
  recordedBy: string
  remarks?: string
}

export interface IEdxExchangeRepository {
  upsertExchangeOutcome(params: UpsertExchangeOutcomeParams): Promise<any>
}
