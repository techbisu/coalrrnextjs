import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Ok } from '@/core/result/Result'

const {
  mockGetCurrentCitizen,
  mockGetCurrentUser,
  mockAuthCanAny,
  mockGetClaimsExecute,
  mockFindById,
  mockFindByCitizen,
  mockFindCitizenAccountById,
  mockUpdateClaim,
} = vi.hoisted(() => ({
  mockGetCurrentCitizen: vi.fn(),
  mockGetCurrentUser: vi.fn(),
  mockAuthCanAny: vi.fn(),
  mockGetClaimsExecute: vi.fn(),
  mockFindById: vi.fn(),
  mockFindByCitizen: vi.fn(),
  mockFindCitizenAccountById: vi.fn(),
  mockUpdateClaim: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: (...args: any[]) => mockGetCurrentCitizen(...args),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: (...args: any[]) => mockGetCurrentUser(...args),
}))

vi.mock('@/infrastructure/di/Container', async () => {
  const { UpdateDraftClaimUseCase } = await import(
    '@/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase'
  )
  const claimRepoMock = {
    findById: (...args: any[]) => mockFindById(...args),
    findByCitizen: (...args: any[]) => mockFindByCitizen(...args),
    findCitizenAccountById: (...args: any[]) => mockFindCitizenAccountById(...args),
    update: (...args: any[]) => mockUpdateClaim(...args),
  }
  return {
    authService: {
      can: vi.fn(),
      canAny: (...args: any[]) => mockAuthCanAny(...args),
    },
    claimRepository: claimRepoMock,
    getClaimsUseCase: {
      execute: (...args: any[]) => mockGetClaimsExecute(...args),
    },
    submitClaimUseCase: { execute: vi.fn() },
    updateDraftClaimUseCase: new UpdateDraftClaimUseCase(claimRepoMock as any),
    Container: {
      auditService: { logCustomAction: vi.fn() },
    },
  }
})

import { GET as listClaims } from '@/app/api/claims/route'
import { GET as getClaim, PATCH as patchClaim, PUT as putClaim } from '@/app/api/claims/[id]/route'
import { UpdateDraftClaimUseCase } from '@/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase'
import { CLAIM_STATES } from '@/core/config/claims.config'

describe('Plan 15.02: /api/claims & /api/claims/[id] Cross-Citizen IDOR & State Guards', () => {
  const attackerCitizen = {
    id: 'cit-attacker',
    name: 'Attacker',
    full_name: 'Attacker',
    pan_hash: 'hash-attacker',
    pan_last4: '0001',
    pan_number: 'ATTAC0001A',
    kyc_status: 'VERIFIED',
    status: 'ACTIVE',
    owner_id: 'own-attacker',
  }

  const ownerCitizen = {
    id: 'cit-owner',
    name: 'Victim Owner',
    full_name: 'Victim Owner',
    pan_hash: 'hash-owner',
    pan_last4: '9999',
    pan_number: 'VICTM9999Z',
    kyc_status: 'VERIFIED',
    status: 'ACTIVE',
    owner_id: 'own-victim',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCurrentCitizen.mockResolvedValue(null)
    mockGetCurrentUser.mockResolvedValue(null)
    mockAuthCanAny.mockResolvedValue(false)
    mockFindCitizenAccountById.mockResolvedValue(null)
  })

  it('GET /api/claims ignores spoofable Referer header for staff users and calls staff getClaimsUseCase', async () => {
    mockGetCurrentCitizen.mockResolvedValue(null)
    mockGetCurrentUser.mockResolvedValue({
      id: 'staff-1',
      name: 'Land Officer',
      roles: ['Land Officer LRE'],
      permissions: ['claim.view'],
      tenant_id: 'ecl',
    })
    mockAuthCanAny.mockResolvedValue(true)
    mockGetClaimsExecute.mockResolvedValue(Ok([{ id: 'clm-1', claim_code: 'CLM-1' }]))

    const req = new NextRequest('http://localhost:3000/api/claims', {
      headers: { referer: 'http://localhost:3000/citizen/claims' },
    })
    const res = await listClaims(req)

    expect(res.status).toBe(200)
    expect(mockGetClaimsExecute).toHaveBeenCalledTimes(1)
    expect(mockFindByCitizen).not.toHaveBeenCalled()
  })

  it('GET /api/claims/[id] denies cross-citizen read with 403 Forbidden', async () => {
    mockGetCurrentCitizen.mockResolvedValue(attackerCitizen)
    mockFindById.mockResolvedValue({
      id: 'clm-victim',
      citizen_id: 'cit-owner',
      citizen_id_hash: 'hash-owner',
      entry_by: 'cit-owner',
      owner_id: 'own-victim',
      state: CLAIM_STATES.DRAFTING,
    })

    const res = await getClaim(new NextRequest('http://localhost:3000/api/claims/clm-victim'), {
      params: Promise.resolve({ id: 'clm-victim' }),
    })

    expect(res.status).toBe(403)
  })

  it('PATCH & PUT /api/claims/[id] block cross-citizen overwrite IDOR with 403 Forbidden', async () => {
    mockGetCurrentCitizen.mockResolvedValue(attackerCitizen)
    mockFindById.mockResolvedValue({
      id: 'clm-victim',
      citizen_id: 'cit-owner',
      citizen_id_hash: 'hash-owner',
      entry_by: 'cit-owner',
      owner_id: 'own-victim',
      state: CLAIM_STATES.DRAFTING,
    })

    for (const method of ['PATCH', 'PUT'] as const) {
      const handler = method === 'PATCH' ? patchClaim : putClaim
      const req = new NextRequest('http://localhost:3000/api/claims/clm-victim', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bank_account_number: '999988887777' }),
      })
      const res = await handler(req, { params: Promise.resolve({ id: 'clm-victim' }) })
      expect(res.status).toBe(403)
      expect(mockUpdateClaim).not.toHaveBeenCalled()
    }
  })

  it('PATCH /api/claims/[id] rejects forbidden ownership/state/identity fields via strict Zod schema (400)', async () => {
    mockGetCurrentCitizen.mockResolvedValue(ownerCitizen)

    for (const payload of [
      { citizen_id: 'cit-attacker' },
      { citizen_id_hash: 'hash-attacker' },
      { state: 'APPROVED_FOR_COMPENSATION' },
      { ecl_approval_status: 'APPROVED' },
      { entry_by: 'cit-attacker' },
    ]) {
      const req = new NextRequest('http://localhost:3000/api/claims/clm-owner', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const res = await patchClaim(req, { params: Promise.resolve({ id: 'clm-owner' }) })
      expect(res.status).toBe(400)
      expect(mockUpdateClaim).not.toHaveBeenCalled()
    }
  })

  it('PUT /api/claims/[id] rejects post-draft claim mutations with 400 locked', async () => {
    mockGetCurrentCitizen.mockResolvedValue(ownerCitizen)
    mockFindById.mockResolvedValue({
      id: 'clm-owner',
      citizen_id: 'cit-owner',
      citizen_id_hash: 'hash-owner',
      entry_by: 'cit-owner',
      state: CLAIM_STATES.UNIT_SUBMITTED,
      signed_form_i_doc_id: 'doc-signed-1',
    })

    const req = new NextRequest('http://localhost:3000/api/claims/clm-owner', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimant_name: 'Tampered Name' }),
    })
    const res = await putClaim(req, { params: Promise.resolve({ id: 'clm-owner' }) })

    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('locked')
    expect(mockUpdateClaim).not.toHaveBeenCalled()
  })

  it('PUT /api/claims/[id] allows owner to update draft claim and upload signed_form_i_doc_id once', async () => {
    mockGetCurrentCitizen.mockResolvedValue(ownerCitizen)
    mockFindById.mockResolvedValue({
      id: 'clm-owner',
      citizen_id: 'cit-owner',
      citizen_id_hash: 'hash-owner',
      entry_by: 'cit-owner',
      state: CLAIM_STATES.DRAFTING,
      signed_form_i_doc_id: null,
    })
    mockUpdateClaim.mockResolvedValue({ id: 'clm-owner' })

    const req = new NextRequest('http://localhost:3000/api/claims/clm-owner', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signed_form_i_doc_id: 'file-signed-form-i-1' }),
    })
    const res = await putClaim(req, { params: Promise.resolve({ id: 'clm-owner' }) })

    expect(res.status).toBe(200)
    expect(mockUpdateClaim).toHaveBeenCalledWith('clm-owner', {
      signed_form_i_doc_id: 'file-signed-form-i-1',
    })
  })

  it('UpdateDraftClaimUseCase enforces ownership and state guard even if called directly', async () => {
    const useCase = new UpdateDraftClaimUseCase({
      findById: vi.fn().mockResolvedValue({
        id: 'clm-1',
        citizen_id: 'cit-owner',
        citizen_id_hash: 'hash-owner',
        state: CLAIM_STATES.DRAFTING,
      }),
      update: vi.fn(),
    } as any)

    const result = await useCase.execute({
      id: 'clm-1',
      body: { present_address: 'New Addr' },
      actor: { id: 'cit-attacker', isCitizen: true, panHash: 'hash-attacker' },
    })

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('Forbidden')
  })
})
