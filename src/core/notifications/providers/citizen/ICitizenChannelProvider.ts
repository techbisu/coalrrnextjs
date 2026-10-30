import type { CitizenNotificationChannel } from '@/domain/interfaces/ICitizenNotificationService'

export interface CitizenSendPayload {
  recipient: string
  subject?: string
  body: string
  html?: string
  metadata?: Record<string, any>
}

export interface CitizenProviderDeliveryResult {
  success: boolean
  externalId?: string
  error?: string
}

export interface ICitizenChannelProvider {
  readonly channel: CitizenNotificationChannel
  send(payload: CitizenSendPayload): Promise<CitizenProviderDeliveryResult>
}
