import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { FormAResolver } from '@/modules/document-engine/application/resolvers/FormAResolver'
import { GET, POST, PATCH } from '@/app/api/claims/nomination-form-a/route'
import { GET as downloadGET } from '@/app/api/claims/nomination-form-a/download/route'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getClaimsUseCase } from '@/infrastructure/di/Container'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}))

vi.mock('@/infrastructure/di/Container', async (importOriginal) => {
  const actual = await importOriginal<Record<string, any>>()
  return {
    ...actual,
    getClaimsUseCase: {
      execute: vi.fn(),
    },
    jobDispatcher: {
      dispatch: vi.fn().mockResolvedValue(undefined),
    },
    Container: {
      ...(actual?.Container || {}),
      jobDispatcher: {
        dispatch: vi.fn().mockResolvedValue(undefined),
      },
    },
  }
})

vi.mock('@/lib/engines', () => ({
  DocxGeneratorEngine: {
    generate: vi.fn(() => Buffer.from('mock-docx')),
  },
  PdfService: {
    convertToPdf: vi.fn(async () => Buffer.from('mock-pdf')),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    account: {
      findUnique: vi.fn(),
    },
    document_instance: {
      findMany: vi.fn(),
    },
    employment_nominee_pool: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    employment_nominee_pool_contribution: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    share_register: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    form_i_claim_plot: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    project: {
      findUnique: vi.fn().mockResolvedValue({ projCd: 'PROJ_001' }),
      findFirst: vi.fn().mockResolvedValue({ projCd: 'PROJ_001' }),
    },
    land_owner: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    file_attachment: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    application: {
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn(),
    },
    file_record: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    plot_schedule: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    khatian: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    mouza: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    outbox_events: {
      create: vi.fn().mockResolvedValue({ id: 'outbox-1' }),
    },
    $transaction: vi.fn(async (cb: any) => (typeof cb === 'function' ? cb(db) : cb)),
    $queryRawUnsafe: vi.fn(),
  },
}))

describe('Multi-Landowner Separate Form-A Execution & Upload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('FormAResolver — Contribution-Level Deed Resolution', () => {
    const mockPool = {
      id: 'pool-uuid-1',
      pool_id: 'pool-100',
      nominee_name: 'Amit Sharma',
      nominee_pan_no: 'ABCDE1234F',
      relationship_with_landloser: 'Son',
      pooled_acreage: 2.5000,
      apply_button_unlocked: true,
      nominee_pool_contribution: [
        {
          id: 'contrib-1',
          pool_id: 'pool-100',
          form_i_claim_id: 'claim-1',
          share_acres: 1.5000,
        },
        {
          id: 'contrib-2',
          pool_id: 'pool-100',
          form_i_claim_id: 'claim-2',
          share_acres: 1.0000,
        },
      ],
    }

    const mockClaim1 = {
      id: 'claim-1',
      claim_code: 'CLM-001',
      claimant_name: 'Rajesh Sharma',
      father_husband_name: 'Late Mohan Sharma',
      present_address: 'Village Madhaipur',
      form_i_claim_plot: [
        {
          id: 'plot-1',
          plot_no: '101',
          display_plot_no: '101',
          own_share_acres: 1.5000,
          mouza: 'Madhaipur',
          khatian_no: '12',
        },
      ],
    }

    const mockClaim2 = {
      id: 'claim-2',
      claim_code: 'CLM-002',
      claimant_name: 'Suresh Sharma',
      father_husband_name: 'Late Mohan Sharma',
      present_address: 'Village Madhaipur North',
      form_i_claim_plot: [
        {
          id: 'plot-2',
          plot_no: '102',
          display_plot_no: '102',
          own_share_acres: 1.0000,
          mouza: 'Madhaipur',
          khatian_no: '15',
        },
      ],
    }

    it('resolves primary landowner and pooled acreage when no contribution_id is passed', async () => {
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(mockPool as any)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([mockClaim1, mockClaim2] as any)
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([])

      const resolver = new FormAResolver()
      const result = await resolver.resolve('pool-100')

      expect(result.fields.LandLoserName).toBe('Rajesh Sharma')
      expect(result.fields.TotalOfferedArea).toBe('2.5000')
      expect(result.fields.GrandTotalLand).toBe('2.5000')
      expect(result.tables.NominatedPlots.length).toBe(2)
    })

    it('resolves specific landowner profile, share acreage and plots when contribution_id is specified', async () => {
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(mockPool as any)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([mockClaim1, mockClaim2] as any)
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([])

      const resolver = new FormAResolver()
      const result = await resolver.resolve('pool-100', { contribution_id: 'contrib-2' })

      // Target landowner 2 (Suresh Sharma) deed
      expect(result.fields.LandLoserName).toBe('Suresh Sharma')
      expect(result.fields.PresentAddress).toBe('Village Madhaipur North')
      expect(result.fields.TotalOfferedArea).toBe('1.0000')
      expect(result.fields.GrandTotalLand).toBe('1.0000')
      expect(result.tables.NominatedPlots.length).toBe(1)
      expect(result.tables.NominatedPlots[0].LandOwnerName).toBe('Suresh Sharma')
    })
  })

  describe('GET /api/claims/nomination-form-a — Contribution Signed Docs Mapping', () => {
    it('returns itemized contributions and their individual signed_form_a_doc_id', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'staff-1', tenant_id: 'internal', roles: ['admin'] },
      } as any)

      vi.mocked(getClaimsUseCase.execute).mockResolvedValue({
        isSuccess: true,
        value: [],
      } as any)

      vi.mocked(db.document_instance.findMany).mockResolvedValue([])
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([])

      const mockPoolWithContribs = {
        pool_id: 'pool-200',
        nominee_name: 'Vikram Singh',
        relationship_with_landloser: 'Nephew',
        pooled_acreage: 2.2000,
        apply_button_unlocked: true,
        entry_ts: new Date(),
        updt_ts: new Date(),
        nominee_pool_contribution: [
          {
            id: 'contrib-a',
            form_i_claim_id: 'claim-a',
            share_acres: 1.2000,
          },
          {
            id: 'contrib-b',
            form_i_claim_id: 'claim-b',
            share_acres: 1.0000,
          },
        ],
        application: [],
      }

      vi.mocked(db.employment_nominee_pool.findMany).mockResolvedValue([mockPoolWithContribs] as any)

      vi.mocked(db.file_attachment.findMany).mockResolvedValue([
        {
          file_attachment_id: 'att-1',
          entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
          entity_id: 'pool-200',
          file_id: 'file-pool-doc',
        },
        {
          file_attachment_id: 'att-2',
          entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION,
          entity_id: 'contrib-a',
          file_id: 'file-contrib-a-doc',
        },
      ] as any)

      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        { id: 'claim-a', claim_code: 'CLM-A', claimant_name: 'Landowner A', citizen_id_hash: 'hash-a' },
        { id: 'claim-b', claim_code: 'CLM-B', claimant_name: 'Landowner B', citizen_id_hash: 'hash-b' },
      ] as any)

      vi.mocked(db.land_owner.findMany).mockResolvedValue([])

      const res = await GET()
      expect(res.status).toBe(200)
      const json = await res.json()

      expect(json.submitted_nominations).toBeDefined()
      expect(json.submitted_nominations.length).toBe(1)
      const pool = json.submitted_nominations[0]

      expect(pool.id).toBe('pool-200')
      expect(pool.signed_form_a_doc_id).toBe('file-pool-doc')
      expect(pool.contributions.length).toBe(2)

      // Landowner A has attached deed
      expect(pool.contributions[0].id).toBe('contrib-a')
      expect(pool.contributions[0].signed_form_a_doc_id).toBe('file-contrib-a-doc')

      // Landowner B is pending
      expect(pool.contributions[1].id).toBe('contrib-b')
      expect(pool.contributions[1].signed_form_a_doc_id).toBeNull()
    })

    it('resolves mouza dynamically from plot_schedule and master.mouza without MADHAIPUR hardcoding', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'staff-1', tenant_id: 'internal', roles: ['admin'] },
      } as any)

      vi.mocked(getClaimsUseCase.execute).mockResolvedValue({
        isSuccess: true,
        value: [
          {
            id: 'clm-mouza-1',
            claim_code: 'CLM-MOUZA-1',
            claimant_name: 'Sita Mondal',
            state: 'APPROVED',
            plots: [
              {
                id: 'plot-row-1',
                plot_schedule_id: '1001',
                plot_no: '501',
                display_plot_no: '501',
                mouza: 'N/A',
                khatian_no: '-',
                own_share_acres: 1.5,
                opted_monetary_in_lieu: false,
              },
              {
                id: 'plot-row-2',
                plot_no: '999',
                mouza: '-',
                own_share_acres: 0.5,
                opted_monetary_in_lieu: false,
              },
            ],
          },
        ],
      } as any)

      vi.mocked(db.document_instance.findMany).mockResolvedValue([{ application_id: 'clm-mouza-1' }] as any)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([])
      vi.mocked(db.employment_nominee_pool.findMany).mockResolvedValue([])
      vi.mocked(db.file_attachment.findMany).mockResolvedValue([])
      vi.mocked(db.land_owner.findMany).mockResolvedValue([])
      vi.mocked((db as any).plot_schedule.findMany).mockResolvedValue([
        { schedule_id: BigInt(1001), plot_no: '501', mouza_lgd: BigInt(19410101), jl_no: '12' },
      ])
      vi.mocked((db as any).mouza.findMany).mockResolvedValue([
        { mouza_lgd: BigInt(19410101), mouza_en: 'Kajora', mouza_loc_vern: 'কাজোড়া' },
      ])

      const res = await GET()
      expect(res.status).toBe(200)
      const json = await res.json()

      expect(json.plots).toHaveLength(2)
      expect(json.plots[0].mouza).toBe('Kajora')
      expect(json.plots[1].mouza).toBe('Unspecified')
      expect(JSON.stringify(json.plots)).not.toContain('MADHAIPUR')
    })
  })

  describe('PATCH /api/claims/nomination-form-a — Contribution Level Separate Upload', () => {
    it('attaches signed Form-A specifically to nominee_pool_contribution via AttachSignedFormAUseCase and syncs form_a_uploaded', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'staff-user-1' },
      } as any)

      const mockPool = {
        pool_id: 'pool-300',
        status: 'THRESHOLD_MET',
        nominee_name: 'Kavita Das',
        nominee_pool_contribution: [
          { id: 'contrib-x', pool_id: 'pool-300', status: 'ACTIVE', share_acres: 1.0000 },
          { id: 'contrib-y', pool_id: 'pool-300', status: 'ACTIVE', share_acres: 1.2000 },
        ],
      }

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue(mockPool as any)
      vi.mocked((db as any).application.findFirst).mockResolvedValue(null)
      vi.mocked(db.file_record.findUnique).mockResolvedValue({
        file_id: 'file-signed-y-uuid',
        tags: null,
        is_active: true,
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValue({
        id: 'contrib-y',
        pool_id: 'pool-300',
        status: 'ACTIVE',
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
        { id: 'contrib-x', status: 'ACTIVE' },
        { id: 'contrib-y', status: 'ACTIVE' },
      ] as any)
      vi.mocked(db.file_attachment.findFirst).mockResolvedValue(null)
      vi.mocked(db.file_attachment.create).mockResolvedValue({ file_attachment_id: 'new-att-1' } as any)
      vi.mocked(db.file_attachment.findMany).mockResolvedValue([
        { entity_id: 'contrib-y', file_id: 'file-signed-y-uuid' },
      ] as any)
      vi.mocked(db.file_attachment.deleteMany).mockResolvedValue({ count: 0 } as any)
      vi.mocked(db.employment_nominee_pool.update).mockResolvedValue({
        pool_id: 'pool-300',
      } as any)

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: 'pool-300',
          contribution_id: 'contrib-y',
          signed_form_a_doc_id: 'file-signed-y-uuid',
        }),
      })

      const res = await PATCH(req)
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.success).toBe(true)
      expect(data.pool_id).toBe('pool-300')
      expect(data.contribution_id).toBe('contrib-y')
      expect(data.signed_form_a_doc_id).toBe('file-signed-y-uuid')
      expect(data.form_a_uploaded).toBe(false)
      expect(data.all_form_a_uploaded).toBe(false)

      // Verifies attachment creation for contribution
      expect(db.file_attachment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION,
            entity_id: 'contrib-y',
            file_id: 'file-signed-y-uuid',
          }),
        })
      )
      // Partial multi-owner upload clears stale NOMINEE_POOL mirror and sets form_a_uploaded: false
      expect(db.file_attachment.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            entity_id: 'pool-300',
          }),
        })
      )
      expect(db.employment_nominee_pool.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { pool_id: 'pool-300' },
          data: expect.objectContaining({
            updt_by: 'staff-user-1',
          }),
        })
      )
      const poolUpdateArg300 = vi.mocked(db.employment_nominee_pool.update).mock.calls[0]?.[0] as any
      expect(poolUpdateArg300?.data).not.toHaveProperty('form_a_uploaded')
    })

    it('removes signed Form-A on single-owner pool, deletes NOMINEE_POOL mirror, and sets form_a_uploaded: false', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'staff-user-1' },
      } as any)

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-301',
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [{ id: 'contrib-only', pool_id: 'pool-301', status: 'ACTIVE' }],
      } as any)
      vi.mocked((db as any).application.findFirst).mockResolvedValue(null)
      vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValue({
        id: 'contrib-only',
        pool_id: 'pool-301',
        status: 'ACTIVE',
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
        { id: 'contrib-only', status: 'ACTIVE' },
      ] as any)
      vi.mocked(db.file_attachment.findMany).mockResolvedValue([])
      vi.mocked(db.file_attachment.deleteMany).mockResolvedValue({ count: 1 } as any)
      vi.mocked(db.employment_nominee_pool.update).mockResolvedValue({
        pool_id: 'pool-301',
      } as any)

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: 'pool-301',
          contribution_id: 'contrib-only',
          signed_form_a_doc_id: null,
        }),
      })

      const res = await PATCH(req)
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data).toEqual({
        success: true,
        pool_id: 'pool-301',
        contribution_id: 'contrib-only',
        signed_form_a_doc_id: null,
        form_a_uploaded: false,
        all_form_a_uploaded: false,
      })
      // Must delete both contribution attachment and NOMINEE_POOL mirror attachment
      expect(db.file_attachment.deleteMany).toHaveBeenCalledTimes(2)
      expect(db.employment_nominee_pool.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { pool_id: 'pool-301' },
          data: expect.objectContaining({ updt_by: 'staff-user-1' }),
        })
      )
      const poolUpdateArg301 = vi.mocked(db.employment_nominee_pool.update).mock.calls[0]?.[0] as any
      expect(poolUpdateArg301?.data).not.toHaveProperty('form_a_uploaded')
    })

    it('rejects GENERATED_FORM_A_DRAFT files and rejects with 403 once application is submitted (SIGNED_COPY_PENDING, FORM_V_SUBMITTED, ACCEPTED)', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'staff-user-1' },
      } as any)

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-302',
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [{ id: 'contrib-302', pool_id: 'pool-302', status: 'ACTIVE' }],
      } as any)
      vi.mocked((db as any).application.findFirst).mockResolvedValue(null)
      vi.mocked(db.file_record.findUnique).mockResolvedValue({
        file_id: 'file-draft-302',
        tags: 'GENERATED_FORM_A_DRAFT',
        is_active: true,
      } as any)

      const draftReq = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: 'pool-302',
          contribution_id: 'contrib-302',
          signed_form_a_doc_id: 'file-draft-302',
        }),
      })

      const draftRes = await PATCH(draftReq)
      expect(draftRes.status).toBe(400)
      const draftData = await draftRes.json()
      expect(draftData.error).toContain('GENERATED_FORM_A_DRAFT')

      // Any submitted application state (SIGNED_COPY_PENDING, FORM_V_SUBMITTED, ACCEPTED) -> 403 FORM_A_LOCKED
      for (const lockedState of ['SIGNED_COPY_PENDING', 'FORM_V_SUBMITTED', 'ACCEPTED']) {
        vi.mocked((db as any).application.findFirst).mockResolvedValue({
          application_id: `app-locked-${lockedState}`,
          state: lockedState,
        })

        const lockedReq = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pool_id: 'pool-302',
            contribution_id: 'contrib-302',
            signed_form_a_doc_id: 'file-valid-302',
          }),
        })

        const lockedRes = await PATCH(lockedReq)
        expect(lockedRes.status).toBe(403)
        const lockedData = await lockedRes.json()
        expect(lockedData.error).toContain('FORM_A_LOCKED')
      }
    })
  })

  describe('Citizen Portal Scoping & Record Isolation', () => {
    const candidatePan = 'ABCDE1234F'
    const candidatePanHash = IdentityCryptoService.hashPAN(candidatePan)!
    const candidatePanLast4 = '1234'
    const otherCandidatePanHash = IdentityCryptoService.hashPAN('ZZZZZ9999Z')!

    const mockPool1 = {
      pool_id: 'pool-cand-1',
      nominee_name: 'Rahul Ghosh',
      nominee_pan_hash: candidatePanHash,
      nominee_pan_last4: candidatePanLast4,
      relationship_with_landloser: 'Son',
      pooled_acreage: 2.0000,
      apply_button_unlocked: true,
      owner_id: 'owner-uuid-1',
      entry_by: 'citizen-owner-1',
      entry_ts: new Date(),
      updt_ts: new Date(),
      nominee_pool_contribution: [
        {
          id: 'contrib-p1-1',
          pool_id: 'pool-cand-1',
          form_i_claim_id: 'claim-owner-1',
          share_acres: 2.0000,
          entry_by: 'citizen-owner-1',
        },
      ],
      application: [],
    }

    const mockPool2 = {
      pool_id: 'pool-other-2',
      nominee_name: 'Other Nominee',
      nominee_pan_hash: otherCandidatePanHash,
      nominee_pan_last4: '9999',
      relationship_with_landloser: 'Brother',
      pooled_acreage: 2.1000,
      apply_button_unlocked: true,
      owner_id: 'owner-uuid-2',
      entry_by: 'citizen-owner-2',
      entry_ts: new Date(),
      updt_ts: new Date(),
      nominee_pool_contribution: [
        {
          id: 'contrib-p2-1',
          pool_id: 'pool-other-2',
          form_i_claim_id: 'claim-owner-2',
          share_acres: 2.1000,
          entry_by: 'citizen-owner-2',
        },
      ],
      application: [],
    }

    beforeEach(() => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false } as any)
      vi.mocked(getClaimsUseCase.execute).mockResolvedValue({ isSuccess: true, value: [] } as any)
      vi.mocked(db.document_instance.findMany).mockResolvedValue([])
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([])
      vi.mocked(db.employment_nominee_pool.findMany).mockResolvedValue([mockPool1, mockPool2] as any)
      vi.mocked(db.file_attachment.findMany).mockResolvedValue([])
      vi.mocked(db.land_owner.findMany).mockResolvedValue([])
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        { id: 'claim-owner-1', claim_code: 'CLM-01', claimant_name: 'Owner 1', citizen_id_hash: 'hash-owner-1', owner_id: 'owner-uuid-1', citizen_id: 'citizen-owner-1' },
        { id: 'claim-owner-2', claim_code: 'CLM-02', claimant_name: 'Owner 2', citizen_id_hash: 'hash-owner-2', owner_id: 'owner-uuid-2', citizen_id: 'citizen-owner-2' },
      ] as any)
    })

    it('nominated candidate citizen sees ONLY the pool where they are nominated', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'candidate-user-uuid',
        name: 'Rahul Ghosh',
        full_name: 'Rahul Ghosh',
        pan_hash: candidatePanHash,
        pan_last4: candidatePanLast4,
        pan_number: candidatePan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const res = await GET()
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.submitted_nominations).toBeDefined()
      expect(data.submitted_nominations.length).toBe(1)
      expect(data.submitted_nominations[0].id).toBe('pool-cand-1')
      expect(data.submitted_nominations[0].role_in_pool).toBe('NOMINEE')
      // Pool 2 must be excluded
      expect(data.submitted_nominations.some((n: any) => n.id === 'pool-other-2')).toBe(false)
    })

    it('landowner citizen sees ONLY the pools they created or contributed land to', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-owner-1',
        name: 'Owner 1',
        full_name: 'Owner 1',
        pan_hash: 'hash-owner-1',
        pan_last4: '0001',
        pan_number: 'OWNER0001A',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'owner-uuid-1',
      })

      const res = await GET()
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.submitted_nominations).toBeDefined()
      expect(data.submitted_nominations.length).toBe(1)
      expect(data.submitted_nominations[0].id).toBe('pool-cand-1')
      expect(data.submitted_nominations[0].role_in_pool).toBe('LANDOWNER')
      expect(data.submitted_nominations[0].contributions[0].is_my_contribution).toBe(true)
      // Pool 2 must be excluded
      expect(data.submitted_nominations.some((n: any) => n.id === 'pool-other-2')).toBe(false)
    })

    it('unrelated citizen sees ZERO nomination records', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'unrelated-user-uuid',
        name: 'Unrelated Citizen',
        full_name: 'Unrelated Citizen',
        pan_hash: IdentityCryptoService.hashPAN('UNRELATED1Z')!,
        pan_last4: 'LE1Z',
        pan_number: 'UNRELATED1Z',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'unrelated-owner-uuid',
      })

      const res = await GET()
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.submitted_nominations).toBeDefined()
      expect(data.submitted_nominations.length).toBe(0)
    })

    it('in a multi-landowner pool, each landowner only sees is_my_contribution=true on their own contribution', async () => {
      const multiOwnerPool = {
        pool_id: 'pool-multi-1',
        nominee_name: 'Joint Nominee',
        nominee_pan_hash: IdentityCryptoService.hashPAN('JOINT0001A')!,
        nominee_pan_last4: '001A',
        relationship_with_landloser: 'Son',
        pooled_acreage: 2.2000,
        apply_button_unlocked: true,
        owner_id: 'owner-uuid-A',
        entry_by: 'citizen-owner-A',
        entry_ts: new Date(),
        updt_ts: new Date(),
        nominee_pool_contribution: [
          {
            id: 'contrib-A',
            pool_id: 'pool-multi-1',
            form_i_claim_id: 'claim-A',
            share_acres: 1.2000,
            entry_by: 'citizen-owner-A',
          },
          {
            id: 'contrib-B',
            pool_id: 'pool-multi-1',
            form_i_claim_id: 'claim-B',
            share_acres: 1.0000,
            entry_by: 'citizen-owner-B',
          },
        ],
        application: [],
      }

      vi.mocked(db.employment_nominee_pool.findMany).mockResolvedValue([multiOwnerPool] as any)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        { id: 'claim-A', claim_code: 'CLM-A', claimant_name: 'Owner A', citizen_id_hash: 'hash-owner-A', owner_id: 'owner-uuid-A', citizen_id: 'citizen-owner-A' },
        { id: 'claim-B', claim_code: 'CLM-B', claimant_name: 'Owner B', citizen_id_hash: 'hash-owner-B', owner_id: 'owner-uuid-B', citizen_id: 'citizen-owner-B' },
      ] as any)

      // Landowner B logs in
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-owner-B',
        name: 'Owner B',
        full_name: 'Owner B',
        pan_hash: 'hash-owner-B',
        pan_last4: '000B',
        pan_number: 'OWNER0002B',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'owner-uuid-B',
      })

      const res = await GET()
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.submitted_nominations.length).toBe(1)
      const p = data.submitted_nominations[0]
      expect(p.contributions.length).toBe(2)

      // Contribution A is NOT Landowner B's and is privacy-masked
      const contribA = p.contributions.find((c: any) => c.id === 'contrib-A')
      expect(contribA.is_my_contribution).toBe(false)
      expect(contribA.owner_name).toBe('Co-Sharer Landowner')
      expect(contribA.claim_code).toBeNull()
      expect(contribA.signed_form_a_doc_id).toBeNull()

      // Contribution B IS Landowner B's and preserves full details
      const contribB = p.contributions.find((c: any) => c.id === 'contrib-B')
      expect(contribB.is_my_contribution).toBe(true)
      expect(contribB.owner_name).toBe('Owner B')
      expect(contribB.claim_code).toBe('CLM-B')

      // My contribution pointer maps to Landowner B's contribution
      expect(p.my_contribution_id).toBe('contrib-B')

      // Aggregated header strings for landowner privacy
      expect(p.claimant_name).toBe('Owner B (+ 1 co-sharer)')
      expect(p.claim_code).toBe('CLM-B (+ 1 claim)')
    })

    it('nominee candidate sees FULL unmasked details of all contributing landowners and claims', async () => {
      const candidatePan = 'JOINT0001A'
      const candidatePanHash = IdentityCryptoService.hashPAN(candidatePan)!
      const multiOwnerPool = {
        pool_id: 'pool-multi-cand',
        nominee_name: 'Joint Nominee',
        nominee_pan_hash: candidatePanHash,
        nominee_pan_last4: '001A',
        relationship_with_landloser: 'Son',
        pooled_acreage: 2.2000,
        apply_button_unlocked: true,
        owner_id: 'owner-uuid-A',
        entry_by: 'citizen-owner-A',
        entry_ts: new Date(),
        updt_ts: new Date(),
        nominee_pool_contribution: [
          {
            id: 'contrib-A',
            pool_id: 'pool-multi-cand',
            form_i_claim_id: 'claim-A',
            share_acres: 1.2000,
            entry_by: 'citizen-owner-A',
          },
          {
            id: 'contrib-B',
            pool_id: 'pool-multi-cand',
            form_i_claim_id: 'claim-B',
            share_acres: 1.0000,
            entry_by: 'citizen-owner-B',
          },
        ],
        application: [],
      }

      vi.mocked(db.employment_nominee_pool.findMany).mockResolvedValue([multiOwnerPool] as any)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        { id: 'claim-A', claim_code: 'CLM-A', claimant_name: 'Owner A', citizen_id_hash: 'hash-owner-A', owner_id: 'owner-uuid-A', citizen_id: 'citizen-owner-A' },
        { id: 'claim-B', claim_code: 'CLM-B', claimant_name: 'Owner B', citizen_id_hash: 'hash-owner-B', owner_id: 'owner-uuid-B', citizen_id: 'citizen-owner-B' },
      ] as any)

      // Nominee candidate logs in
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'candidate-user-uuid',
        name: 'Joint Nominee',
        full_name: 'Joint Nominee',
        pan_hash: candidatePanHash,
        pan_last4: '001A',
        pan_number: candidatePan,
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const res = await GET()
      expect(res.status).toBe(200)
      const data = await res.json()

      expect(data.submitted_nominations.length).toBe(1)
      const p = data.submitted_nominations[0]
      expect(p.role_in_pool).toBe('NOMINEE')

      // Candidate sees all contributing landowners unmasked
      expect(p.claimant_name).toBe('Owner A, Owner B')
      expect(p.claim_code).toBe('CLM-A, CLM-B')
      expect(p.contributions.length).toBe(2)

      const contribA = p.contributions.find((c: any) => c.id === 'contrib-A')
      expect(contribA.owner_name).toBe('Owner A')
      expect(contribA.claim_code).toBe('CLM-A')

      const contribB = p.contributions.find((c: any) => c.id === 'contrib-B')
      expect(contribB.owner_name).toBe('Owner B')
      expect(contribB.claim_code).toBe('CLM-B')
    })
  })

  describe('POST /api/claims/nomination-form-a — Nominee PAN Identification', () => {
    it('saves nominee_pan_hash and nominee_pan_last4 from nominee_pan_no so candidate can discover nomination', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false } as any)
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-creator-uuid',
        name: 'Landowner X',
        full_name: 'Landowner X',
        pan_hash: 'hash-landowner-x',
        pan_last4: '1111',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'owner-x-uuid',
      })

      const mockClaim = {
        id: 'claim-x-1',
        owner_id: 'owner-x-uuid',
        citizen_id: 'citizen-creator-uuid',
        citizen_id_hash: 'hash-landowner-x',
        proj_cd: 'PROJ_001',
        form_i_claim_plot: [{ own_share_acres: 2.5000 }],
      }

      vi.mocked(db.project.findUnique).mockResolvedValue({ projCd: 'PROJ_001' } as any)

      vi.mocked(db.form_i_claim.findUnique).mockResolvedValue(mockClaim as any)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
      ;(vi.mocked(db.employment_nominee_pool.create) as any).mockImplementation(async ({ data }: any) => ({
        ...data,
      }))
      vi.mocked(db.share_register.findFirst).mockResolvedValue({ share_reg_id: 'share-reg-1' } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValue(null)
      vi.mocked(db.employment_nominee_pool_contribution.create).mockResolvedValue({ id: 'contrib-new' } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
        { share_acres: 2.5000 },
      ] as any)
      ;(vi.mocked(db.employment_nominee_pool.update) as any).mockImplementation(async ({ data }: any) => ({
        pool_id: 'pool-new-1',
        ...data,
      }))

      const candidatePan = 'PQRST5678K'
      const expectedHash = IdentityCryptoService.hashPAN(candidatePan)!

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_id: 'claim-x-1',
          nominee_name: 'Pooja Verma',
          relationship_with_landloser: 'Daughter',
          nominee_aadhaar_epic: 'WB/01/001/123456',
          nominee_pan_no: candidatePan,
          date_of_birth: '1998-05-15',
          educational_qualification: 'Graduate',
          nomination_share_percentage: 100,
          form_d_declaration: true,
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(200)

      expect(db.employment_nominee_pool.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            nominee_pan_hash: expectedHash,
            nominee_pan_last4: candidatePan.slice(-4),
            nominee_name: 'Pooja Verma',
          }),
        })
      )
    })

    it('does NOT double-count or inflate pooled_acreage on Form-A re-submission for the same claim', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false } as any)
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-creator-uuid',
        name: 'Landowner X',
        full_name: 'Landowner X',
        pan_hash: 'hash-landowner-x',
        pan_last4: '1111',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'owner-x-uuid',
      })

      const mockClaim = {
        id: 'claim-x-1',
        owner_id: 'owner-x-uuid',
        citizen_id: 'citizen-creator-uuid',
        citizen_id_hash: 'hash-landowner-x',
        proj_cd: 'PROJ_001',
        form_i_claim_plot: [{ own_share_acres: 1.5000 }],
      }

      vi.mocked(db.project.findUnique).mockResolvedValue({ projCd: 'PROJ_001' } as any)
      vi.mocked(db.form_i_claim.findUnique).mockResolvedValue(mockClaim as any)
      vi.mocked(db.share_register.findFirst).mockResolvedValue({ share_reg_id: 'share-reg-1' } as any)

      const candidatePan = 'PQRST5678K'
      const expectedHash = IdentityCryptoService.hashPAN(candidatePan)!

      // Simulate re-submission: pool already exists with 1.5000 acres
      const existingPool = {
        pool_id: 'pool-existing-1',
        nominee_pan_hash: expectedHash,
        nominee_pan_last4: '5678',
        proj_cd: 'PROJ_001',
        nominee_name: 'Pooja Verma',
        pooled_acreage: '1.5000',
        threshold_met: false,
        apply_button_unlocked: false,
        status: 'FORMING',
      }
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(existingPool as any)
      ;(vi.mocked(db.employment_nominee_pool.update) as any).mockImplementation(async ({ data }: any) => ({
        ...existingPool,
        ...data,
      }))

      // The contribution already exists and is updated in-place to 1.5000 (not duplicated)
      vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValue({
        id: 'contrib-1',
        pool_id: 'pool-existing-1',
        share_reg_id: 'share-reg-1',
        form_i_claim_id: 'claim-x-1',
        share_acres: 1.5000,
        status: 'ACTIVE',
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.update).mockResolvedValue({
        id: 'contrib-1',
        pool_id: 'pool-existing-1',
        share_reg_id: 'share-reg-1',
        form_i_claim_id: 'claim-x-1',
        share_acres: 1.5000,
        status: 'ACTIVE',
      } as any)

      // Active contributions query returns only the single real contribution (1.5000 acres)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
        { share_acres: 1.5000 },
      ] as any)

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_id: 'claim-x-1',
          nominee_name: 'Pooja Verma',
          relationship_with_landloser: 'Daughter',
          nominee_aadhaar_epic: 'WB/01/001/123456',
          nominee_pan_no: candidatePan,
          date_of_birth: '1998-05-15',
          educational_qualification: 'Graduate',
          nomination_share_percentage: 100,
          form_d_declaration: true,
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(200)
      const data = await res.json()

      // CRITICAL: pooled_acreage must be 1.5000 (NOT 3.0000) and apply_button_unlocked must remain false (NOT falsely unlocked)
      expect(data.pool.pooled_acreage).toBe('1.5000')
      expect(data.pool.apply_button_unlocked).toBe(false)
      expect(data.pool.threshold_met).toBe(false)
      expect(data.pool.status).toBe('FORMING')

      // Verify the final update call to employment_nominee_pool used the authoritative sum
      expect(db.employment_nominee_pool.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { pool_id: 'pool-existing-1' },
          data: expect.objectContaining({
            pooled_acreage: '1.5000',
            threshold_met: false,
            apply_button_unlocked: false,
            status: 'FORMING',
          }),
        })
      )
    })
  })

  describe('GET /api/claims/nomination-form-a/download — Form-A Download Authorization Scoping', () => {
    const candidatePanHash = IdentityCryptoService.hashPAN('CANDI1234X')!
    const poolData = {
      pool_id: 'pool-dl-1',
      nominee_name: 'Download Candidate',
      nominee_pan_hash: candidatePanHash,
      nominee_pan_last4: '1234',
      owner_id: 'owner-dl-A',
      nominee_pool_contribution: [
        {
          id: 'contrib-dl-A',
          pool_id: 'pool-dl-1',
          form_i_claim_id: 'claim-dl-A',
          share_acres: 1.5000,
          entry_by: 'citizen-dl-A',
        },
        {
          id: 'contrib-dl-B',
          pool_id: 'pool-dl-1',
          form_i_claim_id: 'claim-dl-B',
          share_acres: 1.0000,
          entry_by: 'citizen-dl-B',
        },
      ],
    }

    beforeEach(() => {
      vi.mocked(authorizeApi).mockResolvedValue({ success: false } as any)
      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue(poolData as any)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(poolData as any)
      vi.mocked(db.form_i_claim.findMany).mockResolvedValue([
        { id: 'claim-dl-A', claimant_name: 'Landowner A', citizen_id_hash: 'hash-dl-A', owner_id: 'owner-dl-A', citizen_id: 'citizen-dl-A', form_i_claim_plot: [] },
        { id: 'claim-dl-B', claimant_name: 'Landowner B', citizen_id_hash: 'hash-dl-B', owner_id: 'owner-dl-B', citizen_id: 'citizen-dl-B', form_i_claim_plot: [] },
      ] as any)
      ;(vi.mocked(db.form_i_claim.findUnique) as any).mockImplementation(async ({ where }: any) => {
        if (where.id === 'claim-dl-A') return { id: 'claim-dl-A', citizen_id_hash: 'hash-dl-A', owner_id: 'owner-dl-A', citizen_id: 'citizen-dl-A' } as any
        if (where.id === 'claim-dl-B') return { id: 'claim-dl-B', citizen_id_hash: 'hash-dl-B', owner_id: 'owner-dl-B', citizen_id: 'citizen-dl-B' } as any
        return null
      })
      vi.mocked(db.$queryRawUnsafe).mockResolvedValue([])
    })

    it('rejects unrelated citizen from downloading Form-A with 403', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'unrelated-citizen-id',
        name: 'Stranger',
        full_name: 'Stranger',
        pan_hash: 'stranger-pan-hash',
        pan_last4: '9999',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'stranger-owner-id',
      })

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-dl-1')
      const res = await downloadGET(req)
      expect(res.status).toBe(403)
    })

    it('allows candidate to download Form-A', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'candidate-user-id',
        name: 'Download Candidate',
        full_name: 'Download Candidate',
        pan_hash: candidatePanHash,
        pan_last4: '1234',
        pan_number: 'CANDI1234X',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: null,
      })

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-dl-1')
      const res = await downloadGET(req)
      expect(res.status).toBe(200)
    })

    it('allows contributing Landowner A to download their own deed (contrib-dl-A)', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-dl-A',
        name: 'Landowner A',
        full_name: 'Landowner A',
        pan_hash: 'hash-dl-A',
        pan_last4: '000A',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'owner-dl-A',
      })

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-dl-1&contribution_id=contrib-dl-A')
      const res = await downloadGET(req)
      expect(res.status).toBe(200)
    })

    it('blocks Landowner A from downloading Landowner B contribution deed (contrib-dl-B) with 403', async () => {
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: 'citizen-dl-A',
        name: 'Landowner A',
        full_name: 'Landowner A',
        pan_hash: 'hash-dl-A',
        pan_last4: '000A',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'owner-dl-A',
      })

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-dl-1&contribution_id=contrib-dl-B')
      const res = await downloadGET(req)
      expect(res.status).toBe(403)
    })
  })

  describe('POST /api/claims/nomination-form-a — Audit Column Width & UUID actorId Integrity (M113)', () => {
    it('declares entry_by and updt_by as VarChar(64) on employment_nominee_pool_contribution in prisma/schema.prisma', () => {
      const schemaRaw = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')
      const modelMatch = schemaRaw.match(/model employment_nominee_pool_contribution\s*\{([\s\S]*?)\n\}/)
      expect(modelMatch).not.toBeNull()
      const block = modelMatch![1]
      expect(block).toMatch(/entry_by\s+String\?\s+@db\.VarChar\(64\)/)
      expect(block).toMatch(/updt_by\s+String\?\s+@db\.VarChar\(64\)/)
    })

    it('passes full 36-char citizen UUID into contribution create/update entry_by/updt_by without 10-char truncation', async () => {
      const citizenUuid = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
      vi.mocked(authorizeApi).mockResolvedValue({ success: false } as any)
      vi.mocked(getCurrentCitizen).mockResolvedValue({
        id: citizenUuid,
        name: 'Citizen Owner',
        full_name: 'Citizen Owner',
        pan_hash: 'owner-pan-hash',
        pan_last4: '4321',
        kyc_status: 'VERIFIED',
        status: 'ACTIVE',
        owner_id: 'owner-uuid-1',
      })

      vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
        id: 'claim-uuid-1',
        proj_cd: 'PROJ_001',
        citizen_id: citizenUuid,
        owner_id: 'owner-uuid-1',
        opted_monetary_in_lieu_of_employment: false,
        form_i_claim_plot: [
          {
            id: 'plot-uuid-1',
            plot_no: '101',
            own_share_acres: 1.5,
            opted_monetary_in_lieu: false,
          },
        ],
      } as any)
      vi.mocked(db.form_i_claim_plot.findFirst).mockResolvedValue(null)
      vi.mocked(db.share_register.findFirst).mockResolvedValue({ share_reg_id: 'share-reg-uuid-1' } as any)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
      ;(vi.mocked(db.employment_nominee_pool.create) as any).mockImplementation(async ({ data }: any) => data)
      ;(vi.mocked(db.employment_nominee_pool.update) as any).mockImplementation(async ({ data }: any) => ({
        pool_id: 'pool-uuid-1',
        ...data,
      }))
      vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValue(null)
      vi.mocked(db.employment_nominee_pool_contribution.create).mockResolvedValue({
        id: 'contrib-uuid-1',
        pool_id: 'pool-uuid-1',
        share_reg_id: 'share-reg-uuid-1',
        entry_by: citizenUuid,
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
        { share_acres: 1.5 },
      ] as any)

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claim_id: 'claim-uuid-1',
          nominee_name: 'Rohan Das',
          relationship_with_landloser: 'Son',
          nominee_aadhaar_epic: 'WB/01/001/123456',
          nominee_pan_no: 'ABCDE1234F',
          date_of_birth: '1999-01-10',
          educational_qualification: 'Graduate',
          nomination_share_percentage: 100,
          form_d_declaration: true,
        }),
      })

      const res = await POST(req)
      expect(res.status).toBe(200)
      expect(db.employment_nominee_pool_contribution.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            entry_by: citizenUuid,
          }),
        })
      )
    })

    it('clamps oversized (>64 char) actorId to 64 chars so it never overflows VarChar(64)', async () => {
      const oversizedActorId = 'staff-' + 'x'.repeat(80)
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: oversizedActorId, roles: ['admin'], permissions: ['*'] },
      } as any)
      vi.mocked(getCurrentCitizen).mockResolvedValue(null)

      vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
        id: 'claim-uuid-2',
        proj_cd: 'PROJ_001',
        opted_monetary_in_lieu_of_employment: false,
        form_i_claim_plot: [
          {
            id: 'plot-uuid-2',
            plot_no: '102',
            own_share_acres: 1.5,
            opted_monetary_in_lieu: false,
          },
        ],
      } as any)
      vi.mocked(db.form_i_claim_plot.findFirst).mockResolvedValue(null)
      vi.mocked(db.share_register.findFirst).mockResolvedValue({ share_reg_id: 'share-reg-uuid-2' } as any)
      vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
      ;(vi.mocked(db.employment_nominee_pool.create) as any).mockImplementation(async ({ data }: any) => data)
      ;(vi.mocked(db.employment_nominee_pool.update) as any).mockImplementation(async ({ data }: any) => ({
        pool_id: 'pool-uuid-2',
        ...data,
      }))
      vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValueOnce(null).mockResolvedValueOnce(null)
      vi.mocked(db.employment_nominee_pool_contribution.create).mockResolvedValue({
        id: 'contrib-uuid-2',
        pool_id: 'pool-uuid-2',
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.update).mockResolvedValue({
        id: 'contrib-uuid-2',
        pool_id: 'pool-uuid-2',
      } as any)
      vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
        { share_acres: 1.5 },
      ] as any)

      const makeReq = () =>
        new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            claim_id: 'claim-uuid-2',
            nominee_name: 'Rohan Das',
            relationship_with_landloser: 'Son',
            nominee_aadhaar_epic: 'WB/01/001/123456',
            nominee_pan_no: 'ABCDE1234F',
            date_of_birth: '1999-01-10',
            educational_qualification: 'Graduate',
            nomination_share_percentage: 100,
            form_d_declaration: true,
          }),
        })

      const res1 = await POST(makeReq())
      expect(res1.status).toBe(200)
      const createCall = vi.mocked(db.employment_nominee_pool_contribution.create).mock.calls[0]?.[0] as any
      expect(createCall.data.entry_by).toHaveLength(64)
      expect(createCall.data.entry_by).toBe(oversizedActorId.slice(0, 64))

      vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValueOnce({
        id: 'contrib-uuid-2',
        pool_id: 'pool-uuid-2',
        share_reg_id: 'share-reg-uuid-2',
        status: 'ACTIVE',
      } as any)
      const res2 = await POST(makeReq())
      expect(res2.status).toBe(200)
      const updateCall = vi.mocked(db.employment_nominee_pool_contribution.update).mock.calls[0]?.[0] as any
      expect(updateCall.data.updt_by).toHaveLength(64)
      expect(updateCall.data.updt_by).toBe(oversizedActorId.slice(0, 64))
    })
  })
})
