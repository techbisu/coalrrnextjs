import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { UpdateDraftClaimUseCase } from '@/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

const {
  mockGetCurrentUser,
  mockGetCurrentCitizen,
  mockCanAny,
  mockFindById,
  mockUpdate,
  mockFindByCitizen,
  mockFindCitizenAccountById,
  mockGetClaimsExecute,
} = vi.hoisted(() => ({
  mockGetCurrentUser: vi.fn(),
  mockGetCurrentCitizen: vi.fn(),
  mockCanAny: vi.fn(),
  mockFindById: vi.fn(),
  mockUpdate: vi.fn(),
  mockFindByCitizen: vi.fn(),
  mockFindCitizenAccountById: vi.fn(),
  mockGetClaimsExecute: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: mockGetCurrentUser,
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: mockGetCurrentCitizen,
}))

vi.mock('@/infrastructure/di/Container', async (importOriginal) => {
  const actual = await importOriginal<any>()
  const repo = {
    findById: (...args: any[]) => mockFindById(...args),
    update: (...args: any[]) => mockUpdate(...args),
    findByCitizen: (...args: any[]) => mockFindByCitizen(...args),
    findCitizenAccountById: (...args: any[]) => mockFindCitizenAccountById(...args),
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
      canAny: (...args: any[]) => mockCanAny(...args),
    },
    Container: {
      ...actual.Container,
      authService: {
        can: vi.fn(),
        canAny: (...args: any[]) => mockCanAny(...args),
      },
    },
  }
})

import { GET as getClaimsList } from '@/app/api/claims/route'
import { PATCH as patchClaim, PUT as putClaim } from '@/app/api/claims/[id]/route'
import { GET as getEmploymentList } from '@/app/api/employment/route'
import {
  GET as getDisbursementOrders,
  POST as postDisbursementOrder,
} from '@/app/api/disbursement/orders/route'
import { GET as getDocInstances } from '@/app/api/document-engine/instances/route'
import { GET as getProjects, POST as postProject } from '@/app/api/projects/route'
import {
  GET as getProjectById,
  PATCH as patchProjectById,
  DELETE as deleteProjectById,
} from '@/app/api/projects/[id]/route'

const CITIZEN_A_PAN = 'ABCDE1234F'
const CITIZEN_B_PAN = 'WXYZK5678M'

const citizenA = {
  id: 'cit-a-1',
  name: 'Citizen A',
  full_name: 'Citizen A',
  pan_hash: IdentityCryptoService.hashPAN(CITIZEN_A_PAN)!,
  pan_last4: '234F',
  pan_number: CITIZEN_A_PAN,
  kyc_status: 'VERIFIED',
  status: 'ACTIVE',
  owner_id: 'owner-a-1',
}

const citizenBClaim = {
  id: 'claim-b-1',
  claim_code: 'FORM1-2026-00099',
  citizen_id: 'cit-b-2',
  citizen_id_hash: IdentityCryptoService.hashPAN(CITIZEN_B_PAN)!,
  entry_by: 'cit-b-2',
  owner_id: 'owner-b-2',
  state: CLAIM_STATES.DRAFTING,
  ecl_approval_status: 'PENDING',
  signed_form_i_doc_id: null,
}

const citizenADraftClaim = {
  id: 'claim-a-1',
  claim_code: 'FORM1-2026-00011',
  citizen_id: citizenA.id,
  citizen_id_hash: citizenA.pan_hash,
  entry_by: citizenA.id,
  owner_id: citizenA.owner_id,
  state: CLAIM_STATES.DRAFTING,
  ecl_approval_status: 'PENDING',
  signed_form_i_doc_id: null,
}

describe('Plan 15.05 — Portal Separation, Cross-Citizen IDOR & Enumeration Closure', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCurrentUser.mockResolvedValue(null)
    mockGetCurrentCitizen.mockResolvedValue(null)
    mockCanAny.mockResolvedValue(false)
    mockUpdate.mockImplementation(async (id: string, data: any) => ({ id, ...data }))
  })

  describe('Cross-Citizen IDOR & Protected Field / Post-DRAFTING Guards on PATCH/PUT /api/claims/[id]', () => {
    it('rejects cross-citizen PATCH and PUT on another citizen claim with 403 and never calls update()', async () => {
      mockGetCurrentCitizen.mockResolvedValue(citizenA)
      mockFindById.mockResolvedValue(citizenBClaim)
      const ctx = { params: Promise.resolve({ id: citizenBClaim.id }) }

      const patchRes = await patchClaim(
        new NextRequest('http://localhost:3000/api/claims/claim-b-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ claimant_name: 'Attacker Overwrite' }),
        }),
        ctx
      )
      expect(patchRes.status).toBe(403)

      const putRes = await putClaim(
        new NextRequest('http://localhost:3000/api/claims/claim-b-1', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signed_form_i_doc_id: 'doc-hijack-1' }),
        }),
        ctx
      )
      expect(putRes.status).toBe(403)
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it.each([
      CLAIM_STATES.UNIT_SUBMITTED,
      CLAIM_STATES.PUBLISHED,
      CLAIM_STATES.PAID,
    ])('rejects Citizen A PATCH on own claim in post-DRAFTING state %s with 400', async (lockedState) => {
      mockGetCurrentCitizen.mockResolvedValue(citizenA)
      mockFindById.mockResolvedValue({ ...citizenADraftClaim, state: lockedState })
      const ctx = { params: Promise.resolve({ id: citizenADraftClaim.id }) }

      const res = await patchClaim(
        new NextRequest('http://localhost:3000/api/claims/claim-a-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ claimant_name: 'Late Mutation' }),
        }),
        ctx
      )

      expect(res.status).toBe(400)
      expect(mockUpdate).not.toHaveBeenCalled()
    })

    it.each([
      { pan_hash: 'forged-pan-hash' },
      { citizen_id_hash: 'forged-cid-hash' },
      { state: 'APPROVED' },
      { ecl_approval_status: 'APPROVED' },
      { entry_by: 'staff-spoof' },
    ])('rejects protected field mutation %j on PATCH /api/claims/[id] with 400', async (protectedPayload) => {
      mockGetCurrentCitizen.mockResolvedValue(citizenA)
      mockFindById.mockResolvedValue(citizenADraftClaim)
      const ctx = { params: Promise.resolve({ id: citizenADraftClaim.id }) }

      const res = await patchClaim(
        new NextRequest('http://localhost:3000/api/claims/claim-a-1', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(protectedPayload),
        }),
        ctx
      )

      expect(res.status).toBe(400)
      expect(mockUpdate).not.toHaveBeenCalled()
    })
  })

  describe('Staff-Only Endpoint Enumeration Block for Citizens (403 Forbidden)', () => {
    it('blocks verified citizen sessions with 403 across employment, disbursement, doc-engine instances, and projects', async () => {
      mockGetCurrentCitizen.mockResolvedValue(citizenA)
      mockGetCurrentUser.mockResolvedValue(null)

      const checks: Array<[string, () => Promise<Response>]> = [
        ['GET /api/employment', () => getEmploymentList(new NextRequest('http://localhost:3000/api/employment'))],
        [
          'GET /api/disbursement/orders',
          () =>
            getDisbursementOrders(
              new NextRequest('http://localhost:3000/api/disbursement/orders?proposal_id=prop-1')
            ),
        ],
        [
          'POST /api/disbursement/orders',
          () =>
            postDisbursementOrder(
              new NextRequest('http://localhost:3000/api/disbursement/orders', {
                method: 'POST',
                body: JSON.stringify({ proposal_id: 'prop-1' }),
              })
            ),
        ],
        [
          'GET /api/document-engine/instances',
          () =>
            getDocInstances(
              new NextRequest('http://localhost:3000/api/document-engine/instances?template_code=FORM_II')
            ),
        ],
        ['GET /api/projects', () => getProjects(new NextRequest('http://localhost:3000/api/projects'))],
        [
          'POST /api/projects',
          () =>
            postProject(
              new NextRequest('http://localhost:3000/api/projects', {
                method: 'POST',
                body: JSON.stringify({ projNm: 'Injected Project' }),
              })
            ),
        ],
        [
          'GET /api/projects/[id]',
          () =>
            getProjectById(new NextRequest('http://localhost:3000/api/projects/PRJ-1'), {
              params: Promise.resolve({ id: 'PRJ-1' }),
            }),
        ],
        [
          'PATCH /api/projects/[id]',
          () =>
            patchProjectById(
              new NextRequest('http://localhost:3000/api/projects/PRJ-1', {
                method: 'PATCH',
                body: JSON.stringify({ projNm: 'Tampered' }),
              }),
              { params: Promise.resolve({ id: 'PRJ-1' }) }
            ),
        ],
        [
          'DELETE /api/projects/[id]',
          () =>
            deleteProjectById(
              new NextRequest('http://localhost:3000/api/projects/PRJ-1', { method: 'DELETE' }),
              { params: Promise.resolve({ id: 'PRJ-1' }) }
            ),
        ],
      ]

      for (const [label, run] of checks) {
        const res = await run()
        expect([label, res.status]).toEqual([label, 403])
      }
    })
  })

  describe('GET /api/claims Referer Spoofing Immunity & Visible DB Error Propagation', () => {
    it('ignores spoofed Referer: http://evil.test/citizen for unauthenticated (401) and staff (staff query) callers', async () => {
      // Unauthenticated caller with spoofed /citizen referer -> 401
      const unauthRes = await getClaimsList(
        new NextRequest('http://localhost:3000/api/claims', {
          headers: { referer: 'http://evil.test/citizen' },
        })
      )
      expect(unauthRes.status).toBe(401)
      expect(mockFindByCitizen).not.toHaveBeenCalled()

      // Staff caller with spoofed /citizen referer -> routed strictly to staff getClaimsUseCase
      mockGetCurrentUser.mockResolvedValue({
        id: 'staff-lre-1',
        name: 'LRE Officer',
        roles: ['Land Officer LRE'],
        permissions: ['claim.view'],
      })
      mockCanAny.mockResolvedValue(true)
      mockGetClaimsExecute.mockResolvedValue({
        isSuccess: true,
        value: [{ id: 'staff-claim-1', claim_code: 'CLM-STAFF-1' }],
      })

      const staffRes = await getClaimsList(
        new NextRequest('http://localhost:3000/api/claims', {
          headers: { referer: 'http://evil.test/citizen' },
        })
      )
      expect(staffRes.status).toBe(200)
      expect(mockGetClaimsExecute).toHaveBeenCalledTimes(1)
      expect(mockFindByCitizen).not.toHaveBeenCalled()
    })

    it('fails visibly with 500 when DB enrichment in findByCitizen rejects instead of swallowing errors', async () => {
      mockGetCurrentCitizen.mockResolvedValue(citizenA)
      mockFindByCitizen.mockRejectedValue(new Error('DB enrichment query failure'))

      const res = await getClaimsList(new NextRequest('http://localhost:3000/api/claims'))
      expect(res.status).toBe(500)
      const json = await res.json()
      expect(json.error).toBe('Failed to load claims')
    })
  })
})
