import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CitizenNotificationDispatcher } from '@/infrastructure/services/CitizenNotificationDispatcher'
import { CitizenProviderRegistry } from '@/core/notifications/providers/citizen/CitizenProviderRegistry'
import { ConsoleSmsProvider } from '@/core/notifications/providers/citizen/ConsoleSmsProvider'
import { MockWhatsAppProvider } from '@/core/notifications/providers/citizen/MockWhatsAppProvider'
import { ConsoleEmailProvider } from '@/core/notifications/providers/citizen/ConsoleEmailProvider'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { maskPhoneNumber, maskEmail, roundToBankers, formatINR } from '@/lib/utils/formatters'
import type { ICitizenRepository, CitizenAccountRecord } from '@/domain/repositories/ICitizenRepository'
import type { AuditService } from '@/core/audit/services/AuditService'
import { EventBus } from '@/core/notifications/EventBus'
import { processDomainEventHandler } from '@/core/jobs/handlers/processDomainEvent.job'

describe('CitizenNotificationDispatcher Unit Tests', () => {
  let mockCitizenRepo: ICitizenRepository
  let mockAuditService: AuditService
  let providerRegistry: CitizenProviderRegistry
  let smsProvider: ConsoleSmsProvider
  let whatsAppProvider: MockWhatsAppProvider
  let emailProvider: ConsoleEmailProvider
  let dispatcher: CitizenNotificationDispatcher

  const samplePlainMobile = '9876541234'
  const sampleEncryptedMobile = IdentityCryptoService.encrypt(samplePlainMobile)!
  const samplePanHash = IdentityCryptoService.hashPAN('ABCDE1234F')!

  const mockAccount: CitizenAccountRecord = {
    id: 'citizen-uuid-101',
    owner_id: 'owner-uuid-201',
    pan_hash: samplePanHash,
    full_name: 'Rajesh Mondal',
    kyc_status: 'VERIFIED',
    status: 'ACTIVE',
    mobile_number_enc: sampleEncryptedMobile,
    pan_number_enc: IdentityCryptoService.encrypt('ABCDE1234F'),
  }

  beforeEach(() => {
    vi.clearAllMocks()

    smsProvider = new ConsoleSmsProvider()
    whatsAppProvider = new MockWhatsAppProvider()
    emailProvider = new ConsoleEmailProvider()

    providerRegistry = new CitizenProviderRegistry()
    providerRegistry.registerProvider(smsProvider)
    providerRegistry.registerProvider(whatsAppProvider)
    providerRegistry.registerProvider(emailProvider)

    mockCitizenRepo = {
      findSessionByToken: vi.fn(),
      createSession: vi.fn(),
      deleteSessionByToken: vi.fn(),
      findAccountById: vi.fn().mockImplementation(async (id: string) => {
        if (id === mockAccount.id) return mockAccount
        return null
      }),
      findAccountByPanHash: vi.fn().mockImplementation(async (hash: string) => {
        if (hash === mockAccount.pan_hash) return mockAccount
        return null
      }),
      findAccountByMobile: vi.fn(),
      upsertAccount: vi.fn(),
      recordConsent: vi.fn(),
      findLandOwnerByPanHash: vi.fn(),
    }

    mockAuditService = {
      updateRecord: vi.fn(),
      logCustomAction: vi.fn().mockResolvedValue(undefined),
      activity: vi.fn(),
      log: vi.fn(),
    } as unknown as AuditService

    dispatcher = new CitizenNotificationDispatcher(
      mockCitizenRepo,
      mockAuditService,
      providerRegistry,
      { failOpen: true }
    )
  })

  describe('1. PII Masking and Data Protection', () => {
    it('should mask 10-digit mobile number with +91 ******1234 pattern', () => {
      const masked = maskPhoneNumber('9876541234')
      expect(masked).toBe('+91 ******1234')
    })

    it('should mask phone numbers with country code prefix properly', () => {
      const masked = maskPhoneNumber('+919876541234')
      expect(masked).toBe('+91 ******1234')
    })

    it('should mask email addresses properly', () => {
      const masked = maskEmail('rajesh.mondal@example.com')
      expect(masked).toMatch(/^r\*+l@example\.com$/)
      expect(masked).not.toContain('rajesh.mondal')
    })

    it('should decrypt mobile_number_enc via IdentityCryptoService and NEVER log plaintext mobile in audit logs', async () => {
      const auditSpy = vi.spyOn(mockAuditService, 'logCustomAction')

      const result = await dispatcher.dispatch({
        eventType: 'CLAIM_SUBMITTED',
        target: {
          citizenId: 'citizen-uuid-101',
          preferredLanguage: 'en',
        },
        channels: ['SMS'],
        data: {
          tracking_reference: 'CLM-2026-0099',
          mouza_name: 'Amritnagar',
          plot_no: '104/A',
        },
      })

      expect(result.success).toBe(true)
      expect(auditSpy).toHaveBeenCalled()

      // Confirm all audit calls contain masked phone and never plaintext
      for (const call of auditSpy.mock.calls) {
        const activity = call[0].activity
        expect(activity).toContain('+91 ******1234')
        expect(activity).not.toContain('9876541234')
      }
    })
  })

  describe('2. Multi-channel Template Formatting & Localization', () => {
    it('should compile CLAIM_SUBMITTED templates in English and Hindi', async () => {
      const sendSmsSpy = vi.spyOn(smsProvider, 'send')
      const sendWaSpy = vi.spyOn(whatsAppProvider, 'send')

      // English dispatch
      const resultEn = await dispatcher.dispatch({
        eventType: 'CLAIM_SUBMITTED',
        target: {
          mobileNumber: samplePlainMobile,
          preferredLanguage: 'en',
        },
        channels: ['SMS', 'WHATSAPP'],
        data: {
          citizen_name: 'Suresh Bauri',
          tracking_reference: 'CLM-ECL-8821',
          mouza_name: 'Pandaveswar',
          plot_no: '421/B',
        },
      })

      expect(resultEn.success).toBe(true)
      expect(sendSmsSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          body: expect.stringContaining('CLM-ECL-8821'),
        })
      )
      expect(sendSmsSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          body: expect.stringContaining('Suresh Bauri'),
        })
      )
      expect(sendWaSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          body: expect.stringContaining('*Tracking Reference*: CLM-ECL-8821'),
        })
      )

      // Hindi dispatch
      const resultHi = await dispatcher.dispatch({
        eventType: 'CLAIM_SUBMITTED',
        target: {
          mobileNumber: samplePlainMobile,
          preferredLanguage: 'hi',
        },
        channels: ['SMS', 'WHATSAPP'],
        data: {
          citizen_name: 'सुरेश बाउरी',
          tracking_reference: 'CLM-ECL-8821',
          mouza_name: 'पांडवेश्वर',
          plot_no: '421/B',
        },
      })

      expect(resultHi.success).toBe(true)
      expect(sendSmsSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          body: expect.stringContaining('ईसीएल भूमि अधिग्रहण'),
        })
      )
      expect(sendSmsSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          body: expect.stringContaining('CLM-ECL-8821'),
        })
      )
    })

    it('should compile COMPENSATION_AWARD_PUBLISHED with 60-day notice and Banker-rounded amount', async () => {
      const sendSmsSpy = vi.spyOn(smsProvider, 'send')

      const rawAmount = 1450250.555 // rounds to 1450250.56 (or Banker's round half to even)
      const expectedBankers = roundToBankers(rawAmount, 2)
      const expectedFormatted = formatINR(expectedBankers)

      const result = await dispatcher.dispatch({
        eventType: 'COMPENSATION_AWARD_PUBLISHED',
        target: {
          mobileNumber: samplePlainMobile,
          preferredLanguage: 'en',
        },
        channels: ['SMS'],
        data: {
          citizen_name: 'Biren Mahato',
          proposal_ref: 'PROP-KANKARTALA-01',
          amount: rawAmount,
        },
      })

      expect(result.success).toBe(true)
      expect(sendSmsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.stringContaining(expectedFormatted),
        })
      )
      expect(sendSmsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.stringContaining('60-day statutory notice active'),
        })
      )
    })

    it('should compile DISBURSEMENT_SETTLED with UTR confirmation and Banker-rounded amount', async () => {
      const sendWaSpy = vi.spyOn(whatsAppProvider, 'send')

      const rawAmount = 850000.5 // round to even: 850000.50
      const expectedFormatted = formatINR(roundToBankers(rawAmount, 2))

      const result = await dispatcher.dispatch({
        eventType: 'DISBURSEMENT_SETTLED',
        target: {
          mobileNumber: samplePlainMobile,
          preferredLanguage: 'en',
        },
        channels: ['WHATSAPP'],
        data: {
          citizen_name: 'Anita Mondal',
          order_no: 'DISB-ORD-2026-90',
          utr_number: 'SBIN202610298811',
          amount: rawAmount,
        },
      })

      expect(result.success).toBe(true)
      expect(sendWaSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.stringContaining(expectedFormatted),
        })
      )
      expect(sendWaSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.stringContaining('SBIN202610298811'),
        })
      )
      expect(sendWaSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.stringContaining('DISB-ORD-2026-90'),
        })
      )
    })
  })

  describe('3. Fail-Open and Fail-Closed Resiliency', () => {
    it('should operate fail-open by default (recording provider error without crashing)', async () => {
      smsProvider.setSimulateFailure(true, 'Gateway Timed Out')

      const result = await dispatcher.dispatch({
        eventType: 'CLAIM_TITLE_CLEARED',
        target: {
          mobileNumber: samplePlainMobile,
        },
        channels: ['SMS'],
        data: {
          citizen_name: 'Kalyan Sen',
          tracking_reference: 'CLM-7701',
        },
      })

      expect(result.deliveries[0].success).toBe(false)
      expect(result.deliveries[0].error).toBe('Gateway Timed Out')
      expect(result.deliveries[0].recipientMasked).toBe('+91 ******1234')
    })

    it('should enforce fail-closed by throwing an error when failOpen is set to false and delivery fails', async () => {
      const failClosedDispatcher = new CitizenNotificationDispatcher(
        mockCitizenRepo,
        mockAuditService,
        providerRegistry,
        { failOpen: false }
      )

      smsProvider.setSimulateFailure(true, 'CDAC DLT Validation Rejected')

      await expect(
        failClosedDispatcher.dispatch({
          eventType: 'CLAIM_TITLE_CLEARED',
          target: {
            mobileNumber: samplePlainMobile,
          },
          channels: ['SMS'],
          data: {
            citizen_name: 'Kalyan Sen',
            tracking_reference: 'CLM-7701',
          },
        })
      ).rejects.toThrow(/Fail-closed violation/)
    })
  })

  describe('4. EventBus and Domain Event Integration', () => {
    it('should process domain event payload and trigger citizen notification', async () => {
      const sendSmsSpy = vi.spyOn(smsProvider, 'send')

      const eventPayload = {
        event_name: 'DISBURSEMENT_SETTLED',
        module: 'disbursement',
        entity_id: 'DISB-ORD-101',
        data: {
          citizen_id: 'citizen-uuid-101',
          order_no: 'DISB-ORD-101',
          utr_number: 'PUNB202609012345',
          amount: 520000,
          channels: ['SMS'],
        },
      }

      const result = await dispatcher.handleDomainEvent(eventPayload)

      expect(result).not.toBeNull()
      expect(result?.success).toBe(true)
      expect(sendSmsSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          recipient: samplePlainMobile,
          body: expect.stringContaining('PUNB202609012345'),
        })
      )
    })

    it('should ignore non-citizen domain events gracefully', async () => {
      const eventPayload = {
        event_name: 'PROJECT_UPDATED',
        module: 'project',
        entity_id: 'PRJ-01',
        data: { name: 'New Project Name' },
      }

      const result = await dispatcher.handleDomainEvent(eventPayload)
      expect(result).toBeNull()
    })
  })
})
