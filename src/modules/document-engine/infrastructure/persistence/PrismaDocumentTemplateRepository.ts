import { db } from '@/lib/db'
import { IDocumentTemplateRepository, DocumentTemplateWithFields } from '../../domain/IDocumentTemplateRepository'
import type { document_template } from '@/lib/generated/prisma/client'

const DEFAULT_TEMPLATES: Record<string, { name: string; storagePath: string; description: string }> = {
  FORM_I: {
    name: 'Form-I Application for Claim',
    storagePath: 'Form-I-Template.docx',
    description: 'Statutory Form-I Landowner Claim Application',
  },
  FORM_II: {
    name: 'Form-II Inquiry & Joint Verification Report',
    storagePath: 'Form-II-Template.docx',
    description: 'Statutory Form-II Joint Verification Report',
  },
  FORM_III: {
    name: 'Form-III Employment & Compensation Allotment Register',
    storagePath: 'Form-III-Template.docx',
    description: 'Statutory Form-III Employment Proposal & Board Sanction Register',
  },
  FORM_VII: {
    name: 'Form-VII Schedule of Land to be Acquired',
    storagePath: 'Form-VII-Template.docx',
    description: 'Statutory Form-VII Land Schedule Report',
  },
  FORM_XXII: {
    name: 'Form-XXII Approval of Land Acquisition Scheme',
    storagePath: 'Form-XXII-Template.docx',
    description: 'Statutory Form-XXII Scheme Approval Proposal',
  },
}

export class PrismaDocumentTemplateRepository implements IDocumentTemplateRepository {
  async findByCode(templateCode: string): Promise<DocumentTemplateWithFields | null> {
    let result = await db.document_template.findFirst({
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

    if (!result) {
      const defaultDef = DEFAULT_TEMPLATES[templateCode]
      if (defaultDef) {
        try {
          const created = await db.document_template.upsert({
            where: { template_code: templateCode },
            update: {},
            create: {
              id: `tpl_${templateCode.toLowerCase()}`,
              template_code: templateCode,
              template_name: defaultDef.name,
              description: defaultDef.description,
              storage_path: defaultDef.storagePath,
              is_active: true,
              entry_ts: new Date(),
              updt_ts: new Date(),
            },
            include: {
              document_template_field: {
                orderBy: { field_key: 'asc' }
              }
            }
          })
          result = created
        } catch (createErr: any) {
          console.warn(`Failed to auto-create document_template for ${templateCode}:`, createErr.message)
        }
      }
    }

    if (!result) return null;

    return {
      ...result,
      fields: result.document_template_field || []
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
