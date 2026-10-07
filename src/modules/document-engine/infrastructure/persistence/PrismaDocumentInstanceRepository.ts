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
    const whereClause: any = {
      template_code: templateCode,
      application_id: applicationId,
      status: { in: ['DRAFT', 'QUEUED'] },
    }
    return (db as any).document_instance.findFirst({
      where: whereClause,
      orderBy: { updt_ts: 'desc' }
    })
  }

  async findLatestByTemplateAndApplication(templateCode: string, applicationId: string, contextId?: string): Promise<DocumentInstanceWithTemplate | null> {
    const whereClause: any = {
      template_code: templateCode,
      application_id: applicationId,
    }
    return (db as any).document_instance.findFirst({
      where: whereClause,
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

  async findByFileId(fileId: string): Promise<document_instance | null> {
    return db.document_instance.findFirst({
      where: {
        OR: [
          { generated_docx_path: fileId },
          { generated_pdf_path: fileId },
          { generated_docx_id: fileId },
          { generated_pdf_id: fileId }
        ]
      }
    })
  }

  async create(data: Partial<document_instance> & { template_code: string; application_id: string }): Promise<document_instance> {
    const createData = { ...data } as any;
    if (!createData.document_instance_id) createData.document_instance_id = createData.id || randomUUID();
    delete createData.id;

    const reviewData = createData.review_data_json;
    const contextId = createData.context_id;
    const contextType = createData.context_type;

    let created: document_instance;
    let retries = 10;
    const payload = { ...createData };

    while (true) {
      try {
        created = await db.document_instance.create({ data: payload });
        break;
      } catch (err: any) {
        if (retries > 0 && err.message?.includes('Unknown argument')) {
          const match = err.message.match(/Unknown argument [`']?([a-zA-Z0-9_]+)[`']?/);
          if (match && match[1] && match[1] in payload) {
            delete payload[match[1]];
            retries--;
            continue;
          }
        }
        throw err;
      }
    }

    try {
      if (reviewData !== undefined) {
        await db.$executeRawUnsafe(
          `UPDATE public.document_instance SET review_data_json = $1::jsonb WHERE document_instance_id = $2`,
          JSON.stringify(reviewData),
          created.document_instance_id
        );
      }
      if (contextId !== undefined || contextType !== undefined) {
        await db.$executeRawUnsafe(
          `UPDATE public.document_instance SET context_id = $1, context_type = $2 WHERE document_instance_id = $3`,
          contextId ?? null,
          contextType ?? null,
          created.document_instance_id
        );
      }
    } catch {
      // Ignored if column doesn't exist in DB
    }

    return created;
  }

  async update(id: string, data: Partial<document_instance>): Promise<document_instance> {
    const updateData = { ...data } as any;

    const reviewData = updateData.review_data_json;
    const contextId = updateData.context_id;
    const contextType = updateData.context_type;

    let updated: document_instance;
    let retries = 10;
    const payload = { ...updateData };

    while (true) {
      try {
        updated = await db.document_instance.update({
          where: { document_instance_id: id },
          data: payload
        });
        break;
      } catch (err: any) {
        if (retries > 0 && err.message?.includes('Unknown argument')) {
          const match = err.message.match(/Unknown argument [`']?([a-zA-Z0-9_]+)[`']?/);
          if (match && match[1] && match[1] in payload) {
            delete payload[match[1]];
            retries--;
            continue;
          }
        }
        throw err;
      }
    }

    try {
      if (reviewData !== undefined) {
        await db.$executeRawUnsafe(
          `UPDATE public.document_instance SET review_data_json = $1::jsonb WHERE document_instance_id = $2`,
          JSON.stringify(reviewData),
          id
        );
      }
      if (contextId !== undefined || contextType !== undefined) {
        await db.$executeRawUnsafe(
          `UPDATE public.document_instance SET context_id = $1, context_type = $2 WHERE document_instance_id = $3`,
          contextId ?? null,
          contextType ?? null,
          id
        );
      }
    } catch {
      // Ignored if column doesn't exist in DB
    }

    return updated;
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
        status: { notIn: ['GENERATING'] },
      },
      data: { status: 'GENERATING' },
    })
    return { claimed: claim.count > 0 }
  }

  async setPdfStatus(instanceId: string, pdfStatus: string): Promise<void> {
    await db.document_instance.update({
      where: { document_instance_id: instanceId },
      data: { status: pdfStatus },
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
}
