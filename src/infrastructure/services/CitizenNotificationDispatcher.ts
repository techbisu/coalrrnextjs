import {
  ICitizenNotificationService,
  CitizenNotificationRequest,
  CitizenNotificationResult,
  CitizenNotificationDeliveryResult,
  CitizenNotificationChannel,
} from '@/domain/interfaces/ICitizenNotificationService'
import { ICitizenRepository, CitizenAccountRecord } from '@/domain/repositories/ICitizenRepository'
import { AuditService, Audit } from '@/core/audit/services/AuditService'
import { CitizenProviderRegistry, citizenProviderRegistry } from '@/core/notifications/providers/citizen/CitizenProviderRegistry'
import {
  isCitizenEvent,
  formatCitizenNotificationData,
  getCitizenTemplate,
} from '@/core/notifications/templates/citizen-notification.templates'
import { wrapInEmailLayout } from '@/core/notifications/templates/email-layout.template'
import { TemplateEngine } from '@/core/notifications/services/TemplateEngine'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { maskPhoneNumber, maskEmail } from '@/lib/utils/formatters'
import { jobConfig } from '@/core/config/job.config'

export interface CitizenNotificationDispatcherOptions {
  failOpen?: boolean
}

export class CitizenNotificationDispatcher implements ICitizenNotificationService {
  constructor(
    private readonly citizenRepo?: ICitizenRepository,
    private readonly auditService: AuditService = Audit,
    private readonly providers: CitizenProviderRegistry = citizenProviderRegistry,
    private readonly options: CitizenNotificationDispatcherOptions = {}
  ) {}

  private async getCitizenRepository(): Promise<ICitizenRepository> {
    if (this.citizenRepo) return this.citizenRepo
    const { citizenRepository } = await import('@/infrastructure/di/modules/auth.di')
    return citizenRepository
  }

  /**
   * Resolves plain-text mobile number and citizen details securely.
   * Mobile number is decrypted in-memory using IdentityCryptoService.decrypt().
   * Plain-text values are strictly kept in-memory and NEVER logged or persisted raw.
   */
  private async resolveCitizenContact(
    target: CitizenNotificationRequest['target']
  ): Promise<{
    mobileNumber: string | null
    email: string | null
    citizenName: string | null
  }> {
    let mobileNumber: string | null = null
    let email: string | null = target.email || null
    let citizenName: string | null = target.citizenName || null

    // 1. Direct mobile in target (may be ciphertext or plaintext)
    if (target.mobileNumber) {
      const decrypted = IdentityCryptoService.decrypt(target.mobileNumber)
      if (decrypted) {
        mobileNumber = decrypted.replace(/\D/g, '')
      } else {
        mobileNumber = target.mobileNumber.replace(/\D/g, '')
      }
    }

    // 2. Lookup via ICitizenRepository if mobile is still unresolved
    if (!mobileNumber && (target.citizenId || target.panHash)) {
      try {
        const repo = await this.getCitizenRepository()
        let account: CitizenAccountRecord | null = null

        if (target.citizenId) {
          account = await repo.findAccountById(target.citizenId)
        }
        if (!account && target.panHash) {
          account = await repo.findAccountByPanHash(target.panHash)
        }

        if (account) {
          if (!citizenName && account.full_name) {
            citizenName = account.full_name
          }
          if (account.mobile_number_enc) {
            const dec = IdentityCryptoService.decrypt(account.mobile_number_enc)
            if (dec) {
              mobileNumber = dec.replace(/\D/g, '')
            }
          }
        }
      } catch (err: any) {
        console.warn(`[CitizenNotificationDispatcher] Failed to resolve citizen record: ${err?.message}`)
      }
    }

    return { mobileNumber, email, citizenName }
  }

  /**
   * Dispatches citizen notification across multi-channel abstraction.
   */
  async dispatch(request: CitizenNotificationRequest): Promise<CitizenNotificationResult> {
    const failOpen = this.options.failOpen ?? jobConfig.citizenNotificationFailOpen

    const deliveries: CitizenNotificationDeliveryResult[] = []
    const channels: CitizenNotificationChannel[] = request.channels && request.channels.length > 0
      ? request.channels
      : ['SMS', 'WHATSAPP']

    const lang = request.target.preferredLanguage || 'en'

    // 1. Resolve contact information & citizen name with PII decryption
    const contact = await this.resolveCitizenContact(request.target)
    const effectiveCitizenName = contact.citizenName || request.data?.citizen_name || 'Citizen'

    // 2. Format event data with Banker's-rounded values
    const formattedData = formatCitizenNotificationData(request.eventType, {
      ...request.data,
      citizen_name: effectiveCitizenName,
    })

    let anySuccess = false
    let anyFailure = false

    // 3. Deliver per configured channel
    for (const channel of channels) {
      const provider = this.providers.getProvider(channel)
      if (!provider) {
        console.warn(`[CitizenNotificationDispatcher] No provider registered for channel: ${channel}`)
        deliveries.push({
          channel,
          success: false,
          recipientMasked: '—',
          error: `No provider registered for ${channel}`,
        })
        anyFailure = true
        continue
      }

      const template = getCitizenTemplate(request.eventType, channel, lang)
      if (!template) {
        console.warn(`[CitizenNotificationDispatcher] No template registered for event: ${request.eventType} [${channel}/${lang}]`)
        deliveries.push({
          channel,
          success: false,
          recipientMasked: '—',
          error: `Template missing for ${request.eventType}`,
        })
        anyFailure = true
        continue
      }

      // Determine recipient contact based on channel
      let recipient = ''
      let maskedRecipient = '—'

      if (channel === 'SMS' || channel === 'WHATSAPP') {
        recipient = contact.mobileNumber || ''
        maskedRecipient = maskPhoneNumber(recipient)
      } else if (channel === 'EMAIL') {
        recipient = contact.email || ''
        maskedRecipient = maskEmail(recipient)
      }

      if (!recipient) {
        console.warn(`[CitizenNotificationDispatcher] Missing recipient contact for channel ${channel}`)
        deliveries.push({
          channel,
          success: false,
          recipientMasked: maskedRecipient,
          error: `Missing recipient contact for ${channel}`,
        })
        anyFailure = true
        continue
      }

      // Compile content safely via TemplateEngine (escaping HTML for double-braces)
      let subject: string | undefined
      let body = ''
      let html: string | undefined

      if (typeof template === 'string') {
        body = TemplateEngine.compile(template, formattedData)
      } else {
        subject = TemplateEngine.compile(template.subject, formattedData)
        body = TemplateEngine.compile(template.body, formattedData)
      }

      // If channel is EMAIL, generate official responsive ECL HTML layout
      if (channel === 'EMAIL') {
        const layout = wrapInEmailLayout({
          title: subject,
          recipientName: formattedData.citizen_name,
          messageHtml: body,
          referenceId: formattedData.tracking_reference || request.referenceId,
          actionLink: request.data?.action_url
            ? {
                label: request.data?.action_label || 'View Details',
                url: request.data?.action_url,
              }
            : undefined,
          otp: request.data?.otp,
        })
        html = layout.html
      }

      try {
        const sendResult = await provider.send({
          recipient,
          subject,
          body,
          html,
          metadata: {
            eventType: request.eventType,
            referenceId: request.referenceId,
            priority: request.priority || 'NORMAL',
            citizen_name: formattedData.citizen_name,
          },
        })

        if (sendResult.success) {
          anySuccess = true
          deliveries.push({
            channel,
            success: true,
            recipientMasked: maskedRecipient,
            externalId: sendResult.externalId,
          })

          // PII Protected Audit Logging — Never log raw phone numbers
          await this.auditService.logCustomAction({
            activity: `Citizen notification: [${channel}] for event ${request.eventType} delivered to ${maskedRecipient}`,
            userId: request.target.citizenId || 'system',
          }).catch(() => {})
        } else {
          anyFailure = true
          deliveries.push({
            channel,
            success: false,
            recipientMasked: maskedRecipient,
            error: sendResult.error || 'Provider rejected message',
          })

          await this.auditService.logCustomAction({
            activity: `Citizen notification: [${channel}] for event ${request.eventType} FAILED to ${maskedRecipient}: ${sendResult.error || 'Unknown provider error'}`,
            userId: request.target.citizenId || 'system',
          }).catch(() => {})
        }
      } catch (err: any) {
        anyFailure = true
        deliveries.push({
          channel,
          success: false,
          recipientMasked: maskedRecipient,
          error: err?.message || 'Unexpected exception during delivery',
        })

        await this.auditService.logCustomAction({
          activity: `Citizen notification: [${channel}] for event ${request.eventType} ERROR to ${maskedRecipient}: ${err?.message}`,
          userId: request.target.citizenId || 'system',
        }).catch(() => {})
      }
    }

    const overallSuccess = anySuccess || (!anyFailure && deliveries.length > 0)

    // Fail-closed enforcement if configured
    if (!failOpen && anyFailure) {
      const failedChannels = deliveries.filter(d => !d.success).map(d => `${d.channel}: ${d.error}`).join('; ')
      throw new Error(`[CitizenNotificationDispatcher] Fail-closed violation: delivery failed for ${failedChannels}`)
    }

    return {
      success: overallSuccess,
      eventType: request.eventType,
      deliveries,
      error: !overallSuccess ? 'All channel deliveries failed' : undefined,
    }
  }

  /**
   * Adapts incoming domain events from EventBus into Citizen Notification Requests.
   */
  async handleDomainEvent(eventPayload: {
    event_name: string
    data?: any
    entity_id?: string | number | null
    user_id?: string
    module?: string
  }): Promise<CitizenNotificationResult | null> {
    const eventName = eventPayload.event_name
    if (!eventName || !isCitizenEvent(eventName)) {
      return null
    }

    const data = eventPayload.data || {}

    // Extract citizen identification keys
    const citizenId =
      data.citizen_id ||
      data.citizenId ||
      data.owner_id ||
      data.claimant_id ||
      (eventPayload.module === 'citizen' ? eventPayload.user_id : undefined)

    const panHash = data.pan_hash || data.panHash || data.payee_pan_hash
    const mobileNumber = data.mobile_number || data.phone || data.mobile || data.mobile_number_enc
    const email = data.email || data.citizen_email
    const citizenName = data.citizen_name || data.full_name || data.claimant_name || data.payee_name
    const preferredLanguage = data.preferred_language || data.lang || 'en'
    const referenceId = String(eventPayload.entity_id || data.reference_id || data.claim_id || data.order_id || '')

    const request: CitizenNotificationRequest = {
      eventType: eventName,
      target: {
        citizenId: citizenId ? String(citizenId) : null,
        panHash: panHash ? String(panHash) : null,
        mobileNumber: mobileNumber ? String(mobileNumber) : null,
        email: email ? String(email) : null,
        citizenName: citizenName ? String(citizenName) : null,
        preferredLanguage,
      },
      channels: data.channels,
      data,
      referenceId,
      priority: data.priority || 'NORMAL',
    }

    return this.dispatch(request)
  }
}
