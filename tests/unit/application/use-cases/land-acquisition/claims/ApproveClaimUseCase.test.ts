import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ApproveClaimUseCase } from '@/application/use-cases/land-acquisition/claims/ApproveClaimUseCase'
import { EventBus } from '@/core/notifications/EventBus'
import { CLAIM_STATES } from '@/core/config/claims.config'

vi.mock('@/lib/db', () => ({
  db: {
    form_i_claim: {
      findUnique: vi.fn(),
    },
    account: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(),
  },
}))

import { db } from '@/lib/db'

describe('ApproveClaimUseCase', () => {
  const mockTx = {
    share_register: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    land_owner: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    account: {
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    form_i_claim: {
      update: vi.fn(),
    },
    form_i_claim_plot: {
      update: vi.fn(),
    },
    bank_account: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  }

  const mockTxManager = {
    runInTransaction: vi.fn(async (cb) => cb(mockTx)),
  } as any

  const mockMaterializeClaimUseCase = {
    execute: vi.fn(),
  } as any

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fails if claim is not found', async () => {
    ;(db.form_i_claim.findUnique as any).mockResolvedValue(null)

    const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
    const result = await useCase.execute({ claim_id: 'non-existent' })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('Claim not found')
  })

  it('fails if inherited claim lacks legal heir authorization documents', async () => {
    ;(db.form_i_claim.findUnique as any).mockResolvedValue({
      id: 'claim-heir-1',
      claim_code: 'FORM1-2026-1001',
      ownership_source: 'INHERITED',
      magistrate_affidavit_doc_id: null,
      title_deed_doc_id: null,
      dispute_doc_id: null,
      form_i_claim_plot: [],
    })

    const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
    const result = await useCase.execute({ claim_id: 'claim-heir-1' })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('Cannot clear title for inherited claim')
  })

  it('delegates to MaterializeClaimUseCase for Direct Purchase (Case B, missing share_reg_id)', async () => {
    ;(db.form_i_claim.findUnique as any).mockResolvedValue({
      id: 'claim-direct-1',
      claim_code: 'FORM1-2026-2001',
      share_reg_id: null,
      ownership_source: 'RECORDED_OWNER',
      form_i_claim_plot: [
        { id: 'p1', share_reg_id: null },
      ],
    })

    mockMaterializeClaimUseCase.execute.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: {
        claim_id: 'claim-direct-1',
        owner_id: 'owner-dp-1',
        share_reg_id: 'SRG-D123',
      },
    })

    const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
    const result = await useCase.execute({ claim_id: 'claim-direct-1', approved_by: 'lawyer-1' })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.owner_id).toBe('owner-dp-1')
    expect(mockMaterializeClaimUseCase.execute).toHaveBeenCalledWith({
      claim_id: 'claim-direct-1',
      actor: 'lawyer-1',
    })
  })

  it('performs atomic First-Write-Wins PAN backfill when recorded owner has null PAN', async () => {
    const claimantPanHash = 'a'.repeat(64)
    ;(db.form_i_claim.findUnique as any).mockResolvedValue({
      id: 'claim-1',
      claim_code: 'FORM1-2026-3001',
      share_reg_id: 'SRG-SLICE-1',
      citizen_id_hash: claimantPanHash,
      claimant_name: 'Ramesh Mondal',
      ownership_source: 'RECORDED_OWNER',
      form_i_claim_plot: [
        { id: 'plot-1', share_reg_id: 'SRG-SLICE-1' },
      ],
    })

    mockTx.share_register.findUnique.mockResolvedValue({
      share_reg_id: 'SRG-SLICE-1',
      owner_id: 'owner-ror-1',
      share_status: 'UNCLAIMED',
    })

    mockTx.land_owner.findUnique.mockResolvedValue({
      owner_id: 'owner-ror-1',
      full_name: 'Land Owner',
      pan_hash: null, // Unverified RoR import
      pan_last4: null,
    })

    const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
    const result = await useCase.execute({ claim_id: 'claim-1', approved_by: 'officer-99' })

    expect(result.isSuccess).toBe(true)
    expect(result.value!.owner_id).toBe('owner-ror-1')

    // 1. Backfilled into recorded owner without creating duplicate owner
    expect(mockTx.land_owner.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { owner_id: 'owner-ror-1' },
        data: expect.objectContaining({
          pan_hash: claimantPanHash,
          full_name: 'Ramesh Mondal',
          updt_by: 'officer-99',
        }),
      })
    )

    // 2. share_register updated to CLAIMED and pan_hash stamped
    expect(mockTx.share_register.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { share_reg_id: 'SRG-SLICE-1' },
        data: expect.objectContaining({
          pan_hash: claimantPanHash,
          share_status: 'CLAIMED',
          owner_id: 'owner-ror-1',
        }),
      })
    )

    // 3. Claim state set to TITLE_CLEARED
    expect(mockTx.form_i_claim.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'claim-1' },
        data: expect.objectContaining({
          state: CLAIM_STATES.TITLE_CLEARED,
          ecl_approval_status: 'APPROVED',
          owner_id: 'owner-ror-1',
        }),
      })
    )

    // 4. Plot title status set to CLEAR
    expect(mockTx.form_i_claim_plot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'plot-1' },
        data: expect.objectContaining({
          title_approval_status: 'CLEAR',
        }),
      })
    )

    // 5. Outbox events published
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'REGISTER_PAN_LINKED',
        entity_id: 'SRG-SLICE-1',
        data: expect.objectContaining({
          share_reg_id: 'SRG-SLICE-1',
          owner_id: 'owner-ror-1',
          pan_hash: claimantPanHash,
        }),
      })
    )
  })

  it('fails loud on PAN collision if recorded owner already has a different verified PAN', async () => {
    const claimantPanHash = 'a'.repeat(64)
    const existingVerifiedPan = 'b'.repeat(64)

    ;(db.form_i_claim.findUnique as any).mockResolvedValue({
      id: 'claim-conflict',
      claim_code: 'FORM1-2026-4001',
      share_reg_id: 'SRG-SLICE-2',
      citizen_id_hash: claimantPanHash,
      claimant_name: 'Imposter or Wrong Slice',
      ownership_source: 'RECORDED_OWNER',
      form_i_claim_plot: [
        { id: 'plot-1', share_reg_id: 'SRG-SLICE-2' },
      ],
    })

    mockTx.share_register.findUnique.mockResolvedValue({
      share_reg_id: 'SRG-SLICE-2',
      owner_id: 'owner-ror-2',
    })

    mockTx.land_owner.findUnique.mockResolvedValue({
      owner_id: 'owner-ror-2',
      full_name: 'Legitimate Owner',
      pan_hash: existingVerifiedPan, // Already verified with different PAN!
      pan_last4: 'BBBB',
    })

    const useCase = new ApproveClaimUseCase(mockTxManager, mockMaterializeClaimUseCase)
    const result = await useCase.execute({ claim_id: 'claim-conflict', approved_by: 'officer-99' })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('Identity Conflict: Recorded owner (owner-ror-2) already bound to verified PAN')
    expect(mockTx.land_owner.update).not.toHaveBeenCalled()
  })
})
