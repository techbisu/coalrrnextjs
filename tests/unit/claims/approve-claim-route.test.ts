import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Ok, Fail } from '@/core/result/Result'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockResolvedValue({
    success: true,
    user: { id: 'officer-1', roles: ['legal_officer'] },
  }),
}))

const mockApproveClaimUseCase = {
  execute: vi.fn(),
}

vi.mock('@/infrastructure/di/Container', () => ({
  approveClaimUseCase: {
    execute: (...args: any[]) => mockApproveClaimUseCase.execute(...args),
  },
}))

import { POST } from '@/app/api/claims/[id]/approve-claim/route'

describe('POST /api/claims/[id]/approve-claim', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockApproveClaimUseCase.execute.mockResolvedValue(
      Ok({
        success: true,
        claim_id: 'claim-123',
        claim_code: 'CLM-001',
        owner_id: 'owner-456',
        ecl_approval_status: 'APPROVED',
        bank_account_created: true,
        land_owner_created: true,
      })
    )
  })

  it('approves claim successfully when request body is empty / omitted', async () => {
    // NextRequest with no body (simulating fetch('/api/claims/claim-123/approve-claim', { method: 'POST' }))
    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/approve-claim', {
      method: 'POST',
    })

    const ctx = { params: Promise.resolve({ id: 'claim-123' }) }
    const res = await POST(req, ctx)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.claim_id).toBe('claim-123')
    expect(mockApproveClaimUseCase.execute).toHaveBeenCalledWith({
      claim_id: 'claim-123',
      approved_by: 'officer-1',
      heir_verified: undefined,
    })
  })

  it('approves claim successfully with empty JSON object body', async () => {
    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/approve-claim', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json' },
    })

    const ctx = { params: Promise.resolve({ id: 'claim-123' }) }
    const res = await POST(req, ctx)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(mockApproveClaimUseCase.execute).toHaveBeenCalledWith({
      claim_id: 'claim-123',
      approved_by: 'officer-1',
      heir_verified: undefined,
    })
  })

  it('approves claim successfully with remarks and heir_verified', async () => {
    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/approve-claim', {
      method: 'POST',
      body: JSON.stringify({ remarks: 'Title verified by BLRO', heir_verified: true }),
      headers: { 'Content-Type': 'application/json' },
    })

    const ctx = { params: Promise.resolve({ id: 'claim-123' }) }
    const res = await POST(req, ctx)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(mockApproveClaimUseCase.execute).toHaveBeenCalledWith({
      claim_id: 'claim-123',
      approved_by: 'officer-1',
      heir_verified: true,
    })
  })

  it('returns 400 Bad Request when JSON is malformed without crashing with 500', async () => {
    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/approve-claim', {
      method: 'POST',
      body: '{ malformed json',
      headers: { 'Content-Type': 'application/json' },
    })

    const ctx = { params: Promise.resolve({ id: 'claim-123' }) }
    const res = await POST(req, ctx)
    const json = await res.json()

    expect(res.status).toBe(400)
    expect(json.error).toBe('Invalid JSON body')
    expect(mockApproveClaimUseCase.execute).not.toHaveBeenCalled()
  })

  it('returns 400 Bad Request when payload violates schema', async () => {
    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/approve-claim', {
      method: 'POST',
      body: JSON.stringify({ heir_verified: 'not_a_boolean' }),
      headers: { 'Content-Type': 'application/json' },
    })

    const ctx = { params: Promise.resolve({ id: 'claim-123' }) }
    const res = await POST(req, ctx)
    const json = await res.json()

    expect(res.status).toBe(400)
    expect(json.error).toBe('Invalid request body')
    expect(mockApproveClaimUseCase.execute).not.toHaveBeenCalled()
  })

  it('returns 400 Bad Request when use case returns failure', async () => {
    mockApproveClaimUseCase.execute.mockResolvedValue(Fail('Claim not found or already processed'))

    const req = new NextRequest('http://localhost:3000/api/claims/claim-123/approve-claim', {
      method: 'POST',
    })

    const ctx = { params: Promise.resolve({ id: 'claim-123' }) }
    const res = await POST(req, ctx)
    const json = await res.json()

    expect(res.status).toBe(400)
    expect(json.error).toBe('Claim not found or already processed')
  })
})
