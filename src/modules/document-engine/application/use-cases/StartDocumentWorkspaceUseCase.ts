import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import { IDocumentTemplateRepository } from '../../domain/IDocumentTemplateRepository'
import { ResolverRegistry } from '../ResolverRegistry'
import { getTenantTransactionContext, runWithRequestContext } from '@/core/context/RequestContext'
import type { TenantTransactionContext } from '@/core/database/ITransactionManager'

export interface StartDocumentWorkspaceDTO {
  templateCode: string
  applicationId: string
  extraData?: Record<string, any>
  userId?: string
  contextId?: string
  tenantId?: string | null
  tenantContext?: TenantTransactionContext
}

export class StartDocumentWorkspaceUseCase implements IUseCase<StartDocumentWorkspaceDTO, any> {
  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly templateRepository: IDocumentTemplateRepository,
    private readonly resolverRegistry: ResolverRegistry
  ) {}

  async execute(request: StartDocumentWorkspaceDTO): Promise<Result<any>> {
    try {
      const { userId = 'system' } = request
      const activeTenantContext = getTenantTransactionContext()
      const tenantContext: TenantTransactionContext = request.tenantContext || (
        activeTenantContext?.tenant_id
          ? activeTenantContext
          : {
              tenant_id: request.tenantId ?? (request as any).tenant_id ?? 'DEFAULT_TENANT',
              user_id: String(userId || activeTenantContext?.user_id || 'system'),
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
          () => this.executeInternal(request, tenantContext)
        )
      }

      return this.executeInternal(request, tenantContext)
    } catch (error: any) {
      return Fail(error.message)
    }
  }

  private async executeInternal(
    request: StartDocumentWorkspaceDTO,
    tenantContext: TenantTransactionContext
  ): Promise<Result<any>> {
    try {
      const { templateCode, applicationId, extraData = {}, userId = 'system', contextId } = request
      
      // 1. Check for existing instance and refresh its resolver fields if draft
      const existingInstance = await this.instanceRepository.findLatestByTemplateAndApplication(templateCode, applicationId, contextId)
      if (existingInstance) {
        const hasActiveLease = Boolean(
          (existingInstance as any).generation_lease_token &&
          (existingInstance as any).generation_lease_expires_at &&
          new Date((existingInstance as any).generation_lease_expires_at).getTime() > Date.now()
        )
        if (hasActiveLease) {
          return Ok(existingInstance)
        }
        if (['DRAFT', 'QUEUED'].includes(existingInstance.status)) {
          const resolver = this.resolverRegistry.getResolver(templateCode)
          const resolvedData = await resolver.resolve(applicationId, { form_data: existingInstance.form_data || extraData })
          
          await this.instanceRepository.update(existingInstance.document_instance_id, {
            resolver_fields_json: resolvedData.fields as any,
            resolver_tables_json: resolvedData.tables as any,
            form_data: { ...(existingInstance.form_data as any), ...extraData }
          })

          // Dispatch background docx generation via JobDispatcherService
          const { jobDispatcher } = await import('@/infrastructure/di/Container')
          await this.instanceRepository.update(existingInstance.document_instance_id, { status: 'QUEUED' })
          await jobDispatcher.dispatchTenant('generateDocument', { instanceId: existingInstance.document_instance_id }, {
            ...tenantContext,
            access_mode: 'worker',
          })
          
          const refreshedDraft = await this.instanceRepository.findById(existingInstance.document_instance_id)
          return Ok(refreshedDraft || existingInstance)
        }
        return Ok(existingInstance)
      }

      // 2. Validate template
      const template = await this.templateRepository.findByCode(templateCode)
      if (!template) {
        return Fail(`Template not found: ${templateCode}`)
      }

      // 3. Fetch resolver and execute
      const resolver = this.resolverRegistry.getResolver(templateCode)
      const resolvedData = await resolver.resolve(applicationId, { form_data: extraData })

      // 4. Fetch Signature Routing Rules via Repository
      const signatureRules = await this.templateRepository.findSignatureRules(templateCode)

      const pendingSignatures = signatureRules.map((rule: any) => ({
        id: rule.id,
        sig_permission: rule.sig_permission || rule.role,
        role: rule.sig_permission || rule.role,
        placeholders: rule.placeholders,
        is_required: rule.is_required,
        display_order: rule.display_order
      }))

      // 5. Read active workflow process to bind state and flow_code (C2)
      let processState: string | null = null
      let processFlowCode: string | null = null
      try {
        const { db } = await import('@/lib/db')
        const proc = await db.process?.findFirst?.({
          where: {
            OR: [
              { entity_id: applicationId },
              ...(contextId ? [{ entity_id: contextId }] : []),
            ],
          },
          select: { state: true, flow_code: true },
        })
        if (proc) {
          processState = proc.state ?? null
          processFlowCode = proc.flow_code ?? null
        }
      } catch {
        // Non-blocking in decoupled test environments
      }

      const generatedByNum = !isNaN(Number(userId)) ? Number(userId) : null

      // Create document instance
      const instance = await this.instanceRepository.create({
        template_code: templateCode,
        application_id: applicationId,
        status: 'DRAFT',
        form_data: extraData,
        resolver_fields_json: resolvedData.fields as any,
        resolver_tables_json: resolvedData.tables as any,
        signature_data_json: [],
        review_data_json: [],
        final_fields_json: {},
        generated_docx_path: null,
        generated_pdf_path: null,
        document_id: null,
        generated_docx_id: null,
        generated_pdf_id: null,
        resolver_signatures_json: pendingSignatures as any,
        resolver_version: null,
        context_id: contextId || null,
        context_type: contextId ? 'proposal' : null,
        state: processState,
        flow_code: processFlowCode,
        generated_by: generatedByNum,
      })

      // 6. Audit Log
      await this.instanceRepository.addAuditLog({
        document_instance_id: instance.document_instance_id,
        action: 'WORKSPACE_CREATED',
        user_id: userId,
        user_name: 'System',
        role: null,
        ip_address: null,
        browser: null
      })

      // Dispatch background docx generation via JobDispatcherService
      const { jobDispatcher } = await import('@/infrastructure/di/Container')
      await this.instanceRepository.update(instance.document_instance_id, { status: 'QUEUED' })
      await jobDispatcher.dispatchTenant(
        'generateDocument',
        { instanceId: instance.document_instance_id },
        {
          ...tenantContext,
          access_mode: 'worker',
        }
      )
      
      const refreshedInstance = await this.instanceRepository.findById(instance.document_instance_id)

      return Ok(refreshedInstance || instance)
    } catch (error: any) {
      return Fail(error.message)
    }
  }
}

