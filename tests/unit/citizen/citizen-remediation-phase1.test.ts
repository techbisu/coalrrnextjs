import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET as getFormIIIBatch } from '@/app/api/citizen/claims/form-iii-batch/route'
import { POST as trackClaim } from '@/app/api/citizen/claims/track/route'
import { GET as getPossessionStatus } from '@/app/api/citizen/claims/[id]/possession/route'
import { GET as getProfile, DELETE as deleteConsent } from '@/app/api/citizen/profile/route'
import { POST as changeMobile } from '@/app/api/citizen/profile/mobile-change/route'
import { GET as getNotifications, PATCH as updateNotification } from '@/app/api/citizen/notifications/route'
import { GET as getFormII } from '@/app/api/citizen/claims/[id]/form-ii/route'
import { GET as getFormIII } from '@/app/api/citizen/claims/[id]/form-iii/route'
import { GET as getFormIV } from '@/app/api/citizen/claims/[id]/form-iv/route'
import { GET as getAward } from '@/app/api/citizen/claims/[id]/award/route'
import { GET as getPaymentReceipt } from '@/app/api/citizen/claims/[id]/payment-receipt/route'

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/lib/db', () => ({
  db: {
    form_i_claim: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    workflow_freeze: {
      findMany: vi.fn(),
    },
    record: {
      findFirst: vi.fn(),
    },
    encroachment: {
      findMany: vi.fn(),
    },
    document_instance: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    account: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    consent: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    land_owner: {
      findUnique: vi.fn(),
    },
    otp_session: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    order_line: {
      findFirst: vi.fn(),
    },
    order: {
      findMany: vi.fn(),
    },
    notification_log: {
      findMany: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}))

describe('Citizen Portal Remediation Phase 1 Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Task 1.1: Form-III Batch & Statutory Document Locker', () => {
    it('returns public Form-III notices for authenticated citizen', async () => {
      const { getCurrentCitizen } = await import('@/lib/citizen-auth')
      const { db } = await import('@/lib/db')
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Citizen',
        full_name: 'John Citizen',
        pan_hash: 'panhash123',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        {
          id: 'claim-1',
          claim_code: 'CLM-001',
          claimant_name: 'John Citizen',
          state: 'Published',
          transparency_window_ends_at: new Date(Date.now() + 86400000 * 10),
          entry_ts: new Date(),
          updt_ts: new Date(),
          citizen_id_hash: 'panhash123',
          citizen_id: 'cit-1',
          entry_by: 'cit-1',
          form_i_claim_plot: [{ plot_no: '101' }],
        } as any,
      ])

      vi.mocked(db.workflow_freeze.findMany).mockResolvedValue([])

      const req = new NextRequest('http://localhost:3000/api/citizen/claims/form-iii-batch')
      const res = await getFormIIIBatch(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.notices).toHaveLength(1)
      expect(data.notices[0].claim_code).toBe('CLM-001')
    })

    it('denies document locker downloads when claim does not belong to citizen', async () => {
      const { getCurrentCitizen } = await import('@/lib/citizen-auth')
      const { db } = await import('@/lib/db')
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Citizen',
        full_name: 'John Citizen',
        pan_hash: 'panhash123',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.form_i_claim.findFirst).mockResolvedValue({
        id: 'claim-other',
        claim_code: 'CLM-OTHER',
        claimant_name: 'Other Person',
        citizen_id_hash: 'differenthash',
        citizen_id: 'other-user',
        entry_by: 'other-user',
        pan_last4: '9999',
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/claims/claim-other/form-ii')
      const res = await getFormII(req, { params: Promise.resolve({ id: 'claim-other' }) })
      expect(res.status).toBe(403)
    })
  })

  describe('Task 1.2: Public Claim Tracking', () => {
    it('successfully returns masked status with valid last 4 digits', async () => {
      const { db } = await import('@/lib/db')
      vi.mocked(db.form_i_claim.findFirst).mockResolvedValue({
        id: 'claim-1',
        claim_code: 'CLM-2026-0001',
        claimant_name: 'Ramesh Kumar',
        state: 'In_Scrutiny',
        own_share_acres: 1.5,
        submitted_at: new Date('2026-10-01'),
        transparency_window_ends_at: null,
        ecl_approval_status: 'IN_SCRUTINY',
        pan_number: 'ABCDE1234F',
        mobile_number: '9876541210',
        form_i_claim_plot: [{ id: 'p1' }],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/claims/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_ref: 'CLM-2026-0001',
          mobile_last4: '1210',
        }),
      })

      const res = await trackClaim(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.claim.claim_code).toBe('CLM-2026-0001')
      expect(data.claim.pan_masked).toContain('••••')
      expect(data.claim.mobile_masked).toContain('••••')
      expect(data.claim.mobile_masked).toContain('1210')
    })

    it('rejects tracking when mobile last 4 does not match', async () => {
      const { db } = await import('@/lib/db')
      vi.mocked(db.form_i_claim.findFirst).mockResolvedValue({
        id: 'claim-1',
        claim_code: 'CLM-2026-0001',
        mobile_number: '9876541210',
        form_i_claim_plot: [],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/claims/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_ref: 'CLM-2026-0001',
          mobile_last4: '9999',
        }),
      })

      const res = await trackClaim(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toContain('Mobile digits do not match')
    })
  })

  describe('Task 1.3: Cadastral Plot Possession Status', () => {
    it('returns survey, demarcation, and mutation readiness', async () => {
      const { getCurrentCitizen } = await import('@/lib/citizen-auth')
      const { db } = await import('@/lib/db')
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Citizen',
        full_name: 'John Citizen',
        pan_hash: 'panhash123',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.form_i_claim.findFirst).mockResolvedValue({
        id: 'claim-1',
        claim_code: 'CLM-001',
        citizen_id: 'cit-1',
        citizen_id_hash: 'panhash123',
        proposal_id: 'prop-1',
        form_i_claim_plot: [{ plot_no: '10', khatian_no: '20', own_share_acres: 0.5 }],
      } as any)

      vi.mocked(db.record.findFirst).mockResolvedValue({
        possession_id: 'poss-1',
        status: 'COMPLETED',
        geofence_valid: true,
        pillars: [{ pillar_id: 'P1' }],
        collector_signed_date: new Date('2026-11-01'),
      } as any)

      vi.mocked(db.encroachment.findMany).mockResolvedValue([])

      const req = new NextRequest('http://localhost:3000/api/citizen/claims/claim-1/possession')
      const res = await getPossessionStatus(req, { params: Promise.resolve({ id: 'claim-1' }) })
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.survey_status).toBe('COMPLETED')
      expect(data.demarcation_status).toBe('DEMARCATED')
      expect(data.mutation_readiness).toBe('READY_FOR_S11_MUTATION')
      expect(data.encroachment_status).toBe('CLEAR')
    })
  })

  describe('Task 1.4: Citizen Profile & KYC Management', () => {
    it('returns profile with masked credentials and DPDP consent', async () => {
      const { getCurrentCitizen } = await import('@/lib/citizen-auth')
      const { db } = await import('@/lib/db')
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Citizen',
        full_name: 'John Citizen',
        pan_hash: 'panhash123',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.account.findUnique).mockResolvedValue({
        id: 'cit-1',
        full_name: 'John Citizen',
        kyc_status: 'VERIFIED',
        pan_hash: 'panhash123',
        mobile_number_enc: null,
        pan_number_enc: null,
      } as any)

      vi.mocked(db.consent.findMany).mockResolvedValue([
        {
          id: 'c1',
          purpose: 'DPDP_ACT_2023_v2023.1',
          granted_at: new Date('2026-10-01'),
        } as any,
      ])

      vi.mocked(db.form_i_claim.findFirst).mockResolvedValue({
        bank_name: 'State Bank of India',
        bank_branch: 'Asansol',
        bank_account_number: '123456789012',
        bank_ifsc: 'SBIN0001234',
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/profile')
      const res = await getProfile(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.profile.kyc_status).toBe('VERIFIED')
      expect(data.profile.bank.masked_account).toBe('XXXX...9012')
      expect(data.profile.dpdp_consent.active).toBe(true)
    })
  })

  describe('Task 1.5: Citizen Notification Center', () => {
    it('returns paginated notifications and marks read', async () => {
      const { getCurrentCitizen } = await import('@/lib/citizen-auth')
      const { db } = await import('@/lib/db')
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'cit-1',
        name: 'John Citizen',
        full_name: 'John Citizen',
        pan_hash: 'panhash123',
        pan_last4: '1234',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      vi.mocked(db.notification_log.findMany).mockResolvedValue([
        {
          id: 'notif-1',
          channel: 'IN_APP',
          payload: JSON.stringify({ title: 'Statutory Notice Published', message: 'Form-III has been issued.' }),
          status: 'SENT',
          priority: 'HIGH',
          entry_ts: new Date(),
          read_at: null,
        } as any,
      ])
      vi.mocked(db.notification_log.count).mockResolvedValueOnce(1).mockResolvedValueOnce(1)

      const req = new NextRequest('http://localhost:3000/api/citizen/notifications')
      const res = await getNotifications(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.notifications).toHaveLength(1)
      expect(data.notifications[0].title).toBe('Statutory Notice Published')

      // Mark read
      const patchReq = new NextRequest('http://localhost:3000/api/citizen/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'notif-1', action: 'mark_read' }),
      })
      const patchRes = await updateNotification(patchReq)
      expect(patchRes.status).toBe(200)
      expect(db.notification_log.updateMany).toHaveBeenCalled()
    })
  })
})
