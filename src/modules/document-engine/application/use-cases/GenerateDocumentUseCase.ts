import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { IDocumentTemplateRepository } from '../../domain/IDocumentTemplateRepository'
import { ResolverRegistry } from '../ResolverRegistry'
import { DocxGeneratorEngine } from '@/lib/engines'
import { uploadFileUseCase, deleteFileUseCase } from '@/infrastructure/di/modules/file.di'
import { db } from '@/lib/db'

export interface GenerateDocumentDTO {
  instanceId: string
}

export class GenerateDocumentUseCase implements IUseCase<GenerateDocumentDTO, any> {
  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly templateRepository: IDocumentTemplateRepository,
    private readonly resolverRegistry: ResolverRegistry
  ) {}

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
        form_data: instance.form_data || {},
        context_id: (instance as any).context_id
      })
      
      const signatures = Array.isArray(instance.signature_data_json) ? instance.signature_data_json : []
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

      // 3. Save Final Snapshot (final_fields_json, resolver_tables_json)
      await this.instanceRepository.update(instanceId, {
        final_fields_json: resolvedData.fields as any,
        resolver_tables_json: resolvedData.tables as any
      })

      // 4. Capture existing file reference for safe post-upload cleanup
      const oldFileId = instance.generated_docx_path

      // 5. Generate the document buffer using the Core Engine
      const mergedPayload = {
        ...(resolvedData.fields as any),
        ...(resolvedData.tables as any),
      }
      const buf = DocxGeneratorEngine.generate(template.storage_path, mergedPayload)

      // 6. Save new generated file via uploadFileUseCase FIRST
      const originalName = `${template.template_code}_${instance.application_id}.docx`
      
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
      })
      
      if (uploadResult.isFailure) {
          return Fail(uploadResult.error as string)
      }
      
      const savedFileId = uploadResult.value?.id
      
      // 7. Update document_instance with new authoritative file ID
      const targetInstanceId = (instance as any).document_instance_id || instance.id || instanceId;
      await this.instanceRepository.update(targetInstanceId, {
          generated_docx_path: savedFileId
      })
      
      // 8. Safely cleanup old file ONLY AFTER new file is successfully stored & updated in DB
      if (oldFileId && oldFileId !== savedFileId) {
        try {
          await deleteFileUseCase.execute({ fileId: oldFileId })
        } catch (delErr: any) {
          console.warn('[GenerateDocumentUseCase] Cleanup warning: Failed to delete previous docx file:', delErr.message)
        }
      }

      return Ok({ fileId: savedFileId })
    } catch (error: any) {
      console.error('Document Generation Failed:', error)
      return Fail(error.message)
    }
  }
}
