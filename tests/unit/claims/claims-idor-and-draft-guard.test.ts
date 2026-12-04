import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { UpdateDraftClaimUseCase } from '@/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

let mockCurrentUser: any = null
let mockCurrentCitizen: any = null
const mockFindById = vi.fn()
const mockUpdate = vi.fn()
const mockFindByCitizen = vi.fn()
const mockGetClaimsExecute = vi.fn()

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(() => Promise.resolve(mockCurrentUser)),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(() => Promise.resolve(mockCurrentCitizen)),
}))

vi.mock('@/infrastructure/di/Container', async (importOriginal) => {
  const actual = await importOriginal<any>()
  const repo = {
    findById: (...args: any[]) => mockFindById(...args),
    update: (...args: any[]) => mockUpdate(...args),
    findByCitizen: (...args: any[]) => mockFindByCitizen(...args),
  }
  return {
    ...actual,
    claimRepository: repo,
    updateDraftClaimUseCase: new UpdateDraftClaimUseCase(repo as any),
    getClaimsUseCase: {
      execute: (...args: any[]) => mockGetClaimsExecute(...args),
    },
    authService: {
      can: vi.fn(),
      canAny: vi.fn(),
    },
  }
})

import { GET as claimGet, PATCH as claimPatch, PUT as claimPut } from '@/app/api/claims/[id]/route'
import { GET as claimsListGet } from '@/app/api/claims/route'
import { authService } from '@/infrastructure/di/Container'

describe('Plan 15.02 Claims IDOR Closure, Draft State Guard & Dual-Realm Separation', () => {
  const citizenOwner = {
    id: 'cit-owner-1',
    name: 'Owner Citizen',
    full_name: 'Owner Citizen',
    pan_hash: 'hash-owner-1',
    pan_last4: '1111',
    pan_number: 'OWNER1111A',
    owner_id: 'owner-rec-1',
  }

  const citizenAttacker = {
    id: 'cit-attacker-2',
    name: 'Attacker Citizen',
    full_name: 'Attacker Citizen',
    pan_hash: 'hash-attacker-2',
    pan_last4: '2222',
    pan_number: 'ATTAC2222B',
    owner_id: 'owner-rec-2',
  }

  const draftClaim = {
    id: 'claim-1',
    claim_code: 'FORM1-2026-00001',
    citizen_id: 'cit-owner-1',
    citizen_id_hash: 'hash-owner-1',
    entry_by: 'cit-owner-1',
    owner_id: 'owner-rec-1',
    state: CLAIM_STATES.DRAFTING,
    ecl_approval_status: 'PENDING',
    signed_form_i_doc_id: null,
    bank_account_number: '123456789012',
    pan_number: 'OWNER1111A',
    meta: JSON.stringify({ pan: 'OWNER1111A', note: 'draft' }),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentUser = null
    mockCurrentCitizen = null
    mockUpdate.mockImplementation(async (id: string, data: any) => ({ id, ...data }))
  })

  describe('UpdateDraftClaimUseCase defense-in-depth', () => {
    it('rejects cross-citizen update with Forbidden', async () => {
      const uc = new UpdateDraftClaimUseCase({
        findById: mockFindById,
        update: mockUpdate,
      } as any)
      mockFindById.mockResolvedValue(draftClaim)

      const res = await uc.execute({
        id: 'claim-1',
        body: { claimant_name: 'Hijacked Name' },
        actor: {
          id: citizenAttacker.id,
          isCitizen: true,
          panHash: citizenAttacker.pan_hash,
          ownerId: citizenAttacker.owner_id,
        },
      })

      expect(res.isFailure).toBe(true)
      expect(String(res.error)).toMatch(/^Forbidden/)
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it('rejects post-draft edits (UNIT_SUBMITTED, PUBLISHED, APPROVED) with Claim is locked', async () => {
      const uc = new UpdateDraftClaimUseCase({
        findById: mockFindById,
        update: mockUpdate,
      } as any)

      for (const state of [CLAIM_STATES.UNIT_SUBMITTED, CLAIM_STATES.PUBLISHED, CLAIM_STATES.PAID]) {
        mockFindById.mockResolvedValue({ ...draftClaim, state })
        const res = await uc.execute({
          id: 'claim-1',
          body: { claimant_name: 'Edited Post-Submit' },
          actor: {
            id: citizenOwner.id,
            isCitizen: true,
            panHash: citizenOwner.pan_hash,
            ownerId: citizenOwner.owner_id,
          },
        })
        expect(res.isFailure).toBe(true)
        expect(String(res.error)).toBe('Claim is locked and cannot be edited')
      }

      mockFindById.mockResolvedValue({
        ...draftClaim,
        state: CLAIM_STATES.DRAFTING,
        ecl_approval_status: WORKFLOW_STAGE.APPROVED,
      })
      const approvedRes = await uc.execute({
        id: 'claim-1',
        body: { claimant_name: 'Edited Approved' },
        actor: {
          id: citizenOwner.id,
          isCitizen: true,
          panHash: citizenOwner.pan_hash,
          ownerId: citizenOwner.owner_id,
        },
      })
      expect(approvedRes.isFailure).toBe(true)
      expect(String(approvedRes.error)).toBe('Claim is locked and cannot be edited')
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it('allows owner signed_form_i_doc_id upload once in DRAFTING and blocks overwrite once uploaded', async () => {
      const uc = new UpdateDraftClaimUseCase({
        findById: mockFindById,
        update: mockUpdate,
      } as any)

      mockFindById.mockResolvedValue(draftClaim)
      const okRes = await uc.execute({
        id: 'claim-1',
        body: { signed_form_i_doc_id: 'file-signed-1' },
        actor: {
          id: citizenOwner.id,
          isCitizen: true,
          panHash: citizenOwner.pan_hash,
          ownerId: citizenOwner.owner_id,
        },
      })
      expect(okRes.isSuccess).toBe(true)
      expect(mockUpdate).toHaveBeenCalledWith('claim-1', { signed_form_i_doc_id: 'file-signed-1' })

      mockUpdate.mockClear()
      mockFindById.mockResolvedValue({
        ...draftClaim,
        state: CLAIM_STATES.UNIT_SUBMITTED,
        signed_form_i_doc_id: 'file-signed-1',
      })
      const lockedRes = await uc.execute({
        id: 'claim-1',
        body: { signed_form_i_doc_id: 'file-signed-2' },
        actor: {
          id: citizenOwner.id,
          isCitizen: true,
          panHash: citizenOwner.pan_hash,
          ownerId: citizenOwner.owner_id,
        },
      })
      expect(lockedRes.isFailure).toBe(true)
      expect(String(lockedRes.error)).toBe('Claim is locked and cannot be edited')
      expect(mockUpdate).not.toHaveBeenCalled()
    })
  })

  describe('GET / PATCH / PUT /api/claims/[id]', () => {
    it('returns 403 when non-owner citizen attempts GET, PATCH, or PUT on another citizen claim', async () => {
      mockCurrentCitizen = citizenAttacker
      mockFindById.mockResolvedValue(draftClaim)

      const ctx = { params: Promise.resolve({ id: 'claim-1' }) }

      const getRes = await claimGet(new NextRequest('http://localhost/api/claims/claim-1'), ctx)
      expect(getRes.status).toBe(403)

      const patchRes = await claimPatch(
        new NextRequest('http://localhost/api/claims/claim-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ claimant_name: 'Tampered' }),
        }),
        ctx
      )
      expect(patchRes.status).toBe(403)

      const putRes = await claimPut(
        new NextRequest('http://localhost/api/claims/claim-1', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signed_form_i_doc_id: 'file-evil' }),
        }),
        ctx
      )
      expect(putRes.status).toBe(403)
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it('rejects immutable / privileged fields (state, citizen_id_hash, pan_hash, ecl_approval_status, entry_by) with 400', async () => {
      mockCurrentCitizen = citizenOwner
      mockFindById.mockResolvedValue(draftClaim)

      const ctx = { params: Promise.resolve({ id: 'claim-1' }) }
      const forbiddenBodies = [
        { state: 'APPROVED' },
        { citizen_id: 'other-citizen' },
        { citizen_id_hash: 'spoofed-hash' },
        { pan_hash: 'spoofed-hash' },
        { ecl_approval_status: 'APPROVED' },
        { entry_by: 'other-actor' },
      ]

      for (const payload of forbiddenBodies) {
        const res = await claimPatch(
          new NextRequest('http://localhost/api/claims/claim-1', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }),
          ctx
        )
        expect(res.status).toBe(400)
      }
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it('allows owner citizen to update draft claim and upload signed Form-I, and masks PII on GET', async () => {
      mockCurrentCitizen = citizenOwner
      mockFindById.mockResolvedValue(draftClaim)

      const ctx = { params: Promise.resolve({ id: 'claim-1' }) }

      const getRes = await claimGet(new NextRequest('http://localhost/api/claims/claim-1'), ctx)
      expect(getRes.status).toBe(200)
      const getJson = await getRes.json()
      expect(getJson.pan_number).toBeUndefined()
      expect(getJson.bank_account_number).toBeUndefined()
      expect(getJson.pan_number_masked).toBe('•••• 111A')
      expect(getJson.account_number_mask).toBe('•••• 9012')

      const putRes = await claimPut(
        new NextRequest('http://localhost/api/claims/claim-1', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signed_form_i_doc_id: 'file-signed-99' }),
        }),
        ctx
      )
      expect(putRes.status).toBe(200)
      expect(mockUpdate).toHaveBeenCalledWith('claim-1', { signed_form_i_doc_id: 'file-signed-99' })
    })
  })

  describe('GET /api/claims spoofable Referer removal & realm routing', () => {
    it('routes staff user with spoofed Referer: /citizen strictly to staff getClaimsUseCase', async () => {
      mockCurrentCitizen = null
      mockCurrentUser = {
        id: 'staff-1',
        name: 'Claims Officer',
        roles: ['Land Officer LRE'],
        permissions: ['claim.view'],
      }
      vi.mocked(authService.canAny).mockResolvedValue(true)
      mockGetClaimsExecute.mockResolvedValue({
        isSuccess: true,
        value: [{ id: 'claim-1', claim_code: 'CLM-1' }],
      })

      const req = new NextRequest('http://localhost/api/claims', {
        headers: { referer: 'http://localhost/citizen/claims' },
      })
      const res = await claimsListGet(req)
      expect(res.status).toBe(200)
      expect(mockGetClaimsExecute).toHaveBeenCalledTimes(1)
      expect(mockFindByCitizen).not.toHaveBeenCalled()
    })

    it('routes citizen session without Referer to DB-level findByCitizen and strips PII', async () => {
      mockCurrentCitizen = citizenOwner
      mockCurrentUser = null
      mockFindByCitizen.mockResolvedValue([draftClaim])

      const req = new NextRequest('http://localhost/api/claims')
      const res = await claimsListGet(req)
      expect(res.status).toBe(200)
      expect(mockFindByCitizen).toHaveBeenCalledTimes(1)
      expect(mockGetClaimsExecute).not.toHaveBeenCalled()

      const data = await res.json()
      expect(data).toHaveLength(1)
      expect(data[0].pan_number).toBeUndefined()
      expect(data[0].bank_account_number).toBeUndefined()
      expect(JSON.parse(data[0].meta).pan).toBeUndefined()
    })
  })
})
