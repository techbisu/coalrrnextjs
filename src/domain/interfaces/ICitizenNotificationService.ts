/**
 * Citizen Notification Dispatcher Interface (Clean Architecture - Domain Layer)
 * Defines statutory multi-channel notifications (SMS, WhatsApp, Email)
 * for citizen-facing land acquisition, claims, awards, and disbursement lifecycle events.
 */

export type CitizenNotificationChannel = 'SMS' | 'WHATSAPP' | 'EMAIL'

export interface CitizenNotificationTarget {
  citizenId?: string | null
  panHash?: string | null
  mobileNumber?: string | null
  email?: string | null
  citizenName?: string | null
  preferredLanguage?: 'en' | 'hi'
}

export interface CitizenNotificationRequest {
  eventType: string
  target: CitizenNotificationTarget
  channels?: CitizenNotificationChannel[]
  data: Record<string, any>
  referenceId?: string
  priority?: 'URGENT' | 'HIGH' | 'NORMAL' | 'LOW'
}

export interface CitizenNotificationDeliveryResult {
  channel: CitizenNotificationChannel
  success: boolean
  recipientMasked: string
  externalId?: string
  error?: string
}

export interface CitizenNotificationResult {
  success: boolean
  eventType: string
  deliveries: CitizenNotificationDeliveryResult[]
  error?: string
}

export interface ICitizenNotificationService {
  /**
   * Dispatches a citizen notification request across specified or default channels.
   */
  dispatch(request: CitizenNotificationRequest): Promise<CitizenNotificationResult>

  /**
   * Translates incoming domain events into citizen notifications and dispatches them.
   */
  handleDomainEvent(eventPayload: {
    event_name: string
    data?: any
    entity_id?: string | number | null
    user_id?: string
    module?: string
  }): Promise<CitizenNotificationResult | null>
}
