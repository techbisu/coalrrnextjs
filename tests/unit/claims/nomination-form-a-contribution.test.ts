import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Decimal } from 'decimal.js'
import { POST } from '@/app/api/claims/nomination-form-a/route'
import { PrismaNomineePoolRepository } from '@/infrastructure/persistence/repositories/PrismaNomineePoolRepository'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { employmentConfig } from '@/core/config/employment.config'
import { db } from '@/lib/db'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/db', () => {
  const mockDb: any = {
    form_i_claim: {
      findUnique: vi.fn(),
    },
    form_i_claim_plot: {
      findFirst: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    plot_schedule: {
      findFirst: vi.fn(),
    },
    project: {
      findUnique: vi.fn(),
    },
    share_register: {
      findFirst: vi.fn(),
    },
    employment_nominee_pool: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    employment_nominee_pool_contribution: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $executeRaw: vi.fn().mockResolvedValue(1),
    $transaction: vi.fn(async (cb: any) => (typeof cb === 'function' ? cb(mockDb) : cb)),
  }
  return { db: mockDb }
})

describe('POST /api/claims/nomination-form-a — 42P10 Regression & Contribution Lifecycle', () => {
  const exactUserPayload = {
    claim_id: 'CLM-2026-4101-0206',
    nominee_name: 'Goutam Roy',
    relationship_with_landloser: 'Self',
    caste_category: 'General',
    date_of_birth: '2000-01-01',
    educational_qualification: '10th Pass (Matriculate)',
    form_d_declaration: true,
    gender: 'Male',
    nominated_share_acres: 1.2,
    nomination_share_percentage: 100,
    nominee_aadhaar_epic: '678900987667',
    nominee_pan_no: 'ABCDE4401G',
    present_address: 'demo',
    total_nominated_share_acres: 1.2,
  }

  const baseClaim = {
    id: 'CLM-2026-4101-0206',
    claim_code: 'FORM1-2026-0206',
    proposal_id: '235d4791-928f-4cc7-a3f7-9100096013dc',
    owner_id: 'b1010001-0000-4000-8000-000000000009',
    opted_monetary_in_lieu_of_employment: false,
    form_i_claim_plot: [
      {
        id: 'CLM-PLOT-4101-0206',
        plot_no: '193050110812061',
        own_share_acres: 1.2,
        opted_monetary_in_lieu: false,
        share_reg_id: 'SR-235D-4101-206',
        plot_schedule_id: '172',
      },
    ],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: { id: 'staff-officer-1', roles: ['admin'], permissions: ['*'] },
    } as any)
    vi.mocked(getCurrentCitizen).mockResolvedValue(null)
    vi.mocked(db.form_i_claim.findUnique).mockResolvedValue(baseClaim as any)
    vi.mocked(db.form_i_claim_plot.findFirst).mockResolvedValue(null)
    vi.mocked(db.acq_proposal.findUnique).mockResolvedValue({
      proposal_id: '235d4791-928f-4cc7-a3f7-9100096013dc',
      proj_cd: 'PROJ_4101',
    } as any)
    vi.mocked(db.project.findUnique).mockResolvedValue({ projCd: 'PROJ_4101' } as any)
    vi.mocked(db.share_register.findFirst).mockResolvedValue({
      share_reg_id: 'SR-235D-4101-206',
      claim_id: 'CLM-2026-4101-0206',
      share_status: 'CONFIRMED',
    } as any)
    ;(vi.mocked(db.employment_nominee_pool.update) as any).mockImplementation(async ({ where, data }: any) => ({
      pool_id: where.pool_id,
      ...data,
    }))
  })

  function makeReq(body: Record<string, unknown> = exactUserPayload) {
    return new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  it('1. creates first-time contribution cleanly with exact user payload (findFirst -> null -> create)', async () => {
    vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
    ;(vi.mocked(db.employment_nominee_pool.create) as any).mockImplementation(async ({ data }: any) => data)
    vi.mocked(db.employment_nominee_pool_contribution.findFirst)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
    ;(vi.mocked(db.employment_nominee_pool_contribution.create) as any).mockImplementation(async ({ data }: any) => data)
    vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([{ share_acres: 1.2 }] as any)

    const res = await POST(makeReq())
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.success).toBe(true)
    expect(json.contribution.share_reg_id).toBe('SR-235D-4101-206')
    expect(json.contribution.status).toBe('ACTIVE')
    expect(json.pool.pooled_acreage).toBe('1.2000')
    expect(json.pool.status).toBe('FORMING')

    expect(db.$executeRaw).toHaveBeenCalledTimes(1)
    expect(db.employment_nominee_pool_contribution.create).toHaveBeenCalledTimes(1)
    expect(db.employment_nominee_pool_contribution.update).not.toHaveBeenCalled()
    expect((db.employment_nominee_pool_contribution as any).upsert).toBeUndefined()
  })

  it('2. updates existing ACTIVE contribution without calling create or upsert', async () => {
    vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue({
      pool_id: 'pool-active-1',
      proj_cd: 'PROJ_4101',
      nominee_pan_last4: '401G',
    } as any)
    vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValueOnce({
      id: 'contrib-existing-1',
      pool_id: 'pool-active-1',
      share_reg_id: 'SR-235D-4101-206',
      status: 'ACTIVE',
      share_acres: 1.0,
    } as any)
    ;(vi.mocked(db.employment_nominee_pool_contribution.update) as any).mockImplementation(async ({ data }: any) => ({
      id: 'contrib-existing-1',
      pool_id: 'pool-active-1',
      share_reg_id: 'SR-235D-4101-206',
      ...data,
    }))
    vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([{ share_acres: 1.2 }] as any)

    const res = await POST(makeReq())
    expect(res.status).toBe(200)
    expect(db.employment_nominee_pool_contribution.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'contrib-existing-1' },
        data: expect.objectContaining({
          share_acres: 1.2,
          status: 'ACTIVE',
          revoked_reason: null,
          revoked_at: null,
        }),
      })
    )
    expect(db.employment_nominee_pool_contribution.create).not.toHaveBeenCalled()
  })

  it('3a. re-contributes after REVOKED in the same pool by reactivating existing row without 42P10', async () => {
    vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue({
      pool_id: 'pool-revoked-same',
      proj_cd: 'PROJ_4101',
      nominee_pan_last4: '401G',
    } as any)
    vi.mocked(db.employment_nominee_pool_contribution.findFirst)
      .mockResolvedValueOnce({
        id: 'contrib-revoked-1',
        pool_id: 'pool-revoked-same',
        share_reg_id: 'SR-235D-4101-206',
        status: 'REVOKED',
        revoked_reason: 'WITHDRAWN',
        revoked_at: BigInt(1700000000),
      } as any)
      .mockResolvedValueOnce(null) // not active in any other pool
    ;(vi.mocked(db.employment_nominee_pool_contribution.update) as any).mockImplementation(async ({ data }: any) => ({
      id: 'contrib-revoked-1',
      pool_id: 'pool-revoked-same',
      share_reg_id: 'SR-235D-4101-206',
      ...data,
    }))
    vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([{ share_acres: 1.2 }] as any)

    const res = await POST(makeReq())
    expect(res.status).toBe(200)
    expect(db.employment_nominee_pool_contribution.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'contrib-revoked-1' },
        data: expect.objectContaining({
          status: 'ACTIVE',
          revoked_reason: null,
          revoked_at: null,
        }),
      })
    )
    expect(db.employment_nominee_pool_contribution.create).not.toHaveBeenCalled()
  })

  it('3b. re-contributes to a new pool after prior REVOKED contribution in another pool', async () => {
    vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
    ;(vi.mocked(db.employment_nominee_pool.create) as any).mockImplementation(async ({ data }: any) => data)
    // First findFirst (same pool) -> null; second findFirst (activeElsewhere, status != REVOKED) -> null
    vi.mocked(db.employment_nominee_pool_contribution.findFirst)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
    ;(vi.mocked(db.employment_nominee_pool_contribution.create) as any).mockImplementation(async ({ data }: any) => data)
    vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([{ share_acres: 1.2 }] as any)

    const res = await POST(makeReq())
    expect(res.status).toBe(200)
    expect(db.employment_nominee_pool_contribution.create).toHaveBeenCalledTimes(1)
  })

  it('4a. rejects with 400 when share_reg_id is already actively pledged to another pool', async () => {
    vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
    ;(vi.mocked(db.employment_nominee_pool.create) as any).mockImplementation(async ({ data }: any) => data)
    vi.mocked(db.employment_nominee_pool_contribution.findFirst)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'contrib-other-pool',
        pool_id: 'other-pool-999',
        share_reg_id: 'SR-235D-4101-206',
        status: 'ACTIVE',
      } as any)

    const res = await POST(makeReq())
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('already pledged to another active or consumed nominee pool')
    expect(db.employment_nominee_pool_contribution.create).not.toHaveBeenCalled()
  })

  it('4b. rejects with 400 when existing contribution in pool is already CONSUMED', async () => {
    vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue({
      pool_id: 'pool-consumed-1',
      proj_cd: 'PROJ_4101',
    } as any)
    vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValueOnce({
      id: 'contrib-consumed-1',
      pool_id: 'pool-consumed-1',
      share_reg_id: 'SR-235D-4101-206',
      status: 'CONSUMED',
    } as any)

    const res = await POST(makeReq())
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toContain('already been consumed')
    expect(db.employment_nominee_pool_contribution.update).not.toHaveBeenCalled()
  })
})

describe('PrismaNomineePoolRepository.addContribution — Revocation & Double-Pledge Guards', () => {
  let mockTx: any
  let repo: PrismaNomineePoolRepository

  beforeEach(() => {
    mockTx = {
      employment_nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({ pool_id: 'pool-1', status: 'FORMING', threshold_met: false }),
        update: vi.fn().mockResolvedValue({ pool_id: 'pool-1', status: 'FORMING' }),
      },
      employment_nominee_pool_contribution: {
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([{ share_acres: '1.2', status: 'ACTIVE' }]),
        create: vi.fn().mockImplementation(async ({ data }: any) => data),
        update: vi.fn().mockImplementation(async ({ where, data }: any) => ({ id: where.id, ...data })),
      },
      $executeRaw: vi.fn().mockResolvedValue(1),
    }
    const txMgr: ITransactionManager = {
      runInTransaction: vi.fn(async (fn: (tx: TxClient) => Promise<any>) => fn(mockTx)),
    }
    repo = new PrismaNomineePoolRepository(txMgr)
  })

  it('creates contribution when no prior row exists and share is not pledged elsewhere', async () => {
    mockTx.employment_nominee_pool_contribution.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)

    const res = await repo.addContribution({
      pool_id: 'pool-1',
      share_reg_id: 'SR-1',
      form_i_claim_id: 'CLM-1',
      share_acres: new Decimal('1.2'),
      source: employmentConfig.nominationSources.PORTAL,
      entry_by: 'actor-1',
    })

    expect(res.share_reg_id).toBe('SR-1')
    expect(mockTx.employment_nominee_pool_contribution.create).toHaveBeenCalledTimes(1)
    expect(mockTx.employment_nominee_pool_contribution.update).not.toHaveBeenCalled()
  })

  it('reactivates REVOKED contribution in the same pool instead of throwing or colliding', async () => {
    mockTx.employment_nominee_pool_contribution.findFirst
      .mockResolvedValueOnce({
        id: 'contrib-rev-1',
        pool_id: 'pool-1',
        share_reg_id: 'SR-1',
        status: 'REVOKED',
      })
      .mockResolvedValueOnce(null)

    const res = await repo.addContribution({
      pool_id: 'pool-1',
      share_reg_id: 'SR-1',
      form_i_claim_id: 'CLM-1',
      share_acres: new Decimal('1.2'),
      source: employmentConfig.nominationSources.PORTAL,
      entry_by: 'actor-1',
    })

    expect(res.id).toBe('contrib-rev-1')
    expect(res.status).toBe('ACTIVE')
    expect(res.revoked_reason).toBeNull()
    expect(mockTx.employment_nominee_pool_contribution.update).toHaveBeenCalledTimes(1)
    expect(mockTx.employment_nominee_pool_contribution.create).not.toHaveBeenCalled()
  })

  it('rejects active duplicate in same pool', async () => {
    mockTx.employment_nominee_pool_contribution.findFirst.mockResolvedValueOnce({
      id: 'contrib-act-1',
      pool_id: 'pool-1',
      share_reg_id: 'SR-1',
      status: 'ACTIVE',
    })

    await expect(
      repo.addContribution({
        pool_id: 'pool-1',
        share_reg_id: 'SR-1',
        share_acres: new Decimal('1.2'),
        source: employmentConfig.nominationSources.PORTAL,
        entry_by: 'actor-1',
      })
    ).rejects.toThrow('Contribution already exists')
  })

  it('rejects if share is actively pledged to another pool', async () => {
    mockTx.employment_nominee_pool_contribution.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'contrib-other-1',
        pool_id: 'pool-2',
        share_reg_id: 'SR-1',
        status: 'ACTIVE',
      })

    await expect(
      repo.addContribution({
        pool_id: 'pool-1',
        share_reg_id: 'SR-1',
        share_acres: new Decimal('1.2'),
        source: employmentConfig.nominationSources.PORTAL,
        entry_by: 'actor-1',
      })
    ).rejects.toThrow('STATUTORY_VIOLATION')
  })
})
