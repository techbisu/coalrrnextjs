import { db } from '@/lib/db'
import { randomUUID } from 'crypto'
import { IDocumentInstanceRepository, IDocumentInstanceStatusRepository, IDocumentInstanceGenerationRepository, DocumentInstanceWithTemplate, DocumentInstanceLight, DocumentInstanceStatus, ReviewEntry, OutboxEventData } from '../../domain/IDocumentInstanceRepository'
import { document_instance, Prisma } from '@/lib/generated/prisma/client'
import { Audit } from '@/core/audit/services/AuditService'
import { EventBus } from '@/core/notifications/EventBus'
import { jobConfig } from '@/core/config/job.config'
import {
  DOCUMENT_INSTANCE_GENERATION_RESTARTABLE_STATUSES,
  DOCUMENT_INSTANCE_GENERATION_STATUS,
} from '@/core/config/document-engine.config'
import { GenerationLeaseLostError } from '../../domain/GenerationLease'
import type { GenerationLeaseClaim, GenerationLeaseEvent } from '../../domain/GenerationLease'

const generationUpdateColumns: Record<string, { column: string; json?: boolean }> = {
  signature_data_json: { column: 'signature_data_json', json: true },
  status: { column: 'status' },
  final_fields_json: { column: 'final_fields_json', json: true },
  resolver_fields_json: { column: 'resolver_fields_json', json: true },
  resolver_tables_json: { column: 'resolver_tables_json', json: true },
  generated_docx_path: { column: 'generated_docx_path' },
  pdf_file_id: { column: 'pdf_file_id' },
  pdf_fingerprint: { column: 'pdf_fingerprint' },
  document_fingerprint: { column: 'document_fingerprint' },
  pdf_status: { column: 'pdf_status' },
  pdf_generated_ts: { column: 'pdf_generated_ts' },
  pdf_error_details: { column: 'pdf_error_details' },
  resolver_version: { column: 'resolver_version' },
}

export class PrismaDocumentInstanceRepository implements
  IDocumentInstanceRepository,
  IDocumentInstanceStatusRepository,
  IDocumentInstanceGenerationRepository
{
  async findById(id: string): Promise<DocumentInstanceWithTemplate | null> {
    return db.document_instance.findUnique({
      where: { document_instance_id: id },
      include: { document_template: true }
    })
  }

  async findStatusById(id: string, applicationId: string): Promise<DocumentInstanceStatus | null> {
    return db.document_instance.findUnique({
      where: {
        document_instance_id: id,
        application_id: applicationId,
      },
      select: {
        document_instance_id: true,
        template_code: true,
        status: true,
        generated_docx_path: true,
        pdf_file_id: true,
        pdf_status: true,
        signature_data_json: true,
        form_submitted_at: true,
      },
    })
  }

  async findDraft(templateCode: string, applicationId: string, contextId?: string): Promise<document_instance | null> {
    const trimmed = contextId?.trim() || null
    return db.document_instance.findFirst({
      where: {
        template_code: templateCode,
        application_id: applicationId,
        status: { in: ['DRAFT', 'QUEUED'] },
        ...(trimmed
          ? { context_id: trimmed }
          : { OR: [{ context_id: null }, { context_id: '' }] })
      },
      orderBy: { updt_ts: 'desc' }
    })
  }

  async findLatestByTemplateAndApplication(templateCode: string, applicationId: string, contextId?: string): Promise<DocumentInstanceWithTemplate | null> {
    const trimmed = contextId?.trim() || null
    return db.document_instance.findFirst({
      where: {
        template_code: templateCode,
        application_id: applicationId,
        ...(trimmed
          ? { context_id: trimmed }
          : { OR: [{ context_id: null }, { context_id: '' }] })
      },
      include: { document_template: true },
      orderBy: { entry_ts: 'desc' }
    })
  }

  async findManyByApplicationId(applicationId: string): Promise<DocumentInstanceLight[]> {
    return db.document_instance.findMany({
      where: { application_id: applicationId },
      select: {
        document_instance_id: true,
        template_code: true,
        signature_data_json: true,
        generated_docx_path: true,
        document_template: {
          select: { template_name: true }
        }
      },
      orderBy: { updt_ts: 'desc' }
    })
  }

  async findManyByTemplateCode(templateCode: string): Promise<document_instance[]> {
    return db.document_instance.findMany({
      where: { template_code: templateCode },
      orderBy: { entry_ts: 'desc' }
    })
  }

  async findByTemplatesAndApplication(templateCodes: string[], applicationId: string): Promise<document_instance | null> {
    return db.document_instance.findFirst({
      where: {
        template_code: { in: templateCodes },
        application_id: applicationId,
      },
    })
  }

  async findByFileId(fileId: string): Promise<document_instance | null> {
    return db.document_instance.findFirst({
      where: {
        OR: [
          { generated_docx_id: fileId },
          { generated_pdf_id: fileId },
          { generated_docx_path: fileId },
          { pdf_file_id: fileId }
        ]
      }
    })
  }

  async create(data: Partial<document_instance> & { template_code: string; application_id: string }): Promise<document_instance> {
    const createData = { ...data } as any;
    if (!createData.document_instance_id) createData.document_instance_id = createData.id || randomUUID();
    delete createData.id;
    try {
      return await db.document_instance.create({
        data: createData
      });
    } catch (err: any) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.findLatestByTemplateAndApplication(
          createData.template_code,
          createData.application_id,
          createData.context_id || undefined
        );
        if (existing) {
          return existing;
        }
      }
      throw err;
    }
  }

  async update(id: string, data: Partial<document_instance>, generationLeaseToken?: string): Promise<document_instance> {
    if (generationLeaseToken) {
      return this.updateUnderGenerationLease(id, generationLeaseToken, data)
    }

    const updateData = { ...data } as any;
    delete updateData.id;
    return db.document_instance.update({
      where: { document_instance_id: id },
      data: updateData
    })
  }

  private async updateUnderGenerationLease(
    id: string,
    token: string,
    data: Partial<document_instance>
  ): Promise<document_instance> {
    const assignments = Object.entries(data)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => {
        const definition = generationUpdateColumns[key]
        if (!definition) {
          throw new Error(`Unsupported generation-lease update field: ${key}`)
        }

        const column = Prisma.raw(`"${definition.column}"`)
        const expression = definition.json
          ? value === null
            ? Prisma.sql`NULL`
            : Prisma.sql`${JSON.stringify(value)}::jsonb`
          : Prisma.sql`${value}`

        return Prisma.sql`${column} = ${expression}`
      })

    if (assignments.length === 0) {
      throw new Error('Generation-lease update requires at least one supported field')
    }

    const updated = await db.$queryRaw<document_instance[]>(Prisma.sql`
      UPDATE public.document_instance
      SET ${Prisma.join(assignments, ', ')},
          updt_ts = clock_timestamp()
      WHERE document_instance_id = ${id}
        AND status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.GENERATING}
        AND generation_lease_token = ${token}::uuid
        AND generation_lease_expires_at > clock_timestamp()
      RETURNING *
    `)

    if (!updated[0]) {
      throw new GenerationLeaseLostError(id)
    }

    return updated[0]
  }

  async addAuditLog(log: any): Promise<any> {
    await Audit.logCustomAction({
      activity: `${log.action} on document ${log.document_instance_id}`,
      userId: log.user_id || 'system',
      ipAddress: log.ip_address || undefined,
      userAgent: log.browser || undefined
    })
    return log
  }

  async claimForGeneration(instanceId: string): Promise<{ claimed: boolean; currentStatus?: string; notFound?: boolean }> {
    const claimResult = await db.document_instance.updateMany({
      where: {
        document_instance_id: instanceId,
        status: { notIn: ['QUEUED', 'GENERATING'] }
      },
      data: { status: 'QUEUED' }
    })

    if (claimResult.count === 0) {
      const existing = await db.document_instance.findUnique({
        where: { document_instance_id: instanceId }
      })
      if (!existing) {
        return { claimed: false, notFound: true }
      }
      return { claimed: false, currentStatus: existing.status }
    }

    return { claimed: true }
  }

  async claimQueuedForGeneration(instanceId: string): Promise<boolean> {
    const claim = await db.document_instance.updateMany({
      where: {
        document_instance_id: instanceId,
        status: 'QUEUED',
      },
      data: { status: 'GENERATING' },
    })
    return claim.count > 0
  }

  async claimGenerationLease(
    instanceId: string,
    allowRegeneration = false
  ): Promise<GenerationLeaseClaim> {
    const token = randomUUID()
    const claimed = await db.$queryRaw<Array<{ generation_lease_token: string }>>(Prisma.sql`
      UPDATE public.document_instance
      SET status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.GENERATING},
          generation_lease_token = ${token}::uuid,
          generation_lease_expires_at =
            clock_timestamp() + (${jobConfig.documentGenerationLeaseDurationMs} * interval '1 millisecond'),
          updt_ts = clock_timestamp()
      WHERE document_instance_id = ${instanceId}
        AND (
          (
            status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.QUEUED}
            AND (
              generation_lease_token IS NULL
              OR generation_lease_expires_at IS NULL
              OR generation_lease_expires_at <= clock_timestamp()
            )
          )
          OR (
            status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.GENERATING}
            AND (
              generation_lease_expires_at IS NULL
              OR generation_lease_expires_at <= clock_timestamp()
            )
          )
          OR (
            ${allowRegeneration}
            AND status IN (${Prisma.join(DOCUMENT_INSTANCE_GENERATION_RESTARTABLE_STATUSES)})
            AND (
              generation_lease_token IS NULL
              OR generation_lease_expires_at IS NULL
              OR generation_lease_expires_at <= clock_timestamp()
            )
          )
        )
      RETURNING generation_lease_token
    `)

    if (claimed[0]) {
      return { status: 'CLAIMED', token: claimed[0].generation_lease_token }
    }

    const current = await db.$queryRaw<Array<{ active: boolean }>>(Prisma.sql`
      SELECT (
        generation_lease_token IS NOT NULL
        AND generation_lease_expires_at > clock_timestamp()
      ) AS active
      FROM public.document_instance
      WHERE document_instance_id = ${instanceId}
    `)

    return current[0]?.active ? { status: 'BUSY' } : { status: 'NOT_CLAIMABLE' }
  }

  async renewGenerationLease(instanceId: string, token: string): Promise<boolean> {
    const renewed = await db.$queryRaw<Array<{ document_instance_id: string }>>(Prisma.sql`
      UPDATE public.document_instance
      SET generation_lease_expires_at =
            clock_timestamp() + (${jobConfig.documentGenerationLeaseDurationMs} * interval '1 millisecond'),
          updt_ts = clock_timestamp()
      WHERE document_instance_id = ${instanceId}
        AND status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.GENERATING}
        AND generation_lease_token = ${token}::uuid
        AND generation_lease_expires_at > clock_timestamp()
      RETURNING document_instance_id
    `)

    return renewed.length > 0
  }

  async assertGenerationLease(instanceId: string, token: string): Promise<void> {
    const owned = await db.$queryRaw<Array<{ document_instance_id: string }>>(Prisma.sql`
      SELECT document_instance_id
      FROM public.document_instance
      WHERE document_instance_id = ${instanceId}
        AND status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.GENERATING}
        AND generation_lease_token = ${token}::uuid
        AND generation_lease_expires_at > clock_timestamp()
    `)

    if (!owned[0]) {
      throw new GenerationLeaseLostError(instanceId)
    }
  }

  async completeGenerationLease(
    instanceId: string,
    token: string,
    status: string,
    events: GenerationLeaseEvent[]
  ): Promise<void> {
    await db.$transaction(async (tx) => {
      const owned = await tx.$queryRaw<Array<{ document_instance_id: string }>>(Prisma.sql`
        SELECT document_instance_id
        FROM public.document_instance
        WHERE document_instance_id = ${instanceId}
          AND status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.GENERATING}
          AND generation_lease_token = ${token}::uuid
          AND generation_lease_expires_at > clock_timestamp()
        FOR UPDATE
      `)

      if (!owned[0]) {
        throw new GenerationLeaseLostError(instanceId)
      }

      for (const event of events) {
        await EventBus.publish(event, tx as Prisma.TransactionClient)
      }

      const completed = await tx.$queryRaw<Array<{ document_instance_id: string }>>(Prisma.sql`
        UPDATE public.document_instance
        SET status = ${status},
            generation_lease_token = NULL,
            generation_lease_expires_at = NULL,
            updt_ts = clock_timestamp()
        WHERE document_instance_id = ${instanceId}
          AND status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.GENERATING}
          AND generation_lease_token = ${token}::uuid
          AND generation_lease_expires_at > clock_timestamp()
        RETURNING document_instance_id
      `)

      if (!completed[0]) {
        throw new GenerationLeaseLostError(instanceId)
      }
    })
  }

  async failGenerationLease(instanceId: string, token: string): Promise<void> {
    const failed = await db.$queryRaw<Array<{ document_instance_id: string }>>(Prisma.sql`
      UPDATE public.document_instance
      SET status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.FAILED},
          generation_lease_token = NULL,
          generation_lease_expires_at = NULL,
          updt_ts = clock_timestamp()
      WHERE document_instance_id = ${instanceId}
        AND status = ${DOCUMENT_INSTANCE_GENERATION_STATUS.GENERATING}
        AND generation_lease_token = ${token}::uuid
        AND generation_lease_expires_at > clock_timestamp()
      RETURNING document_instance_id
    `)

    if (!failed[0]) {
      throw new GenerationLeaseLostError(instanceId)
    }
  }

  async rollbackGenerationClaim(instanceId: string): Promise<void> {
    await db.document_instance.updateMany({
      where: {
        document_instance_id: instanceId,
        status: 'QUEUED',
      },
      data: {
        status: 'DRAFT',
      },
    })
  }

  async claimPdfGeneration(instanceId: string): Promise<{ claimed: boolean }> {
    const claim = await db.document_instance.updateMany({
      where: {
        document_instance_id: instanceId,
        pdf_status: { notIn: ['GENERATING'] },
      },
      data: { pdf_status: 'GENERATING' },
    })
    return { claimed: claim.count > 0 }
  }

  async setPdfStatus(instanceId: string, pdfStatus: string): Promise<void> {
    await db.document_instance.update({
      where: { document_instance_id: instanceId },
      data: { pdf_status: pdfStatus },
    })
  }

  async recordReview(instanceId: string, reviewEntry: ReviewEntry, outboxEvent?: OutboxEventData): Promise<{ reviews: any[] }> {
    return db.$transaction(async (tx) => {
      const existing = await tx.document_instance.findUnique({
        where: { document_instance_id: instanceId },
        select: { review_data_json: true }
      })

      const existingReviews = Array.isArray(existing?.review_data_json)
        ? (existing!.review_data_json as any[])
        : []

      const updatedReviews = [...existingReviews, reviewEntry]

      await tx.document_instance.update({
        where: { document_instance_id: instanceId },
        data: {
          review_data_json: updatedReviews
        }
      })

      if (outboxEvent) {
        await tx.outbox_events.create({
          data: {
            event_name: outboxEvent.event_name,
            module: outboxEvent.module,
            payload: outboxEvent.payload
          }
        })
      }

      return { reviews: updatedReviews }
    })
  }

  async voidInstance(instanceId: string, reason: string, actorId: string): Promise<document_instance> {
    return db.$transaction(async (tx) => {
      const existing = await tx.document_instance.findUnique({
        where: { document_instance_id: instanceId }
      })
      if (!existing) {
        throw new Error(`Document instance ${instanceId} not found`)
      }

      let invalidatedSignatures = existing.signature_data_json
      if (Array.isArray(invalidatedSignatures)) {
        invalidatedSignatures = invalidatedSignatures.map((sig: any) => ({
          ...sig,
          applied: false,
          voided_at: new Date().toISOString(),
          voided_by: actorId,
          void_reason: reason
        }))
      }

      const updated = await tx.document_instance.update({
        where: { document_instance_id: instanceId },
        data: {
          status: 'VOIDED',
          signature_data_json: invalidatedSignatures as any,
          updt_by: actorId,
        }
      })

      await tx.outbox_events.create({
        data: {
          event_name: 'DOCUMENT_VOIDED',
          module: 'DOCUMENT_ENGINE',
          payload: {
            instanceId,
            templateCode: existing.template_code,
            applicationId: existing.application_id,
            action: 'VOIDED',
            reason,
            actorId
          }
        }
      })

      return updated
    })
  }

  async deleteDraft(instanceId: string, actorId: string): Promise<void> {
    return db.$transaction(async (tx) => {
      const existing = await tx.document_instance.findUnique({
        where: { document_instance_id: instanceId }
      })
      if (!existing) {
        return
      }

      const status = existing.status?.toUpperCase()
      if (status !== 'DRAFT' && status !== 'PENDING' && status !== 'QUEUED') {
        throw new Error(`Cannot delete document instance in status ${existing.status}; only DRAFT/PENDING can be deleted`)
      }

      await tx.document_instance.delete({
        where: { document_instance_id: instanceId }
      })

      await tx.outbox_events.create({
        data: {
          event_name: 'DOCUMENT_DELETED',
          module: 'DOCUMENT_ENGINE',
          payload: {
            instanceId,
            templateCode: existing.template_code,
            applicationId: existing.application_id,
            action: 'DELETED',
            actorId
          }
        }
      })
    })
  }
}
