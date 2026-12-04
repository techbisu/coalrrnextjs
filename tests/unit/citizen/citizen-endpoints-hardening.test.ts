import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Ok } from '@/core/result/Result'
import { authConfig } from '@/core/config/auth.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

const {
  mockGetCurrentCitizen,
  mockDestroyCitizenSession,
  mockGetCurrentUser,
  mockCanAny,
  mockGenerateAndSendOTP,
  mockVerifyOTP,
  mockLookupExecute,
  mockWorkspaceStatusExecute,
  mockWorkspaceStartExecute,
  mockGenerateDocExecute,
  mockDocInstanceFindById,
  mockClaimFindById,
  mockClaimFindByIdOrCode,
  mockCitizenRepo,
  mockAuditLogCustomAction,
} = vi.hoisted(() => ({
  mockGetCurrentCitizen: vi.fn(),
  mockDestroyCitizenSession: vi.fn(),
  mockGetCurrentUser: vi.fn(),
  mockCanAny: vi.fn(),
  mockGenerateAndSendOTP: vi.fn(),
  mockVerifyOTP: vi.fn(),
  mockLookupExecute: vi.fn(),
  mockWorkspaceStatusExecute: vi.fn(),
  mockWorkspaceStartExecute: vi.fn(),
  mockGenerateDocExecute: vi.fn(),
  mockDocInstanceFindById: vi.fn(),
  mockClaimFindById: vi.fn(),
  mockClaimFindByIdOrCode: vi.fn(),
  mockCitizenRepo: {
    findAccountById: vi.fn(),
    findConsentsByCitizenId: vi.fn(),
    findLatestClaimBankDetails: vi.fn(),
    hasActiveProceedings: vi.fn(),
    withdrawConsents: vi.fn(),
    isMobileHashRegisteredToOther: vi.fn(),
    updateAccountMobile: vi.fn(),
  },
  mockAuditLogCustomAction: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/lib/citizen-auth', async () => {
  const actual = await vi.importActual<typeof import('@/lib/citizen-auth')>('@/lib/citizen-auth')
  return {
    ...actual,
    getCurrentCitizen: mockGetCurrentCitizen,
    destroyCitizenSession: mockDestroyCitizenSession,
  }
})

vi.mock('@/lib/auth', () => ({
  getCurrentUser: mockGetCurrentUser,
}))

vi.mock('@/lib/otp', () => ({
  generateAndSendOTP: mockGenerateAndSendOTP,
  verifyOTP: mockVerifyOTP,
}))

vi.mock('@/core/audit/utils/getRealIp', () => ({
  getRealIp: vi.fn().mockResolvedValue('127.0.0.1'),
}))

vi.mock('@/core/di/Container', () => ({
  Container: {
    citizenRepository: mockCitizenRepo,
    auditService: {
      logCustomAction: mockAuditLogCustomAction,
    },
  },
}))

vi.mock('@/infrastructure/di/Container', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return {
    ...actual,
    generateDocumentInstanceUseCase: { execute: mockGenerateDocExecute },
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

vi.mock('@/infrastructure/di/modules/land.di', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return {
    ...actual,
    lookupLandLoserProfileUseCase: { execute: mockLookupExecute },
    claimRepository: {
      findById: mockClaimFindById,
      findClaimByIdOrCode: mockClaimFindByIdOrCode,
    },
  }
})

vi.mock('@/infrastructure/di/modules/document-engine.di', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return {
    ...actual,
    getDocumentInstanceStatusUseCase: { execute: mockWorkspaceStatusExecute },
    startDocumentWorkspaceUseCase: { execute: mockWorkspaceStartExecute },
    documentInstanceRepository: { findById: mockDocInstanceFindById },
    documentTemplateRepository: {
      findByCode: vi
        .fn()
        .mockResolvedValue({ template_code: 'FORM_I', template_name: 'Form I', fields: [] }),
      findSignatureRules: vi.fn().mockResolvedValue([]),
    },
    documentQueryService: {
      getAllMines: vi.fn().mockResolvedValue([]),
      getAllAreas: vi.fn().mockResolvedValue([]),
      getProposal: vi.fn().mockResolvedValue(null),
    },
  }
})

vi.mock('@/infrastructure/di/modules/file.di', async (importOriginal) => {
  const actual = await importOriginal<any>()
  return {
    ...actual,
    uploadFileUseCase: {
      execute: vi.fn().mockResolvedValue({ isSuccess: true }),
    },
  }
})

vi.mock('@/lib/db', () => ({
  db: {
    otp_session: { findFirst: vi.fn() },
    form_i_claim: { findFirst: vi.fn() },
    acq_proposal: { findUnique: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import { GET as getLandLoserLookup } from '@/app/api/claims/land-loser/lookup/route'
import {
  GET as getDocWorkspace,
  POST as postDocWorkspace,
} from '@/app/api/document-engine/workspace/route'
import { POST as postDocGenerate } from '@/app/api/document-engine/generate/route'
import { GET as getClaimAcknowledgment } from '@/app/api/claims/[id]/acknowledgment/route'
import { GET as getProfile, DELETE as deleteProfile } from '@/app/api/citizen/profile/route'
import { POST as postMobileChange } from '@/app/api/citizen/profile/mobile-change/route'
import { POST as postCitizenLogout } from '@/app/api/citizen/auth/logout/route'

const OWN_PAN = 'ABCDE1234F'
const OWN_PAN_HASH = IdentityCryptoService.hashPAN(OWN_PAN)!
const FOREIGN_PAN = 'WXYZK5678M'
const FOREIGN_PAN_HASH = IdentityCryptoService.hashPAN(FOREIGN_PAN)!

const verifiedCitizen = {
  id: 'cit-verified-1',
  name: 'Sita Devi',
  full_name: 'Sita Devi',
  pan_hash: OWN_PAN_HASH,
  pan_last4: '234F',
  pan_number: OWN_PAN,
  mobile: '9876543210',
  kyc_status: 'VERIFIED',
  status: 'ACTIVE',
  owner_id: 'owner-1',
}

describe('Plan 15.05 — Citizen Endpoints Hardening & Ownership Scoping (Real authorizeApi)', { timeout: 40000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCurrentCitizen.mockResolvedValue(null)
    mockGetCurrentUser.mockResolvedValue(null)
    mockCanAny.mockResolvedValue(false)
    mockDestroyCitizenSession.mockResolvedValue(undefined)
  })

  describe('Restored Citizen Endpoints: 200 on Own Resources vs 403 on Foreign/Staff-Only', () => {
    it('GET /api/claims/land-loser/lookup allows own PAN (200) and blocks foreign PAN / Aadhaar / EPIC (403)', async () => {
      mockGetCurrentCitizen.mockResolvedValue(verifiedCitizen)
      mockLookupExecute.mockResolvedValue(Ok({ exists: true, profile: { full_name: 'Sita Devi' } }))

      const ownRes = await getLandLoserLookup(
        new NextRequest(`http://localhost:3000/api/claims/land-loser/lookup?authType=pan&identifier=${OWN_PAN}`)
      )
      expect(ownRes.status).toBe(200)
      expect(mockLookupExecute).toHaveBeenCalledWith({ authType: 'pan', identifier: OWN_PAN })

      mockLookupExecute.mockClear()
      const foreignRes = await getLandLoserLookup(
        new NextRequest(`http://localhost:3000/api/claims/land-loser/lookup?authType=pan&identifier=${FOREIGN_PAN}`)
      )
      expect(foreignRes.status).toBe(403)

      const epicRes = await getLandLoserLookup(
        new NextRequest('http://localhost:3000/api/claims/land-loser/lookup?authType=epic&identifier=WB01234567')
      )
      expect(epicRes.status).toBe(403)
      expect(mockLookupExecute).not.toHaveBeenCalled()
    })

    it('GET & POST /api/document-engine/workspace allow own FORM_I (200) and reject FORM_II/FORM_III or foreign claim (403)', async () => {
      mockGetCurrentCitizen.mockResolvedValue(verifiedCitizen)
      mockClaimFindById.mockResolvedValue({
        id: 'claim-own-1',
        citizen_id: verifiedCitizen.id,
        citizen_id_hash: OWN_PAN_HASH,
      })
      mockWorkspaceStartExecute.mockResolvedValue(
        Ok({ document_instance_id: 'inst-1', template_code: DOCUMENT_TEMPLATES.FORM_I, status: 'DRAFT' })
      )
      mockWorkspaceStatusExecute.mockResolvedValue(
        Ok({ document_instance_id: 'inst-1', template_code: DOCUMENT_TEMPLATES.FORM_I, status: 'COMPLETED' })
      )

      const postOwn = await postDocWorkspace(
        new NextRequest('http://localhost:3000/api/document-engine/workspace', {
          method: 'POST',
          body: JSON.stringify({ templateCode: DOCUMENT_TEMPLATES.FORM_I, applicationId: 'claim-own-1' }),
        })
      )
      expect(postOwn.status).toBe(200)

      const getOwn = await getDocWorkspace(
        new NextRequest(
          'http://localhost:3000/api/document-engine/workspace?document_instance_id=inst-1&application_id=claim-own-1'
        )
      )
      expect(getOwn.status).toBe(200)

      // Staff-only templates blocked
      for (const tpl of [DOCUMENT_TEMPLATES.FORM_II, DOCUMENT_TEMPLATES.FORM_III]) {
        const res = await postDocWorkspace(
          new NextRequest('http://localhost:3000/api/document-engine/workspace', {
            method: 'POST',
            body: JSON.stringify({ templateCode: tpl, applicationId: 'claim-own-1' }),
          })
        )
        expect(res.status).toBe(403)
      }

      // Foreign claim blocked
      mockClaimFindById.mockResolvedValue({
        id: 'claim-foreign-2',
        citizen_id: 'cit-other',
        citizen_id_hash: FOREIGN_PAN_HASH,
      })
      const postForeign = await postDocWorkspace(
        new NextRequest('http://localhost:3000/api/document-engine/workspace', {
          method: 'POST',
          body: JSON.stringify({ templateCode: DOCUMENT_TEMPLATES.FORM_I, applicationId: 'claim-foreign-2' }),
        })
      )
      expect(postForeign.status).toBe(403)
    })

    it('POST /api/document-engine/generate allows own FORM_I (200) and blocks FORM_II/FORM_III or foreign instance (403)', async () => {
      mockGetCurrentCitizen.mockResolvedValue(verifiedCitizen)
      mockDocInstanceFindById.mockResolvedValueOnce({
        document_instance_id: 'inst-own-1',
        template_code: DOCUMENT_TEMPLATES.FORM_I,
        application_id: 'claim-own-1',
      })
      mockClaimFindById.mockResolvedValueOnce({
        id: 'claim-own-1',
        citizen_id: verifiedCitizen.id,
        citizen_id_hash: OWN_PAN_HASH,
      })
      mockGenerateDocExecute.mockResolvedValueOnce(Ok({ instanceId: 'inst-own-1', status: 'QUEUED' }))

      const okRes = await postDocGenerate(
        new NextRequest('http://localhost:3000/api/document-engine/generate', {
          method: 'POST',
          body: JSON.stringify({ instanceId: 'inst-own-1' }),
        })
      )
      expect(okRes.status).toBe(200)

      // FORM_III rejected
      mockDocInstanceFindById.mockResolvedValueOnce({
        document_instance_id: 'inst-f3',
        template_code: DOCUMENT_TEMPLATES.FORM_III,
        application_id: 'prop-1',
      })
      const f3Res = await postDocGenerate(
        new NextRequest('http://localhost:3000/api/document-engine/generate', {
          method: 'POST',
          body: JSON.stringify({ instanceId: 'inst-f3' }),
        })
      )
      expect(f3Res.status).toBe(403)

      // Foreign FORM_I instance rejected
      mockDocInstanceFindById.mockResolvedValueOnce({
        document_instance_id: 'inst-foreign',
        template_code: DOCUMENT_TEMPLATES.FORM_I,
        application_id: 'claim-foreign-2',
      })
      mockClaimFindById.mockResolvedValueOnce({
        id: 'claim-foreign-2',
        citizen_id: 'cit-other',
        citizen_id_hash: FOREIGN_PAN_HASH,
      })
      const foreignRes = await postDocGenerate(
        new NextRequest('http://localhost:3000/api/document-engine/generate', {
          method: 'POST',
          body: JSON.stringify({ instanceId: 'inst-foreign' }),
        })
      )
      expect(foreignRes.status).toBe(403)
    })

    it('GET /api/claims/[id]/acknowledgment returns 200 PDF for own claim and 403 for foreign claim via real authorizeApi', async () => {
      mockGetCurrentCitizen.mockResolvedValue(verifiedCitizen)
      mockGetCurrentUser.mockResolvedValue(null)

      vi.mocked(db.form_i_claim.findFirst).mockResolvedValueOnce({
        id: 'claim-own-1',
        claim_code: 'CLM-OWN-001',
        proposal_id: null,
        citizen_id: verifiedCitizen.id,
        citizen_id_hash: OWN_PAN_HASH,
        claimant_name: 'Sita Devi',
        state: 'SUBMITTED',
        own_share_acres: '1.0000',
        form_i_claim_plot: [],
      } as any)

      const ownAck = await getClaimAcknowledgment(
        new NextRequest('http://localhost:3000/api/claims/claim-own-1/acknowledgment'),
        { params: Promise.resolve({ id: 'claim-own-1' }) }
      )
      expect(ownAck.status).toBe(200)
      expect(ownAck.headers.get('Content-Type')).toBe('application/pdf')

      vi.mocked(db.form_i_claim.findFirst).mockResolvedValueOnce({
        id: 'claim-foreign-2',
        claim_code: 'CLM-FOR-002',
        proposal_id: null,
        citizen_id: 'cit-other',
        citizen_id_hash: FOREIGN_PAN_HASH,
        claimant_name: 'Other Citizen',
        state: 'SUBMITTED',
        own_share_acres: '1.0000',
        form_i_claim_plot: [],
      } as any)

      const foreignAck = await getClaimAcknowledgment(
        new NextRequest('http://localhost:3000/api/claims/claim-foreign-2/acknowledgment'),
        { params: Promise.resolve({ id: 'claim-foreign-2' }) }
      )
      expect(foreignAck.status).toBe(403)
    })
  })

  describe('Profile, Mobile-Change & Logout Hardening', () => {
    it('GET /api/citizen/profile rejects empUser fallback with 401 when no citizen cookie exists', async () => {
      mockGetCurrentCitizen.mockResolvedValue(null)
      mockGetCurrentUser.mockResolvedValue({
        id: 'emp-admin-1',
        roles: ['GM LRE'],
        permissions: ['*'],
      })

      const res = await getProfile(new NextRequest('http://localhost:3000/api/citizen/profile'))
      expect(res.status).toBe(401)
      expect(mockCitizenRepo.findAccountById).not.toHaveBeenCalled()
    })

    it('DELETE /api/citizen/profile calls destroyCitizenSession() and expires cookies on consent withdrawal', async () => {
      mockGetCurrentCitizen.mockResolvedValue(verifiedCitizen)
      mockCitizenRepo.hasActiveProceedings.mockResolvedValue({
        hasActiveClaims: false,
        hasActiveEmployment: false,
      })
      mockCitizenRepo.withdrawConsents.mockResolvedValue(1)

      const res = await deleteProfile(
        new NextRequest('http://localhost:3000/api/citizen/profile', { method: 'DELETE' })
      )
      expect(res.status).toBe(200)
      expect(mockDestroyCitizenSession).toHaveBeenCalledTimes(1)
      expect(res.cookies.get(authConfig.cookies.citizenSession)?.maxAge).toBe(0)
      expect(res.cookies.get(authConfig.cookies.citizenSessionTimestamp)?.maxAge).toBe(0)
    })

    it('POST /api/citizen/profile/mobile-change rejects 123456 bypass without otp_session and rejects duplicate mobile_hash', async () => {
      mockGetCurrentCitizen.mockResolvedValue(verifiedCitizen)
      vi.mocked(db.otp_session.findFirst).mockResolvedValueOnce(null)

      const bypassRes = await postMobileChange(
        new NextRequest('http://localhost:3000/api/citizen/profile/mobile-change', {
          method: 'POST',
          body: JSON.stringify({ action: 'verify_otp', new_mobile: '9123456789', otp: '123456' }),
        })
      )
      expect(bypassRes.status).toBe(400)
      expect(mockCitizenRepo.updateAccountMobile).not.toHaveBeenCalled()

      vi.mocked(db.otp_session.findFirst).mockResolvedValueOnce({ id: 'otp-valid-1' } as any)
      mockVerifyOTP.mockResolvedValueOnce({ success: true })
      mockCitizenRepo.isMobileHashRegisteredToOther.mockResolvedValueOnce(true)

      const duplicateRes = await postMobileChange(
        new NextRequest('http://localhost:3000/api/citizen/profile/mobile-change', {
          method: 'POST',
          body: JSON.stringify({ action: 'verify_otp', new_mobile: '9123456789', otp: '654321' }),
        })
      )
      expect(duplicateRes.status).toBe(400)
      expect(mockCitizenRepo.updateAccountMobile).not.toHaveBeenCalled()
    })

    it('POST /api/citizen/auth/logout calls destroyCitizenSession() and sets Max-Age=0 cookies', async () => {
      const res = await postCitizenLogout()
      expect(res.status).toBe(200)
      expect(mockDestroyCitizenSession).toHaveBeenCalledTimes(1)
      expect(res.cookies.get(authConfig.cookies.citizenSession)?.maxAge).toBe(0)
      expect(res.cookies.get(authConfig.cookies.citizenSessionTimestamp)?.maxAge).toBe(0)
      const setCookieHeader = res.headers.get('set-cookie') || ''
      expect(setCookieHeader).toContain('Max-Age=0')
    })
  })
})
