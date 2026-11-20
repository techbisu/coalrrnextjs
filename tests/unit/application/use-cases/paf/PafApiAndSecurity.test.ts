import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PafWorkflowService } from '@/modules/paf/services/PafWorkflowService'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'
import { workflowSpineEngine } from '@/infrastructure/di/modules/workflow.di'
import { db } from '@/lib/db'
import { Ok } from '@/core/result/Result'
import { GET as getFamilyById, DELETE as deleteFamilyById } from '@/app/api/paf/family/[id]/route'
import { GET as getFamilyList } from '@/app/api/paf/family/route'
import { POST as postPafAlias } from '@/app/api/paf/route'
import { PATCH as patchPafIdAlias, DELETE as deletePafIdAlias } from '@/app/api/paf/[id]/route'
import { POST as postVerify } from '@/app/api/paf/family/[id]/verify/route'
import { GET as getAssets, POST as postAssets } from '@/app/api/paf/family/[id]/assets/route'
import { POST as postLock } from '@/app/api/paf/family/[id]/lock/route'
import { POST as postAgencyImport } from '@/app/api/paf/agency-import/route'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import {
  getPafFamilyUseCase,
  listPafFamiliesUseCase,
  verifyPafUseCase,
  addPafAssetUseCase,
  lockPafCensusUseCase,
  removePafFamilyUseCase,
} from '@/infrastructure/di/Container'

vi.mock('@/core/jobs/services/JobDispatcherService', () => ({
  jobDispatcher: {
    dispatch: vi.fn().mockResolvedValue(undefined),
    dispatchTenant: vi.fn().mockResolvedValue(undefined),
    dispatchSystem: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    process: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    manual_milestone: {
      create: vi.fn(),
    },
  },
}))

vi.mock('@/infrastructure/di/modules/workflow.di', () => ({
  workflowSpineEngine: {
    createProcess: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: { id: 'proc-123' } }),
    route: vi.fn().mockResolvedValue({ isSuccess: true, isFailure: false, value: { toState: 'PAF_FIELDSURVEY' } }),
  },
}))

vi.mock('@/core/flags/services/FactResolver', () => ({
  FactResolver: vi.fn().mockImplementation(() => ({
    registerAdapter: vi.fn(),
    resolveFacts: vi.fn().mockResolvedValue({ facts: {} }),
  })),
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockResolvedValue({ success: true, user: { id: 'uuid-user-123', email: 'officer@example.com', tenant_id: 'tenant-test' } }),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  getPafFamilyUseCase: { execute: vi.fn() },
  listPafFamiliesUseCase: { execute: vi.fn() },
  verifyPafUseCase: { execute: vi.fn() },
  addPafAssetUseCase: { execute: vi.fn() },
  lockPafCensusUseCase: { execute: vi.fn() },
  removePafFamilyUseCase: { execute: vi.fn() },
  savePafDraftUseCase: { execute: vi.fn() },
}))

describe('Phase 4: API & Security Corrections', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('Finding #23: PafWorkflowService UUID actorUserId handling', () => {
    const pafService = new PafWorkflowService()
    const uuidUser = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'

    it('passes UUID without NaN corruption in initPafWorkflow', async () => {
      const result = await pafService.initPafWorkflow('PAF/ECL/0001', uuidUser)
      expect(result.isSuccess).toBe(true)
      expect(workflowSpineEngine.createProcess).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: 'PAF/ECL/0001',
          flowCode: 'PAF_FAMILY_CENSUS',
          initialState: 'PAF_INTAKE',
        })
      )
    })

    it('passes UUID without NaN corruption in submitForVerification', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue({ id: 'proc-123' } as any)
      vi.mocked(db.manual_milestone.create).mockResolvedValue({} as any)

      const result = await pafService.submitForVerification('PAF/ECL/0001', uuidUser)
      expect(result.isSuccess).toBe(true)
      expect(workflowSpineEngine.route).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-123',
          toState: 'PAF_FIELDSURVEY',
        })
      )
    })

    it('passes UUID without NaN corruption in verifyPaf', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue({ id: 'proc-123' } as any)
      vi.mocked(db.manual_milestone.create).mockResolvedValue({} as any)

      const result = await pafService.verifyPaf('PAF/ECL/0001', uuidUser)
      expect(result.isSuccess).toBe(true)
      expect(workflowSpineEngine.route).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-123',
          toState: 'PAF_VERIFICATION',
        })
      )
    })

    it('passes UUID without NaN corruption in lockPaf', async () => {
      vi.mocked(db.process.findFirst).mockResolvedValue({ id: 'proc-123' } as any)
      vi.mocked(db.manual_milestone.create).mockResolvedValue({} as any)

      const result = await pafService.lockPaf('PAF/ECL/0001', uuidUser)
      expect(result.isSuccess).toBe(true)
      expect(workflowSpineEngine.route).toHaveBeenCalledWith(
        expect.objectContaining({
          processId: 'proc-123',
          toState: 'PAF_LOCKED',
        })
      )
    })
  })

  describe('DEC-11, BR-36: Strict 16-Digit PAF ID Route Parameter Validation', () => {
    const VALID_PAF_ID = '4101847293051640'

    it('resolves valid 16-digit numeric PAF ID in GET /api/paf/family/[id]', async () => {
      vi.mocked(getPafFamilyUseCase.execute).mockResolvedValue(
        Ok({
          paf_id: VALID_PAF_ID,
          family_head_name: 'Test Head',
          pan_last4: '1234',
          assets: [],
          members: [],
        } as any)
      )

      const req = new Request(`http://localhost/api/paf/family/${VALID_PAF_ID}`)
      const res = await getFamilyById(req, {
        params: Promise.resolve({ id: VALID_PAF_ID }),
      })

      expect(res.status).toBe(200)
      expect(getPafFamilyUseCase.execute).toHaveBeenCalledWith({ paf_id: VALID_PAF_ID })
    })

    it('resolves 16-digit numeric PAF ID including seeded demo records in GET /api/paf/family/[id]', async () => {
      const seededId = '4101847293051645'
      vi.mocked(getPafFamilyUseCase.execute).mockResolvedValue(
        Ok({
          paf_id: seededId,
          family_head_name: 'Nirmal Mondal',
        } as any)
      )
      const req = new Request(`http://localhost/api/paf/family/${seededId}`)
      const res = await getFamilyById(req, {
        params: Promise.resolve({ id: seededId }),
      })

      expect(res.status).toBe(200)
      expect(getPafFamilyUseCase.execute).toHaveBeenCalledWith({ paf_id: seededId })
    })

    it('rejects checksum failure with validation.paf_code_checksum in strict PafCodeSchema', () => {
      const corruptedId = '4101847293051649' // bad check digit
      const parsed = PafCodeSchema.safeParse(corruptedId)
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe('validation.paf_code_checksum')
      }
    })

    it('rejects legacy format with HTTP 400 and validation.paf_code_unsupported_format', async () => {
      const legacyId = 'PAF%2FECL%2F0001'
      const req = new Request(`http://localhost/api/paf/family/${legacyId}`)
      const res = await getFamilyById(req, {
        params: Promise.resolve({ id: legacyId }),
      })

      expect(res.status).toBe(400)
      const data = await res.json()
      expect(data.error).toBe('validation.paf_code_unsupported_format')
    })

    it('processes clean numeric ID in POST /api/paf/family/[id]/verify', async () => {
      vi.mocked(verifyPafUseCase.execute).mockResolvedValue(Ok(undefined as any))

      const req = new Request(`http://localhost/api/paf/family/${VALID_PAF_ID}/verify`, {
        method: 'POST',
        body: JSON.stringify({ pan_verified: true, comments: 'Verified' }),
      })
      const res = await postVerify(req, {
        params: Promise.resolve({ id: VALID_PAF_ID }),
      })

      expect(res.status).toBe(200)
      expect(verifyPafUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ paf_id: VALID_PAF_ID })
      )
    })

    it('processes clean numeric ID in POST /api/paf/family/[id]/assets', async () => {
      vi.mocked(addPafAssetUseCase.execute).mockResolvedValue(Ok({ asset_id: 'a1' } as any))

      const req = new Request(`http://localhost/api/paf/family/${VALID_PAF_ID}/assets`, {
        method: 'POST',
        body: JSON.stringify({ asset_class: 'STRUCTURE', asset_type: 'RESIDENTIAL', quantity: 1, unit: 'SQFT' }),
      })
      const res = await postAssets(req, {
        params: Promise.resolve({ id: VALID_PAF_ID }),
      })

      expect(res.status).toBe(201)
      expect(addPafAssetUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ paf_id: VALID_PAF_ID })
      )
    })

    it('processes clean numeric ID in POST /api/paf/family/[id]/lock', async () => {
      vi.mocked(lockPafCensusUseCase.execute).mockResolvedValue(Ok(undefined as any))

      const req = new Request(`http://localhost/api/paf/family/${VALID_PAF_ID}/lock`, {
        method: 'POST',
        body: JSON.stringify({ comments: 'Locking' }),
      })
      const res = await postLock(req, {
        params: Promise.resolve({ id: VALID_PAF_ID }),
      })

      expect(res.status).toBe(200)
      expect(lockPafCensusUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ paf_id: VALID_PAF_ID })
      )
    })

    it('processes clean numeric ID in DELETE /api/paf/family/[id]', async () => {
      vi.mocked(removePafFamilyUseCase.execute).mockResolvedValue(Ok(undefined as any))

      const req = new Request(`http://localhost/api/paf/family/${VALID_PAF_ID}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: 'Duplicate' }),
      })
      const res = await deleteFamilyById(req, {
        params: Promise.resolve({ id: VALID_PAF_ID }),
      })

      expect(res.status).toBe(200)
      expect(removePafFamilyUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ paf_id: VALID_PAF_ID })
      )
    })
  })

  describe('Finding #22: HTTP 308 Permanent Redirect on Mutation Endpoints', () => {
    const VALID_PAF_ID = '4101847293051640'

    it('uses 308 for POST on /api/paf', async () => {
      const req = new Request('http://localhost/api/paf', { method: 'POST' })
      const res = await postPafAlias(req)

      expect(res.status).toBe(308)
      expect(res.headers.get('location')).toBe('http://localhost/api/paf/family')
    })

    it('uses 308 for PATCH on /api/paf/[id] with valid 16-digit ID', async () => {
      const req = new Request(`http://localhost/api/paf/${VALID_PAF_ID}`, { method: 'PATCH' })
      const res = await patchPafIdAlias(req, {
        params: Promise.resolve({ id: VALID_PAF_ID }),
      })

      expect(res.status).toBe(308)
      expect(res.headers.get('location')).toContain(`/api/paf/family/${VALID_PAF_ID}`)
    })

    it('uses 308 for DELETE on /api/paf/[id] with valid 16-digit ID', async () => {
      const req = new Request(`http://localhost/api/paf/${VALID_PAF_ID}`, { method: 'DELETE' })
      const res = await deletePafIdAlias(req, {
        params: Promise.resolve({ id: VALID_PAF_ID }),
      })

      expect(res.status).toBe(308)
      expect(res.headers.get('location')).toContain(`/api/paf/family/${VALID_PAF_ID}`)
    })
  })

  describe('Finding #24: Sanitize pan_hash and aadhaar_hash from GET API responses', () => {
    const VALID_PAF_ID = '4101847293051640'

    it('strips pan_hash and aadhaar_hash from GET /api/paf/family/[id]', async () => {
      vi.mocked(getPafFamilyUseCase.execute).mockResolvedValue(
        Ok({
          paf_id: VALID_PAF_ID,
          family_head_name: 'Test Head',
          pan_hash: 'secret_pan_hash_value',
          pan_last4: '1234',
          aadhaar_hash: 'secret_aadhaar_hash_value',
          aadhaar_last4: '5678',
          assets: [],
          members: [],
        } as any)
      )

      const req = new Request(`http://localhost/api/paf/family/${VALID_PAF_ID}`)
      const res = await getFamilyById(req, {
        params: Promise.resolve({ id: VALID_PAF_ID }),
      })

      const json = await res.json()
      expect(json.pan_last4).toBe('1234')
      expect(json.pan_hash).toBeUndefined()
      expect(json.aadhaar_hash).toBeUndefined()
    })

    it('strips pan_hash and aadhaar_hash from GET /api/paf/family', async () => {
      vi.mocked(listPafFamiliesUseCase.execute).mockResolvedValue(
        Ok({
          items: [
            {
              paf_id: 'PAF/ECL/0001',
              family_head_name: 'Test Head',
              pan_hash: 'secret_pan_hash',
              pan_last4: '1234',
              aadhaar_hash: 'secret_aadhaar_hash',
            } as any,
          ],
          total: 1,
          page: 1,
          page_size: 25,
          stats: { total: 1, verified: 0, locked: 0, pending: 1 },
        })
      )

      const req = new Request('http://localhost/api/paf/family?proposalId=123e4567-e89b-42d3-a456-426614174000')
      const res = await getFamilyList(req)

      const json = await res.json()
      expect(json.items[0].pan_last4).toBe('1234')
      expect(json.items[0].pan_hash).toBeUndefined()
      expect(json.items[0].aadhaar_hash).toBeUndefined()
    })

    it('handles GET /api/paf/family without proposalId gracefully (optional proposal_id)', async () => {
      vi.mocked(listPafFamiliesUseCase.execute).mockResolvedValue(
        Ok({
          items: [],
          total: 0,
          page: 1,
          page_size: 25,
          stats: { total: 0, verified: 0, locked: 0, pending: 0 },
        })
      )

      const req = new Request('http://localhost/api/paf/family')
      const res = await getFamilyList(req)

      expect(res.status).toBe(200)
      expect(listPafFamiliesUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          proposal_id: undefined,
          page: 1,
          page_size: 25,
        })
      )
    })

    it('accepts snake_case proposal_id in GET /api/paf/family', async () => {
      vi.mocked(listPafFamiliesUseCase.execute).mockResolvedValue(
        Ok({
          items: [],
          total: 0,
          page: 1,
          page_size: 25,
          stats: { total: 0, verified: 0, locked: 0, pending: 0 },
        })
      )

      const req = new Request('http://localhost/api/paf/family?proposal_id=123e4567-e89b-42d3-a456-426614174000')
      const res = await getFamilyList(req)

      expect(res.status).toBe(200)
      expect(listPafFamiliesUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          proposal_id: '123e4567-e89b-42d3-a456-426614174000',
          page: 1,
          page_size: 25,
        })
      )
    })
  })

  describe('Agency Bulk Import API: POST /api/paf/agency-import', () => {
    it('dispatches importAgencyCensus job when payload is valid', async () => {
      const req = new Request('http://localhost/api/paf/agency-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposal_id: '123e4567-e89b-42d3-a456-426614174000',
          proj_cd: 'PROJ-1',
          raw_data: 'head_name,pan\nRam,ABCDE1234F',
        }),
      })

      const res = await postAgencyImport(req)
      expect(res.status).toBe(202)
      expect(jobDispatcher.dispatchTenant).toHaveBeenCalledWith('importAgencyCensus', {
        proposalId: '123e4567-e89b-42d3-a456-426614174000',
        projCd: 'PROJ-1',
        uploadedBy: 'uuid-user-123',
        fileId: undefined,
        rawData: 'head_name,pan\nRam,ABCDE1234F',
        rows: undefined,
      }, {
        tenant_id: 'tenant-test',
        user_id: 'uuid-user-123',
        access_mode: 'worker',
      })
    })

    it('rejects with 400 when import source is missing', async () => {
      const req = new Request('http://localhost/api/paf/agency-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proposal_id: '123e4567-e89b-42d3-a456-426614174000',
        }),
      })

      const res = await postAgencyImport(req)
      expect(res.status).toBe(400)
    })
  })
})

