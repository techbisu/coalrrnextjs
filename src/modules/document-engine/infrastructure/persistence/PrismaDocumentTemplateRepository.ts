import { db } from '@/lib/db'
import { IDocumentTemplateRepository, DocumentTemplateWithFields } from '../../domain/IDocumentTemplateRepository'
import { document_template } from '@/lib/generated/prisma/client'

export class PrismaDocumentTemplateRepository implements IDocumentTemplateRepository {
  async findByCode(templateCode: string): Promise<DocumentTemplateWithFields | null> {
    const result = await db.document_template.findFirst({
      where: {
        template_code: {
          in: [templateCode, templateCode.toUpperCase(), templateCode.toLowerCase()]
        }
      },
      include: {
        document_template_field: {
          orderBy: { field_key: 'asc' }
        }
      }
    })

    if (!result) return null;

    return {
      ...result,
      fields: result.document_template_field
    } as DocumentTemplateWithFields;
  }

  async findAll(): Promise<document_template[]> {
    return db.document_template.findMany({
      where: { is_active: true },
      orderBy: { template_name: 'asc' }
    })
  }

  async findSignatureRules(templateCode: string): Promise<any[]> {
    return db.document_template_signature.findMany({
      where: {
        template_code: {
          in: [templateCode, templateCode.toUpperCase(), templateCode.toLowerCase()]
        }
      },
      orderBy: { display_order: 'asc' }
    })
  }
}
