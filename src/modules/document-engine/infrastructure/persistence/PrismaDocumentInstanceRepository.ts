import { db } from '@/lib/db'
import { randomUUID } from 'crypto'
import { IDocumentInstanceRepository, DocumentInstanceWithTemplate, DocumentInstanceLight, ReviewEntry, OutboxEventData } from '../../domain/IDocumentInstanceRepository'
import { document_instance, Prisma } from '@/lib/generated/prisma/client'
import { Audit } from '@/core/audit/services/AuditService'

export class PrismaDocumentInstanceRepository implements IDocumentInstanceRepository {
  async findById(id: string): Promise<DocumentInstanceWithTemplate | null> {
    return db.document_instance.findUnique({
      where: { document_instance_id: id },
      include: { document_template: true }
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

  async update(id: string, data: Partial<document_instance>): Promise<document_instance> {
    const updateData = { ...data } as any;
    delete updateData.id;
    return db.document_instance.update({
      where: { document_instance_id: id },
      data: updateData
    })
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
