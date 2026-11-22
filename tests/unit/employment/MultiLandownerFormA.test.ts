import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { FormAResolver } from '@/modules/document-engine/application/resolvers/FormAResolver'
import { GET, PATCH } from '@/app/api/claims/nomination-form-a/route'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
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

vi.mock('@/infrastructure/di/Container', () => ({
  getClaimsUseCase: {
    execute: vi.fn(),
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
    },
    employment_nominee_pool_contribution: {
      findMany: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    land_owner: {
      findMany: vi.fn(),
    },
    file_attachment: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    file_record: {
      findFirst: vi.fn(),
    },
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
  })

  describe('PATCH /api/claims/nomination-form-a — Contribution Level Separate Upload', () => {
    it('attaches signed Form-A specifically to nominee_pool_contribution and pool', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'staff-user-1' },
      } as any)

      const mockPool = {
        pool_id: 'pool-300',
        nominee_name: 'Kavita Das',
        nominee_pool_contribution: [
          { id: 'contrib-x', pool_id: 'pool-300', share_acres: 1.0000 },
          { id: 'contrib-y', pool_id: 'pool-300', share_acres: 1.2000 },
        ],
      }

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue(mockPool as any)
      vi.mocked(db.file_attachment.findFirst).mockResolvedValue(null)
      vi.mocked(db.file_attachment.create).mockResolvedValue({ file_attachment_id: 'new-att-1' } as any)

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
      expect(data.contribution_id).toBe('contrib-y')
      expect(data.signed_form_a_doc_id).toBe('file-signed-y-uuid')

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
    })
  })
})
