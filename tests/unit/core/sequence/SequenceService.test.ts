import { describe, it, expect, beforeEach, vi } from 'vitest'
import { SequenceService, sequenceService } from '@/core/sequence/SequenceService'
import { generateProposalRefNo } from '@/shared/utils/proposal-ref-generator'
import { Container } from '@/core/di/Container'

describe('SequenceService & Proposal Reference Generator', () => {
  it('executes atomic queryRaw when database client is provided', async () => {
    const mockQueryRaw = vi.fn().mockResolvedValue([{ last_seq: BigInt(42) }])
    const mockDb = { $queryRaw: mockQueryRaw }
    const service = new SequenceService(mockDb)

    const seq = await service.allocateSequence('ACQ_PROPOSAL', 'AREA_TEST')

    expect(mockQueryRaw).toHaveBeenCalledTimes(1)
    expect(seq).toBe(BigInt(42))
  })

  it('throws when database queryRaw fails (fail-closed)', async () => {
    const mockQueryRaw = vi.fn().mockRejectedValue(new Error('DB connection refused'))
    const mockDb = { $queryRaw: mockQueryRaw }
    const service = new SequenceService(mockDb)

    await expect(service.allocateSequence('ACQ_PROPOSAL', 'AREA_FAIL')).rejects.toThrow('Failed to allocate sequence')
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
