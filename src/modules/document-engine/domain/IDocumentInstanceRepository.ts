import type { document_instance, document_template } from '@/lib/generated/prisma/client'
import type { GenerationLeaseClaim, GenerationLeaseEvent } from './GenerationLease'

export type DocumentInstanceWithTemplate = document_instance & {
  document_template: document_template
}

/** Lightweight row for snapshot queries — avoids pulling full document_template when only name is needed */
export type DocumentInstanceLight = Pick<document_instance, 'document_instance_id' | 'template_code' | 'signature_data_json' | 'generated_docx_path'> & {
  id?: string
  document_template?: { template_name: string } | null
}

export type DocumentInstanceStatus = Pick<
  document_instance,
  | 'document_instance_id'
  | 'template_code'
  | 'status'
  | 'generated_docx_path'
  | 'pdf_file_id'
  | 'pdf_status'
  | 'signature_data_json'
  | 'form_submitted_at'
>

export interface ReviewEntry {
  decision: string
  comment?: string
  reviewerId: string | number
  reviewerName?: string
  permission?: string
  timestamp: string
}

export interface OutboxEventData {
  event_name: string
  module: string
  payload: any
}

export interface IDocumentInstanceStatusRepository {
  findStatusById(id: string, applicationId: string): Promise<DocumentInstanceStatus | null>
}

export interface IDocumentInstanceGenerationRepository {
  claimQueuedForGeneration(instanceId: string): Promise<boolean>
  claimGenerationLease(instanceId: string, allowRegeneration?: boolean): Promise<GenerationLeaseClaim>
  renewGenerationLease(instanceId: string, token: string): Promise<boolean>
  assertGenerationLease(instanceId: string, token: string): Promise<void>
  completeGenerationLease(instanceId: string, token: string, status: string, events: GenerationLeaseEvent[]): Promise<void>
  failGenerationLease(instanceId: string, token: string): Promise<void>
}

export interface IDocumentInstanceRepository {
  findById(id: string): Promise<DocumentInstanceWithTemplate | null>
  findDraft(templateCode: string, applicationId: string, contextId?: string): Promise<document_instance | null>
  findLatestByTemplateAndApplication(templateCode: string, applicationId: string, contextId?: string): Promise<DocumentInstanceWithTemplate | null>
  /** Find all instances for an application, ordered by updt_ts desc */
  findManyByApplicationId(applicationId: string): Promise<DocumentInstanceLight[]>
  findManyByTemplateCode(templateCode: string): Promise<document_instance[]>
  findByTemplatesAndApplication?(templateCodes: string[], applicationId: string): Promise<document_instance | null>
  findByFileId(fileId: string): Promise<document_instance | null>
  create(data: Partial<document_instance> & { template_code: string; application_id: string }): Promise<document_instance>
  update(id: string, data: Partial<document_instance>, generationLeaseToken?: string): Promise<document_instance>
  assertGenerationLease?(instanceId: string, token: string): Promise<void>
  renewGenerationLease?(instanceId: string, token: string): Promise<boolean>
  addAuditLog(log: any): Promise<any>
  claimForGeneration(instanceId: string): Promise<{ claimed: boolean; currentStatus?: string; notFound?: boolean }>
  rollbackGenerationClaim(instanceId: string): Promise<void>
  claimPdfGeneration(instanceId: string): Promise<{ claimed: boolean }>
  setPdfStatus(instanceId: string, pdfStatus: string): Promise<void>
  recordReview(instanceId: string, reviewEntry: ReviewEntry, outboxEvent?: OutboxEventData): Promise<{ reviews: any[] }>
  voidInstance(instanceId: string, reason: string, actorId: string): Promise<document_instance>
  deleteDraft(instanceId: string, actorId: string): Promise<void>
}
