import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { IDocumentTemplateRepository } from '../../domain/IDocumentTemplateRepository'
import { ResolverRegistry } from '../ResolverRegistry'
import { DocxGeneratorEngine } from '@/lib/engines'
import { uploadFileUseCase, deleteFileUseCase } from '@/infrastructure/di/modules/file.di'
<<<<<<< HEAD
import { db } from '@/lib/db'
=======
import { IPdfConversionAdapter, LibreOfficeConversionAdapter, WatermarkQrBakingService } from '@/lib/engines/pdf'
import { DocumentFingerprintService } from '../../domain/services/DocumentFingerprintService'
import { EventBus } from '@/core/notifications/EventBus'
import { nowEpoch } from '@/shared/utils/epoch'
>>>>>>> origin/biswajit

export interface GenerateDocumentDTO {
  instanceId: string
}

export class GenerateDocumentUseCase implements IUseCase<GenerateDocumentDTO, any> {
  private readonly pdfAdapter: IPdfConversionAdapter

  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly templateRepository: IDocumentTemplateRepository,
    private readonly resolverRegistry: ResolverRegistry,
    pdfAdapter?: IPdfConversionAdapter
  ) {
    this.pdfAdapter = pdfAdapter ?? new LibreOfficeConversionAdapter()
  }

  async execute(request: GenerateDocumentDTO): Promise<Result<any>> {
    try {
      const { instanceId } = request
      
      const instance = await this.instanceRepository.findById(instanceId)
      if (!instance) return Fail("Instance not found")
      
      const template = await this.templateRepository.findByCode(instance.template_code)
      if (!template) return Fail("Template not found")

      // 1. Resolve fields
      const resolver = this.resolverRegistry.getResolver(template.template_code)
      const resolvedData = await resolver.resolve(instance.application_id!, { 
<<<<<<< HEAD
        form_data: instance.form_data || {},
        context_id: (instance as any).context_id
=======
        form_data: (instance.form_data as any) || {},
        context_id: instance.context_id || undefined
>>>>>>> origin/biswajit
      })

      // 2. Statutory Signature Integrity Gate:
      // Verify whether content drifted post-signature
      const currentPayloadHash = DocumentFingerprintService.computeResolverPayloadHash(resolvedData)
      let signatures = Array.isArray(instance.signature_data_json) ? [...(instance.signature_data_json as any[])] : []
      let signatureDriftDetected = false

      if (signatures.length > 0) {
        const validSignatures = signatures.filter((sig: any) => {
          if (sig.signedPayloadHash && sig.signedPayloadHash !== currentPayloadHash) {
            console.warn(`[GenerateDocumentUseCase] Signature payload hash mismatch for role '${sig.sig_permission || sig.role}'. Stripping invalid attestation.`);
            signatureDriftDetected = true;
            return false;
          }
          return true;
        })

        if (signatureDriftDetected) {
          signatures = validSignatures;
          // Invalidate signatures in database and reset status to DRAFT to prevent digital forgery
          await this.instanceRepository.update(instanceId, {
            signature_data_json: validSignatures as any,
            status: 'DRAFT',
          });
        }
      }
      
<<<<<<< HEAD
      const signatures = Array.isArray(instance.signature_data_json) ? instance.signature_data_json : []
=======
      // 3. Inject Valid Signatures into resolvedData.fields via Template Repository Rules
>>>>>>> origin/biswajit
      const sigRules = await this.templateRepository.findSignatureRules(template.template_code)
      let pendingQueue = Array.isArray(instance.resolver_signatures_json) && instance.resolver_signatures_json.length > 0
        ? instance.resolver_signatures_json
        : sigRules

      for (const sig of signatures as { role?: string; sig_permission?: string; signatureText: string; signedAt?: string; userName?: string }[]) {
        const sigPerm = (sig.sig_permission || sig.role || '').toLowerCase()
        const rule = (pendingQueue as any[]).find((r: any) => {
          const rPerm = (r.sig_permission || r.role || '').toLowerCase()
          return rPerm === sigPerm || rPerm.endsWith(sigPerm) || sigPerm.endsWith(rPerm)
        }) as any

        const dateStr = sig.signedAt ? new Date(sig.signedAt).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN')
        const rawName = sig.userName || (sig.signatureText?.includes('\n') ? sig.signatureText.split('\n')[1] || sig.signatureText : sig.signatureText) || 'Authorized Signee'
        const signeeName = rawName.replace(/^Digitally Signed By:?\s*/i, '').trim()
        const sigStamp = `[ DIGITALLY SIGNED &\nVERIFIED ]\nSignee: ${signeeName}\nDate: ${dateStr}\nRef: SEAL-${instanceId.slice(0, 8).toUpperCase()}`

        if (rule && rule.placeholders) {
          if (Array.isArray(rule.placeholders)) {
            for (const placeholder of rule.placeholders) {
              const cleanKey = String(placeholder).replace(/[\{\}]/g, '').trim()
              ;(resolvedData.fields as any)[cleanKey] = sigStamp
            }
          } else if (typeof rule.placeholders === 'object') {
            for (const [k, ph] of Object.entries(rule.placeholders)) {
              if (typeof ph === 'string') {
                const cleanKey = ph.replace(/[\{\}]/g, '').trim()
                if (k.toLowerCase().includes('date')) {
                  (resolvedData.fields as any)[cleanKey] = dateStr
                } else {
                  (resolvedData.fields as any)[cleanKey] = sigStamp
                }
              }
            }
          }
        }

        // Direct injection for standard Form-II / Form-I / Form-III signature tags
        if (sigPerm && sigPerm.includes('land_clerk')) {
          ;(resolvedData.fields as any)['LandClerkSignature'] = sigStamp;
          ;(resolvedData.fields as any)['LandClerkSig'] = sigStamp;
        } else if (sigPerm && sigPerm.includes('survey_officer')) {
          ;(resolvedData.fields as any)['SurveyOfficerSignature'] = sigStamp;
          ;(resolvedData.fields as any)['SurveyOfficerSig'] = sigStamp;
        } else if (sigPerm && sigPerm.includes('manager')) {
          ;(resolvedData.fields as any)['ManagerSignature'] = sigStamp;
          ;(resolvedData.fields as any)['ManagerSig'] = sigStamp;
        } else if (sigPerm && sigPerm.includes('project_officer')) {
          ;(resolvedData.fields as any)['ProjectOfficerSignature'] = sigStamp;
          ;(resolvedData.fields as any)['ProjectOfficerSig'] = sigStamp;
        }
      }

      // 4. Save Final Snapshot (final_fields_json, resolver_tables_json)
      await this.instanceRepository.update(instanceId, {
        final_fields_json: resolvedData.fields as any,
        resolver_tables_json: resolvedData.tables as any
      })

      // 5. Capture existing file references for single-instance cleanup
      const oldDocxFileId = instance.generated_docx_path
      const oldPdfFileId = (instance as any).pdf_file_id

      // 6. Generate the DOCX buffer using the Core Engine
      const mergedPayload = {
        ...(resolvedData.fields as any),
        ...(resolvedData.tables as any),
      }
      const docxBuf = DocxGeneratorEngine.generate(template.storage_path, mergedPayload)

      // 7. Save new DOCX file via uploadFileUseCase FIRST
      const docxFileName = `${template.template_code}_${instance.application_id}.docx`
      
<<<<<<< HEAD
      const uploadResult = await uploadFileUseCase.execute({
          buffer: buf,
          originalName: originalName,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          sizeBytes: buf.length,
          ownerId: 'docx_engine',
          entityType: 'document_instance',
          entityId: (instance as any).document_instance_id || instance.id || instanceId,
          module: 'docxengine',
          isActive: true
=======
      const docxUploadResult = await uploadFileUseCase.execute({
        buffer: docxBuf,
        originalName: docxFileName,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: docxBuf.length,
        ownerId: 'docx_engine',
        entityType: 'document_instance',
        entityId: instance.document_instance_id,
        module: 'docxengine',
        isActive: false
>>>>>>> origin/biswajit
      })
      
      if (docxUploadResult.isFailure) {
        return Fail(docxUploadResult.error as string)
      }
      
<<<<<<< HEAD
      const savedFileId = uploadResult.value?.id
      
      // 7. Update document_instance with new authoritative file ID
      const targetInstanceId = (instance as any).document_instance_id || instance.id || instanceId;
      await this.instanceRepository.update(targetInstanceId, {
          generated_docx_path: savedFileId
=======
      const savedDocxFileId = docxUploadResult.value?.id

      // 8. Compute Canonical Document Fingerprint
      const templateVerHash = DocumentFingerprintService.computeTemplateVersionHash(template)
      const fingerprint = DocumentFingerprintService.computeFingerprint({
        templateCode: template.template_code,
        templateVerHash,
        formData: instance.form_data,
        signatureData: signatures,
        reviewData: instance.review_data_json,
        status: signatureDriftDetected ? 'DRAFT' : instance.status,
        resolverPayloadHash: currentPayloadHash,
>>>>>>> origin/biswajit
      })

      // 9. Dual Output: Convert DOCX to PDF and Bake Watermark & Verification QR
      let savedPdfFileId: string | null = null
      let pdfStatus: 'READY' | 'FAILED' = 'FAILED'
      let pdfErrorDetails: string | null = null

      try {
        const rawPdfBuf = await this.pdfAdapter.convert(docxBuf)
        const bakedPdfBuf = await WatermarkQrBakingService.bake(rawPdfBuf, {
          status: signatureDriftDetected ? 'DRAFT' : instance.status,
          instanceId: instance.document_instance_id,
          applicationId: instance.application_id,
        })

        const pdfFileName = `${template.template_code}_${instance.application_id}.pdf`
        const pdfUploadResult = await uploadFileUseCase.execute({
          buffer: bakedPdfBuf,
          originalName: pdfFileName,
          mimeType: 'application/pdf',
          sizeBytes: bakedPdfBuf.length,
          ownerId: 'pdf_engine',
          entityType: 'document_instance',
          entityId: instance.document_instance_id,
          module: 'pdfengine',
          isActive: true
        })

        if (pdfUploadResult.isSuccess && pdfUploadResult.value?.id) {
          savedPdfFileId = pdfUploadResult.value.id
          pdfStatus = 'READY'
        } else {
          pdfErrorDetails = (pdfUploadResult.error as string) || 'Failed to store baked PDF artifact'
        }
      } catch (pdfErr: any) {
        // PDF Conversion Failure Isolation: DOCX generation still succeeded!
        console.error(`[GenerateDocumentUseCase] PDF conversion/baking failed for ${instanceId}:`, pdfErr)
        pdfErrorDetails = pdfErr.message || String(pdfErr)
      }

      // 10. Update document_instance with Authoritative Artifact References
      if (pdfStatus === 'READY' && savedPdfFileId) {
        await this.instanceRepository.update(instance.document_instance_id, {
          generated_docx_path: savedDocxFileId,
          pdf_file_id: savedPdfFileId,
          pdf_fingerprint: fingerprint,
          pdf_status: 'READY',
          pdf_generated_ts: nowEpoch(),
          pdf_error_details: null,
        } as any)
      } else {
        // PDF failed: preserve existing stale pdf_file_id for viewing continuity
        await this.instanceRepository.update(instance.document_instance_id, {
          generated_docx_path: savedDocxFileId,
          pdf_status: 'FAILED',
          pdf_error_details: pdfErrorDetails,
        } as any)
      }
      
      // 11. Single-Instance Replacement: Clean up old files cleanly
      if (oldDocxFileId && oldDocxFileId !== savedDocxFileId) {
        try {
          await deleteFileUseCase.execute({ fileId: oldDocxFileId })
        } catch (delErr: any) {
          console.warn('[GenerateDocumentUseCase] Cleanup warning: Failed to delete previous docx file:', delErr.message)
        }
      }

      if (savedPdfFileId && oldPdfFileId && oldPdfFileId !== savedPdfFileId) {
        try {
          await deleteFileUseCase.execute({ fileId: oldPdfFileId })
        } catch (delErr: any) {
          console.warn('[GenerateDocumentUseCase] Cleanup warning: Failed to delete previous pdf file:', delErr.message)
        }
      }

      // 12. Transactional Outbox Events
      await EventBus.publish({
        event_name: 'DOCUMENT_GENERATED',
        module: 'DOCUMENT_ENGINE',
        entity_id: instance.document_instance_id,
        data: {
          instanceId: instance.document_instance_id,
          templateCode: instance.template_code,
          applicationId: instance.application_id,
          fileId: savedDocxFileId,
          pdfFileId: savedPdfFileId,
          fingerprint,
          status: instance.status,
        },
      })

      if (pdfStatus === 'READY' && savedPdfFileId) {
        await EventBus.publish({
          event_name: 'DOCUMENT_PDF_READY',
          module: 'DOCUMENT_ENGINE',
          entity_id: instance.document_instance_id,
          data: {
            instanceId: instance.document_instance_id,
            templateCode: instance.template_code,
            applicationId: instance.application_id,
            fileId: savedPdfFileId,
            fingerprint,
            status: instance.status,
          },
        })
      }

      return Ok({ 
        fileId: savedDocxFileId, 
        docxFileId: savedDocxFileId,
        pdfFileId: savedPdfFileId,
        fingerprint,
        pdfStatus
      })
    } catch (error: any) {
      console.error('Document Generation Failed:', error)
      return Fail(error.message)
    }
  }
}
