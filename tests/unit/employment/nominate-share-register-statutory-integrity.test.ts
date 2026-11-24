import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaNomineePoolRepository } from '@/infrastructure/persistence/repositories/PrismaNomineePoolRepository'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { Decimal } from 'decimal.js'

describe('PrismaNomineePoolRepository — Statutory Share Register Integrity', () => {
  let repository: PrismaNomineePoolRepository
  let mockTx: any
  let mockTxManager: ITransactionManager

  beforeEach(() => {
    mockTx = {
      form_i_claim: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      acq_proposal: {
        findUnique: vi.fn(),
      },
      plot_schedule: {
        findFirst: vi.fn(),
      },
      form_i_claim_plot: {
        findMany: vi.fn(),
      },
      project: {
        findUnique: vi.fn(),
      },
      employment_nominee_pool: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      employment_nominee_pool_contribution: {
        findFirst: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      share_register: {
        findFirst: vi.fn(),
        create: vi.fn(),
      },
    }

    mockTxManager = {
      runInTransaction: vi.fn(async (fn: (tx: TxClient) => Promise<any>) => fn(mockTx as any)),
    }

    repository = new PrismaNomineePoolRepository(mockTxManager)

    // Base valid mocks
    mockTx.form_i_claim.findUnique.mockResolvedValue({
      id: 'claim-123',
      own_share_acres: '3.0',
      proposal_id: 'prop-1',
      owner_id: 'owner-1',
    })
    mockTx.acq_proposal.findUnique.mockResolvedValue({
      proposal_id: 'prop-1',
      proj_cd: 'PROJ-TEST',
    })
    mockTx.project.findUnique.mockResolvedValue({
      projCd: 'PROJ-TEST',
    })
    mockTx.employment_nominee_pool.findFirst.mockResolvedValue(null)
    mockTx.employment_nominee_pool.create.mockImplementation((args: any) => ({
      pool_id: 'pool-uuid-1',
      ...args.data,
    }))
    mockTx.employment_nominee_pool_contribution.findFirst.mockResolvedValue(null)
    mockTx.employment_nominee_pool_contribution.create.mockImplementation((args: any) => ({
      id: 'contrib-1',
      ...args.data,
    }))
    mockTx.employment_nominee_pool.update.mockImplementation((args: any) => ({
      pool_id: args.where.pool_id,
      ...args.data,
    }))
  })

  it('fails loud when no share_reg_id is supplied and no share_register exists for claim', async () => {
    mockTx.share_register.findFirst.mockResolvedValue(null)

    await expect(
      repository.nominateClaim({
        nomineeHash: 'NOMINEE_PAN_HASH_123',
        nomineeName: 'Jane Doe',
        claimId: 'claim-123',
        shareAcres: new Decimal(2.0),
        projCd: 'PROJ-TEST',
        actorId: 'test-user',
      })
    ).rejects.toThrow(
      'No verified share_register found for claim claim-123. Employment nomination requires an adjudicated and verified land share from Module 3.'
    )

    // Strictly ensure no fabricated share_register was created
    expect(mockTx.share_register.create).not.toHaveBeenCalled()
  })

  it('fails loud when supplied share_reg_id does not exist in share_register', async () => {
    mockTx.share_register.findFirst.mockResolvedValue(null)

    await expect(
      repository.nominateClaim({
        nomineeHash: 'NOMINEE_PAN_HASH_123',
        nomineeName: 'Jane Doe',
        claimId: 'claim-123',
        shareRegId: 'sr-nonexistent',
        shareAcres: new Decimal(2.0),
        projCd: 'PROJ-TEST',
        actorId: 'test-user',
      })
    ).rejects.toThrow(
      'Invalid share_reg_id sr-nonexistent. Verified land share record does not exist.'
    )

    expect(mockTx.share_register.create).not.toHaveBeenCalled()
  })

  it('fails loud when supplied share_reg_id belongs to a different claim', async () => {
    mockTx.share_register.findFirst.mockResolvedValue({
      share_reg_id: 'sr-other',
      claim_id: 'claim-different',
      owner_id: 'owner-1',
    })

    await expect(
      repository.nominateClaim({
        nomineeHash: 'NOMINEE_PAN_HASH_123',
        nomineeName: 'Jane Doe',
        claimId: 'claim-123',
        shareRegId: 'sr-other',
        shareAcres: new Decimal(2.0),
        projCd: 'PROJ-TEST',
        actorId: 'test-user',
      })
    ).rejects.toThrow(
      'Invalid share_reg_id sr-other. Verified land share belongs to claim claim-different, not claim claim-123.'
    )

    expect(mockTx.share_register.create).not.toHaveBeenCalled()
  })

  it('fails loud when supplied share_reg_id belongs to a different landowner', async () => {
    mockTx.share_register.findFirst.mockResolvedValue({
      share_reg_id: 'sr-other-owner',
      claim_id: 'claim-123',
      owner_id: 'owner-different',
    })

    await expect(
      repository.nominateClaim({
        nomineeHash: 'NOMINEE_PAN_HASH_123',
        nomineeName: 'Jane Doe',
        claimId: 'claim-123',
        shareRegId: 'sr-other-owner',
        shareAcres: new Decimal(2.0),
        projCd: 'PROJ-TEST',
        actorId: 'test-user',
      })
    ).rejects.toThrow(
      'Invalid share_reg_id sr-other-owner. Verified land share belongs to a different landowner.'
    )

    expect(mockTx.share_register.create).not.toHaveBeenCalled()
  })

  it('successfully links verified share_register when found by claim_id and NEVER fabricates rows', async () => {
    mockTx.share_register.findFirst.mockResolvedValue({
      share_reg_id: 'sr-valid-1',
      claim_id: 'claim-123',
      owner_id: 'owner-1',
    })

    const pool = await repository.nominateClaim({
      nomineeHash: 'NOMINEE_PAN_HASH_123',
      nomineeName: 'Jane Doe',
      claimId: 'claim-123',
      shareAcres: new Decimal(2.0),
      projCd: 'PROJ-TEST',
      actorId: 'test-user',
    })

    expect(pool).toBeDefined()
    expect(mockTx.employment_nominee_pool_contribution.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          share_reg_id: 'sr-valid-1',
          form_i_claim_id: 'claim-123',
        }),
      })
    )
    expect(mockTx.share_register.create).not.toHaveBeenCalled()
  })
})
