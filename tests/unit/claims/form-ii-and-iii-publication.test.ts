import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { NextRequest } from 'next/server'

// 1. Mock authorizeApi
let mockAuthUser: any = {
  id: 'usr-unit-mgr-1',
  name: 'Debashis Roy',
  email: 'droy@coalindia.in',
  roles: ['UnitManager'],
  permissions: ['claim.sign_form_ii'],
}

let mockAuthSuccess = true

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockImplementation(async () => {
    if (!mockAuthSuccess) {
      return {
        success: false,
        response: new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      }
    }
    return {
      success: true,
      user: mockAuthUser,
    }
  }),
}))

// 2. Mock EventBus
const mockEventBusPublish = vi.fn().mockResolvedValue(undefined)
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: (...args: any[]) => mockEventBusPublish(...args),
  },
}))

// 3. Mock FormIIResolver
vi.mock('@/modules/document-engine/application/resolvers/FormIIResolver', () => {
  return {
    FormIIResolver: vi.fn().mockImplementation(() => ({
      resolve: vi.fn().mockResolvedValue({
        fields: {
          UnitName: 'Raniganj Colliery',
          CombinedApprovedArea: '2.5000',
          PurposeOfPossession: 'Mining / Coal Extraction',
        },
        tables: {
          LandParcels: [
            {
              Mouza: 'Raniganj',
              PlotNo: '101',
              KhatianNo: '55',
              TotalArea: '2.5000',
              ApprovedArea: '2.5000',
              PurposeOfPossession: 'Mining / Coal Extraction',
            },
          ],
        },
      }),
    })),
  }
})

// 4. Mock db & transaction
const mockTx = {
  document_instance: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  workflow_freeze: {
    create: vi.fn().mockImplementation(async ({ data }: any) => ({
      freeze_id: data?.freeze_id || 'freeze-uuid',
      ...data,
    })),
  },
  form_i_claim: {
    update: vi.fn(),
  },
  $executeRaw: vi.fn().mockResolvedValue(1),
}

vi.mock('@/lib/db', () => ({
  db: {
    form_i_claim: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
    },
    document_instance: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    workflow_freeze: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    compensation_payroll_line: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn().mockImplementation(async (callback) => {
      return await callback(mockTx)
    }),
    $executeRaw: vi.fn().mockResolvedValue(1),
  },
}))

import { GET as getFormII, POST as postFormII } from '@/app/api/claims/form-ii/route'
import { POST as publishFormIII } from '@/app/api/claims/publish-form-iii/route'
import { db } from '@/lib/db'

describe('Form-II Digital Signature & Form-III 21-Day Publication Window', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuthSuccess = true
    mockAuthUser = {
      id: 'usr-unit-mgr-1',
      name: 'Debashis Roy',
      email: 'droy@coalindia.in',
      roles: ['UnitManager'],
      permissions: ['claim.sign_form_ii'],
    }
    ;((db as any).document_instance.findFirst as any).mockResolvedValue(null)
    ;((db as any).form_i_claim.findMany as any).mockImplementation(async () => {
      const single = await (db as any).form_i_claim.findFirst()
      return single ? [single] : []
    })
  })

  describe('Form-II Digital Signature Ceremony (/api/claims/form-ii)', () => {
    it('rejects unauthenticated requests with 401', async () => {
      mockAuthSuccess = false

      const req = new NextRequest('http://localhost:3000/api/claims/form-ii', {
        method: 'POST',
        body: JSON.stringify({ claim_id: 'claim-101' }),
      })

      const res = await postFormII(req)
      expect(res.status).toBe(401)
    })

    it('rejects users without UnitManager or Admin roles with 403 Forbidden', async () => {
      mockAuthUser = {
        id: 'usr-surveyor-1',
        name: 'Surveyor Amit',
        roles: ['Surveyor'], // not UnitManager or Admin
        permissions: ['claim.view'],
      }

      const req = new NextRequest('http://localhost:3000/api/claims/form-ii', {
        method: 'POST',
        body: JSON.stringify({
          claim_id: 'claim-101',
          remarks: 'Valid justification comment exceeding twenty characters',
        }),
      })

      const res = await postFormII(req)
      const json = await res.json()
      expect(res.status).toBe(403)
      expect(json.error).toMatch(/Unit Manager/i)
    })

    it('rejects submission with remarks shorter than 20 characters per BR-29', async () => {
      const req = new NextRequest('http://localhost:3000/api/claims/form-ii', {
        method: 'POST',
        body: JSON.stringify({
          claim_id: 'claim-101',
          remarks: 'Too short', // 9 characters
        }),
      })

      const res = await postFormII(req)
      const json = await res.json()
      expect(res.status).toBe(400)
      expect(json.error).toMatch(/BR-29/i)
    })

    it('rejects Form-II signing if claim is not in TitleCleared state', async () => {
      ;((db as any).form_i_claim.findFirst as any).mockResolvedValue({
        id: 'claim-101',
        claim_code: 'CLM-101',
        state: 'Submitted', // Not TitleCleared
        proposal_id: 'prop-1',
      })

      const req = new NextRequest('http://localhost:3000/api/claims/form-ii', {
        method: 'POST',
        body: JSON.stringify({
          claim_id: 'claim-101',
          remarks: 'Statutory verification completed thoroughly for tenancy records',
        }),
      })

      const res = await postFormII(req)
      const json = await res.json()
      expect(res.status).toBe(400)
      expect(json.error).toMatch(/TITLE_CLEARED/i)
    })

    it('successfully endorses Form-II, creates document_instance and advances state to FormIISigned', async () => {
      ;((db as any).form_i_claim.findFirst as any).mockResolvedValue({
        id: 'claim-101',
        claim_code: 'CLM-101',
        state: CLAIM_STATES.TITLE_CLEARED,
        proposal_id: 'prop-1',
      })
      ;((db as any).document_instance.findFirst as any).mockResolvedValue(null)
      ;((db as any).document_instance.create as any).mockImplementation(({ data }: any) =>
        Promise.resolve({ ...data, document_instance_id: 'inst-doc-1' })
      )
      ;((db as any).form_i_claim.update as any).mockResolvedValue({
        id: 'claim-101',
        state: CLAIM_STATES.FORM_II_SIGNED,
      })

      const req = new NextRequest('http://localhost:3000/api/claims/form-ii', {
        method: 'POST',
        body: JSON.stringify({
          claim_id: 'claim-101',
          remarks: 'Tenancy land verified on-site against ROR; recommended for Form-III publication.',
        }),
      })

      const res = await postFormII(req)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.success).toBe(true)
      expect(json.state).toBe(CLAIM_STATES.FORM_II_SIGNED)
      expect(json.instance.template_code).toBe('CLAIM_FORM_II')
      expect(json.instance.status).toBe('COMPLETED')

      const signature = json.instance.signature_data_json[0]
      expect(signature.signer).toBe('Debashis Roy')
      expect(signature.role).toBe('UNIT_MANAGER')
      expect(signature.permission).toBe('claim.sign_form_ii')
      expect(signature.remarks).toBe(
        'Tenancy land verified on-site against ROR; recommended for Form-III publication.'
      )

      expect((db as any).form_i_claim.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'claim-101' },
          data: expect.objectContaining({
            state: CLAIM_STATES.FORM_II_SIGNED,
          }),
        })
      )
    })

    it('GET /api/claims/form-ii retrieves resolved particulars, total acres, and signed status', async () => {
      ;((db as any).form_i_claim.findFirst as any).mockResolvedValue({
        id: 'claim-101',
        claim_code: 'CLM-101',
        claimant_name: 'Joydev Mondal',
        state: CLAIM_STATES.FORM_II_SIGNED,
        own_share_acres: 2.5,
      })
      ;((db as any).document_instance.findFirst as any).mockResolvedValue({
        document_instance_id: 'inst-doc-1',
        template_code: 'CLAIM_FORM_II',
        signature_data_json: [
          {
            signer: 'Debashis Roy',
            role: 'UNIT_MANAGER',
            signed_at: new Date().toISOString(),
          },
        ],
      })
      ;((db as any).compensation_payroll_line.findFirst as any).mockResolvedValue({
        total_award: 1850000,
      })

      const req = new NextRequest('http://localhost:3000/api/claims/form-ii?claim_id=claim-101')
      const res = await getFormII(req)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.success).toBe(true)
      expect(json.claim_code).toBe('CLM-101')
      expect(json.claimant_name).toBe('Joydev Mondal')
      expect(json.total_acres).toBe(2.5)
      expect(json.recommended_compensation).toBe(1850000)
      expect(json.is_signed).toBe(true)
      expect(json.resolved_data.fields.UnitName).toBe('Raniganj Colliery')
    })
  })

  describe('Form-III 21-Day Statutory Publication (/api/claims/publish-form-iii)', () => {
    beforeEach(() => {
      mockAuthUser = {
        id: 'usr-alo-1',
        name: 'Area Land Officer Sharma',
        roles: ['AreaLandOfficer'],
        permissions: ['claim.publish_form_iii'],
      }
    })

    it('rejects publishing if user is not AreaLandOfficer, AreaGeneralManager, or Admin', async () => {
      mockAuthUser = {
        id: 'usr-clerk-1',
        name: 'Clerk Gupta',
        roles: ['RevenueInspector'],
        permissions: ['claim.view'],
      }

      const req = new NextRequest('http://localhost:3000/api/claims/publish-form-iii', {
        method: 'POST',
        body: JSON.stringify({ claim_id: 'claim-101' }),
      })

      const res = await publishFormIII(req)
      const json = await res.json()
      expect(res.status).toBe(403)
      expect(json.error).toMatch(/Area Land Officers/i)
    })

    it('rejects publication if Form-I claim is not in FormIISigned state', async () => {
      ;((db as any).form_i_claim.findFirst as any).mockResolvedValue({
        id: 'claim-101',
        claim_code: 'CLM-101',
        state: CLAIM_STATES.TITLE_CLEARED, // Not FormIISigned
        proposal_id: 'prop-1',
      })

      const req = new NextRequest('http://localhost:3000/api/claims/publish-form-iii', {
        method: 'POST',
        body: JSON.stringify({ claim_id: 'claim-101' }),
      })

      const res = await publishFormIII(req)
      const json = await res.json()
      expect(res.status).toBe(400)
      expect(json.error).toMatch(/FORM_II_SIGNED/i)
    })

    it('rejects publication if Form-II document instance has not been signed', async () => {
      ;((db as any).form_i_claim.findFirst as any).mockResolvedValue({
        id: 'claim-101',
        claim_code: 'CLM-101',
        state: CLAIM_STATES.FORM_II_SIGNED,
        proposal_id: 'prop-1',
      })
      // No signed Form-II document found
      ;((db as any).document_instance.findFirst as any).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/claims/publish-form-iii', {
        method: 'POST',
        body: JSON.stringify({ claim_id: 'claim-101' }),
      })

      const res = await publishFormIII(req)
      const json = await res.json()
      expect(res.status).toBe(400)
      expect(json.error).toMatch(/Form-II document has not been certified/i)
    })

    it('establishes 21-day statutory notice, records dual workflow freezes, advances state to Published, and emits event', async () => {
      ;((db as any).form_i_claim.findFirst as any).mockResolvedValue({
        id: 'claim-101',
        claim_code: 'CLM-101',
        state: CLAIM_STATES.FORM_II_SIGNED,
        proposal_id: 'b6f6f976-5fa4-46c4-b4a1-0985288df7ee',
      })

      // Form-II signed doc exists
      ;((db as any).document_instance.findFirst as any).mockResolvedValue({
        document_instance_id: 'inst-doc-ii',
        template_code: 'CLAIM_FORM_II',
        status: 'COMPLETED',
        signature_data_json: [{ signer: 'Unit Manager' }],
      })

      mockTx.document_instance.findFirst.mockResolvedValue(null)
      mockTx.document_instance.create.mockResolvedValue({
        document_instance_id: 'inst-form-iii-1',
        template_code: 'CLAIM_FORM_III',
        status: 'COMPLETED',
      })

      mockTx.workflow_freeze.create
        .mockResolvedValueOnce({
          freeze_id: 'frz-payout-1',
          entity_type: 'FORM_I_CLAIM',
          entity_id: 'claim-101',
          freeze_type: 'PAYOUT_FROZEN',
          reason: 'Statutory 21-day Form-III public objection period active',
          status: 'ACTIVE',
          created_ts: BigInt(1700000000),
        })
        .mockResolvedValueOnce({
          freeze_id: 'frz-poss-2',
          entity_type: 'FORM_I_CLAIM',
          entity_id: 'claim-101',
          freeze_type: 'POSSESSION_FROZEN',
          reason: 'Statutory 21-day Form-III notice window active',
          status: 'ACTIVE',
          created_ts: BigInt(1700000000),
        })

      mockTx.form_i_claim.update.mockResolvedValue({
        id: 'claim-101',
        state: CLAIM_STATES.PUBLISHED,
      })

      const req = new NextRequest('http://localhost:3000/api/claims/publish-form-iii', {
        method: 'POST',
        body: JSON.stringify({
          claim_id: 'claim-101',
          window_days: 21,
        }),
      })

      const res = await publishFormIII(req)
      const json = await res.json()

      expect(res.status).toBe(200)
      expect(json.success).toBe(true)
      expect(json.state).toBe(CLAIM_STATES.PUBLISHED)
      expect(json.public_window_days).toBe(21)
      expect(json.web_url).toBe('/public/form-iii/claim-101')

      // Verify 21-day timeline
      const publishedAt = new Date(json.published_at)
      const expiresAt = new Date(json.expires_at)
      const diffDays = Math.round((expiresAt.getTime() - publishedAt.getTime()) / (1000 * 60 * 60 * 24))
      expect(diffDays).toBe(21)

      // Verify dual workflow freezes in disbursement schema
      expect(json.freezes).toHaveLength(2)
      expect(json.freezes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            freeze_type: 'PAYOUT_FROZEN',
            entity_type: 'FORM_I_CLAIM',
            entity_id: 'claim-101',
            status: 'ACTIVE',
            is_active: true,
          }),
          expect.objectContaining({
            freeze_type: 'POSSESSION_FROZEN',
            entity_type: 'FORM_I_CLAIM',
            entity_id: 'claim-101',
            status: 'ACTIVE',
            is_active: true,
          }),
        ])
      )

      // Verify publication insert in claims.notification_publication
      expect(mockTx.$executeRaw).toHaveBeenCalled()

      // Verify claim updated to Published state
      expect(mockTx.form_i_claim.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'claim-101' },
          data: expect.objectContaining({
            state: CLAIM_STATES.PUBLISHED,
          }),
        })
      )

      // Verify FORM_III_PUBLISHED event dispatched to EventBus outbox
      expect(mockEventBusPublish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'FORM_III_PUBLISHED',
          module: 'FORM_I_CLAIM',
          entity_id: 'claim-101',
          data: expect.objectContaining({
            claim_id: 'claim-101',
            window_days: 21,
            freezes: ['PAYOUT_FROZEN', 'POSSESSION_FROZEN'],
          }),
        })
      )
    })
  })
})
