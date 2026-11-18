import { describe, it, expect, vi, beforeEach } from 'vitest'
import { LinkFileUseCase } from '@/modules/file-management/application/use-cases/LinkFileUseCase'
import { IFileRepository } from '@/modules/file-management/domain/repositories/IFileRepository'
import { FileRecord } from '@/modules/file-management/domain/entities/FileRecord'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('LinkFileUseCase & Attachment Idempotency', () => {
  let mockRepo: Partial<IFileRepository>
  let testFileRecord: FileRecord

  beforeEach(() => {
    vi.clearAllMocks()
    testFileRecord = FileRecord.create({
      id: 'file-uuid-101',
      originalName: 'land_valuation.pdf',
      ownerId: 'user-emp-1',
      checksum: 'hash-abc-123',
      tags: ['initial_tag'],
      isActive: true,
    })
  })

  it('1. Links file to entity when no attachment exists yet', async () => {
    mockRepo = {
      findById: vi.fn().mockResolvedValue({
        file: testFileRecord,
        activeVersion: { versionNumber: 1 },
      }),
      findAttachment: vi.fn().mockResolvedValue(null),
      createAttachment: vi.fn().mockResolvedValue(undefined),
      appendAttachmentModule: vi.fn().mockResolvedValue(undefined),
      updateTags: vi.fn().mockResolvedValue({ file_id: 'file-uuid-101', tags: null }),
    }

    const useCase = new LinkFileUseCase(mockRepo as IFileRepository)
    const result = await useCase.execute({
      fileId: 'file-uuid-101',
      entityType: 'acq_land_schedule',
      entityId: 'schedule-202',
      module: 'land-acquisition',
      ownerId: 'user-emp-1',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.id).toBe('file-uuid-101')
    expect(mockRepo.findAttachment).toHaveBeenCalledWith(
      'file-uuid-101',
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'schedule-202'
    )
    expect(mockRepo.createAttachment).toHaveBeenCalledWith({
      fileId: 'file-uuid-101',
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: 'schedule-202',
      module: 'land-acquisition',
      attachedBy: 'user-emp-1',
    })
  })

  it('2. Idempotently returns success when attachment already exists (no P2002 crash)', async () => {
    mockRepo = {
      findById: vi.fn().mockResolvedValue({
        file: testFileRecord,
        activeVersion: { versionNumber: 1 },
      }),
      findAttachment: vi.fn().mockResolvedValue({
        id: 'existing-attach-999',
        module: 'land-acquisition',
      }),
      createAttachment: vi.fn().mockResolvedValue(undefined),
      appendAttachmentModule: vi.fn().mockResolvedValue(undefined),
      updateTags: vi.fn().mockResolvedValue({ file_id: 'file-uuid-101', tags: null }),
    }

    const useCase = new LinkFileUseCase(mockRepo as IFileRepository)
    const result = await useCase.execute({
      fileId: 'file-uuid-101',
      entityType: 'acq_land_schedule',
      entityId: 'schedule-202',
      module: 'land-acquisition',
      ownerId: 'user-emp-1',
    })

    expect(result.isSuccess).toBe(true)
    expect(result.value?.id).toBe('file-uuid-101')
    expect(mockRepo.createAttachment).not.toHaveBeenCalled()
  })

  it('3. Appends module when file is linked to existing attachment from a different module', async () => {
    mockRepo = {
      findById: vi.fn().mockResolvedValue({
        file: testFileRecord,
        activeVersion: { versionNumber: 1 },
      }),
      findAttachment: vi.fn().mockResolvedValue({
        id: 'existing-attach-999',
        module: 'land-acquisition',
      }),
      createAttachment: vi.fn().mockResolvedValue(undefined),
      appendAttachmentModule: vi.fn().mockResolvedValue(undefined),
    }

    const useCase = new LinkFileUseCase(mockRepo as IFileRepository)
    const result = await useCase.execute({
      fileId: 'file-uuid-101',
      entityType: 'acq_land_schedule',
      entityId: 'schedule-202',
      module: 'possession',
      ownerId: 'user-emp-1',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.appendAttachmentModule).toHaveBeenCalledWith(
      'existing-attach-999',
      'land-acquisition',
      'possession'
    )
  })

  it('4. Normalizes un-normalized entity type (e.g. LAND_SCHEDULE -> acq_land_schedule)', async () => {
    mockRepo = {
      findById: vi.fn().mockResolvedValue({
        file: testFileRecord,
        activeVersion: { versionNumber: 1 },
      }),
      findAttachment: vi.fn().mockResolvedValue(null),
      createAttachment: vi.fn().mockResolvedValue(undefined),
    }

    const useCase = new LinkFileUseCase(mockRepo as IFileRepository)
    const result = await useCase.execute({
      fileId: 'file-uuid-101',
      entityType: 'LAND_SCHEDULE', // non-canonical alias
      entityId: 'schedule-202',
      ownerId: 'user-emp-1',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.findAttachment).toHaveBeenCalledWith(
      'file-uuid-101',
      CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      'schedule-202'
    )
    expect(mockRepo.createAttachment).toHaveBeenCalledWith({
      fileId: 'file-uuid-101',
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      entityId: 'schedule-202',
      module: undefined,
      attachedBy: 'user-emp-1',
    })
  })

  it('5. Merges new tags/tag/attachmentType into file_record.tags without duplicates', async () => {
    mockRepo = {
      findById: vi.fn().mockResolvedValue({
        file: testFileRecord, // tags: ['initial_tag']
        activeVersion: { versionNumber: 1 },
      }),
      findAttachment: vi.fn().mockResolvedValue({
        id: 'existing-attach-999',
        module: 'land-acquisition',
      }),
      createAttachment: vi.fn().mockResolvedValue(undefined),
      appendAttachmentModule: vi.fn().mockResolvedValue(undefined),
      updateTags: vi.fn().mockResolvedValue({ file_id: 'file-uuid-101', tags: null }),
    }

    const useCase = new LinkFileUseCase(mockRepo as IFileRepository)
    const result = await useCase.execute({
      fileId: 'file-uuid-101',
      entityType: 'acq_land_schedule',
      entityId: 'schedule-202',
      ownerId: 'user-emp-1',
      tags: ['Section 11 Notice', 'Gazette'],
    })

    expect(result.isSuccess).toBe(true)
    expect(mockRepo.updateTags).toHaveBeenCalledWith(
      'file-uuid-101',
      JSON.stringify(['initial_tag', 'Section 11 Notice', 'Gazette']),
      'user-emp-1'
    )
  })

  it('6. Returns Fail("File not found") when file does not exist', async () => {
    mockRepo = {
      findById: vi.fn().mockResolvedValue(null),
    }

    const useCase = new LinkFileUseCase(mockRepo as IFileRepository)
    const result = await useCase.execute({
      fileId: 'non-existent-id',
      entityType: 'acq_land_schedule',
      entityId: 'schedule-202',
      ownerId: 'user-emp-1',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toBe('File not found')
  })
})
