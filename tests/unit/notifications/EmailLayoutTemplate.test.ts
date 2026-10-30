import { describe, it, expect, vi } from 'vitest'
import {
  renderEmailLayout,
  renderEmailText,
  wrapInEmailLayout,
  EmailLayoutOptions,
} from '@/core/notifications/templates/email-layout.template'
import {
  renderCitizenEmailNotification,
} from '@/core/notifications/templates/citizen-notification.templates'
import { ConsoleEmailProvider } from '@/core/notifications/providers/citizen/ConsoleEmailProvider'
import { CitizenNotificationDispatcher } from '@/infrastructure/services/CitizenNotificationDispatcher'
import { CitizenProviderRegistry } from '@/core/notifications/providers/citizen/CitizenProviderRegistry'
import type { ICitizenRepository } from '@/domain/repositories/ICitizenRepository'
import type { AuditService } from '@/core/audit/services/AuditService'

describe('EmailLayoutTemplate & Engine', () => {
  const baseOptions: EmailLayoutOptions = {
    title: 'Land Acquisition Notice: Section 9(1) Published',
    recipientName: 'Suresh Bauri',
    messageHtml: 'Your land claim has been scrutinized and approved by the Land Advisory Committee.\nPlease review the compensation breakdown.',
    referenceId: 'CLM-ECL-2026-0042',
  }

  describe('1. HTML Layout Structure & Brand Assets', () => {
    it('should render HTML with ECL Logo, bilingual headers, and Coal India subsidiary identity', () => {
      const html = renderEmailLayout(baseOptions)

      // Header Brand checks
      expect(html).toContain('<!DOCTYPE html')
      expect(html).toContain('ECL Logo')
      expect(html).toContain('/assets/img/ecllogo_primary.png')
      expect(html).toContain('ईस्टर्न कोलफील्ड्स लिमिटेड')
      expect(html).toContain('EASTERN COALFIELDS LIMITED')
      expect(html).toContain('(A Subsidiary of Coal India Limited)')
      expect(html).toContain('Land Acquisition &amp; R&amp;R Portal (COALRR)')
    })

    it('should render personalized greeting and formatted message body', () => {
      const html = renderEmailLayout(baseOptions)

      expect(html).toContain('Dear Suresh Bauri,')
      expect(html).toContain('Your land claim has been scrutinized and approved')
      expect(html).toContain('Reference: CLM-ECL-2026-0042')
    })

    it('should format greeting as "Hello Sir," when recipientName is "Sir"', () => {
      const html = renderEmailLayout({
        ...baseOptions,
        recipientName: 'Sir',
      })

      expect(html).toContain('Hello Sir,')
    })

    it('should default to "Hello Sir / Madam," when recipientName is not provided', () => {
      const html = renderEmailLayout({
        messageHtml: 'General advisory notice to all tenure holders.',
      })

      expect(html).toContain('Hello Sir / Madam,')
    })

    it('should render the exact mandatory NIC / ECL statutory disclaimer in the footer', () => {
      const html = renderEmailLayout(baseOptions)

      const expectedDisclaimer =
        'This site is designed by National Informatics Centre (NIC). Content, DATA, and Process owned and maintained by Eastern Coalfields Limited, a subsidiary of Coal India Limited.'

      expect(html).toContain(expectedDisclaimer)
      expect(html).toContain('This is an automated system notification from COALRR')
    })
  })

  describe('2. Interactive Elements: OTP and Action Button', () => {
    it('should render OTP pill box with security warning when otp is provided', () => {
      const html = renderEmailLayout({
        ...baseOptions,
        otp: '849201',
        otpExpiresInMinutes: 10,
      })

      expect(html).toContain('ONE-TIME PASSWORD (OTP)')
      expect(html).toContain('849201')
      expect(html).toContain('Valid for <strong>10 minutes</strong>')
      expect(html).toContain('Do not share this OTP with anyone, including ECL officials')
    })

    it('should render bulletproof Action Button and copy-paste fallback link when actionLink is provided', () => {
      const html = renderEmailLayout({
        ...baseOptions,
        actionLink: {
          label: 'Reset Password',
          url: 'https://coalrr.ecl.gov.in/auth/reset-password?token=xyz123',
        },
      })

      expect(html).toContain('Reset Password')
      expect(html).toContain('https://coalrr.ecl.gov.in/auth/reset-password?token=xyz123')
      expect(html).toContain('If the button does not work, copy and paste this link into your browser:')
    })

    it('should omit OTP box and Action Button when not provided in options', () => {
      const html = renderEmailLayout(baseOptions)

      expect(html).not.toContain('ONE-TIME PASSWORD (OTP)')
      expect(html).not.toContain('If the button does not work')
    })
  })

  describe('3. XSS Sanitization & Security', () => {
    it('should sanitize script injection and dangerous tags in user-supplied parameters', () => {
      const html = renderEmailLayout({
        title: '<script>alert("hacked")</script>',
        recipientName: '<img src=x onerror=alert(1)>',
        messageHtml: 'Plain message with <iframe src="evil.com"></iframe> attempt',
        otp: '<style>body{display:none}</style>',
        referenceId: '<svg/onload=alert(2)>',
      })

      expect(html).not.toContain('<script>')
      expect(html).toContain('&lt;script&gt;alert(&quot;hacked&quot;)&lt;/script&gt;')
      expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
      expect(html).toContain('&lt;svg/onload=alert(2)&gt;')
    })
  })

  describe('4. Plain Text Fallback & wrapInEmailLayout', () => {
    it('should generate clean ASCII text email with renderEmailText', () => {
      const text = renderEmailText({
        ...baseOptions,
        otp: '772109',
        actionLink: {
          label: 'Verify Claim',
          url: 'https://coalrr.ecl.gov.in/claims/verify?id=CLM-101',
        },
      })

      expect(text).toContain('EASTERN COALFIELDS LIMITED')
      expect(text).toContain('Dear Suresh Bauri,')
      expect(text).toContain('ONE-TIME PASSWORD (OTP): 772109')
      expect(text).toContain('ACTION: Verify Claim')
      expect(text).toContain('URL: https://coalrr.ecl.gov.in/claims/verify?id=CLM-101')
      expect(text).toContain('Statutory Disclaimer: This site is designed by National Informatics Centre (NIC)')
    })

    it('wrapInEmailLayout should return both html and text', () => {
      const result = wrapInEmailLayout(baseOptions)

      expect(result).toHaveProperty('html')
      expect(result).toHaveProperty('text')
      expect(result.html).toContain('<!DOCTYPE html')
      expect(result.text).toContain('EASTERN COALFIELDS LIMITED')
    })
  })

  describe('5. Citizen Notification Template Integration', () => {
    it('renderCitizenEmailNotification should compile CLAIM_SUBMITTED into full ECL layout', () => {
      const email = renderCitizenEmailNotification(
        'CLAIM_SUBMITTED',
        {
          citizen_name: 'Manas Chatterjee',
          tracking_reference: 'CLM-ECL-9081',
          mouza_name: 'Raniganj',
          plot_no: '88/P',
          action_url: 'https://coalrr.ecl.gov.in/portal/track/CLM-ECL-9081',
          action_label: 'Track Claim Status',
        },
        'en'
      )

      expect(email).not.toBeNull()
      expect(email!.subject).toContain('CLM-ECL-9081')
      expect(email!.html).toContain('Dear Manas Chatterjee,')
      expect(email!.html).toContain('Raniganj')
      expect(email!.html).toContain('Track Claim Status')
      expect(email!.html).toContain('This site is designed by National Informatics Centre (NIC)')
      expect(email!.text).toContain('Dear Manas Chatterjee,')
    })

    it('renderCitizenEmailNotification should compile Hindi email templates properly', () => {
      const email = renderCitizenEmailNotification(
        'CLAIM_SUBMITTED',
        {
          citizen_name: 'सुरेश बाउरी',
          tracking_reference: 'CLM-ECL-9081',
          mouza_name: 'पांडवेश्वर',
          plot_no: '88/P',
        },
        'hi'
      )

      expect(email).not.toBeNull()
      expect(email!.subject).toContain('पुष्टि: फॉर्म-I भूमि दावा')
      expect(email!.html).toContain('प्रिय सुरेश बाउरी,')
      expect(email!.html).toContain('पांडवेश्वर')
      expect(email!.html).toContain('ईस्टर्न कोलफील्ड्स लिमिटेड')
    })
  })

  describe('6. ConsoleEmailProvider & CitizenNotificationDispatcher Integration', () => {
    it('should dispatch citizen email and wrap in ECL HTML layout with ConsoleEmailProvider capturing payload', async () => {
      const emailProvider = new ConsoleEmailProvider()
      const registry = new CitizenProviderRegistry()
      registry.registerProvider(emailProvider)

      const mockRepo = {
        findSessionByToken: vi.fn(),
        createSession: vi.fn(),
        deleteSessionByToken: vi.fn(),
        findAccountById: vi.fn(),
        findAccountByPanHash: vi.fn(),
        findAccountByMobile: vi.fn(),
        upsertAccount: vi.fn(),
        recordConsent: vi.fn(),
        findLandOwnerByPanHash: vi.fn(),
      } as unknown as ICitizenRepository

      const mockAudit = {
        logCustomAction: vi.fn().mockResolvedValue(undefined),
      } as unknown as AuditService

      const dispatcher = new CitizenNotificationDispatcher(mockRepo, mockAudit, registry, {
        failOpen: true,
      })

      const result = await dispatcher.dispatch({
        eventType: 'CLAIM_SUBMITTED',
        target: {
          email: 'citizen@example.com',
          preferredLanguage: 'en',
        },
        channels: ['EMAIL'],
        data: {
          citizen_name: 'Bikash Murmu',
          tracking_reference: 'CLM-MURMU-01',
          mouza_name: 'Chinchuria',
          plot_no: '45',
          action_url: 'https://coalrr.ecl.gov.in/portal/track/CLM-MURMU-01',
          action_label: 'View Scrutiny Status',
        },
      })

      expect(result.success).toBe(true)
      expect(result.deliveries[0].channel).toBe('EMAIL')
      expect(result.deliveries[0].success).toBe(true)

      const lastDelivery = emailProvider.getLastDelivery()
      expect(lastDelivery).toBeDefined()
      expect(lastDelivery!.payload.recipient).toBe('citizen@example.com')
      expect(lastDelivery!.payload.html).toBeDefined()
      expect(lastDelivery!.payload.html).toContain('Dear Bikash Murmu,')
      expect(lastDelivery!.payload.html).toContain('View Scrutiny Status')
      expect(lastDelivery!.payload.html).toContain('This site is designed by National Informatics Centre (NIC)')
    })
  })
})
