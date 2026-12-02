import { describe, it, expect, vi, beforeEach } from 'vitest'
import { SubmitClaimUseCase } from '@/application/use-cases/land-acquisition/claims/SubmitClaimUseCase'

vi.mock('@/lib/db', () => ({
  db: {
    account: {
      findFirst: vi.fn(),
    },
    land_owner: {
      upsert: vi.fn(),
    },
    share_register: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    plot_schedule: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      update: vi.fn(),
    },
    compensation_payroll_line: {
      updateMany: vi.fn(),
    },
  },
}))

import { db } from '@/lib/db'

describe('SubmitClaimUseCase with ClaimTallyService', () => {
  const mockClaimRepo = {
    create: vi.fn(),
    findByCitizenAndPlot: vi.fn(),
    findShareRegisterWithKhatian: vi.fn(),
    findPlotScheduleByNoOrId: vi.fn(),
    linkShareToClaim: vi.fn(),
  } as any

  const mockPlotRepo = {
    findById: vi.fn(),
  } as any

  beforeEach(() => {
    vi.clearAllMocks()
    ;(db.account.findFirst as any).mockResolvedValue(null)
    ;(db.land_owner.upsert as any).mockResolvedValue({})
    mockClaimRepo.findByCitizenAndPlot.mockResolvedValue(null)
    mockClaimRepo.findPlotScheduleByNoOrId.mockResolvedValue({
      schedule_id: 'sched-1',
      proposal_id: 'prop-1',
      acq_status: 'PROPOSED',
      acq_proposal: {
        proposal_id: 'prop-1',
        acq_mode_id: 1,
        overall_status: 'GazetteS9Published',
      },
    })
    mockClaimRepo.isProposalShareRegisterLocked = vi.fn().mockResolvedValue(true)
    mockPlotRepo.findById.mockResolvedValue({ area_acres: 5.0 })
  })

  it('evaluates exact match to Tier 1 MATCH and links share register', async () => {
    const mockSlice = {
      share_reg_id: 'SRG-101',
      proposal_id: 'prop-1',
      khatian_id: 'KH-101',
      owner_id: 'owner-ror-1',
      share_status: 'UNCLAIMED',
      khatian_share: {
        share_acres: 1.2500,
        khatian: { khatian_no: '101' },
        land_owner: { full_name: 'Subhash Chandra' },
      },
    }

    mockClaimRepo.findShareRegisterWithKhatian.mockResolvedValue(mockSlice)

    mockClaimRepo.create.mockImplementation(async (data: any) => ({
      ...data,
      id: 'claim-101',
      form_v_eligible: false,
      submitted_at: new Date('2026-10-13T10:00:00Z'),
      transparency_window_ends_at: new Date('2026-11-03T10:00:00Z'),
    }))

    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)

    const result = await useCase.execute({
      panNumber: 'ABCDE1234F',
      claimant_name: 'Subhash Chandra',
      father_husband_name: 'Late Bimal Chandra',
      present_address: 'Village A',
      permanent_address: 'Village A',
      occupation: 'Farmer',
      gender: 'MALE',
      religion: 'HINDU',
      caste_category: 'GENERAL',
      pincode: '713301',
      photo_doc_id: 'doc-photo',
      magistrate_affidavit_doc_id: 'doc-affidavit',
      passbook_doc_id: 'doc-passbook',
      title_deed_doc_id: 'doc-title',
      ownership_source: 'RECORDED_OWNER',
      share_reg_id: 'SRG-101',
      plot_entries: [
        {
          plot_id: 'plot-1',
          khatian_no: '101',
          own_share_acres: 1.2500,
          share_reg_id: 'SRG-101',
        },
      ],
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.match_status).toBe('MATCH')
    expect(result.value.match_score).toBe(1.0000)
    expect(result.value.match_detail.tier).toBe(1)
    expect(result.value.match_detail.khatian).toBe('exact')
    expect(result.value.match_detail.acres).toBe('exact')

    // Verifies share_register linked
    expect(mockClaimRepo.linkShareToClaim).toHaveBeenCalledWith(
      'SRG-101',
      expect.objectContaining({
        claimId: 'claim-101',
        ownerId: 'owner-ror-1',
      })
    )
  })

  it('routes inherited or partial acreage claims to Tier 2 PENDING_REVIEW', async () => {
    const mockSlice = {
      share_reg_id: 'SRG-102',
      proposal_id: 'prop-1',
      khatian_id: 'KH-102',
      owner_id: 'owner-ror-2',
      share_status: 'UNCLAIMED',
      khatian_share: {
        share_acres: 2.0000,
        khatian: { khatian_no: '102' },
        land_owner: { full_name: 'Deceased Ancestor' },
      },
    }

    mockClaimRepo.findShareRegisterWithKhatian.mockResolvedValue(mockSlice)

    mockClaimRepo.create.mockImplementation(async (data: any) => ({
      ...data,
      id: 'claim-102',
      form_v_eligible: false,
      submitted_at: new Date('2026-10-13T10:00:00Z'),
      transparency_window_ends_at: new Date('2026-11-03T10:00:00Z'),
    }))

    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)

    const result = await useCase.execute({
      panNumber: 'WXYZP9876Q',
      claimant_name: 'Heir Claimant',
      father_husband_name: 'Deceased Ancestor',
      present_address: 'Village B',
      permanent_address: 'Village B',
      occupation: 'Farmer',
      gender: 'MALE',
      religion: 'HINDU',
      caste_category: 'OBC',
      caste_certificate_doc_id: 'doc-caste-102',
      pincode: '713302',
      photo_doc_id: 'doc-photo',
      magistrate_affidavit_doc_id: 'doc-affidavit',
      passbook_doc_id: 'doc-passbook',
      title_deed_doc_id: 'doc-title',
      ownership_source: 'INHERITED',
      share_reg_id: 'SRG-102',
      plot_entries: [
        {
          plot_id: 'plot-2',
          khatian_no: '102',
          own_share_acres: 1.0000, // Claiming 1 acre out of ancestor's 2 acres
          share_reg_id: 'SRG-102',
        },
      ],
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.match_status).toBe('PENDING_REVIEW')
    expect(result.value.match_detail.tier).toBe(2)
    expect(result.value.match_detail.acres).toBe('partial')
    expect(result.value.match_detail.notes).toContain('Inherited claim')
    expect((db as any).compensation_payroll_line.updateMany).not.toHaveBeenCalled()
  })

  it('Scenario 2 (Gap 1): back-fills claim_id on pre-existing compensation_payroll_line rows when Form-I claim matches a share', async () => {
    const mockSlice = {
      share_reg_id: 'SRG-PBC-201',
      proposal_id: 'prop-1',
      khatian_id: 'KH-201',
      owner_id: 'owner-ror-201',
      share_status: 'UNCLAIMED',
      khatian_share: {
        share_acres: 1.5,
        khatian: { khatian_no: '201' },
        land_owner: { full_name: 'Subhash Chandra' },
      },
    }

    mockClaimRepo.findShareRegisterWithKhatian.mockResolvedValue(mockSlice)
    mockClaimRepo.create.mockImplementation(async (data: any) => ({
      ...data,
      id: 'claim-pbc-201',
      form_v_eligible: false,
      submitted_at: new Date('2026-10-13T10:00:00Z'),
      transparency_window_ends_at: new Date('2026-11-03T10:00:00Z'),
    }))
    ;(db as any).compensation_payroll_line.updateMany.mockResolvedValue({ count: 1 })

    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)

    const result = await useCase.execute({
      panNumber: 'ABCDE1234F',
      claimant_name: 'Subhash Chandra',
      father_husband_name: 'Late Bimal Chandra',
      present_address: 'Village A',
      permanent_address: 'Village A',
      occupation: 'Farmer',
      gender: 'MALE',
      religion: 'HINDU',
      caste_category: 'GENERAL',
      pincode: '713301',
      photo_doc_id: 'doc-photo',
      magistrate_affidavit_doc_id: 'doc-affidavit',
      passbook_doc_id: 'doc-passbook',
      title_deed_doc_id: 'doc-title',
      ownership_source: 'RECORDED_OWNER',
      share_reg_id: 'SRG-PBC-201',
      plot_entries: [
        {
          plot_id: 'plot-201',
          khatian_no: '201',
          own_share_acres: 1.5,
          share_reg_id: 'SRG-PBC-201',
        },
      ],
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value.match_status).toBe('MATCH')
    expect((db as any).compensation_payroll_line.updateMany).toHaveBeenCalledTimes(1)
    expect((db as any).compensation_payroll_line.updateMany).toHaveBeenCalledWith({
      where: {
        share_reg_id: 'SRG-PBC-201',
        claim_id: null,
      },
      data: {
        claim_id: 'claim-pbc-201',
      },
    })
  })

  it('does not fail claim submission if compensation_payroll_line backfill throws', async () => {
    const mockSlice = {
      share_reg_id: 'SRG-PBC-202',
      proposal_id: 'prop-1',
      khatian_id: 'KH-202',
      owner_id: 'owner-ror-202',
      share_status: 'UNCLAIMED',
      khatian_share: {
        share_acres: 1.5,
        khatian: { khatian_no: '202' },
        land_owner: { full_name: 'Subhash Chandra' },
      },
    }

    mockClaimRepo.findShareRegisterWithKhatian.mockResolvedValue(mockSlice)
    mockClaimRepo.create.mockImplementation(async (data: any) => ({
      ...data,
      id: 'claim-pbc-202',
      form_v_eligible: false,
      submitted_at: new Date('2026-10-13T10:00:00Z'),
      transparency_window_ends_at: new Date('2026-11-03T10:00:00Z'),
    }))
    ;(db as any).compensation_payroll_line.updateMany.mockRejectedValue(new Error('DB transient error'))

    const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)

    const result = await useCase.execute({
      panNumber: 'ABCDE1234F',
      claimant_name: 'Subhash Chandra',
      father_husband_name: 'Late Bimal Chandra',
      present_address: 'Village A',
      permanent_address: 'Village A',
      occupation: 'Farmer',
      gender: 'MALE',
      religion: 'HINDU',
      caste_category: 'GENERAL',
      pincode: '713301',
      photo_doc_id: 'doc-photo',
      magistrate_affidavit_doc_id: 'doc-affidavit',
      passbook_doc_id: 'doc-passbook',
      title_deed_doc_id: 'doc-title',
      ownership_source: 'RECORDED_OWNER',
      share_reg_id: 'SRG-PBC-202',
      plot_entries: [
        {
          plot_id: 'plot-202',
          khatian_no: '202',
          own_share_acres: 1.5,
          share_reg_id: 'SRG-PBC-202',
        },
      ],
    })

    expect(result.isSuccess).toBe(true)
    expect((db as any).compensation_payroll_line.updateMany).toHaveBeenCalledTimes(1)
  })
})
