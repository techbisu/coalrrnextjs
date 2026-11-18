import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  importAgencyCensusJob,
  parseRawCensusData,
  type ImportAgencyCensusDeps,
} from '@/core/jobs/handlers/importAgencyCensus.job'
import { Ok, Fail } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'

vi.mock('@/infrastructure/di/modules/transaction.di', () => ({
  transactionManager: {
    runInTransaction: vi.fn(async (fn: any) => fn()),
  },
}))

const VALID_PROPOSAL_ID = '123e4567-e89b-42d3-a456-426614174000'
const VALID_HEAD_PAN = 'ABCPE1234F'
const VALID_HEAD_PAN_2 = 'XYZPE5678G'
const VALID_MEMBER_PAN = 'LMNOP1111Q'

describe('importAgencyCensus.job', () => {
  let mockRepo: IPafFamilyRepository
  let mockMergeUseCase: any
  let mockCardUseCase: any
  let mockWfService: any
  let mockDownloadFileUseCase: any
  let mockDb: any
  let mockTxManager: any
  let deps: ImportAgencyCensusDeps

  beforeEach(() => {
    mockRepo = {
      allocatePafId: vi.fn().mockResolvedValue(Ok('PAF/TEST/0001')),
      create: vi.fn().mockResolvedValue(Ok({ paf_id: 'PAF/TEST/0001' })),
      saveDraft: vi.fn().mockResolvedValue(Ok(undefined)),
      updateCensusState: vi.fn().mockResolvedValue(Ok(undefined)),
      findDuplicatePan: vi.fn().mockResolvedValue({ status: 'ok' }),
      findById: vi.fn().mockResolvedValue(null),
      findByPanHash: vi.fn().mockResolvedValue(null),
      findLandOwnerByPanHash: vi.fn().mockResolvedValue(null),
      saveMembers: vi.fn().mockResolvedValue(Ok(undefined)),
      saveAssets: vi.fn().mockResolvedValue(Ok(undefined)),
    } as unknown as IPafFamilyRepository

    mockMergeUseCase = {
      execute: vi.fn().mockResolvedValue(Ok({ paf_id: 'PAF/TEST/0001' })),
    }

    mockCardUseCase = {
      execute: vi.fn().mockResolvedValue(Ok({ card_id: 'card-1', version: 'IDENTITY' })),
    }

    mockWfService = {
      initPafWorkflow: vi.fn().mockResolvedValue(Ok({ instanceId: 'inst-1' })),
    }

    mockDownloadFileUseCase = {
      execute: vi.fn(),
    }

    mockDb = {
      exchange: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ exchange_id: 'ex-1' }),
        update: vi.fn().mockResolvedValue({ exchange_id: 'ex-1' }),
      },
    }

    mockTxManager = {
      runInTransaction: vi.fn(async (fn: any) => fn()),
    }

    deps = {
      pafRepo: mockRepo,
      mergeCensusUseCase: mockMergeUseCase,
      generatePafCardUseCase: mockCardUseCase,
      pafWorkflowService: mockWfService,
      downloadFileUseCase: mockDownloadFileUseCase,
      db: mockDb,
      transactionManager: mockTxManager,
    }
  })

  describe('parseRawCensusData', () => {
    it('parses JSON string array', () => {
      const jsonStr = JSON.stringify([
        { family_head_name: 'Rajesh Kumar', pan: VALID_HEAD_PAN, category: 'LANDOWNER' },
      ])
      const rows = parseRawCensusData(jsonStr)
      expect(rows).toHaveLength(1)
      expect(rows[0].family_head_name).toBe('Rajesh Kumar')
      expect(rows[0].pan).toBe(VALID_HEAD_PAN)
    })

    it('parses CSV string with embedded members and assets', () => {
      const csvStr = `family_head_name,pan,category,gender,bank_name,account_number,ifsc_code,members,assets
Rajesh Kumar,${VALID_HEAD_PAN},LANDOWNER,M,SBI,1234567890,SBIN0001234,"[{""member_name"":""Sunita"",""relation"":""SPOUSE""}]","[{""asset_class"":""STRUCTURE"",""asset_type"":""House"",""quantity"":1,""unit"":""EACH""}]"`
      const rows = parseRawCensusData(csvStr)
      expect(rows).toHaveLength(1)
      expect(rows[0].family_head_name).toBe('Rajesh Kumar')
      expect(rows[0].members).toHaveLength(1)
      expect(rows[0].members?.[0].member_name).toBe('Sunita')
      expect(rows[0].assets).toHaveLength(1)
      expect(rows[0].assets?.[0].asset_class).toBe('STRUCTURE')
    })
  })

  describe('Payload validation', () => {
    it('fails if proposalId is missing', async () => {
      const result = await importAgencyCensusJob(
        { proposalId: '', projCd: 'TEST', uploadedBy: 'user-1', rows: [] },
        deps
      )
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('proposal_id_required')
    })

    it('fails if uploadedBy is missing', async () => {
      const result = await importAgencyCensusJob(
        { proposalId: VALID_PROPOSAL_ID, projCd: 'TEST', uploadedBy: '', rows: [] },
        deps
      )
      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('uploaded_by_required')
    })

    it('downloads and parses file if fileId is provided', async () => {
      mockDownloadFileUseCase.execute.mockResolvedValue(
        Ok({
          buffer: Buffer.from(
            JSON.stringify([
              { family_head_name: 'Anita Devi', pan: VALID_HEAD_PAN, category: 'LANDOWNER' },
            ])
          ),
        })
      )

      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-1',
          fileId: 'file-123',
        },
        deps
      )

      expect(mockDownloadFileUseCase.execute).toHaveBeenCalledWith({
        fileId: 'file-123',
        userId: 'user-1',
      })
      expect(result.isSuccess).toBe(true)
      expect(result.value?.createdCount).toBe(1)
    })
  })

  describe('Row validation', () => {
    it('records error if family head name is invalid', async () => {
      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-1',
          rows: [{ family_head_name: 'A', pan: VALID_HEAD_PAN, category: 'LANDOWNER' }],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.errorCount).toBe(1)
      expect(result.value?.errors[0].error).toBe('validation.head_name_required')
    })

    it('records error if PAN is invalid format or non-individual', async () => {
      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-1',
          rows: [{ family_head_name: 'John Doe', pan: 'ABCCD1234F', category: 'LANDOWNER' }], // 4th char 'C' not 'P'
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.errorCount).toBe(1)
      expect(result.value?.errors[0].error).toBe('validation.pan_holder_type_must_be_individual')
    })

    it('records error if non-landowner category has dependency_years < 3', async () => {
      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-1',
          rows: [
            {
              family_head_name: 'John Tenant',
              pan: VALID_HEAD_PAN,
              category: 'TENANT',
              dependency_years: 2, // Less than 3
            },
          ],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.errorCount).toBe(1)
      expect(result.value?.errors[0].error).toBe('validation.dependency_years_required')
    })

    it('records error if member relation is invalid', async () => {
      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-1',
          rows: [
            {
              family_head_name: 'John Doe',
              pan: VALID_HEAD_PAN,
              category: 'LANDOWNER',
              members: [{ member_name: 'Bob', relation: 'INVALID_RELATION' as any }],
            },
          ],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.errorCount).toBe(1)
      expect(result.value?.errors[0].error).toBe('validation.invalid_member_relation')
    })

    it('records error if asset class or quantity is invalid', async () => {
      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-1',
          rows: [
            {
              family_head_name: 'John Doe',
              pan: VALID_HEAD_PAN,
              category: 'LANDOWNER',
              assets: [
                {
                  asset_class: 'STRUCTURE',
                  asset_type: 'House',
                  quantity: -1, // invalid
                  unit: 'EACH',
                },
              ],
            },
          ],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.errorCount).toBe(1)
      expect(result.value?.errors[0].error).toBe('validation.positive_quantity_required')
    })
  })

  describe('Deduplication & Merging', () => {
    it('skips duplicate PAN in the same batch', async () => {
      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-1',
          rows: [
            { family_head_name: 'Head 1', pan: VALID_HEAD_PAN, category: 'LANDOWNER' },
            { family_head_name: 'Head 2 Duplicate', pan: VALID_HEAD_PAN, category: 'LANDOWNER' },
          ],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.createdCount).toBe(1)
      expect(result.value?.skippedCount).toBe(1)
      expect(result.value?.errors[0].error).toBe('duplicate_in_batch')
    })

    it('merges census survey details when duplicate PAN in proposal has source FORM_I_VERIFIED', async () => {
      const existingFormIPaf = {
        paf_id: 'PAF/TEST/0099',
        proposal_id: VALID_PROPOSAL_ID,
        source: 'FORM_I_VERIFIED',
        census_state: 'AWAITING_CENSUS',
        socioeconomic: {},
        members: [],
        assets: [],
      }

      ;(mockRepo.findDuplicatePan as any).mockResolvedValue({
        status: 'DUPLICATE_IN_PROPOS',
        existing_paf_id: 'PAF/TEST/0099',
      })
      ;(mockRepo.findById as any).mockResolvedValue(existingFormIPaf)

      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'surveyor-agency',
          rows: [
            {
              family_head_name: 'Land Owner Merged',
              pan: VALID_HEAD_PAN,
              category: 'LANDOWNER',
              members: [{ member_name: 'Son 1', relation: 'SON', age: 20 }],
              assets: [{ asset_class: 'TREE', asset_type: 'Teak', quantity: 5, unit: 'COUNT' }],
              bank_name: 'Punjab National Bank',
              account_number: '9876543210',
              ifsc_code: 'PUNB0001234',
            },
          ],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.mergedCount).toBe(1)
      expect(result.value?.createdCount).toBe(0)
      expect(mockMergeUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          paf_id: 'PAF/TEST/0099',
          proposal_id: VALID_PROPOSAL_ID,
          actor_user_id: 'surveyor-agency',
          step2: expect.objectContaining({
            members: expect.arrayContaining([
              expect.objectContaining({ member_name: 'Son 1', relation: 'SON' }),
            ]),
          }),
          step3: expect.objectContaining({
            assets: expect.arrayContaining([
              expect.objectContaining({ asset_class: 'TREE', asset_type: 'Teak', quantity: 5 }),
            ]),
          }),
        })
      )
    })

    it('updates existing draft when duplicate PAN in proposal has source FIELD_APP or AGENCY_IMPORT', async () => {
      const existingDraftPaf = {
        paf_id: 'PAF/TEST/0050',
        proposal_id: VALID_PROPOSAL_ID,
        source: 'FIELD_APP',
        census_state: 'INTAKE',
        socioeconomic: {},
        members: [],
        assets: [],
      }

      ;(mockRepo.findDuplicatePan as any).mockResolvedValue({
        status: 'DUPLICATE_IN_PROPOS',
        existing_paf_id: 'PAF/TEST/0050',
      })
      ;(mockRepo.findById as any).mockResolvedValue(existingDraftPaf)

      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'agency-worker',
          rows: [
            {
              family_head_name: 'Existing Family',
              pan: VALID_HEAD_PAN,
              category: 'TENANT',
              dependency_years: 4,
              bank_name: 'HDFC',
              account_number: '555444333',
              ifsc_code: 'HDFC0001234',
              members: [{ member_name: 'Wife', relation: 'SPOUSE' }],
            },
          ],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.updatedCount).toBe(1)
      expect(mockRepo.saveDraft).toHaveBeenCalledWith(
        'PAF/TEST/0050',
        expect.objectContaining({
          updt_by: 'agency-worker',
          dependency_years: 4,
        })
      )
      expect(mockRepo.saveMembers).toHaveBeenCalledWith('PAF/TEST/0050', expect.any(Array))
    })

    it('skips existing family if its census_state is LOCKED', async () => {
      const lockedPaf = {
        paf_id: 'PAF/TEST/0010',
        proposal_id: VALID_PROPOSAL_ID,
        source: 'AGENCY_IMPORT',
        census_state: 'LOCKED',
      }

      ;(mockRepo.findDuplicatePan as any).mockResolvedValue({
        status: 'DUPLICATE_IN_PROPOS',
        existing_paf_id: 'PAF/TEST/0010',
      })
      ;(mockRepo.findById as any).mockResolvedValue(lockedPaf)

      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-1',
          rows: [{ family_head_name: 'Locked Head', pan: VALID_HEAD_PAN, category: 'LANDOWNER' }],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.skippedCount).toBe(1)
      expect(result.value?.errors[0].error).toBe('existing_paf_locked')
    })
  })

  describe('New family creation', () => {
    it('creates new family with source=AGENCY_IMPORT, census_state=FIELDSURVEY, and issues IDENTITY card', async () => {
      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'user-officer',
          rows: [
            {
              family_head_name: 'Priya Sharma',
              pan: VALID_HEAD_PAN,
              gender: 'F', // should auto-derive is_female_headed = true
              category: 'SHARECROPPER',
              dependency_years: 5,
              sc_st_obc: 'OBC',
              is_bpl: true,
              bank_name: 'Bank of Baroda',
              account_number: '1122334455',
              ifsc_code: 'BARB0001234',
              members: [
                {
                  member_name: 'Aarav Sharma',
                  relation: 'SON',
                  age: 12,
                  gender: 'M',
                },
              ],
              assets: [
                {
                  asset_class: 'STRUCTURE',
                  asset_type: 'Kutcha Shed',
                  quantity: 1,
                  unit: 'EACH',
                },
              ],
            },
          ],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(result.value?.createdCount).toBe(1)
      expect(result.value?.pafIds).toContain('PAF/TEST/0001')

      // Verify family creation props
      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          paf_id: 'PAF/TEST/0001',
          family_head_name: 'Priya Sharma',
          source: 'AGENCY_IMPORT',
          census_state: 'FIELDSURVEY',
          is_female_headed: true,
          is_bpl: true,
          category: 'SHARECROPPER',
          dependency_years: 5,
          socioeconomic: expect.objectContaining({
            bank_details: expect.objectContaining({
              bank_name: 'Bank of Baroda',
              account_number: '1122334455',
              ifsc_code: 'BARB0001234',
            }),
          }),
        })
      )

      // Verify members and assets saved
      expect(mockRepo.saveMembers).toHaveBeenCalledWith('PAF/TEST/0001', expect.any(Array))
      expect(mockRepo.saveAssets).toHaveBeenCalledWith('PAF/TEST/0001', expect.any(Array))

      // Verify workflow initialization
      expect(mockWfService.initPafWorkflow).toHaveBeenCalledWith('PAF/TEST/0001', 'user-officer')

      // Verify IDENTITY PAF Card issuance
      expect(mockCardUseCase.execute).toHaveBeenCalledWith({
        paf_id: 'PAF/TEST/0001',
        version: 'IDENTITY',
        actor_user_id: 'user-officer',
        card_type: 'ORIGINAL',
      })
    })
  })

  describe('EDX exchange recording', () => {
    it('updates existing AGENCY_CENSUS exchange to RECORDED status with outcome summary', async () => {
      mockDb.exchange.findFirst.mockResolvedValue({
        exchange_id: 'ex-agency-99',
        dossier_file_id: null,
      })

      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'officer-1',
          fileId: 'file-doc-1',
          rows: [{ family_head_name: 'Vikram', pan: VALID_HEAD_PAN, category: 'LANDOWNER' }],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(mockDb.exchange.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { exchange_id: 'ex-agency-99' },
          data: expect.objectContaining({
            status: 'RECORDED',
            recorded_by: 'officer-1',
            outcome_code: 'COMPLETED',
            dossier_file_id: 'file-doc-1',
            outcome_payload: expect.objectContaining({
              totalRows: 1,
              createdCount: 1,
              errorCount: 0,
            }),
          }),
        })
      )
    })

    it('creates RECORDED exchange if no existing exchange found', async () => {
      mockDb.exchange.findFirst.mockResolvedValue(null)

      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'officer-1',
          fileId: 'file-doc-2',
          rows: [{ family_head_name: 'Vikram', pan: VALID_HEAD_PAN, category: 'LANDOWNER' }],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      expect(mockDb.exchange.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            entity_id: VALID_PROPOSAL_ID,
            exchange_type: 'AGENCY_CENSUS',
            status: 'RECORDED',
            outcome_code: 'COMPLETED',
            dossier_file_id: 'file-doc-2',
          }),
        })
      )
    })

    it('flags validation.duplicate_paf_id_in_batch when two rows supply identical paf_id', async () => {
      const validCode = '4101847293051640'
      const result = await importAgencyCensusJob(
        {
          proposalId: VALID_PROPOSAL_ID,
          projCd: 'TEST',
          uploadedBy: 'officer-1',
          rows: [
            { family_head_name: 'Person One', pan: VALID_HEAD_PAN, category: 'LANDOWNER', paf_id: validCode },
            { family_head_name: 'Person Two', pan: VALID_HEAD_PAN_2, category: 'LANDOWNER', paf_id: validCode },
          ],
        },
        deps
      )

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.errors).toHaveLength(1)
        expect(result.value.errors[0].error).toBe('validation.duplicate_paf_id_in_batch')
      }
    })
  })
})
