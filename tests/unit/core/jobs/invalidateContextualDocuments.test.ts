import { describe, it, expect, vi, beforeEach } from 'vitest'
import { invalidateContextualDocumentsHandler } from '@/core/jobs/handlers/invalidateContextualDocuments.job'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    document_instance: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
  },
}))

describe('B2: Protect Multi-Signature Documents on Proposal Return', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('voids all contextual documents when proposal is returned to Drafting', async () => {
    const mockDocs = [
      { document_instance_id: 'doc-draft-1', status: 'DRAFT', signature_data_json: null },
      { document_instance_id: 'doc-gen-1', status: 'GENERATED', signature_data_json: null },
      {
        document_instance_id: 'doc-multi-sig',
        status: 'PENDING_SIGNATURE',
        signature_data_json: [{ role: 'SURVEYOR', signed_at: '2026-10-28' }],
      },
    ]

    ;(db.document_instance.findMany as any).mockResolvedValue(mockDocs)
    ;(db.document_instance.updateMany as any).mockResolvedValue({ count: 3 })

    await invalidateContextualDocumentsHandler({
      entity_id: 'proposal-1',
      data: { newState: 'Drafting' },
    })

    expect(db.document_instance.updateMany).toHaveBeenCalledWith({
      where: {
        document_instance_id: { in: ['doc-draft-1', 'doc-gen-1', 'doc-multi-sig'] },
      },
      data: expect.objectContaining({ status: 'VOIDED' }),
    })
  })

  it('protects multi-signature PENDING_SIGNATURE documents when returned for AreaVetting review', async () => {
    const mockDocs = [
      { document_instance_id: 'doc-draft-1', status: 'DRAFT', signature_data_json: null },
      { document_instance_id: 'doc-unsigned-sig', status: 'PENDING_SIGNATURE', signature_data_json: [] },
      {
        document_instance_id: 'doc-multi-signed-form-vii',
        status: 'PENDING_SIGNATURE',
        signature_data_json: [
          { role: 'SURVEYOR', signature_id: 'sig-1' },
          { role: 'COLIERY_MANAGER', signature_id: 'sig-2' },
        ],
      },
    ]

    ;(db.document_instance.findMany as any).mockResolvedValue(mockDocs)
    ;(db.document_instance.updateMany as any).mockResolvedValue({ count: 2 })

    await invalidateContextualDocumentsHandler({
      entity_id: 'proposal-1',
      data: { newState: 'AreaVetting', previousState: 'HqVetting' },
    })

    // doc-multi-signed-form-vii MUST NOT be in the voided list!
    expect(db.document_instance.updateMany).toHaveBeenCalledWith({
      where: {
        document_instance_id: { in: ['doc-draft-1', 'doc-unsigned-sig'] },
      },
      data: expect.objectContaining({ status: 'VOIDED' }),
    })
  })

  it('preserves all documents when only completed multi-sig docs exist on vetting return', async () => {
    const mockDocs = [
      {
        document_instance_id: 'doc-multi-signed-form-vii',
        status: 'PENDING_SIGNATURE',
        signature_data_json: [{ role: 'SURVEYOR', signature_id: 'sig-1' }],
      },
    ]

    ;(db.document_instance.findMany as any).mockResolvedValue(mockDocs)

    await invalidateContextualDocumentsHandler({
      entity_id: 'proposal-1',
      data: { newState: 'AreaVetting' },
    })

    expect(db.document_instance.updateMany).not.toHaveBeenCalled()
  })
})
