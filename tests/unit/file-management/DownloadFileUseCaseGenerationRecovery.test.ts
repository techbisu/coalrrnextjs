import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IFileRepository } from '@/modules/file-management/domain/repositories/IFileRepository'
import type { StorageProvider } from '@/modules/file-management/storage/StorageProvider'

const { recoverMissingFile, dispatchJob } = vi.hoisted(() => ({
  recoverMissingFile: vi.fn(),
  dispatchJob: vi.fn().mockResolvedValue(undefined),
}))

import { DownloadFileUseCase } from '@/modules/file-management/application/use-cases/DownloadFileUseCase'

describe('DownloadFileUseCase document recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    {
      mimeType: 'application/pdf',
      oldFileId: 'old-pdf',
    },
    {
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      oldFileId: 'old-docx',
    },
  ])('returns the regenerated artifact matching $mimeType', async ({
    mimeType,
    oldFileId,
  }) => {
    recoverMissingFile.mockResolvedValue({
      buffer: Buffer.from('regenerated'),
      mimeType,
      originalName: 'form',
    })
    const repository = {
      findById: vi.fn()
        .mockResolvedValue({
          file: { id: oldFileId, entityId: 'instance-1', originalName: 'form' },
          activeVersion: {
            versionNumber: 1,
            storagePath: 'missing-file',
            mimeType,
            bucket: null,
          },
        }),
    } as unknown as IFileRepository

    const storage: StorageProvider = {
      name: 'test',
      upload: vi.fn(),
      download: vi.fn().mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' })),
      delete: vi.fn(),
      getSignedUrl: vi.fn(),
    }

    const useCase = new DownloadFileUseCase(
      repository,
      storage,
      { recoverMissingFile },
      { dispatch: dispatchJob }
    )
    const result = await useCase.execute({ fileId: oldFileId })

    expect(result).toMatchObject({
      isSuccess: true,
      value: {
        buffer: Buffer.from('regenerated'),
        mimeType,
        originalName: 'form',
      },
    })
    expect(recoverMissingFile).toHaveBeenCalledWith(oldFileId)
    expect(repository.findById).toHaveBeenCalledTimes(1)
    expect(storage.download).toHaveBeenCalledTimes(1)
  })

  it('returns the original storage failure when recovery has no generated artifact', async () => {
    recoverMissingFile.mockResolvedValue(null)
    const repository = {
      findById: vi.fn().mockResolvedValue({
        file: { id: 'file-1', originalName: 'form' },
        activeVersion: {
          versionNumber: 1,
          storagePath: 'missing-file',
          mimeType: 'application/pdf',
          bucket: null,
        },
      }),
    } as unknown as IFileRepository

    const storage: StorageProvider = {
      name: 'test',
      upload: vi.fn(),
      download: vi.fn().mockRejectedValue(Object.assign(new Error('ENOENT'), { code: 'ENOENT' })),
      delete: vi.fn(),
      getSignedUrl: vi.fn(),
    }

    const useCase = new DownloadFileUseCase(
      repository,
      storage,
      { recoverMissingFile },
      { dispatch: dispatchJob }
    )
    const result = await useCase.execute({ fileId: 'file-1' })

    expect(result.isFailure).toBe(true)
    expect(recoverMissingFile).toHaveBeenCalledWith('file-1')
  })
})
