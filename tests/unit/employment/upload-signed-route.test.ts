import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/citizen/documents/upload-signed/route'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { db } from '@/lib/db'
import { uploadFileUseCase } from '@/infrastructure/di/Container'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { ROLE_NAMES } from '@/core/config/rbac.config'

const { mockAdvanceExecute } = vi.hoisted(() => ({
  mockAdvanceExecute: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  uploadFileUseCase: {
    execute: vi.fn(),
  },
}))

vi.mock('@/infrastructure/di/modules/workflow.di', () => ({
  workflowSpineEngine: {},
}))

vi.mock('@/application/use-cases/employment/AdvanceEmploymentWorkflowUseCase', () => ({
  AdvanceEmploymentWorkflowUseCase: vi.fn().mockImplementation(() => ({
    execute: mockAdvanceExecute,
  })),
}))

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    file_record: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    file_attachment: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    user: {
      findFirst: vi.fn(),
    },
  },
}))

describe('/api/citizen/documents/upload-signed', () => {
  const APP_ID = '11111111-1111-4111-8111-111111111111'
  const POOL_ID = '22222222-2222-4222-8222-222222222222'
  const FILE_ID = '33333333-3333-4333-8333-333333333333'
  const CITIZEN_PAN = 'ABCDE1234F'
  const CITIZEN_PAN_HASH = IdentityCryptoService.hashPAN(CITIZEN_PAN)!

  const sampleCitizen = {
    id: 'cit-uuid-1',
    name: 'Rahul Soren',
    full_name: 'Rahul Soren',
    pan_hash: CITIZEN_PAN_HASH,
    pan_last4: '1234',
    pan_number: CITIZEN_PAN,
    kyc_status: 'VERIFIED',
    status: 'ACTIVE',
    owner_id: 'owner-uuid-1',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getCurrentCitizen).mockResolvedValue(sampleCitizen as any)
    vi.mocked(db.user.findFirst).mockResolvedValue({ user_id: 7 } as any)
    vi.mocked(db.file_record.findUnique).mockResolvedValue({
      file_id: FILE_ID,
      original_name: 'signed-doc.pdf',
      tags: '["SIGNED_FORM_V","EMPLOYMENT_APP"]',
      is_active: true,
      file_version: [{ size_bytes: BigInt(40960), mime_type: 'application/pdf' }],
    } as any)
    vi.mocked(db.file_record.update).mockResolvedValue({} as any)
    vi.mocked(db.file_attachment.findMany).mockResolvedValue([])
    vi.mocked(db.file_attachment.findFirst).mockResolvedValue({ file_attachment_id: 'att-existing' } as any)
    vi.mocked(db.file_attachment.create).mockResolvedValue({} as any)
    vi.mocked(db.application.update).mockResolvedValue({} as any)
    mockAdvanceExecute.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { id: 'act-1' },
    })
  })

  describe('GET hydration', () => {
    it('returns 401 when citizen is unauthenticated', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(null)
      const req = new NextRequest(
        `http://localhost:3000/api/citizen/documents/upload-signed?application_id=${APP_ID}`
      )

      const res = await GET(req)
      expect(res.status).toBe(401)
    })

    it('returns 400 when neither application_id nor pool_id is provided', async () => {
      const req = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed')

      const res = await GET(req)
      expect(res.status).toBe(400)
    })

    it('returns 404 when application does not exist', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue(null)
      const req = new NextRequest(
        `http://localhost:3000/api/citizen/documents/upload-signed?application_id=${APP_ID}`
      )

      const res = await GET(req)
      expect(res.status).toBe(404)
    })

    it('returns 403 when citizen does not own the application', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        pool_id: POOL_ID,
        nominee_pan_hash: 'other-pan-hash',
        nominee_owner_id: 'other-owner-id',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      } as any)
      const req = new NextRequest(
        `http://localhost:3000/api/citizen/documents/upload-signed?application_id=${APP_ID}`
      )

      const res = await GET(req)
      expect(res.status).toBe(403)
    })

    it('hydrates FORM_V, FORM_VI, AGE_PROOF, AFFIDAVIT from file_attachment and returns state FORM_V_SUBMITTED', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        pool_id: POOL_ID,
        nominee_pan_hash: CITIZEN_PAN_HASH,
        nominee_owner_id: 'owner-uuid-1',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        form_v_data: {},
        form_vi_data: {},
      } as any)

      vi.mocked(db.file_attachment.findMany).mockResolvedValue([
        {
          file_id: 'file-inactive',
          entry_ts: new Date('2026-12-02T10:00:00Z'),
          file_record: {
            file_id: 'file-inactive',
            original_name: 'deleted-form-v.pdf',
            tags: '["SIGNED_FORM_V"]',
            is_active: false,
            file_version: [{ size_bytes: BigInt(1024), mime_type: 'application/pdf' }],
          },
        },
        {
          file_id: 'file-v-1',
          entry_ts: new Date('2026-12-01T10:00:00Z'),
          file_record: {
            file_id: 'file-v-1',
            original_name: 'rahul-form-v.pdf',
            tags: '["SIGNED_FORM_V","EMPLOYMENT_APP"]',
            is_active: true,
            file_version: [{ size_bytes: BigInt(20480), mime_type: 'application/pdf' }],
          },
        },
        {
          file_id: 'file-vi-1',
          entry_ts: new Date('2026-12-01T10:05:00Z'),
          file_record: {
            file_id: 'file-vi-1',
            original_name: 'rahul-form-vi.pdf',
            tags: '["SIGNED_FORM_VI","EMPLOYMENT_APP"]',
            is_active: true,
            file_version: [{ size_bytes: BigInt(30720), mime_type: 'application/pdf' }],
          },
        },
        {
          file_id: 'file-age-1',
          entry_ts: new Date('2026-12-01T10:10:00Z'),
          file_record: {
            file_id: 'file-age-1',
            original_name: 'matric-cert.png',
            tags: '["AGE_PROOF_MATRIC"]',
            is_active: true,
            file_version: [{ size_bytes: BigInt(51200), mime_type: 'image/png' }],
          },
        },
        {
          file_id: 'file-aff-1',
          entry_ts: new Date('2026-12-01T10:15:00Z'),
          file_record: {
            file_id: 'file-aff-1',
            original_name: 'affidavit.pdf',
            tags: '["LAND_LOSER_AFFIDAVIT"]',
            is_active: true,
            file_version: [{ size_bytes: BigInt(15360), mime_type: 'application/pdf' }],
          },
        },
      ] as any)

      const req = new NextRequest(
        `http://localhost:3000/api/citizen/documents/upload-signed?application_id=${APP_ID}&pool_id=${POOL_ID}`
      )

      const res = await GET(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data).toEqual({
        success: true,
        application_id: APP_ID,
        pool_id: POOL_ID,
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        slots: {
          FORM_V: {
            file_id: 'file-v-1',
            file_name: 'rahul-form-v.pdf',
            file_size_kb: 20,
            mime_type: 'application/pdf',
            uploaded_at: '2026-12-01T10:00:00.000Z',
          },
          FORM_VI: {
            file_id: 'file-vi-1',
            file_name: 'rahul-form-vi.pdf',
            file_size_kb: 30,
            mime_type: 'application/pdf',
            uploaded_at: '2026-12-01T10:05:00.000Z',
          },
          AGE_PROOF: {
            file_id: 'file-age-1',
            file_name: 'matric-cert.png',
            file_size_kb: 50,
            mime_type: 'image/png',
            uploaded_at: '2026-12-01T10:10:00.000Z',
          },
          AFFIDAVIT: {
            file_id: 'file-aff-1',
            file_name: 'affidavit.pdf',
            file_size_kb: 15,
            mime_type: 'application/pdf',
            uploaded_at: '2026-12-01T10:15:00.000Z',
          },
        },
      })
    })

    it('falls back to form_v_data / form_vi_data signed_file_id when attachment tags are absent', async () => {
      vi.mocked(db.application.findFirst).mockResolvedValue({
        application_id: APP_ID,
        pool_id: POOL_ID,
        nominee_pan_hash: CITIZEN_PAN_HASH,
        nominee_owner_id: 'owner-uuid-1',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
        form_v_data: { signed_file_id: 'fallback-v', uploaded_at: '2026-12-01T09:00:00.000Z' },
        form_vi_data: { signed_file_id: 'fallback-vi', uploaded_at: '2026-12-01T09:05:00.000Z' },
      } as any)
      vi.mocked(db.file_attachment.findMany).mockResolvedValue([])
      vi.mocked(db.file_record.findUnique)
        .mockResolvedValueOnce({
          file_id: 'fallback-v',
          original_name: 'fallback-form-v.pdf',
          is_active: true,
          file_version: [{ size_bytes: BigInt(10240), mime_type: 'application/pdf' }],
        } as any)
        .mockResolvedValueOnce({
          file_id: 'fallback-vi',
          original_name: 'fallback-form-vi.pdf',
          is_active: true,
          file_version: [{ size_bytes: BigInt(12288), mime_type: 'application/pdf' }],
        } as any)

      const req = new NextRequest(
        `http://localhost:3000/api/citizen/documents/upload-signed?pool_id=${POOL_ID}`
      )

      const res = await GET(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.state).toBe(EMPLOYMENT_STATES.FORM_V_SUBMITTED)
      expect(data.slots.FORM_V).toEqual({
        file_id: 'fallback-v',
        file_name: 'fallback-form-v.pdf',
        file_size_kb: 10,
        mime_type: 'application/pdf',
        uploaded_at: '2026-12-01T09:00:00.000Z',
      })
      expect(data.slots.FORM_VI).toEqual({
        file_id: 'fallback-vi',
        file_name: 'fallback-form-vi.pdf',
        file_size_kb: 12,
        mime_type: 'application/pdf',
        uploaded_at: '2026-12-01T09:05:00.000Z',
      })
      expect(data.slots.AGE_PROOF).toBeNull()
      expect(data.slots.AFFIDAVIT).toBeNull()
    })
  })

  describe('POST upload & workflow lock behavior', () => {
    it('returns 401 when citizen is unauthenticated', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue(null)
      const req = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ application_id: APP_ID, document_type: 'FORM_V', file_id: FILE_ID }),
      })

      const res = await POST(req)
      expect(res.status).toBe(401)
    })

    it('returns 403 when citizen does not own the application', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        pool_id: POOL_ID,
        proj_cd: 'PRJ01',
        nominee_pan_hash: 'other-pan-hash',
        nominee_owner_id: 'other-owner-id',
        state: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ application_id: APP_ID, document_type: 'FORM_V', file_id: FILE_ID }),
      })

      const res = await POST(req)
      expect(res.status).toBe(403)
    })

    it('merges signed_file_id into form_v_data, links unlinked file, and returns file metadata without transitioning while form_vi_data is missing', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        application_code: 'EMP/PRJ01/0001',
        pool_id: POOL_ID,
        proj_cd: 'PRJ01',
        nominee_pan_hash: CITIZEN_PAN_HASH,
        nominee_owner_id: 'owner-uuid-1',
        state: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        form_v_data: { nominee_name: 'Rahul Soren' },
        form_vi_data: { xor_acknowledgment: true },
      } as any)
      vi.mocked(db.file_record.findUnique).mockResolvedValue({
        file_id: FILE_ID,
        original_name: 'unlinked-form-v.pdf',
        tags: '["documents"]',
        file_version: [{ size_bytes: BigInt(25600), mime_type: 'application/pdf' }],
      } as any)
      vi.mocked(db.file_attachment.findFirst).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          application_id: APP_ID,
          pool_id: POOL_ID,
          document_type: 'FORM_V',
          file_id: FILE_ID,
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.file_id).toBe(FILE_ID)
      expect(data.file_name).toBe('unlinked-form-v.pdf')
      expect(data.file_size_kb).toBe(25)
      expect(data.mime_type).toBe('application/pdf')
      expect(data.transitioned).toBe(false)
      expect(data.state).toBe(EMPLOYMENT_STATES.SIGNED_COPY_PENDING)
      expect(db.file_record.update).toHaveBeenCalledTimes(1)
      expect(db.file_attachment.create).toHaveBeenCalledTimes(1)
      expect(db.application.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { application_id: APP_ID },
          data: expect.objectContaining({
            form_v_data: expect.objectContaining({
              nominee_name: 'Rahul Soren',
              signed_file_id: FILE_ID,
            }),
          }),
        })
      )
      expect(mockAdvanceExecute).not.toHaveBeenCalled()
    })

    it('advances SIGNED_COPY_PENDING -> FORM_V_SUBMITTED via AdvanceEmploymentWorkflowUseCase when both Form-V and Form-VI are uploaded', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        application_code: 'EMP/PRJ01/0001',
        pool_id: POOL_ID,
        proj_cd: 'PRJ01',
        nominee_pan_hash: CITIZEN_PAN_HASH,
        nominee_owner_id: 'owner-uuid-1',
        state: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        form_v_data: { nominee_name: 'Rahul Soren', signed_file_id: 'file-v-existing' },
        form_vi_data: { xor_acknowledgment: true },
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          application_id: APP_ID,
          pool_id: POOL_ID,
          document_type: 'FORM_VI',
          file_id: FILE_ID,
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.transitioned).toBe(true)
      expect(data.state).toBe(EMPLOYMENT_STATES.FORM_V_SUBMITTED)
      expect(mockAdvanceExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: APP_ID,
          action: 'SUBMIT_SIGNED_COPIES',
          toState: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
          user: expect.objectContaining({
            id: 7,
            roles: [ROLE_NAMES.CITIZEN],
          }),
        })
      )
    })

    it('triggers SUBMIT_SIGNED_COPIES when AGE_PROOF upload runs while Form-V and Form-VI are already attached in SIGNED_COPY_PENDING', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        application_code: 'EMP/PRJ01/0001',
        pool_id: POOL_ID,
        proj_cd: 'PRJ01',
        nominee_pan_hash: CITIZEN_PAN_HASH,
        nominee_owner_id: 'owner-uuid-1',
        state: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        form_v_data: {},
        form_vi_data: {},
      } as any)
      vi.mocked(db.file_attachment.findMany).mockResolvedValue([
        { file_id: 'f-v', file_record: { tags: '["SIGNED_FORM_V"]', is_active: true } },
        { file_id: 'f-vi', file_record: { tags: '["SIGNED_FORM_VI"]', is_active: true } },
      ] as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          application_id: APP_ID,
          pool_id: POOL_ID,
          document_type: 'AGE_PROOF',
          file_id: FILE_ID,
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.transitioned).toBe(true)
      expect(data.state).toBe(EMPLOYMENT_STATES.FORM_V_SUBMITTED)
      expect(mockAdvanceExecute).toHaveBeenCalledTimes(1)
    })

    it('persists multipart signed_form_vi file via uploadFileUseCase and returns full file metadata', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        application_code: 'EMP/PRJ01/0001',
        pool_id: POOL_ID,
        proj_cd: 'PRJ01',
        nominee_pan_hash: CITIZEN_PAN_HASH,
        nominee_owner_id: 'owner-uuid-1',
        state: EMPLOYMENT_STATES.SIGNED_COPY_PENDING,
        form_v_data: { nominee_name: 'Rahul Soren', signed_file_id: 'file-v-existing' },
        form_vi_data: { xor_acknowledgment: true },
      } as any)
      vi.mocked(uploadFileUseCase.execute).mockResolvedValue({
        isSuccess: true,
        isFailure: false,
        value: { id: FILE_ID },
      } as any)

      const file = new File(['pdf-bytes'], 'signed-form-vi.pdf', { type: 'application/pdf' })
      Object.defineProperty(file, 'arrayBuffer', {
        value: async () => Uint8Array.from([37, 80, 68, 70]).buffer,
      })

      const formData = new FormData()
      formData.append('file', file)
      formData.append('application_id', APP_ID)
      formData.append('pool_id', POOL_ID)
      formData.append('document_type', 'signed_form_vi')

      const req = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'multipart/form-data; boundary=test' },
      })
      vi.spyOn(req, 'formData').mockResolvedValue(formData)

      const res = await POST(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
      expect(data.file_id).toBe(FILE_ID)
      expect(data.file_name).toBe('signed-form-vi.pdf')
      expect(data.mime_type).toBe('application/pdf')
      expect(typeof data.file_size_kb).toBe('number')
      expect(data.transitioned).toBe(true)
      expect(data.state).toBe(EMPLOYMENT_STATES.FORM_V_SUBMITTED)
      expect(uploadFileUseCase.execute).toHaveBeenCalledTimes(1)
    })

    it('locks FORM_V and FORM_VI in FORM_V_SUBMITTED while allowing missing AGE_PROOF upload', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        pool_id: POOL_ID,
        proj_cd: 'PRJ01',
        nominee_pan_hash: CITIZEN_PAN_HASH,
        nominee_owner_id: 'owner-uuid-1',
        state: EMPLOYMENT_STATES.FORM_V_SUBMITTED,
      } as any)

      const lockedReq = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ application_id: APP_ID, document_type: 'FORM_V', file_id: FILE_ID }),
      })
      const lockedRes = await POST(lockedReq)
      expect(lockedRes.status).toBe(400)

      vi.mocked(db.file_attachment.findMany).mockResolvedValue([])
      const allowedReq = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ application_id: APP_ID, document_type: 'AGE_PROOF', file_id: FILE_ID }),
      })
      const allowedRes = await POST(allowedReq)
      expect(allowedRes.status).toBe(200)
      const allowedData = await allowedRes.json()
      expect(allowedData.state).toBe(EMPLOYMENT_STATES.FORM_V_SUBMITTED)
      expect(allowedData.transitioned).toBe(false)
    })

    it('locks all slots when application is in ACCEPTED or beyond', async () => {
      vi.mocked(db.application.findUnique).mockResolvedValue({
        application_id: APP_ID,
        pool_id: POOL_ID,
        proj_cd: 'PRJ01',
        nominee_pan_hash: CITIZEN_PAN_HASH,
        nominee_owner_id: 'owner-uuid-1',
        state: EMPLOYMENT_STATES.ACCEPTED,
      } as any)

      const req = new NextRequest('http://localhost:3000/api/citizen/documents/upload-signed', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ application_id: APP_ID, document_type: 'AGE_PROOF', file_id: FILE_ID }),
      })
      const res = await POST(req)
      expect(res.status).toBe(400)
    })
  })
})
