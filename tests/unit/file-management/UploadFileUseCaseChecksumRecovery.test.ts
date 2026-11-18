import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UploadFileUseCase } from '@/modules/file-management/application/use-cases/UploadFileUseCase';
import { IFileRepository } from '@/modules/file-management/domain/repositories/IFileRepository';
import { StorageProvider } from '@/modules/file-management/storage/StorageProvider';
import { IVirusScanner } from '@/modules/file-management/security/IVirusScanner';
import { FileRecord } from '@/modules/file-management/domain/entities/FileRecord';

vi.mock('@/infrastructure/di/Container', () => ({
  Container: {
    jobDispatcher: {
      dispatch: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('UploadFileUseCase — Checksum Race Condition & Duplicate Recovery', () => {
  let mockRepo: Partial<IFileRepository>;
  let mockStorage: Partial<StorageProvider>;
  let mockScanner: Partial<IVirusScanner>;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('recovers gracefully from checksum collision (P2002) in repo.create', async () => {
    const existingFileRecord = FileRecord.create({
      id: 'existing-file-id-123',
      originalName: 'test.pdf',
      ownerId: 'owner-1',
      checksum: 'test-checksum-abc',
      isActive: true,
    });

    let findByChecksumCallCount = 0;
    mockRepo = {
      findByChecksum: vi.fn().mockImplementation(async () => {
        findByChecksumCallCount++;
        // First call: returns null (simulating race condition where two requests start concurrently)
        if (findByChecksumCallCount === 1) {
          return null;
        }
        // Second call inside catch: returns existing record
        return {
          file: existingFileRecord,
          activeVersionNumber: 1,
        };
      }),
      create: vi.fn().mockRejectedValue({
        code: 'P2002',
        message: 'Unique constraint failed on the constraint: file_record_checksum_key',
      }),
      findAttachment: vi.fn().mockResolvedValue(null),
      createAttachment: vi.fn().mockResolvedValue(undefined),
    };

    mockStorage = {
      name: 'local',
      upload: vi.fn().mockResolvedValue({
        storage_path: 'local://test/path.pdf',
        bucket: 'test-bucket',
        checksum: 'test-checksum-abc',
        size_bytes: BigInt(100),
      }),
      delete: vi.fn().mockResolvedValue(undefined),
    };

    mockScanner = {
      scanBuffer: vi.fn().mockResolvedValue(true),
    };

    const useCase = new UploadFileUseCase(
      mockRepo as IFileRepository,
      mockStorage as StorageProvider,
      mockScanner as IVirusScanner
    );

    const result = await useCase.execute({
      buffer: Buffer.from('dummy file content'),
      originalName: 'test.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 18,
      ownerId: 'owner-1',
    });

    expect(result.isSuccess).toBe(true);
    expect(result.value?.id).toBe('existing-file-id-123');
    expect(mockStorage.delete).toHaveBeenCalledWith('local://test/path.pdf');
  });
});
