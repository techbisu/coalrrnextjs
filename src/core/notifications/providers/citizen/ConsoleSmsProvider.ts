import { ICitizenChannelProvider, CitizenSendPayload, CitizenProviderDeliveryResult } from './ICitizenChannelProvider'
import { maskPhoneNumber } from '@/lib/utils/formatters'

export class ConsoleSmsProvider implements ICitizenChannelProvider {
  readonly channel = 'SMS' as const
  private shouldFail = false
  private failureError = 'SMS Gateway Error'

  /**
   * Test/Mock hook to simulate provider failure
   */
  public setSimulateFailure(fail: boolean, errorMessage = 'SMS Gateway Error'): void {
    this.shouldFail = fail
    this.failureError = errorMessage
  }

  async send(payload: CitizenSendPayload): Promise<CitizenProviderDeliveryResult> {
    const masked = maskPhoneNumber(payload.recipient)
    if (this.shouldFail) {
      console.warn(`[ConsoleSmsProvider] Failed to deliver SMS to ${masked}: ${this.failureError}`)
      return {
        success: false,
        error: this.failureError,
      }
    }

    console.log(`[ConsoleSmsProvider] SMS sent to ${masked}: "${payload.body}"`)
    return {
      success: true,
      externalId: `sms_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    }
  }
}
