import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Ok } from '@/core/result/Result'
import { authConfig } from '@/core/config/auth.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'

const {
  mockGetCurrentCitizen,
  mockDestroyCitizenSession,
  mockGetCurrentUser,
  mockAuthorizeApi,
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
  mockAuthorizeApi: vi.fn(),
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

vi.mock('@/core/authorization/middleware/authorize', async () => {
  const actual = await vi.importActual<typeof import('@/core/authorization/middleware/authorize')>(
    '@/core/authorization/middleware/authorize'
  )
  return {
    ...actual,
    authorizeApi: mockAuthorizeApi,
  }
})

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

vi.mock('@/infrastructure/di/Container', () => ({
  generateDocumentInstanceUseCase: { execute: mockGenerateDocExecute },
}))

vi.mock('@/infrastructure/di/modules/land.di', () => ({
  lookupLandLoserProfileUseCase: { execute: mockLookupExecute },
  claimRepository: {
    findById: mockClaimFindById,
    findClaimByIdOrCode: mockClaimFindByIdOrCode,
  },
}))

vi.mock('@/infrastructure/di/modules/document-engine.di', () => ({
  getDocumentInstanceStatusUseCase: { execute: mockWorkspaceStatusExecute },
  startDocumentWorkspaceUseCase: { execute: mockWorkspaceStartExecute },
  documentInstanceRepository: { findById: mockDocInstanceFindById },
  documentTemplateRepository: {
    findByCode: vi.fn().mockResolvedValue({ template_code: 'FORM_I', template_name: 'Form I', fields: [] }),
    findSignatureRules: vi.fn().mockResolvedValue([]),
  },
  documentQueryService: {
    getAllMines: vi.fn().mockResolvedValue([]),
    getAllAreas: vi.fn().mockResolvedValue([]),
    getProposal: vi.fn().mockResolvedValue(null),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    otp_session: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      findFirst: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
  },
}))

vi.mock('@/infrastructure/di/modules/file.di', () => ({
  uploadFileUseCase: {
    execute: vi.fn().mockResolvedValue({ isSuccess: true }),
  },
}))

import { db } from '@/lib/db'
import { GET as getProfile, DELETE as deleteProfile } from '@/app/api/citizen/profile/route'
import { POST as postMobileChange } from '@/app/api/citizen/profile/mobile-change/route'
import { POST as postCitizenLogout } from '@/app/api/citizen/auth/logout/route'
import { GET as getLandLoserLookup } from '@/app/api/claims/land-loser/lookup/route'
import {
  GET as getDocWorkspace,
  POST as postDocWorkspace,
} from '@/app/api/document-engine/workspace/route'
import { POST as postDocGenerate } from '@/app/api/document-engine/generate/route'
import { GET as getClaimAcknowledgment } from '@/app/api/claims/[id]/acknowledgment/route'

const CITIZEN_A_PAN = 'ABCDE1234F'
const CITIZEN_A_PAN_HASH = IdentityCryptoService.hashPAN(CITIZEN_A_PAN)!
const CITIZEN_B_PAN = 'WXYZK5678M'
const CITIZEN_B_PAN_HASH = IdentityCryptoService.hashPAN(CITIZEN_B_PAN)!

describe('Plan 15.03 — Citizen Auth/Profile & Ownership-Scoped Lookup/DocEngine/Acknowledgment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetCurrentCitizen.mockResolvedValue(null)
    mockGetCurrentUser.mockResolvedValue(null)
    mockDestroyCitizenSession.mockResolvedValue(undefined)
  })

  describe('GET & DELETE /api/citizen/profile', () => {
    it('rejects enterprise staff sessions without citizen session (no empUser fallback)', async () => {
      mockGetCurrentCitizen.mockResolvedValue(null)
      mockGetCurrentUser.mockResolvedValue({ id: 'staff-42', roles: ['Admin'], permissions: ['*'] })

      const res = await getProfile(new NextRequest('http://localhost:3000/api/citizen/profile'))
      expect(res.status).toBe(401)
      expect(mockCitizenRepo.findAccountById).not.toHaveBeenCalled()
    })

    it('logs structured console.warn on decryption failure instead of silent catch', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        mockGetCurrentCitizen.mockResolvedValue({
          id: 'cit-1',
          name: 'Citizen A',
          full_name: 'Citizen A',
          pan_hash: CITIZEN_A_PAN_HASH,
          pan_last4: '234F',
          kyc_status: 'VERIFIED',
          status: 'ACTIVE',
          owner_id: null,
        })
        mockCitizenRepo.findAccountById.mockResolvedValue({
          id: 'cit-1',
          full_name: 'Citizen A',
          kyc_status: 'VERIFIED',
          pan_hash: CITIZEN_A_PAN_HASH,
          mobile_number_enc: 'corrupt-token-not-gcm',
          pan_number_enc: 'corrupt-pan-not-gcm',
        })
        mockCitizenRepo.findConsentsByCitizenId.mockResolvedValue([])
        mockCitizenRepo.findLatestClaimBankDetails.mockResolvedValue(null)

        const res = await getProfile(new NextRequest('http://localhost:3000/api/citizen/profile'))
        expect(res.status).toBe(200)
        expect(warnSpy).toHaveBeenCalledWith(
          '[GET /api/citizen/profile] Failed to decrypt citizen mobile:',
          expect.objectContaining({ citizen_id: 'cit-1' })
        )
        expect(warnSpy).toHaveBeenCalledWith(
          '[GET /api/citizen/profile] Failed to decrypt citizen PAN:',
          expect.objectContaining({ citizen_id: 'cit-1' })
        )
      } finally {
        warnSpy.mockRestore()
      }
    })

    it('blocks DPDP consent withdrawal with 400 when active claims or employment proceedings exist', async () => {
      mockGetCurrentCitizen.mockResolvedValue({
        id: 'cit-1',
        pan_hash: CITIZEN_A_PAN_HASH,
        owner_id: 'owner-1',
      })
      mockCitizenRepo.hasActiveProceedings.mockResolvedValue({
        hasActiveClaims: true,
        hasActiveEmployment: false,
      })

      const res = await deleteProfile(
        new NextRequest('http://localhost:3000/api/citizen/profile', { method: 'DELETE' })
      )
      expect(res.status).toBe(400)
      const json = await res.json()
      expect(json.error).toContain('statutory retention lock')
      expect(mockCitizenRepo.withdrawConsents).not.toHaveBeenCalled()
      expect(mockDestroyCitizenSession).not.toHaveBeenCalled()
    })

    it('withdraws DPDP consent, audits, destroys session, and expires citizen cookies when no active proceedings exist', async () => {
      mockGetCurrentCitizen.mockResolvedValue({
        id: 'cit-1',
        pan_hash: CITIZEN_A_PAN_HASH,
        owner_id: 'owner-1',
      })
      mockCitizenRepo.hasActiveProceedings.mockResolvedValue({
        hasActiveClaims: false,
        hasActiveEmployment: false,
      })
      mockCitizenRepo.withdrawConsents.mockResolvedValue(2)

      const res = await deleteProfile(
        new NextRequest('http://localhost:3000/api/citizen/profile', { method: 'DELETE' })
      )
      expect(res.status).toBe(200)
      expect(mockCitizenRepo.withdrawConsents).toHaveBeenCalledWith('cit-1')
      expect(mockAuditLogCustomAction).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'cit-1' })
      )
      expect(mockDestroyCitizenSession).toHaveBeenCalledTimes(1)

      const setCookie = res.headers.get('set-cookie') || ''
      expect(setCookie).toContain(`${authConfig.cookies.citizenSession}=`)
      expect(setCookie).toContain(`${authConfig.cookies.citizenSessionTimestamp}=`)
      expect(setCookie).toContain('Max-Age=0')
    })
  })

  describe('POST /api/citizen/profile/mobile-change', () => {
    it('validates send_otp payload via Zod safeParse and rejects invalid mobile numbers', async () => {
      mockGetCurrentCitizen.mockResolvedValue({ id: 'cit-1', pan_hash: CITIZEN_A_PAN_HASH })

      const badRes = await postMobileChange(
        new NextRequest('http://localhost:3000/api/citizen/profile/mobile-change', {
          method: 'POST',
          body: JSON.stringify({ action: 'send_otp', new_mobile: '12345', extra: true }),
        })
      )
      expect(badRes.status).toBe(400)
      expect(mockGenerateAndSendOTP).not.toHaveBeenCalled()

      const okRes = await postMobileChange(
        new NextRequest('http://localhost:3000/api/citizen/profile/mobile-change', {
          method: 'POST',
          body: JSON.stringify({ action: 'send_otp', new_mobile: '9876543210' }),
        })
      )
      expect(okRes.status).toBe(200)
      expect(mockGenerateAndSendOTP).toHaveBeenCalledWith(
        null,
        'citizen_profile',
        '9876543210',
        'CITIZEN_MOBILE_CHANGE',
        { ipAddress: '127.0.0.1' }
      )
    })

    it('rejects hardcoded 123456 OTP bypass when no valid otp_session exists', async () => {
      mockGetCurrentCitizen.mockResolvedValue({ id: 'cit-1', pan_hash: CITIZEN_A_PAN_HASH })
      vi.mocked(db.otp_session.findFirst).mockResolvedValue(null)

      const res = await postMobileChange(
        new NextRequest('http://localhost:3000/api/citizen/profile/mobile-change', {
          method: 'POST',
          body: JSON.stringify({
            action: 'verify_otp',
            new_mobile: '9876543210',
            otp: '123456',
          }),
        })
      )
      expect(res.status).toBe(400)
      const json = await res.json()
      expect(json.error).toContain('Invalid or expired OTP')
      expect(mockCitizenRepo.updateAccountMobile).not.toHaveBeenCalled()
    })

    it('rejects mobile change with 400 if mobile_hash is already registered to another citizen account', async () => {
      mockGetCurrentCitizen.mockResolvedValue({ id: 'cit-1', pan_hash: CITIZEN_A_PAN_HASH })
      vi.mocked(db.otp_session.findFirst).mockResolvedValue({ id: 'otp-1' } as any)
      mockVerifyOTP.mockResolvedValue({ success: true })
      mockCitizenRepo.isMobileHashRegisteredToOther.mockResolvedValue(true)

      const res = await postMobileChange(
        new NextRequest('http://localhost:3000/api/citizen/profile/mobile-change', {
          method: 'POST',
          body: JSON.stringify({
            action: 'verify_otp',
            new_mobile: '9876543210',
            otp: '654321',
          }),
        })
      )
      expect(res.status).toBe(400)
      const json = await res.json()
      expect(json.error).toContain('already registered to another citizen account')
      expect(mockCitizenRepo.updateAccountMobile).not.toHaveBeenCalled()
    })

    it('updates mobile_number_enc and mobile_hash when OTP verifies and no collision exists', async () => {
      mockGetCurrentCitizen.mockResolvedValue({ id: 'cit-1', pan_hash: CITIZEN_A_PAN_HASH })
      vi.mocked(db.otp_session.findFirst).mockResolvedValue({ id: 'otp-1' } as any)
      mockVerifyOTP.mockResolvedValue({ success: true })
      mockCitizenRepo.isMobileHashRegisteredToOther.mockResolvedValue(false)
      mockCitizenRepo.updateAccountMobile.mockResolvedValue(undefined)

      const res = await postMobileChange(
        new NextRequest('http://localhost:3000/api/citizen/profile/mobile-change', {
          method: 'POST',
          body: JSON.stringify({
            action: 'verify_otp',
            new_mobile: '9876543210',
            otp: '654321',
          }),
        })
      )
      expect(res.status).toBe(200)
      expect(mockCitizenRepo.updateAccountMobile).toHaveBeenCalledWith(
        expect.objectContaining({
          citizenId: 'cit-1',
          mobileHash: IdentityCryptoService.hashMobile('9876543210'),
          updtBy: 'citizen-profile-self',
        })
      )
    })
  })

  describe('POST /api/citizen/auth/logout', () => {
    it('destroys citizen session and emits explicit Max-Age=0 Set-Cookie headers for both citizen cookies', async () => {
      const res = await postCitizenLogout()
      expect(res.status).toBe(200)
      expect(mockDestroyCitizenSession).toHaveBeenCalledTimes(1)

      const sessionCookie = res.cookies.get(authConfig.cookies.citizenSession)
      const tsCookie = res.cookies.get(authConfig.cookies.citizenSessionTimestamp)
      expect(sessionCookie?.value).toBe('')
      expect(sessionCookie?.maxAge).toBe(0)
      expect(sessionCookie?.path).toBe('/')
      expect(sessionCookie?.httpOnly).toBe(true)
      expect(tsCookie?.value).toBe('')
      expect(tsCookie?.maxAge).toBe(0)
      expect(tsCookie?.path).toBe('/')
      expect(tsCookie?.httpOnly).toBe(true)
    })
  })

  describe('GET /api/claims/land-loser/lookup', () => {
    it('allows verified citizen to look up their own PAN and passes allowCitizen: true without wildcard', async () => {
      mockAuthorizeApi.mockResolvedValue({
        success: true,
        user: {
          id: 'cit-1',
          is_citizen: true,
          pan_hash: CITIZEN_A_PAN_HASH,
          pan_number: CITIZEN_A_PAN,
        },
      })
      mockLookupExecute.mockResolvedValue(Ok({ exists: true, profile: { full_name: 'Citizen A' } }))

      const res = await getLandLoserLookup(
        new NextRequest(`http://localhost:3000/api/claims/land-loser/lookup?authType=pan&identifier=${CITIZEN_A_PAN}`)
      )
      expect(res.status).toBe(200)
      expect(mockAuthorizeApi).toHaveBeenCalledWith(['claim.view', 'claim.create'], { allowCitizen: true })
      expect(mockLookupExecute).toHaveBeenCalledWith({ authType: 'pan', identifier: CITIZEN_A_PAN })
    })

    it('rejects citizen looking up another PAN or non-PAN identifier with 403 Forbidden', async () => {
      mockAuthorizeApi.mockResolvedValue({
        success: true,
        user: {
          id: 'cit-1',
          is_citizen: true,
          pan_hash: CITIZEN_A_PAN_HASH,
          pan_number: CITIZEN_A_PAN,
        },
      })

      const foreignPanRes = await getLandLoserLookup(
        new NextRequest(`http://localhost:3000/api/claims/land-loser/lookup?authType=pan&identifier=${CITIZEN_B_PAN}`)
      )
      expect(foreignPanRes.status).toBe(403)
      expect(mockLookupExecute).not.toHaveBeenCalled()

      const aadhaarRes = await getLandLoserLookup(
        new NextRequest('http://localhost:3000/api/claims/land-loser/lookup?authType=aadhaar&identifier=123456789012')
      )
      expect(aadhaarRes.status).toBe(403)
      expect(mockLookupExecute).not.toHaveBeenCalled()
    })
  })

  describe('GET & POST /api/document-engine/workspace', () => {
    it('allows verified citizen to open and poll their own FORM_I claim workspace', async () => {
      mockAuthorizeApi.mockResolvedValue({
        success: true,
        user: {
          id: 'cit-1',
          is_citizen: true,
          pan_hash: CITIZEN_A_PAN_HASH,
          pan_number: CITIZEN_A_PAN,
        },
      })
      mockClaimFindById.mockResolvedValue({
        id: 'claim-own',
        citizen_id: 'cit-1',
        citizen_id_hash: CITIZEN_A_PAN_HASH,
      })
      mockWorkspaceStartExecute.mockResolvedValue(
        Ok({
          document_instance_id: 'inst-own',
          template_code: DOCUMENT_TEMPLATES.FORM_I,
          application_id: 'claim-own',
          status: 'DRAFT',
        })
      )
      mockWorkspaceStatusExecute.mockResolvedValue(
        Ok({
          document_instance_id: 'inst-own',
          template_code: DOCUMENT_TEMPLATES.FORM_I,
          status: 'COMPLETED',
          generated_docx_path: 'file-1',
          pdf_file_id: 'pdf-1',
          pdf_status: 'READY',
          signature_data_json: [],
          form_submitted_at: null,
        })
      )

      const postRes = await postDocWorkspace(
        new NextRequest('http://localhost:3000/api/document-engine/workspace', {
          method: 'POST',
          body: JSON.stringify({ templateCode: DOCUMENT_TEMPLATES.FORM_I, applicationId: 'claim-own' }),
        })
      )
      expect(postRes.status).toBe(200)
      expect(mockAuthorizeApi).toHaveBeenCalledWith(
        ['claim.view', 'document.view', 'document.generate', 'project.view'],
        { allowCitizen: true }
      )

      const getRes = await getDocWorkspace(
        new NextRequest(
          'http://localhost:3000/api/document-engine/workspace?document_instance_id=inst-own&application_id=claim-own'
        )
      )
      expect(getRes.status).toBe(200)
    })

    it('blocks citizen access to staff templates (FORM_II/FORM_III/FORM_VII/FORM_XXII) and foreign applicationId with 403', async () => {
      mockAuthorizeApi.mockResolvedValue({
        success: true,
        user: {
          id: 'cit-1',
          is_citizen: true,
          pan_hash: CITIZEN_A_PAN_HASH,
          pan_number: CITIZEN_A_PAN,
        },
      })

      for (const staffTemplate of [
        DOCUMENT_TEMPLATES.FORM_II,
        DOCUMENT_TEMPLATES.FORM_III,
        DOCUMENT_TEMPLATES.FORM_VII,
        DOCUMENT_TEMPLATES.FORM_XXII,
      ]) {
        const res = await postDocWorkspace(
          new NextRequest('http://localhost:3000/api/document-engine/workspace', {
            method: 'POST',
            body: JSON.stringify({ templateCode: staffTemplate, applicationId: 'claim-own' }),
          })
        )
        expect(res.status).toBe(403)
      }

      mockClaimFindById.mockResolvedValue({
        id: 'claim-foreign',
        citizen_id: 'cit-other',
        citizen_id_hash: CITIZEN_B_PAN_HASH,
      })

      const foreignPostRes = await postDocWorkspace(
        new NextRequest('http://localhost:3000/api/document-engine/workspace', {
          method: 'POST',
          body: JSON.stringify({ templateCode: DOCUMENT_TEMPLATES.FORM_I, applicationId: 'claim-foreign' }),
        })
      )
      expect(foreignPostRes.status).toBe(403)

      const foreignGetRes = await getDocWorkspace(
        new NextRequest(
          'http://localhost:3000/api/document-engine/workspace?document_instance_id=inst-f&application_id=claim-foreign'
        )
      )
      expect(foreignGetRes.status).toBe(403)
      expect(mockWorkspaceStartExecute).not.toHaveBeenCalled()
      expect(mockWorkspaceStatusExecute).not.toHaveBeenCalled()
    })
  })

  describe('POST /api/document-engine/generate', () => {
    it('allows verified citizen to generate FORM_I for their own claim', async () => {
      mockAuthorizeApi.mockResolvedValue({
        success: true,
        user: {
          id: 'cit-1',
          is_citizen: true,
          pan_hash: CITIZEN_A_PAN_HASH,
          pan_number: CITIZEN_A_PAN,
        },
      })
      mockDocInstanceFindById.mockResolvedValue({
        document_instance_id: 'inst-own',
        template_code: DOCUMENT_TEMPLATES.FORM_I,
        application_id: 'claim-own',
        status: 'COMPLETED',
        generated_docx_path: 'doc-1',
      })
      mockClaimFindById.mockResolvedValue({
        id: 'claim-own',
        citizen_id: 'cit-1',
        citizen_id_hash: CITIZEN_A_PAN_HASH,
      })
      mockGenerateDocExecute.mockResolvedValue(
        Ok({ instanceId: 'inst-own', status: 'QUEUED', alreadyInProgress: false })
      )

      const res = await postDocGenerate(
        new NextRequest('http://localhost:3000/api/document-engine/generate', {
          method: 'POST',
          body: JSON.stringify({ instanceId: 'inst-own' }),
        })
      )
      expect(res.status).toBe(200)
      expect(mockAuthorizeApi).toHaveBeenCalledWith(
        ['document.generate', 'claim.create', 'project.view'],
        { allowCitizen: true }
      )
      expect(mockGenerateDocExecute).toHaveBeenCalledTimes(1)
    })

    it('rejects citizen attempting to generate staff template or foreign claim instance with 403', async () => {
      mockAuthorizeApi.mockResolvedValue({
        success: true,
        user: {
          id: 'cit-1',
          is_citizen: true,
          pan_hash: CITIZEN_A_PAN_HASH,
          pan_number: CITIZEN_A_PAN,
        },
      })

      mockDocInstanceFindById.mockResolvedValueOnce({
        document_instance_id: 'inst-f2',
        template_code: DOCUMENT_TEMPLATES.FORM_II,
        application_id: 'prop-1',
      })
      const staffTplRes = await postDocGenerate(
        new NextRequest('http://localhost:3000/api/document-engine/generate', {
          method: 'POST',
          body: JSON.stringify({ instanceId: 'inst-f2' }),
        })
      )
      expect(staffTplRes.status).toBe(403)

      mockDocInstanceFindById.mockResolvedValueOnce({
        document_instance_id: 'inst-foreign',
        template_code: DOCUMENT_TEMPLATES.FORM_I,
        application_id: 'claim-foreign',
      })
      mockClaimFindById.mockResolvedValueOnce({
        id: 'claim-foreign',
        citizen_id: 'cit-other',
        citizen_id_hash: CITIZEN_B_PAN_HASH,
      })
      const foreignRes = await postDocGenerate(
        new NextRequest('http://localhost:3000/api/document-engine/generate', {
          method: 'POST',
          body: JSON.stringify({ instanceId: 'inst-foreign' }),
        })
      )
      expect(foreignRes.status).toBe(403)
      expect(mockGenerateDocExecute).not.toHaveBeenCalled()
    })
  })

  describe('GET /api/claims/[id]/acknowledgment', () => {
    it('calls staff authorizeApi with allowCitizen: false and blocks unauthenticated callers', async () => {
      const { NextResponse } = await import('next/server')
      mockAuthorizeApi.mockResolvedValue({
        success: false,
        response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      })
      mockGetCurrentCitizen.mockResolvedValue(null)

      const res = await getClaimAcknowledgment(
        new NextRequest('http://localhost:3000/api/claims/claim-1/acknowledgment'),
        { params: Promise.resolve({ id: 'claim-1' }) }
      )
      expect(res.status).toBe(401)
      expect(mockAuthorizeApi).toHaveBeenCalledWith(
        ['claim.view', 'dashboard.view', 'project.view'],
        { allowCitizen: false }
      )
      expect(db.form_i_claim.findFirst).not.toHaveBeenCalled()
    })
  })
})
