import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import PizZip from 'pizzip'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'
import { FormAResolver } from '@/modules/document-engine/application/resolvers/FormAResolver'
import type {
  FormABatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import type { StorageProvider } from '@/modules/file-management/storage/StorageProvider'
import { buildDynamicFormSchema, type DynamicFormFieldDefinition } from '@/shared/schemas/dynamic-form.schema'
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { DOCUMENT_TEMPLATE_SIGNATURES } from '../../../prisma/seed/document_template_signature.seed'
import { seedDocumentTemplate } from '../../../prisma/seed/document_template.seed'
import { bengaliTranslations } from '../../../prisma/seed/translations.bn'

const FORM_A_TEMPLATE_PATH = path.join(
  process.cwd(),
  'src',
  'lib',
  'engines',
  'docx',
  'templates',
  'Form-A-Template.docx'
)

const FORM_A_FIELD_DEFINITIONS: DynamicFormFieldDefinition[] = [
  {
    field_key: 'FatherName',
    label: 'form_a.field.father_name',
    field_type: 'text',
    is_required: true,
  },
  {
    field_key: 'NomineeFatherName',
    label: 'form_a.field.nominee_father_name',
    field_type: 'text',
    is_required: true,
  },
  {
    field_key: 'NominationReason',
    label: 'form_a.field.nomination_reason',
    field_type: 'textarea',
    is_required: true,
  },
  {
    field_key: 'NomineePanNo',
    label: 'form_a.field.nominee_pan_no',
    field_type: 'text',
    is_required: false,
  },
]

function createSampleFormABatchContext(): FormABatchContext {
  const encryptedEpic = IdentityCryptoService.encrypt('WB/04/012/384910')

  return {
    pool: {
      pool_id: '11111111-1111-4111-8111-111111111111',
      proj_cd: 'PROJ_ECL_01',
      nominee_name: 'Amit Sharma',
      nominee_pan_hash: 'pan-hash-amit',
      nominee_pan_last4: '1234',
      pooled_acreage: 2.5,
      apply_button_unlocked: true,
      relationship_with_landloser: 'Son',
      owner_id: 'owner-uuid-1',
      application: {
        application_id: 'app-uuid-1',
        application_code: 'EMP-APP-2026-001',
        nominee_name: 'Amit Sharma',
        nominee_gender: 'M',
        nominee_category: 'OBC',
        nominee_dob: new Date('1998-05-15T00:00:00.000Z'),
        nominee_education: 'Graduate',
        nominee_address: 'Quarter 12, Jhanjra Colony',
        nominee_phone: '9876543210',
        form_v_data: {
          father_husband_name: 'Rajesh Sharma',
          reason_for_nomination: 'Primary Dependent Son',
        },
      },
      land_owner: {
        owner_id: 'owner-uuid-1',
        pan_hash: 'owner-pan-hash-1',
        pan_last4: '9012',
        full_name: 'Rajesh Sharma',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        occupation: 'Farmer',
        present_address: 'Village Madhaipur',
        permanent_address: 'Village Madhaipur, Paschim Bardhaman',
      },
      contributions: [
        {
          id: 'contrib-1',
          pool_id: '11111111-1111-4111-8111-111111111111',
          share_acres: 1.5,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-1',
          owner_id: 'owner-uuid-1',
          plot_id: '101',
          form_i_claim_id: 'claim-1',
          form_i_claim_plot_id: 'cplot-1',
          share_register: {
            share_reg_id: 'sr-1',
            proposal_id: 'prop-1',
            schedule_id: '501',
            acq_mode_id: ACQ_MODE_ID.CBA,
            plot_id: '101',
            khatian_id: 'kh-1',
            owner_id: 'owner-uuid-1',
            claim_id: 'claim-1',
          },
        },
        {
          id: 'contrib-2',
          pool_id: '11111111-1111-4111-8111-111111111111',
          share_acres: 1.0,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-2',
          owner_id: 'owner-uuid-2',
          plot_id: '102',
          form_i_claim_id: 'claim-2',
          form_i_claim_plot_id: 'cplot-2',
          share_register: {
            share_reg_id: 'sr-2',
            proposal_id: 'prop-2',
            schedule_id: '502',
            acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
            plot_id: '102',
            khatian_id: 'kh-2',
            owner_id: 'owner-uuid-2',
            claim_id: 'claim-2',
          },
        },
      ],
    },
    claimsById: {
      'claim-1': {
        id: 'claim-1',
        claim_code: 'CLM-2026-001',
        owner_id: 'owner-uuid-1',
        claimant_name: 'Rajesh Sharma',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
        photo_doc_id: null,
        caste_category: 'OBC',
        occupation: 'Cultivator',
        epic_no_enc: encryptedEpic,
        present_address: 'Village Madhaipur',
        permanent_address: 'Village Madhaipur, Paschim Bardhaman',
        own_share_acres: 1.5,
        form_i_claim_plot: [
          {
            id: 'cplot-1',
            form_i_claim_id: 'claim-1',
            share_reg_id: 'sr-1',
            khatian_id: 'kh-1',
            plot_id: '101',
            plot_schedule_id: '501',
            plot_no: '1928190521101',
            khatian_no: 'KH-101',
            khatian_type: '1',
            own_share_acres: 1.5,
            total_ror_area: 3.0,
            link_deed_no: 'DEED/2024/501',
            ownership_date: null,
            transferor_name: null,
          },
        ],
      },
      'claim-2': {
        id: 'claim-2',
        claim_code: 'CLM-2026-002',
        owner_id: 'owner-uuid-2',
        claimant_name: 'Suresh Sharma',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.INHERITED,
        photo_doc_id: null,
        caste_category: 'OBC',
        occupation: 'Trader',
        epic_no_enc: null,
        present_address: 'Village Kajora',
        permanent_address: 'Village Kajora',
        own_share_acres: 1.0,
        form_i_claim_plot: [
          {
            id: 'cplot-2',
            form_i_claim_id: 'claim-2',
            share_reg_id: 'sr-2',
            khatian_id: 'kh-2',
            plot_id: '102',
            plot_schedule_id: '502',
            plot_no: '1928190521102',
            khatian_no: 'KH-202',
            khatian_type: '1',
            own_share_acres: 1.0,
            total_ror_area: 2.0,
            link_deed_no: null,
            ownership_date: null,
            transferor_name: null,
          },
        ],
      },
    },
    ownersById: {
      'owner-uuid-1': {
        owner_id: 'owner-uuid-1',
        pan_hash: 'owner-pan-hash-1',
        pan_last4: '9012',
        full_name: 'Rajesh Sharma',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        occupation: 'Farmer',
        present_address: 'Village Madhaipur',
        permanent_address: 'Village Madhaipur, Paschim Bardhaman',
      },
      'owner-uuid-2': {
        owner_id: 'owner-uuid-2',
        pan_hash: 'owner-pan-hash-2',
        pan_last4: '3456',
        full_name: 'Suresh Sharma',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        occupation: 'Trader',
        present_address: 'Village Kajora',
        permanent_address: 'Village Kajora',
      },
    },
    plotSchedulesByKey: {
      'schedule:501': {
        schedule_id: '501',
        proposal_id: 'prop-1',
        plot_no: '1928190521101',
        plot_number: 'LR 101',
        plot_ty: '1',
        bata_no: null,
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '42',
        plot_id: '101',
        total_ror_area: 3.0,
        to_be_acquired_area: 1.5,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Madhaipur',
          mouza_loc_vern: null,
          jl_no: '42',
        },
        acq_proposal: {
          proposal_id: 'prop-1',
          proposal_no: 'PROP/CBA/2026/01',
          acq_mode_id: ACQ_MODE_ID.CBA,
          acqu_mode: {
            acq_mode_id: ACQ_MODE_ID.CBA,
            aquisition_method: 'CBA (A&D) Act 1957',
          },
        },
      },
      'schedule:502': {
        schedule_id: '502',
        proposal_id: 'prop-2',
        plot_no: '1928190521102',
        plot_number: 'LR 102',
        plot_ty: '1',
        bata_no: null,
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '43',
        plot_id: '102',
        total_ror_area: 2.0,
        to_be_acquired_area: 1.0,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Kajora',
          mouza_loc_vern: null,
          jl_no: '43',
        },
        acq_proposal: {
          proposal_id: 'prop-2',
          proposal_no: 'PROP/DP/2026/02',
          acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
          acqu_mode: null,
        },
      },
    },
  }
}

describe('FORM_A Template, Signature Alignment, Dynamic Fields & Rendering', () => {
  describe('1. Form-A-Template.docx XML Tag Integrity & Signature Alignment', () => {
    it('parses cleanly, balances {#Plots}...{/Plots}, removes stray /{OwnershipReference}, and contains all 3 signature tags', () => {
      const zip = new PizZip(fs.readFileSync(FORM_A_TEMPLATE_PATH))
      const xml = zip.file('word/document.xml')?.asText() ?? ''

      expect(xml.length).toBeGreaterThan(1000)
      const parser = new DOMParser()
      const parsed = parser.parseFromString(xml, 'application/xml')
      expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)

      const plainText = xml.replace(/<[^>]+>/g, '')
      const tags = plainText.match(/\{[^}]+\}/g) ?? []

      expect(tags).toContain('{#Plots}')
      expect(tags).toContain('{/Plots}')
      expect(tags.filter((t) => t === '{#Plots}').length).toBe(
        tags.filter((t) => t === '{/Plots}').length
      )

      expect(tags).toContain('{OwnershipReference}')
      expect(plainText).not.toContain('/{OwnershipReference}')

      const formASigs = DOCUMENT_TEMPLATE_SIGNATURES.filter((s) => s.template_code === 'FORM_A')
      expect(formASigs).toHaveLength(3)
      for (const sig of formASigs) {
        expect([WORKFLOW_STAGE.DRAFTING, WORKFLOW_STAGE.UNIT_SUBMITTED]).toContain(
          sig.workflow_state
        )
        expect(tags).toContain(`{${sig.placeholders.placeholder_key}}`)
      }
      expect(tags).toContain('{LandClerkSignature}')
      expect(tags).toContain('{SurveyorSignature}')
      expect(tags).toContain('{ManagerSignature}')
    })
  })

  describe('2. Seed Configuration, i18n Keys & Bengali Purity', () => {
    it('registers FORM_A under MODULE_CODES.EMPLOYMENT_APP with 4 i18n-keyed fields and clean Bengali translations', async () => {
      const createdTemplates: any[] = []
      const createdFields: any[] = []

      const mockDb = {
        document_template: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn(async ({ data }: any) => {
            createdTemplates.push(data)
            return data
          }),
          update: vi.fn(),
        },
        document_template_field: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn(async ({ data }: any) => {
            createdFields.push(data)
            return data
          }),
          update: vi.fn(),
        },
      } as any

      await seedDocumentTemplate(mockDb)

      const formATemplate = createdTemplates.find((t) => t.template_code === 'FORM_A')
      expect(formATemplate).toBeDefined()
      expect(formATemplate.template_name).toBe('Form-A: Landowner Employment Nomination Deed')
      expect(formATemplate.config).toEqual({
        category: 'EMPLOYMENT',
        module_code: MODULE_CODES.EMPLOYMENT_APP,
      })

      const formAFields = createdFields.filter((f) => f.template_code === 'FORM_A')
      expect(formAFields).toHaveLength(4)
      expect(formAFields.map((f) => f.field_key)).toEqual([
        'FatherName',
        'NomineeFatherName',
        'NominationReason',
        'NomineePanNo',
      ])
      expect(formAFields.map((f) => f.label)).toEqual([
        'form_a.field.father_name',
        'form_a.field.nominee_father_name',
        'form_a.field.nomination_reason',
        'form_a.field.nominee_pan_no',
      ])
      expect(formAFields.find((f) => f.field_key === 'NomineePanNo')?.is_required).toBe(false)

      const DEVANAGARI_RANGE = /[\u0900-\u0963\u0966-\u097F]/
      for (const [mod, entries] of Object.entries(bengaliTranslations)) {
        for (const [k, val] of Object.entries(entries)) {
          expect(
            DEVANAGARI_RANGE.test(val),
            `Bengali translation ${mod}.${k} contains Devanagari`
          ).toBe(false)
        }
      }

      for (const field of formAFields) {
        expect(bengaliTranslations.employment[field.label]).toBeTruthy()
        const subKey = field.label.replace(/^form_a\./, '')
        expect(bengaliTranslations.form_a[subKey]).toBeTruthy()
      }
    })
  })

  describe('3. buildDynamicFormSchema Validation for FORM_A Fields', () => {
    it('rejects missing or whitespace-only required fields with validation.required and accepts optional NomineePanNo', () => {
      const schema = buildDynamicFormSchema(FORM_A_FIELD_DEFINITIONS)

      const emptyRes = schema.safeParse({})
      expect(emptyRes.success).toBe(false)
      if (!emptyRes.success) {
        expect(emptyRes.error.issues.map((i) => i.path.join('.'))).toEqual([
          'FatherName',
          'NomineeFatherName',
          'NominationReason',
        ])
        for (const issue of emptyRes.error.issues) {
          expect(issue.message).toBe('validation.required')
        }
      }

      const whitespaceRes = schema.safeParse({
        FatherName: '   ',
        NomineeFatherName: '\t',
        NominationReason: ' \n ',
      })
      expect(whitespaceRes.success).toBe(false)
      if (!whitespaceRes.success) {
        expect(whitespaceRes.error.issues).toHaveLength(3)
        for (const issue of whitespaceRes.error.issues) {
          expect(issue.message).toBe('validation.required')
        }
      }

      const validWithoutPan = schema.safeParse({
        FatherName: 'Late Mohan Sharma',
        NomineeFatherName: 'Rajesh Sharma',
        NominationReason: 'Primary dependent son nominated against acquired holding.',
      })
      expect(validWithoutPan.success).toBe(true)

      const validWithEmptyPan = schema.safeParse({
        FatherName: 'Late Mohan Sharma',
        NomineeFatherName: 'Rajesh Sharma',
        NominationReason: 'Primary dependent son nominated against acquired holding.',
        NomineePanNo: '',
      })
      expect(validWithEmptyPan.success).toBe(true)

      const validWithPan = schema.safeParse({
        FatherName: 'Late Mohan Sharma',
        NomineeFatherName: 'Rajesh Sharma',
        NominationReason: 'Primary dependent son nominated against acquired holding.',
        NomineePanNo: 'ABCDE1234F',
      })
      expect(validWithPan.success).toBe(true)
    })
  })

  describe('4. DocxGeneratorEngine End-to-End Rendering with FormAResolver Output', () => {
    it('renders Form-A-Template.docx cleanly from FormAResolver output without template errors or leftover tags', async () => {
      const queryService: IDocumentQueryService = {
        getProposal: vi.fn(),
        getProposalByProjectOrNumber: vi.fn(),
        getProject: vi.fn(),
        getMineMaster: vi.fn(),
        getAreaMaster: vi.fn(),
        getPlots: vi.fn(),
        getAllMines: vi.fn(),
        getAllAreas: vi.fn(),
        getFormAContext: vi.fn().mockResolvedValue(createSampleFormABatchContext()),
        getFormBContext: vi.fn(),
        getFormCContext: vi.fn(),
        getFormDContext: vi.fn(),
        getFormXContext: vi.fn(),
        getFileStoragePath: vi.fn(),
      }
      const storageProvider: StorageProvider = {
        name: 'LOCAL',
        upload: vi.fn(),
        download: vi.fn(),
        delete: vi.fn(),
        getSignedUrl: vi.fn(),
      }

      const resolver = new FormAResolver(queryService, storageProvider)
      const resolved = await resolver.resolve('11111111-1111-4111-8111-111111111111', {
        form_data: {
          FatherName: 'Late Mohan Sharma',
          NomineeFatherName: 'Rajesh Sharma',
          NominationReason: 'Eligible dependent son nominated under CIL R&R policy.',
          NomineePanNo: 'ABCDE1234F',
        },
      })

      const payload = {
        ...(resolved.fields as Record<string, any>),
        ...(resolved.tables as Record<string, any>),
        LandClerkSignature: '[DIGITALLY SIGNED: Land Clerk]',
        SurveyorSignature: '[DIGITALLY SIGNED: Unit Surveyor]',
        ManagerSignature: '[DIGITALLY SIGNED: Colliery Manager]',
      }

      const buf = DocxGeneratorEngine.generate('Form-A-Template.docx', payload)
      expect(Buffer.isBuffer(buf)).toBe(true)
      expect(buf.length).toBeGreaterThan(5000)
      expect(buf.subarray(0, 2).toString('ascii')).toBe('PK')

      const renderedZip = new PizZip(buf)
      const renderedXml = renderedZip.file('word/document.xml')?.asText() ?? ''
      const renderedText = renderedXml
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")

      expect(renderedText).toContain('Late Mohan Sharma')
      expect(renderedText).toContain('Eligible dependent son nominated under CIL R&R policy.')
      expect(renderedText).toContain('ABCDE1234F')
      expect(renderedText).toContain('LR 101')
      expect(renderedText).toContain('DEED/2024/501')
      expect(renderedText).toContain('LR 102')
      expect(renderedText).toContain('KH-202')
      expect(renderedText).toContain('[DIGITALLY SIGNED: Land Clerk]')
      expect(renderedText).toContain('[DIGITALLY SIGNED: Unit Surveyor]')
      expect(renderedText).toContain('[DIGITALLY SIGNED: Colliery Manager]')

      // Ensure zero unmerged template tags remain anywhere in the generated document
      const unmergedTags = renderedText.match(/\{[^}]+\}/g) ?? []
      expect(unmergedTags).toEqual([])

      // Also verify pre-signature generation (no signature stamps yet) leaves clean blank slots with zero unmerged tags
      const unsignedBuf = DocxGeneratorEngine.generate('Form-A-Template.docx', {
        ...(resolved.fields as Record<string, any>),
        ...(resolved.tables as Record<string, any>),
      })
      expect(unsignedBuf.subarray(0, 2).toString('ascii')).toBe('PK')
      const unsignedText = (new PizZip(unsignedBuf).file('word/document.xml')?.asText() ?? '').replace(
        /<[^>]+>/g,
        ''
      )
      expect(unsignedText.match(/\{[^}]+\}/g) ?? []).toEqual([])
    })
  })
})
