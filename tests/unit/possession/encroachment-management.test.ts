import { describe, it, expect, beforeEach } from 'vitest'
import { randomUUID } from 'crypto'
import { PrismaEncroachmentRepository } from '@/infrastructure/persistence/repositories/PrismaEncroachmentRepository'
import { RecordEncroachmentUseCase } from '@/application/use-cases/possession/RecordEncroachmentUseCase'
import { IssueEvictionNoticeUseCase } from '@/application/use-cases/possession/IssueEvictionNoticeUseCase'
import { ResolveEncroachmentUseCase } from '@/application/use-cases/possession/ResolveEncroachmentUseCase'
import { RecordEncroachmentInput } from '@/shared/schemas/encroachment.schema'

describe('Encroachment Management Use Cases', () => {
  let encroachmentRepo: PrismaEncroachmentRepository
  let recordUseCase: RecordEncroachmentUseCase
  let noticeUseCase: IssueEvictionNoticeUseCase
  let resolveUseCase: ResolveEncroachmentUseCase

  const mockProposalId = randomUUID()
  const mockPlotId = 'plot-101'

  beforeEach(() => {
    encroachmentRepo = new PrismaEncroachmentRepository(new Map())
    encroachmentRepo.clear()
    recordUseCase = new RecordEncroachmentUseCase(encroachmentRepo)
    noticeUseCase = new IssueEvictionNoticeUseCase(encroachmentRepo)
    resolveUseCase = new ResolveEncroachmentUseCase(encroachmentRepo)
  })

  // 1. Record encroachment successfully in DETECTED status
  it('records an encroachment successfully in DETECTED status', async () => {
    const input: RecordEncroachmentInput = {
      proposal_id: mockProposalId,
      plot_id: mockPlotId,
      schedule_id: 12345,
      encroacher_name: 'Rameshwar Singh',
      encroached_area_acres: 0.125,
      encroachment_type: 'COMMERCIAL',
      latitude: 23.7954,
      longitude: 86.4304,
      photo_file_ids: ['photo_001.jpg', 'photo_002.jpg'],
      detection_date: '2026-10-15',
      description: 'Unauthorized brick kiln setup on boundary',
    }

    const result = await recordUseCase.execute(input)

    expect(result.isSuccess).toBe(true)
    if (result.isSuccess) {
      expect(result.value.encroachment_id).toBeDefined()
      expect(result.value.proposal_id).toBe(mockProposalId)
      expect(result.value.plot_id).toBe(mockPlotId)
      expect(result.value.eviction_status).toBe('DETECTED')
      expect(result.value.encroached_area_acres).toBe(0.125)
      expect(result.value.photo_file_ids).toHaveLength(2)

      const saved = await encroachmentRepo.findById(result.value.encroachment_id)
      expect(saved).not.toBeNull()
      expect(saved?.eviction_status).toBe('DETECTED')
    }
  })

  // 2. Issue Public Premises Act eviction notice advancing to PP_ACT_NOTICE_1_SERVED and EVICTION_ORDERED
  it('advances eviction lifecycle: PP_ACT_NOTICE_1_SERVED -> EVICTION_ORDERED', async () => {
    const recordResult = await recordUseCase.execute({
      proposal_id: mockProposalId,
      plot_id: mockPlotId,
      encroacher_name: 'Dinesh Prasad',
      encroached_area_acres: 0.5,
      encroachment_type: 'RESIDENTIAL',
      photo_file_ids: ['dwell_front.jpg'],
      detection_date: '2026-10-01',
    })
    expect(recordResult.isSuccess).toBe(true)
    const encroachmentId = (recordResult as any).value.encroachment_id

    // Stage 1: Issue PP Act Notice 1
    const notice1Result = await noticeUseCase.execute({
      encroachment_id: encroachmentId,
      notice_reference_no: 'PPA/2026/001',
      notice_stage: 'PP_ACT_NOTICE_1_SERVED',
      hearing_date: '2026-11-10',
      remarks: 'Served show cause notice under Section 4(1) Public Premises Act',
    })

    expect(notice1Result.isSuccess).toBe(true)
    if (notice1Result.isSuccess) {
      expect(notice1Result.value.eviction_status).toBe('PP_ACT_NOTICE_1_SERVED')
      expect(notice1Result.value.notice_reference_no).toBe('PPA/2026/001')
    }

    // Stage 2: Issue Eviction Ordered
    const evictionOrderResult = await noticeUseCase.execute({
      encroachment_id: encroachmentId,
      notice_reference_no: 'PPA/2026/001-ORD',
      notice_stage: 'EVICTION_ORDERED',
      hearing_date: '2026-11-20',
      remarks: 'Eviction ordered under Section 5(1) Public Premises Act after hearing',
    })

    expect(evictionOrderResult.isSuccess).toBe(true)
    if (evictionOrderResult.isSuccess) {
      expect(evictionOrderResult.value.eviction_status).toBe('EVICTION_ORDERED')
      expect(evictionOrderResult.value.notice_reference_no).toBe('PPA/2026/001-ORD')
    }
  })

  // 3. Resolve encroachment with demolition/vacation certificate transitioning to CLOSED
  it('resolves encroachment with vacation certificate and transitions to CLOSED', async () => {
    const recordResult = await recordUseCase.execute({
      proposal_id: mockProposalId,
      plot_id: mockPlotId,
      encroacher_name: 'Kailash Mahto',
      encroached_area_acres: 0.25,
      encroachment_type: 'AGRICULTURAL',
      photo_file_ids: ['crop_boundary.jpg'],
      detection_date: '2026-09-15',
    })
    const encroachmentId = (recordResult as any).value.encroachment_id

    const resolveResult = await resolveUseCase.execute({
      encroachment_id: encroachmentId,
      resolution_type: 'DEMOLISHED',
      vacated_date: '2026-10-25',
      certificate_file_id: 'demolition_cert_99.pdf',
      remarks: 'Demolition completed in presence of local administration and police',
    })

    expect(resolveResult.isSuccess).toBe(true)
    if (resolveResult.isSuccess) {
      expect(resolveResult.value.eviction_status).toBe('CLOSED')
      expect(resolveResult.value.resolution_type).toBe('DEMOLISHED')
      expect(resolveResult.value.certificate_file_id).toBe('demolition_cert_99.pdf')
    }

    // Active query on plot should now return 0 active encroachments
    const activeOnPlot = await encroachmentRepo.findActiveByPlotIds([mockPlotId])
    expect(activeOnPlot).toHaveLength(0)
  })

  // 4. Validation errors: invalid area (> 4 decimal places or negative)
  it('rejects recording with invalid area precision or negative area', async () => {
    const invalidPrecisionInput: any = {
      proposal_id: mockProposalId,
      plot_id: mockPlotId,
      encroacher_name: 'Test Encroacher',
      encroached_area_acres: 0.12345, // 5 decimal places > 4
      encroachment_type: 'OTHER',
      photo_file_ids: ['photo.jpg'],
      detection_date: '2026-10-10',
    }

    const result = await recordUseCase.execute(invalidPrecisionInput)
    expect(result.isSuccess).toBe(false)
    if (result.isFailure) {
      expect(result.error.code).toBe('VALIDATION_FAILED')
    }

    const negativeAreaInput: any = {
      ...invalidPrecisionInput,
      encroached_area_acres: -1.5,
    }
    const negativeResult = await recordUseCase.execute(negativeAreaInput)
    expect(negativeResult.isSuccess).toBe(false)
  })

  // 5. Validation errors: missing photos
  it('rejects recording when no photos are provided', async () => {
    const missingPhotosInput: any = {
      proposal_id: mockProposalId,
      plot_id: mockPlotId,
      encroacher_name: 'Test Encroacher',
      encroached_area_acres: 0.25,
      encroachment_type: 'COMMERCIAL',
      photo_file_ids: [], // Empty array
      detection_date: '2026-10-10',
    }

    const result = await recordUseCase.execute(missingPhotosInput)
    expect(result.isSuccess).toBe(false)
    if (result.isFailure) {
      expect(result.error.code).toBe('VALIDATION_FAILED')
      expect(result.error.message).toContain('photo_required')
    }
  })

  // 6. Lifecycle transition errors: cannot skip Notice 1 to EVICTION_ORDERED directly
  it('rejects skipping directly from DETECTED to EVICTION_ORDERED without prior notice', async () => {
    const recordResult = await recordUseCase.execute({
      proposal_id: mockProposalId,
      plot_id: mockPlotId,
      encroacher_name: 'Skipping Encroacher',
      encroached_area_acres: 0.3,
      encroachment_type: 'INDUSTRIAL',
      photo_file_ids: ['shed.jpg'],
      detection_date: '2026-10-10',
    })
    const encroachmentId = (recordResult as any).value.encroachment_id

    const skipNoticeResult = await noticeUseCase.execute({
      encroachment_id: encroachmentId,
      notice_reference_no: 'PPA/2026/999',
      notice_stage: 'EVICTION_ORDERED', // premature!
    })

    expect(skipNoticeResult.isSuccess).toBe(false)
    if (skipNoticeResult.isFailure) {
      expect(skipNoticeResult.error.code).toBe('INVALID_TRANSITION')
    }
  })

  // 7. Lifecycle transition errors: cannot issue notice on already CLOSED encroachment
  it('rejects issuing notices on already closed encroachments', async () => {
    const recordResult = await recordUseCase.execute({
      proposal_id: mockProposalId,
      plot_id: mockPlotId,
      encroacher_name: 'Closed Encroacher',
      encroached_area_acres: 0.1,
      encroachment_type: 'OTHER',
      photo_file_ids: ['temp.jpg'],
      detection_date: '2026-10-01',
    })
    const encroachmentId = (recordResult as any).value.encroachment_id

    await resolveUseCase.execute({
      encroachment_id: encroachmentId,
      resolution_type: 'VOLUNTARILY_VACATED',
      vacated_date: '2026-10-15',
    })

    const noticeOnClosedResult = await noticeUseCase.execute({
      encroachment_id: encroachmentId,
      notice_reference_no: 'PPA/2026/CLOSED',
      notice_stage: 'PP_ACT_NOTICE_1_SERVED',
    })

    expect(noticeOnClosedResult.isSuccess).toBe(false)
    if (noticeOnClosedResult.isFailure) {
      expect(noticeOnClosedResult.error.code).toBe('INVALID_TRANSITION')
    }
  })
})
