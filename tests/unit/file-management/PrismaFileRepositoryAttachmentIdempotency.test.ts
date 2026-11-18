import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PrismaFileRepository } from '@/modules/file-management/infrastructure/persistence/PrismaFileRepository'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    file_attachment: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      createMany: vi.fn(),
    },
    file_record: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}))

describe('PrismaFileRepository Attachment Idempotency & Normalization', () => {
  let repo: PrismaFileRepository

  beforeEach(() => {
    vi.clearAllMocks()
    repo = new PrismaFileRepository()
  })

  describe('findAttachment', () => {
    it('normalizes entityType and finds attachment using targetTypes in findFirst', async () => {
      vi.mocked(db.file_attachment.findFirst).mockResolvedValue({
        file_attachment_id: 'fa-123',
        module: 'land-acquisition',
      } as any)

      const result = await repo.findAttachment('file-1', 'LAND_SCHEDULE', 'entity-99')

      expect(db.file_attachment.findFirst).toHaveBeenCalledWith({
        where: {
          file_id: 'file-1',
          entity_type: { in: ['acq_land_schedule', 'LAND_SCHEDULE'] },
          entity_id: 'entity-99',
        },
        select: { file_attachment_id: true, module: true },
      })
      expect(result).toEqual({ id: 'fa-123', module: 'land-acquisition' })
    })

    it('returns null when no attachment is found', async () => {
      vi.mocked(db.file_attachment.findFirst).mockResolvedValue(null)

      const result = await repo.findAttachment('file-1', 'acq_land_schedule', 'entity-99')

      expect(result).toBeNull()
    })
  })

  describe('createAttachment', () => {
    it('skips create and appends module if record already exists', async () => {
      vi.mocked(db.file_attachment.findFirst).mockResolvedValue({
        file_attachment_id: 'fa-existing',
        module: 'module_a',
        entity_type: 'acq_land_schedule',
      } as any)
      vi.mocked(db.file_attachment.update).mockResolvedValue({} as any)

      await repo.createAttachment({
        fileId: 'file-1',
        entityType: 'LAND_SCHEDULE',
        entityId: 'entity-99',
        module: 'module_b',
        attachedBy: 'user-1',
      })

      expect(db.file_attachment.create).not.toHaveBeenCalled()
      expect(db.file_attachment.update).toHaveBeenCalledWith({
        where: { file_attachment_id: 'fa-existing' },
        data: expect.objectContaining({
          module: 'module_a,module_b',
        }),
      })
    })

    it('creates new attachment when none exists', async () => {
      vi.mocked(db.file_attachment.findFirst).mockResolvedValue(null)
      vi.mocked(db.file_attachment.create).mockResolvedValue({} as any)

      await repo.createAttachment({
        fileId: 'file-1',
        entityType: 'LAND_SCHEDULE',
        entityId: 'entity-99',
        module: 'land-acquisition',
        attachedBy: 'user-1',
      })

      expect(db.file_attachment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          file_id: 'file-1',
          entity_type: 'acq_land_schedule',
          entity_id: 'entity-99',
          module: 'land-acquisition',
          attached_by: 'user-1',
        }),
      })
    })

    it('handles concurrent P2002 without throwing and appends module', async () => {
      // 1. findFirst initially returns null
      vi.mocked(db.file_attachment.findFirst)
        .mockResolvedValueOnce(null)
        // 2. findFirst in catch block returns concurrent record
        .mockResolvedValueOnce({
          file_attachment_id: 'fa-concurrent',
          module: 'initial_mod',
        } as any)

      vi.mocked(db.file_attachment.create).mockRejectedValueOnce({
        code: 'P2002',
        message: 'Unique constraint failed on the constraint: file_attachment_file_id_entity_type_entity_id_key',
      })
      vi.mocked(db.file_attachment.update).mockResolvedValue({} as any)

      // Should NOT throw
      await expect(
        repo.createAttachment({
          fileId: 'file-1',
          entityType: 'acq_land_schedule',
          entityId: 'entity-99',
          module: 'new_mod',
          attachedBy: 'user-1',
        })
      ).resolves.not.toThrow()

      expect(db.file_attachment.update).toHaveBeenCalledWith({
        where: { file_attachment_id: 'fa-concurrent' },
        data: expect.objectContaining({
          module: 'initial_mod,new_mod',
        }),
      })
    })
  })
})
