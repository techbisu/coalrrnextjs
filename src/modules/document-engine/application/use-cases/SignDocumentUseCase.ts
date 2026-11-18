import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { DocumentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { ResolverRegistry } from '../ResolverRegistry'
import { JobDispatcherService } from '@/core/jobs/services/JobDispatcherService'
import { workflowTargetResolverRegistry } from '@/core/workflow/resolvers/WorkflowTargetResolverRegistry'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { SIGNATURE_SEQUENCE_POLICY } from '@/core/config/workflow-mapping.config'
import { DocumentFingerprintService } from '../../domain/services/DocumentFingerprintService'
import { getTenantTransactionContext } from '@/core/context/RequestContext'
import type { TenantTransactionContext } from '@/core/database/ITransactionManager'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'

export interface SignDocumentRequest {
  instanceId: string
  targetPerm: string
  signatureText: string
  moduleCode?: string
  entityType?: string
  tenantId?: string | null
  tenantContext?: TenantTransactionContext
  user: {
    id: string | number
    name?: string
    email?: string | null
    designation?: string
    roles?: string[]
    permissions?: string[]
    tenant_id?: string | null
  }
}

export interface SignDocumentResponse {
  success: boolean
  status: string
  signatures: any[]
  fileId?: string
  pdfFileId?: string
}

export class SignDocumentUseCase implements IUseCase<SignDocumentRequest, SignDocumentResponse> {
  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly sigRequirementResolver: DocumentSignatureRequirementResolver,
    private readonly resolverRegistry: ResolverRegistry,
    private readonly jobDispatcher: JobDispatcherService,
    private readonly claimRepository?: IClaimRepository
  ) {}

  async execute(request: SignDocumentRequest): Promise<Result<SignDocumentResponse>> {
    try {
      const { instanceId, targetPerm, signatureText, moduleCode, entityType, user } = request

      if (!instanceId || !targetPerm || !signatureText) {
        return Fail('instanceId, sig_permission (or role), and signatureText are required')
      }

      const instance = await this.instanceRepository.findById(instanceId)
      if (!instance) {
        return Fail('Document instance not found')
      }

      // 1. Resolve current workflow state for the entity
      const currentState = await this.resolveCurrentWorkflowState(
        moduleCode || MODULE_CODES.LAND_SCHEDULE,
        entityType || CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        instance.application_id || ''
      )

      // 2. Resolve signature rules from authoritative document_template_signature table
      const sigReq = await this.sigRequirementResolver.resolve(
        instance.template_code,
        instance.signature_data_json,
        currentState
      )

      if (!sigReq.hasSignatureRules) {
        return Fail('No signature rules configured for this document template')
      }

      const sortedRules = [...sigReq.allRules].sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
      const existingSigs = Array.isArray(instance.signature_data_json) ? (instance.signature_data_json as any[]) : []

      const targetRuleNorm = targetPerm.includes('.')
        ? targetPerm.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
        : targetPerm.replace(/[-_]/g, '').toLowerCase()

      // 3. Validate that the requested signature is configured on the template
      const isValidRule = sigReq.allRules.some((rule) => {
        const ruleNorm = rule.sig_permission.includes('.')
          ? rule.sig_permission.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
          : rule.sig_permission.replace(/[-_]/g, '').toLowerCase()
        return rule.sig_permission === targetPerm || ruleNorm === targetRuleNorm
      })

      if (!isValidRule) {
        return Fail(`Signature '${targetPerm}' is not configured for this document template`)
      }

      // 4. Sequence policy check: Upper-Level Signature Supremacy vs Strict Sequential
      const allowSuperiorBypass = SIGNATURE_SEQUENCE_POLICY.mode === 'SUPERIOR_SUPREMACY' || SIGNATURE_SEQUENCE_POLICY.allowSuperiorBypassByDefault

      if (!allowSuperiorBypass) {
        // Enforce STRICT_SEQUENTIAL: all preceding required rules must have been signed
        const currentTargetRule = sortedRules.find((r) => {
          const rNorm = r.sig_permission.includes('.')
            ? r.sig_permission.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
            : r.sig_permission.replace(/[-_]/g, '').toLowerCase()
          return r.sig_permission === targetPerm || rNorm === targetRuleNorm
        })
        const targetOrder = currentTargetRule?.display_order ?? 0

        const missingPreceding = sortedRules.some((r) => {
          if ((r.display_order ?? 0) >= targetOrder || !r.is_required) return false
          const rNorm = r.sig_permission.includes('.')
            ? r.sig_permission.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
            : r.sig_permission.replace(/[-_]/g, '').toLowerCase()
          const isSigned = existingSigs.some((s: any) => {
            const sPerm = s.sig_permission || s.role || ''
            const sNorm = sPerm.includes('.')
              ? sPerm.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
              : sPerm.replace(/[-_]/g, '').toLowerCase()
            return sPerm === r.sig_permission || sNorm === rNorm
          })
          return !isSigned
        })

        if (missingPreceding) {
          return Fail('Preceding signatures must be completed before applying this signature')
        }
      }

      const userName = user.name || user.email || 'Authorized Signee'
      const designation = user.designation || (user.roles?.[0] ? user.roles[0].replace(/_/g, ' ') : 'Officer')
      const signedAtIso = new Date().toISOString()
      const dateStr = new Date(signedAtIso).toLocaleDateString('en-IN')
      const formattedSignatureText = `[ DIGITALLY SIGNED &\nVERIFIED ]\nSignee: ${userName}\nDate: ${dateStr}\nRef: SEAL-${instanceId.slice(0, 8).toUpperCase()}`

      let signedPayloadHash: string | undefined = undefined
      try {
        const resolver = this.resolverRegistry.getResolver(instance.template_code)
        const resolvedData = await resolver.resolve(instance.application_id!, {
          form_data: (instance.form_data as any) || {},
          context_id: instance.context_id || undefined,
        })
        signedPayloadHash = DocumentFingerprintService.computeResolverPayloadHash(resolvedData)
      } catch (hashErr) {
        console.warn('[SignDocumentUseCase] Could not compute signedPayloadHash on sign:', hashErr)
      }

      const updatedSigs = [
        ...existingSigs.filter((s: any) => {
          const sPerm = s.sig_permission || s.role || ''
          const sNorm = sPerm.includes('.')
            ? sPerm.split('.').pop()?.replace(/[-_]/g, '').toLowerCase()
            : sPerm.replace(/[-_]/g, '').toLowerCase()
          return sPerm !== targetPerm && sNorm !== targetRuleNorm
        }),
        {
          role: targetPerm,
          sig_permission: targetPerm,
          signatureText: formattedSignatureText,
          signedAt: signedAtIso,
          userId: user.id,
          userName,
          userDesignation: designation,
          signedPayloadHash,
        },
      ]

      await this.instanceRepository.update(instanceId, {
        signature_data_json: updatedSigs,
        status: 'QUEUED',
      } as any)

      // Advance claim state when Form-II or Form-III is signed
      if (this.claimRepository && instance.application_id) {
        const rawIds = String(instance.application_id)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)

        const isFormII = instance.template_code === 'FORM_II' || instance.template_code === 'CLAIM_FORM_II'
        const isFormIII = instance.template_code === 'FORM_III' || instance.template_code === 'CLAIM_FORM_III'

        if (isFormII) {
          const isFullySigned = sigReq.allRules
            .filter((r) => r.is_required)
            .every((r) =>
              updatedSigs.some(
                (s: any) =>
                  s.sig_permission === r.sig_permission ||
                  s.role === r.sig_permission ||
                  (s.sig_permission && r.sig_permission && s.sig_permission.split('.').pop() === r.sig_permission.split('.').pop())
              )
            )

          if (isFullySigned) {
            for (const id of rawIds) {
              try {
                await this.claimRepository.updateClaimState(id, {
                  state: 'FormIISigned',
                  updt_ts: new Date(),
                  updt_by: user.id ? String(user.id) : 'system',
                })
              } catch (claimErr) {
                console.warn(`[SignDocumentUseCase] Failed to advance claim ${id} to FormIISigned:`, claimErr)
              }
            }
          }
        } else if (isFormIII) {
          const isFullySigned = sigReq.allRules
            .filter((r) => r.is_required)
            .every((r) =>
              updatedSigs.some(
                (s: any) =>
                  s.sig_permission === r.sig_permission ||
                  s.role === r.sig_permission ||
                  (s.sig_permission && r.sig_permission && s.sig_permission.split('.').pop() === r.sig_permission.split('.').pop())
              )
            )

          if (isFullySigned) {
            for (const id of rawIds) {
              try {
                await this.claimRepository.updateClaimState(id, {
                  updt_ts: new Date(),
                  updt_by: user.id ? String(user.id) : 'system',
                })
              } catch (claimErr) {
                console.warn(`[SignDocumentUseCase] Failed to update claim ${id} on Form-III sign:`, claimErr)
              }
            }
          }
        }
      }

      // 5. Dispatch background generation job & complete signature task
      try {
        const activeTenantContext = getTenantTransactionContext()
        const tenantContext: TenantTransactionContext = request.tenantContext || (
          activeTenantContext?.tenant_id
            ? activeTenantContext
            : {
                tenant_id: request.tenantId ?? request.user?.tenant_id ?? (request.user as any)?.scope?.tenant_id ?? 'DEFAULT_TENANT',
                user_id: String(user.id || activeTenantContext?.user_id || 'system'),
                access_mode: 'worker',
              }
        )
        await this.jobDispatcher.dispatchTenant('generateDocument', { instanceId }, {
          ...tenantContext,
          access_mode: 'worker',
        })

        // Note: Signature completion is evaluated dynamically by workflow spine guards (DEC-40)
      } catch (dispatchErr: any) {
        console.error(`[SignDocumentUseCase] Dispatch failed for ${instanceId}:`, dispatchErr)
        await this.instanceRepository.update(instanceId, { status: 'DRAFT' } as any)
        throw dispatchErr
      }

      const updatedInst = await this.instanceRepository.findById(instanceId)
      return Ok({
        success: true,
        status: updatedInst?.status || 'QUEUED',
        signatures: updatedSigs,
        fileId: updatedInst?.generated_docx_path || undefined,
        pdfFileId: (updatedInst as any)?.pdf_file_id || undefined,
      })
    } catch (error: any) {
      console.error('[SignDocumentUseCase] Error executing sign use case:', error)
      return Fail(error.message || 'Failed to apply signature to document')
    }
  }

  private async resolveCurrentWorkflowState(
    moduleCode: string,
    entityType: string,
    applicationId: string
  ): Promise<string> {
    try {
      const status = await workflowTargetResolverRegistry.resolveStatus(
        moduleCode,
        entityType,
        applicationId
      )
      return status?.currentStateCode || 'Drafting'
    } catch {
      return 'Drafting'
    }
  }
}
