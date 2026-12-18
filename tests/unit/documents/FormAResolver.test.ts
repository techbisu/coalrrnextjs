import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FormAResolver } from '@/modules/document-engine/application/resolvers/FormAResolver'
import {
  FormABatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import type { StorageProvider } from '@/modules/file-management/storage/StorageProvider'
import { FORM_A_CONFIG } from '@/core/config/document-engine.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

function createMockQueryService(): IDocumentQueryService {
  return {
    getProposal: vi.fn(),
    getProposalByProjectOrNumber: vi.fn(),
    getProject: vi.fn(),
    getMineMaster: vi.fn(),
    getAreaMaster: vi.fn(),
    getPlots: vi.fn(),
    getAllMines: vi.fn(),
    getAllAreas: vi.fn(),
    getFormAContext: vi.fn(),
    getFormBContext: vi.fn(),
    getFormCContext: vi.fn(),
    getFormDContext: vi.fn(),
    getFormXContext: vi.fn(),
    getFileStoragePath: vi.fn(),
  }
}

function createMockStorageProvider(): StorageProvider {
  return {
    name: 'LOCAL',
    upload: vi.fn(),
    download: vi.fn(),
    delete: vi.fn(),
    getSignedUrl: vi.fn(),
  }
}

function buildSampleBatchContext(): FormABatchContext {
  const encryptedEpic = IdentityCryptoService.encrypt('WB/04/012/384910')

  return {
    pool: {
      pool_id: '11111111-1111-4111-8111-111111111111',
      proj_cd: 'PROJ_ECL_01',
      nominee_name: 'Amit Sharma',
      nominee_pan_hash: 'pan-hash-amit',
      nominee_pan_last4: '1234',
      pooled_acreage: 2.5,
      apply_button_unlocked: true,
      relationship_with_landloser: 'Son',
      owner_id: 'owner-uuid-1',
      application: {
        application_id: 'app-uuid-1',
        application_code: 'EMP-APP-2026-001',
        nominee_name: 'Amit Sharma',
        nominee_gender: 'M',
        nominee_category: 'OBC',
        nominee_dob: new Date('1998-05-15T00:00:00.000Z'),
        nominee_education: 'Graduate',
        nominee_address: 'Quarter 12, Jhanjra Colony',
        nominee_phone: '9876543210',
        form_v_data: {
          father_husband_name: 'Rajesh Sharma',
          reason_for_nomination: 'Primary Dependent Son',
        },
      },
      land_owner: {
        owner_id: 'owner-uuid-1',
        pan_hash: 'owner-pan-hash-1',
        pan_last4: '9012',
        full_name: 'Rajesh Sharma',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        occupation: 'Farmer',
        present_address: 'Village Madhaipur',
        permanent_address: 'Village Madhaipur, Paschim Bardhaman',
      },
      contributions: [
        {
          id: 'contrib-1',
          pool_id: '11111111-1111-4111-8111-111111111111',
          share_acres: 1.5,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-1',
          owner_id: 'owner-uuid-1',
          plot_id: '101',
          form_i_claim_id: 'claim-1',
          form_i_claim_plot_id: 'cplot-1',
          share_register: {
            share_reg_id: 'sr-1',
            proposal_id: 'prop-1',
            schedule_id: '501',
            acq_mode_id: ACQ_MODE_ID.CBA,
            plot_id: '101',
            khatian_id: 'kh-1',
            owner_id: 'owner-uuid-1',
            claim_id: 'claim-1',
          },
        },
        {
          id: 'contrib-2',
          pool_id: '11111111-1111-4111-8111-111111111111',
          share_acres: 1.0,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-2',
          owner_id: 'owner-uuid-2',
          plot_id: '102',
          form_i_claim_id: 'claim-2',
          form_i_claim_plot_id: 'cplot-2',
          share_register: {
            share_reg_id: 'sr-2',
            proposal_id: 'prop-2',
            schedule_id: '502',
            acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
            plot_id: '102',
            khatian_id: 'kh-2',
            owner_id: 'owner-uuid-2',
            claim_id: 'claim-2',
          },
        },
      ],
    },
    claimsById: {
      'claim-1': {
        id: 'claim-1',
        claim_code: 'CLM-2026-001',
        owner_id: 'owner-uuid-1',
        claimant_name: 'Rajesh Sharma',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
        photo_doc_id: 'photo-file-1',
        caste_category: 'OBC',
        occupation: 'Cultivator',
        epic_no_enc: encryptedEpic,
        present_address: 'Village Madhaipur',
        permanent_address: 'Village Madhaipur, Paschim Bardhaman',
        own_share_acres: 1.5,
        form_i_claim_plot: [
          {
            id: 'cplot-1',
            form_i_claim_id: 'claim-1',
            share_reg_id: 'sr-1',
            khatian_id: 'kh-1',
            plot_id: '101',
            plot_schedule_id: '501',
            plot_no: '1928190521101',
            khatian_no: 'KH-101',
            khatian_type: '1',
            own_share_acres: 1.5,
            total_ror_area: 3.0,
            link_deed_no: 'DEED/2024/501',
            ownership_date: null,
            transferor_name: null,
          },
        ],
      },
      'claim-2': {
        id: 'claim-2',
        claim_code: 'CLM-2026-002',
        owner_id: 'owner-uuid-2',
        claimant_name: 'Suresh Sharma',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.INHERITED,
        photo_doc_id: null,
        caste_category: 'OBC',
        occupation: 'Trader',
        epic_no_enc: null,
        present_address: 'Village Kajora',
        permanent_address: 'Village Kajora',
        own_share_acres: 1.0,
        form_i_claim_plot: [
          {
            id: 'cplot-2',
            form_i_claim_id: 'claim-2',
            share_reg_id: 'sr-2',
            khatian_id: 'kh-2',
            plot_id: '102',
            plot_schedule_id: '502',
            plot_no: '1928190521102',
            khatian_no: 'KH-202',
            khatian_type: '1',
            own_share_acres: 1.0,
            total_ror_area: 2.0,
            link_deed_no: null,
            ownership_date: null,
            transferor_name: null,
          },
        ],
      },
    },
    ownersById: {
      'owner-uuid-1': {
        owner_id: 'owner-uuid-1',
        pan_hash: 'owner-pan-hash-1',
        pan_last4: '9012',
        full_name: 'Rajesh Sharma',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        occupation: 'Farmer',
        present_address: 'Village Madhaipur',
        permanent_address: 'Village Madhaipur, Paschim Bardhaman',
      },
      'owner-uuid-2': {
        owner_id: 'owner-uuid-2',
        pan_hash: 'owner-pan-hash-2',
        pan_last4: '3456',
        full_name: 'Suresh Sharma',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        occupation: 'Trader',
        present_address: 'Village Kajora',
        permanent_address: 'Village Kajora',
      },
    },
    plotSchedulesByKey: {
      'schedule:501': {
        schedule_id: '501',
        proposal_id: 'prop-1',
        plot_no: '1928190521101',
        plot_number: 'LR 101',
        plot_ty: '1',
        bata_no: null,
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '42',
        plot_id: '101',
        total_ror_area: 3.0,
        to_be_acquired_area: 1.5,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Madhaipur',
          mouza_loc_vern: null,
          jl_no: '42',
        },
        acq_proposal: {
          proposal_id: 'prop-1',
          proposal_no: 'PROP/CBA/2026/01',
          acq_mode_id: ACQ_MODE_ID.CBA,
          acqu_mode: {
            acq_mode_id: ACQ_MODE_ID.CBA,
            aquisition_method: 'CBA (A&D) Act 1957',
          },
        },
      },
      'schedule:502': {
        schedule_id: '502',
        proposal_id: 'prop-2',
        plot_no: '1928190521102',
        plot_number: 'LR 102',
        plot_ty: '1',
        bata_no: null,
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '43',
        plot_id: '102',
        total_ror_area: 2.0,
        to_be_acquired_area: 1.0,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Kajora',
          mouza_loc_vern: null,
          jl_no: '43',
        },
        acq_proposal: {
          proposal_id: 'prop-2',
          proposal_no: 'PROP/DP/2026/02',
          acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
          acqu_mode: null,
        },
      },
    },
  }
}

describe('FormAResolver (DI + Batched Query + Schema-Honest)', () => {
  let queryService: IDocumentQueryService
  let storageProvider: StorageProvider
  let resolver: FormAResolver

  beforeEach(() => {
    vi.clearAllMocks()
    queryService = createMockQueryService()
    storageProvider = createMockStorageProvider()
    resolver = new FormAResolver(queryService, storageProvider)
  })

  it('throws if IDocumentQueryService is not injected', async () => {
    const uninjected = new FormAResolver()
    await expect(uninjected.resolve('11111111-1111-4111-8111-111111111111')).rejects.toThrow(
      'QueryService not injected into FormAResolver'
    )
  })

  it('delegates to IDocumentQueryService.getFormAContext exactly once (zero N+1 queries) and resolves DB/config values', async () => {
    const batch = buildSampleBatchContext()
    vi.mocked(queryService.getFormAContext).mockResolvedValue(batch)
    vi.mocked(queryService.getFileStoragePath).mockResolvedValue('uploads/photos/rajesh.png')
    const photoBytes = Buffer.from('mock-photo-bytes')
    vi.mocked(storageProvider.download).mockResolvedValue(photoBytes)

    const result = await resolver.resolve('11111111-1111-4111-8111-111111111111', {
      form_data: {
        FatherName: 'Late Mohan Sharma',
      },
    })

    expect(queryService.getFormAContext).toHaveBeenCalledTimes(1)
    expect(queryService.getFormAContext).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111'
    )
    expect(queryService.getFileStoragePath).toHaveBeenCalledWith('photo-file-1')
    expect(storageProvider.download).toHaveBeenCalledWith('uploads/photos/rajesh.png')

    // Consistent LandLoserName casing (no LandloserName typo)
    expect(result.fields).not.toHaveProperty('LandloserName')
    expect(result.fields.LandLoserName).toBe('Rajesh Sharma')
    expect(result.fields.FatherName).toBe('Late Mohan Sharma')
    expect(result.fields.VoterCardNo).toBe('WB/04/012/384910')
    expect(result.fields.AadhaarNo).toBe('•••• •••• 9012')
    expect(result.fields.ApplicantPhoto).toEqual(photoBytes)
    expect(result.fields.ApplicationCode).toBe('EMP-APP-2026-001')

    // Nominee fields sourced from application + application.form_v_data + pool
    expect(result.fields.NomineeName).toBe('Amit Sharma')
    expect(result.fields.NomineeBlockName).toBe('AMIT SHARMA')
    expect(result.fields.NomineeFatherName).toBe('RAJESH SHARMA')
    expect(result.fields.NominationReason).toBe('Primary Dependent Son')
    expect(result.fields.NomineeDOB).toBe('15/05/1998')
    expect(result.fields.NomineeAddress).toBe('Quarter 12, Jhanjra Colony')
    expect(result.fields.NomineeGender).toBe('M')
    expect(result.fields.CommunityCategory).toBe('OBC')
    expect(result.fields.NomineePanNo).toBe('XXXXXX1234')

    // Plot rows reflect DB/config values instead of hardcoded 'Inherited' / 'RS/LR Record' / 'NA'
    expect(result.tables.NominatedPlots).toHaveLength(2)
    const row1 = result.tables.NominatedPlots[0]
    expect(row1.OwnershipSource).toBe(
      FORM_A_CONFIG.ownershipSourceLabels[CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER]
    )
    expect(row1.OwnershipReference).toBe('DEED/2024/501')
    expect(row1.CBAArea).toBe('1.5000')
    expect(row1.CBALAReference).toBe('CBA (A&D) Act 1957 (PROP/CBA/2026/01)')
    expect(row1.DirectPurchaseArea).toBe(FORM_A_CONFIG.emptyRefLabel)
    expect(row1.MouzaName).toBe('Madhaipur')

    const row2 = result.tables.NominatedPlots[1]
    expect(row2.OwnershipSource).toBe(
      FORM_A_CONFIG.ownershipSourceLabels[CLAIM_OWNERSHIP_SOURCES.INHERITED]
    )
    expect(row2.OwnershipReference).toBe('KH-202')
    expect(row2.DirectPurchaseArea).toBe('1.0000')
    // When acqu_mode is null, falls back to ACQ_MODE_REFERENCE_LABELS[ACQ_MODE_ID.DIRECT_PURCHASE] + proposal_no
    expect(row2.DirectPurchaseReference).toBe(
      `${FORM_A_CONFIG.acqModeReferenceLabels[ACQ_MODE_ID.DIRECT_PURCHASE]} (PROP/DP/2026/02)`
    )

    expect(result.fields.DirectPurchaseReference).toBe(
      `${FORM_A_CONFIG.acqModeReferenceLabels[ACQ_MODE_ID.DIRECT_PURCHASE]} (PROP/DP/2026/02)`
    )
    expect(result.fields.CBALAReference).toBe('CBA (A&D) Act 1957 (PROP/CBA/2026/01)')
    expect(JSON.stringify(result)).not.toContain('RS/LR Record')
  })

  it('routes ACQ_MODE_ID.RFCTLARR plots into LAArea and CBALAReference from config/DB', async () => {
    const batch = buildSampleBatchContext()
    batch.pool.contributions = [batch.pool.contributions[0]]
    batch.pool.contributions[0].share_register!.acq_mode_id = ACQ_MODE_ID.RFCTLARR
    batch.plotSchedulesByKey['schedule:501'].acq_proposal = {
      proposal_id: 'prop-rfctlarr',
      proposal_no: 'PROP/RFT/2026/09',
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      acqu_mode: null,
    }
    vi.mocked(queryService.getFormAContext).mockResolvedValue(batch)

    const result = await resolver.resolve('11111111-1111-4111-8111-111111111111')
    const row = result.tables.NominatedPlots[0]

    expect(row.LAArea).toBe('1.5000')
    expect(row.CBAArea).toBe(FORM_A_CONFIG.emptyRefLabel)
    expect(row.CBALAReference).toBe(
      `${FORM_A_CONFIG.acqModeReferenceLabels[ACQ_MODE_ID.RFCTLARR]} (PROP/RFT/2026/09)`
    )
    expect(result.fields.CBALAReference).toBe(
      `${FORM_A_CONFIG.acqModeReferenceLabels[ACQ_MODE_ID.RFCTLARR]} (PROP/RFT/2026/09)`
    )
  })

  it('prioritizes context.form_data overrides for FatherName, NomineeFatherName, NominationReason, and NomineePanNo', async () => {
    const batch = buildSampleBatchContext()
    vi.mocked(queryService.getFormAContext).mockResolvedValue(batch)

    const result = await resolver.resolve('11111111-1111-4111-8111-111111111111', {
      form_data: {
        FatherName: 'Custom Father Name',
        NomineeFatherName: 'Custom Nominee Father',
        NominationReason: 'Custom Statutory Reason',
        NomineePanNo: 'abcde1234f',
      },
    })

    expect(result.fields.FatherName).toBe('Custom Father Name')
    expect(result.fields.NomineeFatherName).toBe('CUSTOM NOMINEE FATHER')
    expect(result.fields.NominationReason).toBe('Custom Statutory Reason')
    expect(result.fields.NomineePanNo).toBe('ABCDE1234F')
  })

  it('scopes to target contribution when contribution_id is provided', async () => {
    const batch = buildSampleBatchContext()
    vi.mocked(queryService.getFormAContext).mockResolvedValue(batch)

    const result = await resolver.resolve('11111111-1111-4111-8111-111111111111', {
      contribution_id: 'contrib-2',
    })

    expect(result.fields.LandLoserName).toBe('Suresh Sharma')
    expect(result.fields.PresentAddress).toBe('Village Kajora')
    expect(result.fields.TotalOfferedArea).toBe('1.0000')
    expect(result.fields.GrandTotalLand).toBe('1.0000')
    expect(result.fields.TotalPooledArea).toBe('2.5000')
    expect(result.tables.NominatedPlots).toHaveLength(1)
    expect(result.tables.NominatedPlots[0].LandOwnerName).toBe('Suresh Sharma')
  })

  it('returns consistent LandLoserName casing on NOT_FOUND payload', async () => {
    vi.mocked(queryService.getFormAContext).mockResolvedValue(null)

    const result = await resolver.resolve('missing-pool-id')

    expect(result.fields.Status).toBe(FORM_A_CONFIG.notFoundStatus)
    expect(result.fields.LandLoserName).toBe(FORM_A_CONFIG.notAvailableLabel)
    expect(result.fields).not.toHaveProperty('LandloserName')
    expect(result.tables.NominatedPlots).toEqual([])
  })

  it('returns consistent LandLoserName casing on error catch fallback payload', async () => {
    vi.mocked(queryService.getFormAContext).mockRejectedValue(new Error('DB connection failed'))

    const result = await resolver.resolve('pool-err')

    expect(result.fields.NomineeName).toBe(FORM_A_CONFIG.errorNomineeLabel)
    expect(result.fields.LandLoserName).toBe(FORM_A_CONFIG.notAvailableLabel)
    expect(result.fields).not.toHaveProperty('LandloserName')
    expect(result.tables.NominatedPlots).toEqual([])
  })
})
