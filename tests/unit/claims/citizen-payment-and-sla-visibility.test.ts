import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { CitizenCapabilitiesService } from '@/application/services/citizen/CitizenCapabilitiesService'

const { mockCitizen, mockUser, mockDb } = vi.hoisted(() => ({
  mockCitizen: { value: null as any },
  mockUser: { value: null as any },
  mockDb: {
    account: { findUnique: vi.fn() },
    form_i_claim: { findMany: vi.fn(), findUnique: vi.fn() },
    order_line: { findMany: vi.fn(), findFirst: vi.fn() },
    order: { findMany: vi.fn() },
  },
}))

vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(() => Promise.resolve(mockCitizen.value)),
}))
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(() => Promise.resolve(mockUser.value)),
}))

import { GET as getCitizenPaymentStatuses } from '@/app/api/citizen/payment-status/route'
import { GET as getSingleClaimPaymentStatus } from '@/app/api/citizen/claims/[id]/payment-status/route'

describe('Citizen payment status & 21-day SLA visibility gates', () => {
  const citizen = {
    id: 'cit-1',
    name: 'Citizen One',
    full_name: 'Citizen One',
    pan_hash: 'hash-cit-1',
    pan_last4: '1234',
    kyc_status: 'VERIFIED',
    status: 'ACTIVE',
    owner_id: 'own-1',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockCitizen.value = citizen
    mockUser.value = null
    mockDb.account.findUnique.mockResolvedValue(null)
    mockDb.order_line.findMany.mockResolvedValue([])
    mockDb.order_line.findFirst.mockResolvedValue(null)
    mockDb.order.findMany.mockResolvedValue([])
  })

  it('returns disbursement_status: null for newly submitted claims without an approved/published payroll award or order, and never leaks orders from other claims', async () => {
    mockDb.form_i_claim.findMany.mockResolvedValue([
      {
        id: 'claim-new',
        claim_code: 'FORM1-2026-00017',
        state: CLAIM_STATES.UNIT_SUBMITTED,
        citizen_id: citizen.id,
        citizen_id_hash: citizen.pan_hash,
        bank_name: 'SBI',
        bank_account_number: '123456789012',
        bank_ifsc: 'SBIN0000001',
        compensation_payroll_line: [],
      },
      {
        id: 'claim-draft-payroll',
        claim_code: 'FORM1-2026-00018',
        state: CLAIM_STATES.TITLE_CLEARED,
        citizen_id: citizen.id,
        citizen_id_hash: citizen.pan_hash,
        bank_name: 'SBI',
        bank_account_number: '123456789012',
        bank_ifsc: 'SBIN0000001',
        compensation_payroll_line: [
          {
            total_award: 500000,
            compensation_payroll: { state: WORKFLOW_STAGE.DRAFTING, award_no: null },
          },
        ],
      },
      {
        id: 'claim-paid',
        claim_code: 'FORM1-2026-00001',
        state: CLAIM_STATES.PAID,
        citizen_id: citizen.id,
        citizen_id_hash: citizen.pan_hash,
        bank_name: 'SBI',
        bank_account_number: '123456789012',
        bank_ifsc: 'SBIN0000001',
        compensation_payroll_line: [
          {
            total_award: 900000,
            compensation_payroll: { state: WORKFLOW_STAGE.AWARD_PUBLISHED, award_no: 'AWD-1' },
          },
        ],
      },
    ])

    // Unrelated order belonging only to claim-paid
    mockDb.order_line.findMany.mockResolvedValue([
      {
        claim_id: 'claim-paid',
        order: {
          status: 'PAID',
          rtgs_status: 'SUCCESS',
          total_amount: 900000,
          order_no: 'ORD-001',
        },
      },
    ])
    mockDb.order.findMany.mockResolvedValue([
      {
        status: 'PAID',
        rtgs_status: 'SUCCESS',
        total_amount: 900000,
        order_no: 'ORD-001',
        order_line: [{ claim_id: 'claim-paid' }],
      },
    ])

    const res = await getCitizenPaymentStatuses(new NextRequest('http://localhost/api/citizen/payment-status'))
    expect(res.status).toBe(200)
    const body = await res.json()

    const byId = new Map<string, any>(body.map((x: any) => [x.claim_id, x]))
    expect(byId.get('claim-new')?.disbursement_status).toBeNull()
    expect(byId.get('claim-new')?.total_award).toBe(0)

    expect(byId.get('claim-draft-payroll')?.disbursement_status).toBeNull()
    expect(byId.get('claim-draft-payroll')?.total_award).toBe(0)

    expect(byId.get('claim-paid')?.disbursement_status).toBe('PAID')
    expect(byId.get('claim-paid')?.total_award).toBe(900000)
  })

  it('single-claim payment-status returns null status before award/order and returns PENDING once award is published', async () => {
    mockDb.form_i_claim.findUnique.mockResolvedValue({
      id: 'claim-new',
      claim_code: 'FORM1-2026-00017',
      state: CLAIM_STATES.UNIT_SUBMITTED,
      citizen_id: citizen.id,
      citizen_id_hash: citizen.pan_hash,
      bank_name: 'SBI',
      bank_account_number: '123456789012',
      bank_ifsc: 'SBIN0000001',
      compensation_payroll_line: [],
    })

    const res1 = await getSingleClaimPaymentStatus(
      new NextRequest('http://localhost/api/citizen/claims/claim-new/payment-status'),
      { params: Promise.resolve({ id: 'claim-new' }) }
    )
    expect(res1.status).toBe(200)
    const json1 = await res1.json()
    expect(json1.disbursement_status).toBeNull()
    expect(json1.total_award).toBe(0)

    mockDb.form_i_claim.findUnique.mockResolvedValue({
      id: 'claim-awarded',
      claim_code: 'FORM1-2026-00019',
      state: CLAIM_STATES.PAYMENT_ELIGIBLE,
      citizen_id: citizen.id,
      citizen_id_hash: citizen.pan_hash,
      bank_name: 'SBI',
      bank_account_number: '123456789012',
      bank_ifsc: 'SBIN0000001',
      compensation_payroll_line: [
        {
          total_award: 750000,
          compensation_payroll: { state: WORKFLOW_STAGE.AWARD_PUBLISHED, award_no: 'AWD-2' },
        },
      ],
    })

    const res2 = await getSingleClaimPaymentStatus(
      new NextRequest('http://localhost/api/citizen/claims/claim-awarded/payment-status'),
      { params: Promise.resolve({ id: 'claim-awarded' }) }
    )
    expect(res2.status).toBe(200)
    const json2 = await res2.json()
    expect(json2.disbursement_status).toBe('PENDING')
    expect(json2.total_award).toBe(750000)
  })

  it('CitizenCapabilitiesService hides 21-day SLA window until claim reaches PUBLISHED / post-publication state', async () => {
    const futureDate = new Date(Date.now() + 15 * 86400000)
    const svc = new CitizenCapabilitiesService(
      {} as any,
      {
        findByCitizen: vi.fn().mockResolvedValue([
          {
            id: 'c-submitted',
            claim_code: 'FORM1-2026-00017',
            state: CLAIM_STATES.UNIT_SUBMITTED,
            submitted_at: new Date(),
            transparency_window_ends_at: futureDate,
            form_i_claim_plot: [],
          },
          {
            id: 'c-published',
            claim_code: 'FORM1-2026-00018',
            state: CLAIM_STATES.PUBLISHED,
            submitted_at: new Date(),
            transparency_window_ends_at: futureDate,
            form_i_claim_plot: [],
          },
        ]),
      },
      { findByOwnerId: vi.fn().mockResolvedValue([]) },
      { findByCitizen: vi.fn().mockResolvedValue([]) }
    )

    const result = await svc.getCapabilities(citizen as any)
    const submitted = result.capabilities.claims.find((c) => c.id === 'c-submitted')
    const published = result.capabilities.claims.find((c) => c.id === 'c-published')

    expect(submitted?.transparency_window_ends_at).toBeNull()
    expect(submitted?.daysRemaining).toBeNull()

    expect(published?.transparency_window_ends_at).toBe(futureDate.toISOString())
    expect(published?.daysRemaining).toBeGreaterThan(0)
  })
})
