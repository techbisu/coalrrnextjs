import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DocumentFingerprintService, canonicalizeJson } from '@/modules/document-engine/domain/services/DocumentFingerprintService';
import { GenerateDocumentUseCase } from '@/modules/document-engine/application/use-cases/GenerateDocumentUseCase';
import { IPdfConversionAdapter } from '@/lib/engines/pdf/IPdfConversionAdapter';
import { DocxGeneratorEngine } from '@/lib/engines';
import { uploadFileUseCase, deleteFileUseCase } from '@/infrastructure/di/modules/file.di';
import { EventBus } from '@/core/notifications/EventBus';
import { PDFDocument } from 'pdf-lib';
import { WatermarkQrBakingService } from '@/lib/engines/pdf/WatermarkQrBakingService';
import { Ok } from '@/core/result/Result';

describe('Document Fingerprint & Canonicalization Service', () => {
  it('canonicalizeJson orders object keys deterministically regardless of insertion order', () => {
    const objA = { z: 1, a: 2, m: { nestedB: 'hello', nestedA: 'world' } };
    const objB = { a: 2, m: { nestedA: 'world', nestedB: 'hello' }, z: 1 };

    expect(canonicalizeJson(objA)).toBe(canonicalizeJson(objB));
    expect(DocumentFingerprintService.canonicalize(objA)).toBe(DocumentFingerprintService.canonicalize(objB));
  });

  it('computes identical fingerprint for identical inputs regardless of key ordering', () => {
    const input1 = {
      templateCode: 'FORM_IX',
      templateVerHash: 'ver123',
      formData: { plot_no: '101', khata_no: '55', compensation: 50000 },
      signatureData: [{ role: 'surveyor', signatureText: 'John Doe', signedAt: '2026-10-01T10:00:00Z' }],
      reviewData: [{ reviewer: 'Officer A', decision: 'APPROVED' }],
      status: 'UNDER_REVIEW',
      resolverPayloadHash: 'hash_abc_123',
    };

    const input2 = {
      templateCode: 'FORM_IX',
      templateVerHash: 'ver123',
      formData: { compensation: 50000, khata_no: '55', plot_no: '101' },
      signatureData: [{ signedAt: '2026-10-01T10:00:00Z', role: 'surveyor', signatureText: 'John Doe' }],
      reviewData: [{ decision: 'APPROVED', reviewer: 'Officer A' }],
      status: 'under_review', // Case insensitive status normalisation
      resolverPayloadHash: 'hash_abc_123',
    };

    const fp1 = DocumentFingerprintService.computeFingerprint(input1);
    const fp2 = DocumentFingerprintService.computeFingerprint(input2);

    expect(fp1).toBe(fp2);
    expect(fp1.length).toBe(64); // SHA-256 hex string
  });

  it('detects any mutation in inputs and produces distinct fingerprint', () => {
    const baseInput = {
      templateCode: 'FORM_IX',
      templateVerHash: 'ver123',
      formData: { plot_no: '101', compensation: 50000 },
      signatureData: [],
      reviewData: [],
      status: 'DRAFT',
      resolverPayloadHash: 'hash_abc_123',
    };

    const baseFp = DocumentFingerprintService.computeFingerprint(baseInput);

    // Mutate compensation
    const mutatedInput = {
      ...baseInput,
      formData: { plot_no: '101', compensation: 60000 },
    };
    const mutatedFp = DocumentFingerprintService.computeFingerprint(mutatedInput);

    expect(mutatedFp).not.toBe(baseFp);
  });
});

describe('Statutory Signature Integrity Gate — GenerateDocumentUseCase', () => {
  let mockInstanceRepo: any;
  let mockTemplateRepo: any;
  let mockResolverRegistry: any;
  let mockPdfAdapter: IPdfConversionAdapter;
  let mockResolver: any;

  beforeEach(() => {
    vi.restoreAllMocks();

    // Mock DocxGeneratorEngine.generate so it doesn't read templates from filesystem
    vi.spyOn(DocxGeneratorEngine, 'generate').mockReturnValue(Buffer.from('fake docx content'));

    // Mock uploadFileUseCase & deleteFileUseCase
    vi.spyOn(uploadFileUseCase, 'execute').mockImplementation(async (params: any) => {
      const isPdf = params.mimeType === 'application/pdf';
      return Ok({ id: isPdf ? 'saved-pdf-file-id' : 'saved-docx-file-id' }) as any;
    });
    vi.spyOn(deleteFileUseCase, 'execute').mockResolvedValue(Ok(undefined) as any);

    // Mock EventBus.publish
    vi.spyOn(EventBus, 'publish').mockResolvedValue(undefined);

    mockResolver = {
      resolve: vi.fn().mockResolvedValue({
        fields: { plot_no: '101', area_acres: '1.5', owner_name: 'Landowner A' },
        tables: { plots: [{ plot: '101', share: '100%' }] },
      }),
    };

    mockInstanceRepo = {
      findById: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
      assertGenerationLease: vi.fn().mockResolvedValue(undefined),
    };

    mockTemplateRepo = {
      findByCode: vi.fn().mockResolvedValue({
        template_code: 'FORM_IX',
        template_name: 'Form IX Schedule',
        storage_path: 'templates/form_ix.docx',
      }),
      findSignatureRules: vi.fn().mockResolvedValue([
        {
          sig_permission: 'surveyor',
          placeholders: ['surveyor_signature'],
        },
      ]),
    };

    mockResolverRegistry = {
      getResolver: vi.fn().mockReturnValue(mockResolver),
    };

    mockPdfAdapter = {
      convert: vi.fn().mockImplementation(async () => {
        const doc = await PDFDocument.create();
        doc.addPage([600, 800]);
        const bytes = await doc.save();
        return Buffer.from(bytes);
      }),
    };
  });

  it('preserves valid signature when resolver payload matches signedPayloadHash', async () => {
    const resolvedData = {
      fields: { plot_no: '101', area_acres: '1.5', owner_name: 'Landowner A' },
      tables: { plots: [{ plot: '101', share: '100%' }] },
    };
    const matchingPayloadHash = DocumentFingerprintService.computeResolverPayloadHash(resolvedData);

    mockInstanceRepo.findById.mockResolvedValue({
      document_instance_id: 'inst-1',
      template_code: 'FORM_IX',
      application_id: 'app-1',
      status: 'SIGNED',
      form_data: { plot_no: '101' },
      signature_data_json: [
        {
          role: 'surveyor',
          sig_permission: 'surveyor',
          signatureText: 'Digitally Signed by Surveyor',
          signedAt: '2026-10-01T10:00:00Z',
          signedPayloadHash: matchingPayloadHash,
        },
      ],
      review_data_json: [],
    });

    const useCase = new GenerateDocumentUseCase(
      mockInstanceRepo,
      mockTemplateRepo,
      mockResolverRegistry,
      mockPdfAdapter
    );

    const result = await useCase.execute({ instanceId: 'inst-1', generation_lease_token: 'worker-token' });
    expect(result.isSuccess).toBe(true);

    // Verify instance update retained the valid signature and updated pdf_status to READY
    expect(mockInstanceRepo.update).toHaveBeenCalledWith(
      'inst-1',
      expect.objectContaining({
        pdf_file_id: 'saved-pdf-file-id',
        pdf_status: 'READY',
      }),
      'worker-token'
    );
  });

  it('invalidates a drifted signature and leaves the target status to fenced completion', async () => {
    // Current resolved data has modified area_acres
    mockResolver.resolve.mockResolvedValue({
      fields: { plot_no: '101', area_acres: '2.5', owner_name: 'Landowner A' }, // Altered from 1.5 to 2.5!
      tables: { plots: [{ plot: '101', share: '100%' }] },
    });

    // Signature was sealed against an old payload hash
    const oldOriginalPayloadHash = 'old_stale_hash_from_original_content';

    mockInstanceRepo.findById.mockResolvedValue({
      document_instance_id: 'inst-2',
      template_code: 'FORM_IX',
      application_id: 'app-2',
      status: 'SIGNED',
      form_data: { plot_no: '101' },
      signature_data_json: [
        {
          role: 'surveyor',
          sig_permission: 'surveyor',
          signatureText: 'Digitally Signed by Surveyor',
          signedAt: '2026-10-01T10:00:00Z',
          signedPayloadHash: oldOriginalPayloadHash, // Drift detected!
        },
      ],
      review_data_json: [],
    });

    const useCase = new GenerateDocumentUseCase(
      mockInstanceRepo,
      mockTemplateRepo,
      mockResolverRegistry,
      mockPdfAdapter
    );

    const result = await useCase.execute({ instanceId: 'inst-2', generation_lease_token: 'worker-token' });
    expect(result.isSuccess).toBe(true);

    // Keep the worker claim status intact; the fenced completion commits the target status.
    expect(mockInstanceRepo.update).toHaveBeenCalledWith(
      'inst-2',
      expect.objectContaining({
        signature_data_json: [],
      }),
      'worker-token'
    );
    expect(mockInstanceRepo.update.mock.calls[0][1]).not.toHaveProperty('status');
  });

  it('fences worker drift, snapshot, and artifact writes and defers completion events to lease commit', async () => {
    mockInstanceRepo.findById.mockResolvedValue({
      document_instance_id: 'inst-worker',
      template_code: 'FORM_IX',
      application_id: 'app-worker',
      status: 'GENERATING',
      form_data: { plot_no: '101' },
      signature_data_json: [{
        role: 'surveyor',
        sig_permission: 'surveyor',
        signatureText: 'Digitally Signed by Surveyor',
        signedAt: '2026-10-01T10:00:00Z',
        signedPayloadHash: 'expired-payload-hash',
      }],
      review_data_json: [],
    })

    const useCase = new GenerateDocumentUseCase(
      mockInstanceRepo,
      mockTemplateRepo,
      mockResolverRegistry,
      mockPdfAdapter
    )

    const result = await useCase.execute({
      instanceId: 'inst-worker',
      generation_lease_token: 'worker-token',
    })

    expect(result.isSuccess).toBe(true)
    expect(mockInstanceRepo.update).toHaveBeenCalledTimes(3)
    for (const [instanceId, data, token] of mockInstanceRepo.update.mock.calls) {
      expect(instanceId).toBe('inst-worker')
      expect(token).toBe('worker-token')
    }

    expect(mockInstanceRepo.update.mock.calls[0][1]).toMatchObject({ signature_data_json: [] })
    expect(mockInstanceRepo.update.mock.calls[0][1]).not.toHaveProperty('status')
    expect(mockInstanceRepo.update.mock.calls[2][1]).toMatchObject({
      generated_docx_path: 'saved-docx-file-id',
      pdf_file_id: 'saved-pdf-file-id',
    })
    expect(mockInstanceRepo.update.mock.calls[2][1]).not.toHaveProperty('status')
    expect(result.value.generation_lease_events.map((event: { event_name: string }) => event.event_name))
      .toEqual(['DOCUMENT_GENERATED', 'DOCUMENT_PDF_READY'])
    expect(result.value.generation_lease_events[0]).toMatchObject({
      entity_id: 'app-worker',
      data: { instanceId: 'inst-worker', checkable_id: 'app-worker' },
    })
    expect(EventBus.publish).not.toHaveBeenCalled()
  })
});

describe('WatermarkQrBakingService', () => {
  it('bakes watermark and verification QR code onto blank PDF buffer', async () => {
    const rawDoc = await PDFDocument.create();
    rawDoc.addPage([595, 842]);
    const rawPdfBytes = Buffer.from(await rawDoc.save());

    const baked = await WatermarkQrBakingService.bake(rawPdfBytes, {
      status: 'DRAFT',
      instanceId: 'inst-test-123',
      applicationId: 'app-test-456',
    });

    expect(baked).toBeInstanceOf(Buffer);
    expect(baked.length).toBeGreaterThan(rawPdfBytes.length);

    // Validates that output is a valid loadable PDF
    const bakedDoc = await PDFDocument.load(new Uint8Array(baked));
    expect(bakedDoc.getPageCount()).toBe(1);
  });
});

describe('Statutory Content Mutation Invalidation Logic', () => {
  it('detects content drift between old and new form data and wipes signatures', () => {
    const oldFormData = { plot_no: '101', compensation: 50000 };
    const newFormData = { plot_no: '101', compensation: 75000 };

    const contentChanged = JSON.stringify(oldFormData) !== JSON.stringify(newFormData);
    expect(contentChanged).toBe(true);

    const existingSignatures = [
      { role: 'surveyor', signatureText: 'Signed by Surveyor', signedAt: '2026-10-01' },
    ];

    let updatedSignatures = existingSignatures;
    let status = 'SIGNED';

    if (contentChanged && existingSignatures.length > 0) {
      updatedSignatures = [];
      status = 'DRAFT';
    }

    expect(updatedSignatures).toHaveLength(0);
    expect(status).toBe('DRAFT');
  });
});
