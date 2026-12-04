import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Ok } from '@/core/result/Result'

// Mocks
const mockSubmitClaimUseCase = { execute: vi.fn() }
const mockGetClaimsUseCase = { execute: vi.fn() }
const mockAuditService = { logCustomAction: vi.fn() }

vi.mock('@/infrastructure/di/Container', () => ({
  submitClaimUseCase: { execute: (...args: any[]) => mockSubmitClaimUseCase.execute(...args) },
  getClaimsUseCase: { execute: (...args: any[]) => mockGetClaimsUseCase.execute(...args) },
  Container: {
    auditService: {
      logCustomAction: (...args: any[]) => mockAuditService.logCustomAction(...args),
    },
  },
  claimRepository: {
    findById: vi.fn(),
    findByCitizen: vi.fn(),
  },
  shareRegisterRepository: {
    findByOwnerId: vi.fn(),
  },
  pafFamilyRepository: {
    findByCitizen: vi.fn(),
  },
}))

let mockCurrentUser: any = null
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(() => Promise.resolve(mockCurrentUser)),
}))

let mockCurrentCitizen: any = null
vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(() => Promise.resolve(mockCurrentCitizen)),
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockImplementation(async (_perm, opts?: { allowCitizen?: boolean }) => {
    if (mockCurrentCitizen && opts?.allowCitizen) {
      return {
        success: true,
        user: {
          id: mockCurrentCitizen.id,
          name: mockCurrentCitizen.full_name,
          pan_hash: mockCurrentCitizen.pan_hash,
          pan_last4: mockCurrentCitizen.pan_last4,
          owner_id: mockCurrentCitizen.owner_id ?? null,
          tenant_id: 'public',
          roles: ['citizen'],
          is_citizen: true,
        },
      }
    }
    if (mockCurrentUser) {
      return { success: true, user: { ...mockCurrentUser, is_citizen: false } }
    }
    return { success: true, user: null }
  }),
  isCitizenAuthUser: vi.fn((user: any) => user?.is_citizen === true),
}))

vi.mock('@/lib/db', () => ({
  db: {
    account: {
      findUnique: vi.fn(),
    },
    land_owner: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    order: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    order_line: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    compensation_payroll_line: {
      findMany: vi.fn(),
    },
    employment_nominee_pool: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    nominee_pool_contribution: {
      findFirst: vi.fn(),
      upsert: vi.fn(),
    },
    application: {
      findMany: vi.fn(),
    },
    file_attachment: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
  },
}))

import { POST as claimsPost, GET as claimsGet } from '@/app/api/claims/route'
import { POST as nominationFormAPost } from '@/app/api/claims/nomination-form-a/route'
import { GET as paymentStatusGet } from '@/app/api/citizen/payment-status/route'
import { GET as claimPaymentStatusGet } from '@/app/api/citizen/claims/[id]/payment-status/route'
import { GET as citizenClaimsGet } from '@/app/api/citizen/claims/route'
import { db } from '@/lib/db'

describe('Citizen Portal Security, Entitlement Validation & Privacy Batch (3.1, 3.4, 3.5, 3.6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentUser = null
    mockCurrentCitizen = null
    mockSubmitClaimUseCase.execute.mockResolvedValue(Ok({ claim_id: 'clm-1', claim_code: 'CLM-001' }))
  })

  describe('3.1 PAN Spoofing Prevention in Claim Submission (POST /api/claims)', () => {
    it('rejects claim submission when unauthenticated', async () => {
      mockCurrentUser = null
      mockCurrentCitizen = null

      const req = new NextRequest('http://localhost:3000/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimant_name: 'Test', pan_number: 'ABCDE1234F' }),
      })

      const res = await claimsPost(req)
      expect(res.status).toBe(401)
      const data = await res.json()
      expect(data.error).toMatch(/Authentication required/i)
    })

    it('forces citizen session PAN and name, ignoring spoofed victim PAN and name in body', async () => {
      mockCurrentCitizen = {
        id: 'cit-123',
        name: 'Genuine Landowner',
        full_name: 'Genuine Landowner',
        pan_number: 'CITIZ1111A',
        pan_last4: '1111',
        pan_hash: 'hash-genuine-pan',
        owner_id: 'owner-genuine',
      }
      mockCurrentUser = null

      const req = new NextRequest('http://localhost:3000/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Spoofed body payload attempting to impersonate victim
          panNumber: 'VICTM9999Z',
          pan_number: 'VICTM9999Z',
          claimant_name: 'Victim Person',
          father_husband_name: 'Father Name',
          present_address: '123 Test St',
          permanent_address: '123 Test St',
          occupation: 'Farmer',
          gender: 'MALE',
          religion: 'HINDU',
          caste_category: 'GENERAL',
          pincode: '713301',
          photo_doc_id: 'doc-photo-1',
          magistrate_affidavit_doc_id: 'doc-affidavit-1',
          passbook_doc_id: 'doc-passbook-1',
          title_deed_doc_id: 'doc-title-1',
          plot_entries: [
            {
              plot_id: 'plt-1',
              khatian_no: 'KH-101',
              own_share_acres: 1.5,
            },
          ],
        }),
      })

      const res = await claimsPost(req)
      expect(res.status).toBe(201)

      // Verified: submitClaimUseCase receives authentic citizen credentials, not spoofed victim
      expect(mockSubmitClaimUseCase.execute).toHaveBeenCalledTimes(1)
      const submittedData = mockSubmitClaimUseCase.execute.mock.calls[0][0]
      expect(submittedData.panNumber).toBe('CITIZ1111A')
      expect(submittedData.claimant_name).toBe('Genuine Landowner')
      expect(submittedData.citizen_id).toBe('cit-123')
      expect(submittedData.entry_by).toBe('cit-123')
    })

    it('rejects staff submission on behalf of citizen if staff lacks claim.create permission', async () => {
      mockCurrentUser = {
        id: 'staff-456',
        name: 'Surveyor Officer',
        roles: ['surveyor'],
        permissions: ['survey.view'],
      }
      mockCurrentCitizen = null

      const req = new NextRequest('http://localhost:3000/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pan_number: 'LANDO2222B',
          claimant_name: 'Beneficiary Name',
        }),
      })

      const res = await claimsPost(req)
      expect(res.status).toBe(403)
      const data = await res.json()
      expect(data.error).toMatch(/claim\.create/i)
    })

    it('allows authorized staff with claim.create permission and records audit log', async () => {
      mockCurrentUser = {
        id: 'staff-789',
        name: 'Authorized Officer',
        roles: ['claims_officer'],
        permissions: ['claim.create'],
      }
      mockCurrentCitizen = null

      const req = new NextRequest('http://localhost:3000/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pan_number: 'LANDO2222B',
          claimant_name: 'Beneficiary Name',
          father_husband_name: 'Father Name',
          present_address: '456 Farm Road',
          permanent_address: '456 Farm Road',
          occupation: 'Cultivator',
          gender: 'MALE',
          religion: 'HINDU',
          caste_category: 'GENERAL',
          pincode: '713301',
          photo_doc_id: 'doc-photo-2',
          magistrate_affidavit_doc_id: 'doc-affidavit-2',
          passbook_doc_id: 'doc-passbook-2',
          title_deed_doc_id: 'doc-title-2',
          plot_entries: [
            {
              plot_id: 'plt-2',
              khatian_no: 'KH-102',
              own_share_acres: 2.0,
            },
          ],
        }),
      })

      const res = await claimsPost(req)
      expect(res.status).toBe(201)

      expect(mockSubmitClaimUseCase.execute).toHaveBeenCalledTimes(1)
      const submittedData = mockSubmitClaimUseCase.execute.mock.calls[0][0]
      expect(submittedData.panNumber).toBe('LANDO2222B')
      expect(submittedData.claimant_name).toBe('Beneficiary Name')
      expect(submittedData.entry_by).toBe('staff-789')
      expect(submittedData.on_behalf_of).toBeDefined()
      expect(submittedData.on_behalf_of.staff_id).toBe('staff-789')

      // Audit logged
      expect(mockAuditService.logCustomAction).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'staff-789',
          activity: expect.stringContaining('on behalf of citizen'),
        })
      )
    })
  })

  describe('3.4 Elimination of Default 1.0-Acre Pledge Fabrication (POST /api/claims/nomination-form-a)', () => {
    it('rejects nomination if nominated_share_acres is 0 or missing (no 1.0ac fabrication)', async () => {
      mockCurrentCitizen = {
        id: 'cit-1',
        pan_hash: 'hash-cit-1',
        full_name: 'Landowner 1',
        owner_id: 'own-1',
      }

      vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
        id: 'clm-1',
        claim_code: 'CLM-001',
        citizen_id_hash: 'hash-cit-1',
        state: 'APPROVED',
        form_i_claim_plot: [{ id: 'plt-1', own_share_acres: 2.5 as any, opted_monetary_in_lieu: false }],
      } as any)

      // Request missing nominated_share_acres
      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_id: 'clm-1',
          nominee_name: 'Son of Landowner',
          nominee_aadhaar_epic: 'ABCDE1234F',
          relationship_with_landloser: 'SON',
          date_of_birth: '1995-01-01',
          educational_qualification: 'GRADUATE',
          form_d_declaration: true,
          nominated_share_acres: 0,
        }),
      })

      const res = await nominationFormAPost(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toMatch(/Nominated share acreage must be greater than 0/i)
    })

    it('rejects nomination if claim has no eligible land share available', async () => {
      mockCurrentCitizen = {
        id: 'cit-1',
        pan_hash: 'hash-cit-1',
        full_name: 'Landowner 1',
        owner_id: 'own-1',
      }

      // Claim has 0 plot share or all opted for monetary
      vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
        id: 'clm-2',
        claim_code: 'CLM-002',
        citizen_id_hash: 'hash-cit-1',
        state: 'APPROVED',
        form_i_claim_plot: [],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_id: 'clm-2',
          nominee_name: 'Son of Landowner',
          nominee_aadhaar_epic: 'ABCDE1234F',
          relationship_with_landloser: 'SON',
          date_of_birth: '1995-01-01',
          educational_qualification: 'GRADUATE',
          form_d_declaration: true,
          nominated_share_acres: 1.5,
        }),
      })

      const res = await nominationFormAPost(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toMatch(/No eligible land share available on claim/i)
    })

    it('rejects nomination when nominated share exceeds available unpledged land share', async () => {
      mockCurrentCitizen = {
        id: 'cit-1',
        pan_hash: 'hash-cit-1',
        full_name: 'Landowner 1',
        owner_id: 'own-1',
      }

      vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
        id: 'clm-3',
        claim_code: 'CLM-003',
        citizen_id_hash: 'hash-cit-1',
        state: 'APPROVED',
        form_i_claim_plot: [{ id: 'plt-1', own_share_acres: 1.2 as any, opted_monetary_in_lieu: false }],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_id: 'clm-3',
          nominee_name: 'Son of Landowner',
          nominee_aadhaar_epic: 'ABCDE1234F',
          relationship_with_landloser: 'SON',
          date_of_birth: '1995-01-01',
          educational_qualification: 'GRADUATE',
          form_d_declaration: true,
          nominated_share_acres: 2.0, // Exceeds 1.2 available
        }),
      })

      const res = await nominationFormAPost(req)
      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toMatch(/Nominated share exceeds available unpledged land share/i)
    })
  })

  describe('3.5 Citizen Payment / Disbursement Status Endpoint', () => {
    it('returns safe, citizen-facing payment status for authenticated citizen', async () => {
      mockCurrentCitizen = {
        id: 'cit-payee',
        full_name: 'Beneficiary Citizen',
        pan_hash: 'pan-hash-1111',
        pan_last4: '1111',
      }

      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        {
          id: 'claim-101',
          claim_code: 'CLM-ECL-101',
          citizen_id_hash: 'pan-hash-1111',
          bank_name: 'State Bank of India',
          bank_account_number: '123456789012',
          bank_ifsc: 'SBIN0001234',
          compensation_payroll_line: [{ total_award: 1500000 }],
        } as any,
      ])

      vi.mocked(db.order_line.findMany).mockResolvedValue([
        {
          claim_id: 'claim-101',
          order: {
            order_id: 'ord-1',
            order_no: 'DO-2026-001',
            status: 'EXECUTED',
            rtgs_status: 'SUCCESS',
            rtgs_urn: 'CMS123456789',
            total_amount: 1500000,
            executed_ts: BigInt(1740000000),
            reconciled_ts: BigInt(1740000500),
          },
        } as any,
      ])

      vi.mocked(db.order.findMany).mockResolvedValue([])

      const req = new NextRequest('http://localhost:3000/api/citizen/payment-status')
      const res = await paymentStatusGet(req)
      expect(res.status).toBe(200)

      const data = await res.json()
      expect(Array.isArray(data)).toBe(true)
      expect(data.length).toBe(1)

      const statusItem = data[0]
      expect(statusItem.claim_id).toBe('claim-101')
      expect(statusItem.claim_code).toBe('CLM-ECL-101')
      expect(statusItem.total_award).toBe(1500000)
      expect(statusItem.disbursement_status).toBe('PAID')
      expect(statusItem.bank_name).toBe('State Bank of India')
      expect(statusItem.account_number_mask).toBe('•••• 9012')
      expect(statusItem.ifsc).toBe('SBIN0001234')
      expect(statusItem.reference_number).toBe('DO-2026-001')

      // Zero internal leaked fields
      expect(statusItem.bank_account_number).toBeUndefined()
      expect(statusItem.bank_details_enc).toBeUndefined()
      expect(statusItem.approved_by).toBeUndefined()
      expect(statusItem.executed_by).toBeUndefined()
    })

    it('rejects unauthenticated access to payment-status', async () => {
      mockCurrentCitizen = null
      mockCurrentUser = null

      const req = new NextRequest('http://localhost:3000/api/citizen/payment-status')
      const res = await paymentStatusGet(req)
      expect(res.status).toBe(401)
    })

    it('single claim endpoint GET /api/citizen/claims/[id]/payment-status enforces ownership', async () => {
      mockCurrentCitizen = {
        id: 'cit-attacker',
        full_name: 'Attacker Citizen',
        pan_hash: 'pan-hash-attacker',
      }

      vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
        id: 'claim-victim',
        claim_code: 'CLM-VICTIM',
        citizen_id_hash: 'pan-hash-victim', // Does not match attacker
        bank_account_number: '987654321',
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/claims/claim-victim/payment-status')
      const ctx = { params: Promise.resolve({ id: 'claim-victim' }) }
      const res = await claimPaymentStatusGet(req, ctx)
      expect(res.status).toBe(403)
      const data = await res.json()
      expect(data.error).toMatch(/does not belong to authenticated citizen/i)
    })
  })

  describe('3.6 Plaintext PAN and Bank Account Minimization (Masking)', () => {
    it('GET /api/citizen/claims returns masked PAN and masked bank account, stripping cleartext', async () => {
      mockCurrentCitizen = {
        id: 'cit-100',
        full_name: 'Sample Citizen',
        pan_hash: 'pan-hash-100',
        pan_last4: '4321',
      }

      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        {
          id: 'claim-abc',
          claim_code: 'CLM-ABC',
          claimant_name: 'Sample Citizen',
          bank_name: 'Punjab National Bank',
          bank_account_number: '998877665544',
          bank_ifsc: 'PUNB0123456',
          form_i_claim_plot: [],
        } as any,
      ])

      const res = await citizenClaimsGet()
      expect(res.status).toBe(200)

      const data = await res.json()
      expect(Array.isArray(data)).toBe(true)
      const item = data[0]

      expect(item.pan_number_masked).toBe('•••• 4321')
      expect(item.account_number_mask).toBe('•••• 5544')
      expect(item.bank_account_number).toBeUndefined()
      expect(item.pan_number).toBeUndefined()
    })

    it('GET /api/claims in citizen context uses DB-level findByCitizen and strips cleartext bank account and PAN', async () => {
      const { claimRepository } = await import('@/infrastructure/di/Container')
      mockCurrentCitizen = {
        id: 'cit-200',
        full_name: 'Citizen 200',
        pan_hash: 'pan-hash-200',
        pan_last4: '9988',
      }
      mockCurrentUser = null

      vi.mocked(claimRepository.findByCitizen).mockResolvedValue([
        {
          id: 'claim-200',
          claim_code: 'CLM-200',
          citizen_id_hash: 'pan-hash-200',
          pan_number: 'CITIZ9988X',
          bank_account_number: '111122223333',
          meta: JSON.stringify({ pan: 'CITIZ9988X', note: 'test' }),
        },
      ])

      const req = new NextRequest('http://localhost:3000/api/claims')

      const res = await claimsGet(req)
      expect(res.status).toBe(200)
      expect(claimRepository.findByCitizen).toHaveBeenCalledTimes(1)
      expect(mockGetClaimsUseCase.execute).not.toHaveBeenCalled()

      const data = await res.json()
      const item = data[0]

      expect(item.pan_number_masked).toBe('•••• 988X')
      expect(item.account_number_mask).toBe('•••• 3333')
      expect(item.bank_account_number).toBeUndefined()
      expect(item.pan_number).toBeUndefined()

      // Plaintext PAN stripped from meta JSON
      if (item.meta) {
        const parsedMeta = JSON.parse(item.meta)
        expect(parsedMeta.pan).toBeUndefined()
      }
    })
  })
})
