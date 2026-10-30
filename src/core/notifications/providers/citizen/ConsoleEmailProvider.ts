import { ICitizenChannelProvider, CitizenSendPayload, CitizenProviderDeliveryResult } from './ICitizenChannelProvider'
import { maskEmail } from '@/lib/utils/formatters'
import { wrapInEmailLayout } from '@/core/notifications/templates/email-layout.template'

export class ConsoleEmailProvider implements ICitizenChannelProvider {
  readonly channel = 'EMAIL' as const
  private shouldFail = false
  private failureError = 'SMTP Transport Error'
  private lastDelivery?: { payload: CitizenSendPayload; timestamp: Date }

  /**
   * Test/Mock hook to simulate provider failure
   */
  public setSimulateFailure(fail: boolean, errorMessage = 'SMTP Transport Error'): void {
    this.shouldFail = fail
    this.failureError = errorMessage
  }

  /**
   * Retrieves the last captured delivery for testing and audit assertions.
   */
  public getLastDelivery(): { payload: CitizenSendPayload; timestamp: Date } | undefined {
    return this.lastDelivery
  }

  async send(payload: CitizenSendPayload): Promise<CitizenProviderDeliveryResult> {
    const masked = maskEmail(payload.recipient)
    if (this.shouldFail) {
      console.warn(`[ConsoleEmailProvider] Failed to deliver Email to ${masked}: ${this.failureError}`)
      return {
        success: false,
        error: this.failureError,
      }
    }

    // Ensure email is wrapped in the official ECL HTML layout
    let htmlContent = payload.html
    if (!htmlContent && payload.body) {
      const wrapped = wrapInEmailLayout({
        title: payload.subject,
        messageHtml: payload.body,
        recipientName: payload.metadata?.citizen_name,
        referenceId: payload.metadata?.referenceId,
      })
      htmlContent = wrapped.html
    }

    console.log(
      `[ConsoleEmailProvider] Email sent to ${masked} [Subject: ${payload.subject || 'Notice'}] [HTML Layout: ${htmlContent ? 'Active (ECL Logo + NIC/ECL Footer)' : 'None'}]:\n${payload.body}`
    )

    this.lastDelivery = {
      payload: { ...payload, html: htmlContent },
      timestamp: new Date(),
    }

    return {
      success: true,
      externalId: `email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    }
  }
}
