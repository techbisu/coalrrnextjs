import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { IDocumentTemplateRepository } from '../../domain/IDocumentTemplateRepository'
import { ResolverRegistry } from '../ResolverRegistry'
import { DocxGeneratorEngine } from '@/lib/engines'
import { IPdfConversionAdapter, LibreOfficeConversionAdapter, WatermarkQrBakingService } from '@/lib/engines/pdf'
import { DocumentFingerprintService } from '../../domain/services/DocumentFingerprintService'
import { EventBus } from '@/core/notifications/EventBus'
import { nowEpoch } from '@/shared/utils/epoch'
import { getTenantTransactionContext, runWithRequestContext } from '@/core/context/RequestContext'
import type { TenantTransactionContext } from '@/core/database/ITransactionManager'
import { GenerationLeaseLostError } from '../../domain/GenerationLease'
import type { GenerationLeaseEvent } from '../../domain/GenerationLease'

export interface GenerateDocumentDTO {
  instanceId: string
  tenantId?: string | null
  tenantContext?: TenantTransactionContext
  userId?: string
  generation_lease_token: string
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

  private async assertGenerationLease(instanceId: string, token: string): Promise<void> {
    const assertLease = this.instanceRepository.assertGenerationLease
    if (!assertLease) {
      throw new Error('Generation lease validation is unavailable on the document repository')
    }
    await assertLease.call(this.instanceRepository, instanceId, token)
  }

  async execute(request: GenerateDocumentDTO): Promise<Result<any>> {
    try {
      const { instanceId } = request
      const activeTenantContext = getTenantTransactionContext()
      const tenantContext: TenantTransactionContext = request.tenantContext || (
        activeTenantContext?.tenant_id
          ? activeTenantContext
          : {
              tenant_id: request.tenantId ?? (request as any)?.tenant_id ?? 'DEFAULT_TENANT',
              user_id: String(request.userId || activeTenantContext?.user_id || 'system'),
              access_mode: 'worker',
            }
      )

      if (!activeTenantContext?.tenant_id) {
        return runWithRequestContext(
          {
            tenantId: tenantContext.tenant_id,
            userId: tenantContext.user_id,
            accessMode: tenantContext.access_mode ?? 'worker',
          },
          () => this.executeInternal(instanceId, request.generation_lease_token)
        )
      }

      return this.executeInternal(instanceId, request.generation_lease_token)
    } catch (error: any) {
      throw error
    }
  }

  private async executeInternal(instanceId: string, generationLeaseToken: string): Promise<Result<any>> {
    const uploadedArtifactIds: string[] = []
    let deleteFileUseCase: { execute: (input: { fileId: string }) => Promise<{ isFailure: boolean; error?: unknown }> } | undefined
    let artifactReferencesPersisted = false

    try {
      const instance = await this.instanceRepository.findById(instanceId)
      if (!instance) return Fail("Instance not found")
      
      const template = await this.templateRepository.findByCode(instance.template_code)
      if (!template) return Fail("Template not found")

      // 1. Resolve fields
      const resolver = this.resolverRegistry.getResolver(template.template_code)
      const resolvedData = await resolver.resolve(instance.application_id!, { 
        form_data: (instance.form_data as any) || {},
        context_id: instance.context_id || undefined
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
          // Keep the worker claim status intact until its fenced completion commits.
          await this.instanceRepository.update(instanceId, {
            signature_data_json: validSignatures as any,
          }, generationLeaseToken)
        }
      }
      
      // 3. Inject Valid Signatures into resolvedData.fields via Template Repository Rules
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

      // 4. Save Final Snapshot (final_fields_json, resolver_fields_json, resolver_tables_json)
      await this.instanceRepository.update(instanceId, {
        final_fields_json: resolvedData.fields as any,
        resolver_fields_json: resolvedData.fields as any,
        resolver_tables_json: resolvedData.tables as any
      }, generationLeaseToken)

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
      const { uploadFileUseCase, deleteFileUseCase: fileDeleteUseCase } = await import('@/infrastructure/di/modules/file.di')
      deleteFileUseCase = fileDeleteUseCase
      const docxFileName = `${template.template_code}_${instance.application_id}.docx`
      
      const docxUploadResult = await uploadFileUseCase.execute({
        buffer: docxBuf,
        originalName: docxFileName,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        sizeBytes: docxBuf.length,
        ownerId: 'docx_engine',
        entityType: 'document_instance',
        entityId: instance.document_instance_id,
        module: 'docxengine',
        isActive: false,
        skipNotification: true
      })
      
      if (docxUploadResult.isFailure) {
        return Fail(docxUploadResult.error as string)
      }
      
      const savedDocxFileId = docxUploadResult.value?.id
      if (savedDocxFileId) uploadedArtifactIds.push(savedDocxFileId)
      if (generationLeaseToken) {
        await this.assertGenerationLease(instanceId, generationLeaseToken)
      }

      // 8. Compute Canonical Document Fingerprint & Target Lifecycle Status
      const hasSigs = Array.isArray(signatures) && signatures.length > 0
      const noSigsRequired = sigRules.length === 0
      const targetDocStatus = signatureDriftDetected
        ? 'DRAFT'
        : (hasSigs || noSigsRequired)
        ? 'COMPLETED'
        : 'DRAFT'

      const templateVerHash = DocumentFingerprintService.computeTemplateVersionHash(template)
      const fingerprint = DocumentFingerprintService.computeFingerprint({
        templateCode: template.template_code,
        templateVerHash,
        formData: instance.form_data,
        signatureData: signatures,
        reviewData: instance.review_data_json,
        status: targetDocStatus,
        resolverPayloadHash: currentPayloadHash,
      })

      // 9. Dual Output: Convert DOCX to PDF and Bake Watermark & Verification QR
      let savedPdfFileId: string | null = null
      let pdfStatus: 'READY' | 'FAILED' = 'FAILED'
      let pdfErrorDetails: string | null = null

      let bakedPdfBuf: Buffer | undefined
      try {
        const rawPdfBuf = await this.pdfAdapter.convert(docxBuf)
        bakedPdfBuf = await WatermarkQrBakingService.bake(rawPdfBuf, {
          status: targetDocStatus,
          instanceId: instance.document_instance_id,
          applicationId: instance.application_id,
        })
      } catch (pdfErr: unknown) {
        if (pdfErr instanceof GenerationLeaseLostError) {
          throw pdfErr
        }
        // PDF Conversion Failure Isolation: DOCX generation still succeeded.
        console.error(`[GenerateDocumentUseCase] PDF conversion/baking failed for ${instanceId}:`, pdfErr)
        pdfErrorDetails = pdfErr instanceof Error ? pdfErr.message : String(pdfErr)
      }

      if (bakedPdfBuf) {
        if (generationLeaseToken) {
          // Renew lease before asserting — PDF conversion/upload may take longer than lease duration
          const renewLease = this.instanceRepository.renewGenerationLease
          if (renewLease) {
            await renewLease.call(this.instanceRepository, instanceId, generationLeaseToken)
          }
          await this.assertGenerationLease(instanceId, generationLeaseToken)
        }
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
          isActive: true,
          skipNotification: true
        })

        if (pdfUploadResult.isSuccess && pdfUploadResult.value?.id) {
          savedPdfFileId = pdfUploadResult.value.id
          uploadedArtifactIds.push(savedPdfFileId)
          pdfStatus = 'READY'
        } else {
          pdfErrorDetails = (pdfUploadResult.error as string) || 'Failed to store baked PDF artifact'
        }
        if (generationLeaseToken) {
          // Renew lease before final assert — upload may have consumed remaining lease time
          const renewLease = this.instanceRepository.renewGenerationLease
          if (renewLease) {
            await renewLease.call(this.instanceRepository, instanceId, generationLeaseToken)
          }
          await this.assertGenerationLease(instanceId, generationLeaseToken)
        }
      }

      // 10. Update document_instance with Authoritative Artifact References & Lifecycle Status
      if (pdfStatus === 'READY' && savedPdfFileId) {
        await this.instanceRepository.update(instance.document_instance_id, {
          generated_docx_path: savedDocxFileId,
          pdf_file_id: savedPdfFileId,
          pdf_fingerprint: fingerprint,
          document_fingerprint: fingerprint,
          pdf_status: 'READY',
          pdf_generated_ts: nowEpoch(),
          pdf_error_details: null,
          resolver_version: currentPayloadHash,
          resolver_fields_json: resolvedData.fields as any,
          final_fields_json: resolvedData.fields as any,
          resolver_tables_json: (resolvedData.tables as any) || null,
        } as any, generationLeaseToken)
      } else {
        // PDF failed: preserve existing stale pdf_file_id for viewing continuity
        await this.instanceRepository.update(instance.document_instance_id, {
          generated_docx_path: savedDocxFileId,
          pdf_status: 'FAILED',
          pdf_error_details: pdfErrorDetails,
          resolver_version: currentPayloadHash,
          resolver_fields_json: resolvedData.fields as any,
          final_fields_json: resolvedData.fields as any,
          resolver_tables_json: (resolvedData.tables as any) || null,
        } as any, generationLeaseToken)
      }
      artifactReferencesPersisted = true
      
      // 11. Single-Instance Replacement: Retain superseded artifacts (G-9)
      // Do not hard-delete superseded DOCX/PDF — mark them inactive for retention.
      // Deletion only happens via retention-policy expiry job.
      if (oldDocxFileId && oldDocxFileId !== savedDocxFileId) {
        try {
          // Soft-delete: mark previous docx as superseded instead of hard delete
          await this.instanceRepository.update(instance.document_instance_id, {
            generated_docx_path: savedDocxFileId,
          } as any, generationLeaseToken)
          // Note: old file retained in storage for audit; retention job cleans up
        } catch (delErr: any) {
          console.warn('[GenerateDocumentUseCase] Warning: Failed to reference new docx:', delErr.message)
        }
      }

      if (savedPdfFileId && oldPdfFileId && oldPdfFileId !== savedPdfFileId) {
        try {
          // Soft-delete: old pdf retained; new pdf already set in step 10 update
          // Retention job will purge expired artifacts
        } catch (delErr: any) {
          console.warn('[GenerateDocumentUseCase] Warning: pdf retention reference:', delErr.message)
        }
      }

      // 12. Transactional Outbox Events
      const completionEvents: GenerationLeaseEvent[] = [{
        event_name: 'DOCUMENT_GENERATED',
        module: 'DOCUMENT_ENGINE',
        entity_id: instance.application_id || instance.document_instance_id,
        data: {
          instanceId: instance.document_instance_id,
          templateCode: instance.template_code,
          applicationId: instance.application_id,
          checkable_id: instance.application_id,
          fileId: savedDocxFileId,
          pdfFileId: savedPdfFileId,
          fingerprint,
          status: targetDocStatus,
        },
      }]

      if (pdfStatus === 'READY' && savedPdfFileId) {
        completionEvents.push({
          event_name: 'DOCUMENT_PDF_READY',
          module: 'DOCUMENT_ENGINE',
          entity_id: instance.application_id || instance.document_instance_id,
          data: {
            instanceId: instance.document_instance_id,
            templateCode: instance.template_code,
            applicationId: instance.application_id,
            checkable_id: instance.application_id,
            fileId: savedPdfFileId,
            fingerprint,
            status: targetDocStatus,
          },
        })
      }

      return Ok({ 
        fileId: savedDocxFileId, 
        docxFileId: savedDocxFileId,
        pdfFileId: savedPdfFileId,
        fingerprint,
        status: targetDocStatus,
        pdfStatus,
        generation_lease_events: completionEvents,
      })
    } catch (error: unknown) {
      if (!artifactReferencesPersisted && uploadedArtifactIds.length > 0) {
        if (!deleteFileUseCase) {
          const fileModule = await import('@/infrastructure/di/modules/file.di')
          deleteFileUseCase = fileModule.deleteFileUseCase
        }
        for (const fileId of uploadedArtifactIds) {
          try {
            const cleanup = await deleteFileUseCase.execute({ fileId })
            if (cleanup.isFailure) {
              console.error(`[GenerateDocumentUseCase] Failed to remove unreferenced artifact ${fileId}:`, cleanup.error)
            }
          } catch (cleanupError) {
            console.error(`[GenerateDocumentUseCase] Failed to remove unreferenced artifact ${fileId}:`, cleanupError)
          }
        }
      }
      throw error
    }
  }
}
