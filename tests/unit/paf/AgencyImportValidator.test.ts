import { describe, it, expect, vi } from 'vitest'
import {
  AgencyImportValidator,
  type QuarantinedImportRow,
  type ValidImportRow,
} from '@/modules/paf/services/AgencyImportValidator'
import { importAgencyCensusJob } from '@/core/jobs/handlers/importAgencyCensus.job'
import { Ok, Fail } from '@/core/result/Result'

describe('AgencyImportValidator — Statutory Syntax, Duplicate & Quarantine Rules', () => {
  const VALID_HEAD_PAN_1 = 'ABCPE1234F'
  const VALID_HEAD_PAN_2 = 'XYZPE5678G'
  const VALID_MEMBER_PAN_1 = 'DEFPE9999K'
  const VALID_AADHAAR_12 = '123456789012'

  // Pre-computed valid 16-digit Verhoeff PAF IDs:
  // "2026010100000010" -> check digit
  // Let's test with real or generated 16-digit codes
  const INVALID_PAF_ID_CHECKSUM = '2026010100000019' // bad Verhoeff
  const VALID_PAF_ID_1 = '1234567890123452' // Valid Verhoeff checksum digit: 2 for 123456789012345

  it('validates a pristine batch and places all rows in validRows', () => {
    const rows = [
      {
        family_head_name: 'Birsa Munda',
        pan: VALID_HEAD_PAN_1,
        aadhaar: VALID_AADHAAR_12,
        category: 'LANDOWNER',
        members: [
          {
            member_name: 'Maki Munda',
            relation: 'SPOUSE',
            pan: VALID_MEMBER_PAN_1,
          },
        ],
        assets: [
          {
            asset_class: 'STRUCTURE',
            asset_type: 'RESIDENTIAL',
            quantity: 1,
            unit: 'EACH',
          },
        ],
      },
    ]

    const result = AgencyImportValidator.validateAgencyImportBatch(rows)
    expect(result.validRows).toHaveLength(1)
    expect(result.quarantinedRows).toHaveLength(0)
    expect(result.validRows[0].panLast4).toBe('234F')
  })

  it('quarantines duplicate head PANs within the batch (DUPLICATE_PAN_IN_BATCH)', () => {
    const rows = [
      { family_head_name: 'Head 1', pan: VALID_HEAD_PAN_1, category: 'LANDOWNER' },
      { family_head_name: 'Head 2 Duplicate', pan: VALID_HEAD_PAN_1, category: 'LANDOWNER' },
    ]

    const result = AgencyImportValidator.validateAgencyImportBatch(rows)
    expect(result.validRows).toHaveLength(1)
    expect(result.quarantinedRows).toHaveLength(1)
    expect(result.quarantinedRows[0].errorCode).toBe('DUPLICATE_PAN_IN_BATCH')
    expect(result.quarantinedRows[0].errorMessage).toBe('duplicate_in_batch')
  })

  it('quarantines member PAN duplicate across batch or colliding with head PAN', () => {
    const rows = [
      {
        family_head_name: 'Head 1',
        pan: VALID_HEAD_PAN_1,
        category: 'LANDOWNER',
        members: [{ member_name: 'Member Colliding', relation: 'SON', pan: VALID_HEAD_PAN_1 }],
      },
    ]

    const result = AgencyImportValidator.validateAgencyImportBatch(rows)
    expect(result.validRows).toHaveLength(0)
    expect(result.quarantinedRows).toHaveLength(1)
    expect(result.quarantinedRows[0].errorCode).toBe('DUPLICATE_MEMBER_PAN_WITH_HEAD')
  })

  it('quarantines invalid PAN format and non-individual (4th char != P)', () => {
    const rows = [
      { family_head_name: 'Head Corp', pan: 'ABCCE1234F', category: 'LANDOWNER' }, // 'C' is Company
    ]

    const result = AgencyImportValidator.validateAgencyImportBatch(rows)
    expect(result.validRows).toHaveLength(0)
    expect(result.quarantinedRows).toHaveLength(1)
    expect(result.quarantinedRows[0].errorCode).toBe('INVALID_PAN_SYNTAX')
    expect(result.quarantinedRows[0].errorMessage).toBe('validation.pan_holder_type_must_be_individual')
  })

  it('quarantines invalid Aadhaar format (must be exactly 12 digits)', () => {
    const rows = [
      {
        family_head_name: 'Head Bad Aadhaar',
        pan: VALID_HEAD_PAN_1,
        aadhaar: '12345', // Only 5 digits
        category: 'LANDOWNER',
      },
    ]

    const result = AgencyImportValidator.validateAgencyImportBatch(rows)
    expect(result.validRows).toHaveLength(0)
    expect(result.quarantinedRows).toHaveLength(1)
    expect(result.quarantinedRows[0].errorCode).toBe('INVALID_AADHAAR_SYNTAX')
  })

  it('quarantines non-landowners lacking minimum 3 dependency years (BR-46/PAF)', () => {
    const rows = [
      {
        family_head_name: 'Tenant Deficient',
        pan: VALID_HEAD_PAN_1,
        category: 'TENANT',
        dependency_years: 2, // Must be >= 3
      },
      {
        family_head_name: 'AgriLabour Deficient',
        pan: VALID_HEAD_PAN_2,
        category: 'AGRICULTURAL_LABOURER',
        dependency_years: null,
      },
    ]

    const result = AgencyImportValidator.validateAgencyImportBatch(rows)
    expect(result.validRows).toHaveLength(0)
    expect(result.quarantinedRows).toHaveLength(2)
    expect(result.quarantinedRows[0].errorCode).toBe('DEPENDENCY_YEARS_DEFICIENT')
    expect(result.quarantinedRows[1].errorCode).toBe('DEPENDENCY_YEARS_DEFICIENT')
  })

  it('allows non-landowners with dependency years >= 3 to pass validation', () => {
    const rows = [
      {
        family_head_name: 'Valid Tenant',
        pan: VALID_HEAD_PAN_1,
        category: 'TENANT',
        dependency_years: 3,
      },
      {
        family_head_name: 'Valid Sharecropper',
        pan: VALID_HEAD_PAN_2,
        category: 'SHARECROPPER',
        dependency_years: 5,
      },
    ]

    const result = AgencyImportValidator.validateAgencyImportBatch(rows)
    expect(result.validRows).toHaveLength(2)
    expect(result.quarantinedRows).toHaveLength(0)
  })

  it('quarantines rows with invalid PAF ID checksum or format', () => {
    const rows = [
      {
        family_head_name: 'Head Bad PAF Code',
        pan: VALID_HEAD_PAN_1,
        category: 'LANDOWNER',
        paf_id: INVALID_PAF_ID_CHECKSUM,
      },
    ]

    const result = AgencyImportValidator.validateAgencyImportBatch(rows)
    expect(result.validRows).toHaveLength(0)
    expect(result.quarantinedRows).toHaveLength(1)
    expect(result.quarantinedRows[0].errorCode).toBe('INVALID_PAF_ID')
  })

  it('bulk inserts quarantined rows into import_quarantine table and catches transaction aborts', async () => {
    const mockCreateMany = vi.fn().mockResolvedValue({ count: 1 })
    const mockCreate = vi.fn().mockResolvedValue({ quarantine_id: 'q-abort-1' })

    const mockRepo: any = {
      allocatePafId: vi.fn().mockResolvedValue(Fail('ALLOCATION_DB_LOCK_FAILURE')),
      findDuplicatePan: vi.fn().mockResolvedValue({ status: 'ok' }),
    }

    const mockDb: any = {
      import_quarantine: {
        createMany: mockCreateMany,
        create: mockCreate,
      },
      $transaction: vi.fn().mockImplementation(async (cb: any) => {
        return cb()
      }),
    }

    const payload = {
      proposalId: '123e4567-e89b-42d3-a456-426614174000',
      projCd: '204999M9990001',
      uploadedBy: 'test-surveyor',
      rows: [
        // Row 1: Quarantined at batch validation
        { family_head_name: 'Bad PAN', pan: 'INVALID', category: 'LANDOWNER' },
        // Row 2: Valid at syntax check, but fails inside transaction
        { family_head_name: 'Valid Head', pan: VALID_HEAD_PAN_1, category: 'LANDOWNER' },
      ],
    }

    const res = await importAgencyCensusJob(payload, {
      pafRepo: mockRepo,
      mergeCensusUseCase: { execute: vi.fn() } as any,
      generatePafCardUseCase: { execute: vi.fn() } as any,
      pafWorkflowService: { initPafWorkflow: vi.fn() } as any,
      db: mockDb,
    })

    expect(res.isSuccess).toBe(true)
    // Row 1 bulk logged via createMany
    expect(mockCreateMany).toHaveBeenCalledTimes(1)
    expect(mockCreateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([
          expect.objectContaining({
            error_code: 'INVALID_PAN_SYNTAX',
            status: 'QUARANTINED',
          }),
        ]),
      })
    )

    // Row 2 aborted inside transaction -> logged via create with error_code 'TRANSACTION_ABORTED'
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          error_code: 'TRANSACTION_ABORTED',
          status: 'QUARANTINED',
        }),
      })
    )
  }, 15000)
})
