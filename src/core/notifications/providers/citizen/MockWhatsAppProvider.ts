import { ICitizenChannelProvider, CitizenSendPayload, CitizenProviderDeliveryResult } from './ICitizenChannelProvider'
import { maskPhoneNumber } from '@/lib/utils/formatters'

export class MockWhatsAppProvider implements ICitizenChannelProvider {
  readonly channel = 'WHATSAPP' as const
  private shouldFail = false
  private failureError = 'WhatsApp Business API Error'

  /**
   * Test/Mock hook to simulate provider failure
   */
  public setSimulateFailure(fail: boolean, errorMessage = 'WhatsApp Business API Error'): void {
    this.shouldFail = fail
    this.failureError = errorMessage
  }

  async send(payload: CitizenSendPayload): Promise<CitizenProviderDeliveryResult> {
    const masked = maskPhoneNumber(payload.recipient)
    if (this.shouldFail) {
      console.warn(`[MockWhatsAppProvider] Failed to deliver WhatsApp message to ${masked}: ${this.failureError}`)
      return {
        success: false,
        error: this.failureError,
      }
    }

    console.log(`[MockWhatsAppProvider] WhatsApp delivered to ${masked}:\n${payload.body}`)
    return {
      success: true,
      externalId: `wa_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    }
  }
}
