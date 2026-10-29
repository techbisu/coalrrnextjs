import { describe, it, expect, beforeEach, vi } from 'vitest'
import { SequenceService, sequenceService } from '@/core/sequence/SequenceService'
import { generateProposalRefNo } from '@/shared/utils/proposal-ref-generator'
import { Container } from '@/core/di/Container'

describe('SequenceService & Proposal Reference Generator', () => {
  beforeEach(() => {
    sequenceService.resetInMemoryFallback()
  })

  it('allocates sequential numbers per scope using in-memory fallback', async () => {
    const service = new SequenceService(null) // no db connection

    const seq1 = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_01')
    const seq2 = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_01')
    const seq3 = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_01')

    expect(seq1).toBe(BigInt(1))
    expect(seq2).toBe(BigInt(2))
    expect(seq3).toBe(BigInt(3))
  })

  it('isolates sequence numbers across different scope IDs and entity types', async () => {
    const service = new SequenceService(null)

    const area1Seq1 = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_01')
    const area2Seq1 = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_02')
    const area1Seq2 = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_01')
    const payrollSeq1 = await service.allocateSequence('COMPENSATION_PAYROLL', 'AREA_01')

    expect(area1Seq1).toBe(BigInt(1))
    expect(area2Seq1).toBe(BigInt(1))
    expect(area1Seq2).toBe(BigInt(2))
    expect(payrollSeq1).toBe(BigInt(1))
  })

  it('executes atomic queryRaw when database client is provided', async () => {
    const mockQueryRaw = vi.fn().mockResolvedValue([{ last_seq: BigInt(42) }])
    const mockDb = { $queryRaw: mockQueryRaw }
    const service = new SequenceService(mockDb)

    const seq = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_TEST')

    expect(mockQueryRaw).toHaveBeenCalledTimes(1)
    expect(seq).toBe(BigInt(42))
  })

  it('falls back to in-memory allocation when queryRaw throws', async () => {
    const mockQueryRaw = vi.fn().mockRejectedValue(new Error('DB connection refused'))
    const mockDb = { $queryRaw: mockQueryRaw }
    const service = new SequenceService(mockDb)

    const seq1 = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_FALLBACK')
    const seq2 = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_FALLBACK')

    expect(seq1).toBe(BigInt(1))
    expect(seq2).toBe(BigInt(2))
  })

  it('generates proposal reference with 4-digit zero-padded sequence number', async () => {
    const refNo1 = await generateProposalRefNo('ECL/4101/4103/0001', 1, 'AREA_KOL', false)
    const refNo2 = await generateProposalRefNo('ECL/4101/4103/0001', 1, 'AREA_KOL', false)
    const draftRef = await generateProposalRefNo('ECL/4101/4103/0001', 1, 'AREA_KOL', true)

    expect(refNo1).toBe('ECL/4101/4103/0001/ACQ/0001')
    expect(refNo2).toBe('ECL/4101/4103/0001/ACQ/0002')
    expect(draftRef).toBe('ECL/4101/4103/0001/DRAFT/0003')
  })

  it('is properly registered and accessible via Container.sequenceService', () => {
    expect(Container.sequenceService).toBeDefined()
    expect(typeof Container.sequenceService.allocateSequence).toBe('function')
  })
})
