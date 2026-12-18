import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import PizZip from 'pizzip'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'
import { FormXResolver } from '@/modules/document-engine/application/resolvers/FormXResolver'
import type {
  FormXBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import {
  buildDynamicFormSchema,
  type DynamicFormFieldDefinition,
} from '@/shared/schemas/dynamic-form.schema'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { FORM_X_CONFIG } from '@/core/config/document-engine.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { DOCUMENT_TEMPLATE_SIGNATURES } from '../../../prisma/seed/document_template_signature.seed'
import { seedDocumentTemplate } from '../../../prisma/seed/document_template.seed'
import { CANONICAL_PERMS, roleDefinitions } from '../../../prisma/seed/role.seed'
import { bengaliTranslations } from '../../../prisma/seed/translations.bn'

const FORM_X_TEMPLATE_PATH = path.join(
  process.cwd(),
  'src',
  'lib',
  'engines',
  'docx',
  'templates',
  'Form-X-Template.docx'
)

const M124_SQL_PATH = path.join(
  process.cwd(),
  'db',
  'migrations',
  'M124_rectify_form_x_template_and_fields.sql'
)

const TRANSLATIONS_SEED_PATH = path.join(
  process.cwd(),
  'prisma',
  'seed',
  'translations.seed.ts'
)

const EXPECTED_13_DATA_TAGS = [
  'AreaName',
  'ProjectName',
  'EmploymentProposalRefNo',
  'EmploymentProposalDate',
  'NomineeName',
  'ApprovedLandArea',
  'ApprovedEmploymentCount',
  'ApprovalReference',
  'ApprovalDate',
  'EmploymentsAlreadyOffered',
  'CurrentEmploymentSerialNo',
  'RemainingEmploymentCount',
  'Remarks',
] as const

const EXPECTED_7_SIGNATURE_TAGS = [
  {
    key: 'LandClerkSignature',
    permission: 'form_x.sign.land_clerk',
    stage: WORKFLOW_STAGE.DRAFTING,
    label: 'Land Clerk/Amin/Rev.Inspector',
    role: ROLE_NAMES.LAND_CLERK,
  },
  {
    key: 'SurveyorSignature',
    permission: 'form_x.sign.surveyor',
    stage: WORKFLOW_STAGE.DRAFTING,
    label: 'Surveyor/Survey Officer',
    role: ROLE_NAMES.UNIT_SURVEYOR,
  },
  {
    key: 'ManagerSignature',
    permission: 'form_x.sign.colliery_manager',
    stage: WORKFLOW_STAGE.UNIT_SUBMITTED,
    label: 'Manager',
    role: ROLE_NAMES.COLLIERY_MANAGER,
  },
  {
    key: 'AgentSignature',
    permission: 'form_x.sign.project_agent',
    stage: WORKFLOW_STAGE.UNIT_SUBMITTED,
    label: 'Agent',
    role: ROLE_NAMES.PROJECT_AGENT,
  },
  {
    key: 'AreaLandOfficerSignature',
    permission: 'form_x.sign.area_land_officer',
    stage: WORKFLOW_STAGE.AREA_VETTING,
    label: 'Area Land Dealing Officer',
    role: ROLE_NAMES.AREA_LAND_OFFICER,
  },
  {
    key: 'AreaPersonnelManagerSignature',
    permission: 'form_x.sign.area_personnel_manager',
    stage: WORKFLOW_STAGE.AREA_VETTING,
    label: 'Area P.M',
    role: ROLE_NAMES.AREA_LAND_OFFICER,
  },
  {
    key: 'AMPCDESignature',
    permission: 'form_x.sign.am_pcde',
    stage: WORKFLOW_STAGE.AREA_VETTING,
    label: 'A.M. (PCD&E)',
    role: ROLE_NAMES.AREA_LAND_OFFICER,
  },
] as const

const EXPECTED_FORM_X_FIELDS = [
  {
    key: 'ApprovalReference',
    type: 'text',
    required: false,
    label: 'form_x.field.approval_reference',
  },
  {
    key: 'ApprovalDate',
    type: 'date',
    required: false,
    label: 'form_x.field.approval_date',
  },
  {
    key: 'EmploymentsAlreadyOffered',
    type: 'number',
    required: false,
    label: 'form_x.field.employments_already_offered',
  },
  {
    key: 'CurrentEmploymentSerialNo',
    type: 'number',
    required: false,
    label: 'form_x.field.current_employment_serial_no',
  },
  {
    key: 'Remarks',
    type: 'textarea',
    required: false,
    label: 'form_x.field.remarks',
  },
] as const

async function collectSeededFormXData() {
  const createdTemplates: Array<Record<string, unknown>> = []
  const createdFields: Array<Record<string, unknown>> = []

  const mockDb = {
    document_template: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        createdTemplates.push(data)
        return data
      }),
      update: vi.fn(),
    },
    document_template_field: {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        createdFields.push(data)
        return data
      }),
      update: vi.fn(),
    },
  } as unknown as Parameters<typeof seedDocumentTemplate>[0]

  await seedDocumentTemplate(mockDb)

  const formXTemplate = createdTemplates.find((t) => t.template_code === 'FORM_X')
  const formXFields = createdFields.filter((f) => f.template_code === 'FORM_X')
  return { formXTemplate, formXFields }
}

function buildSampleFormXBatchContext(): FormXBatchContext {
  return {
    application: {
      application_id: '11111111-1111-4111-8111-111111111111',
      application_code: 'EMP/KOCP/2026/001',
      proj_cd: 'KOCP',
      pool_id: '22222222-2222-4222-8222-222222222222',
      nominee_name: 'Subir Kumar Das',
      job_serial_no: 4,
      job_serial_code: 'JOB/KOCP/004',
      quota_total_at_appointment: 12,
      // 2025-11-06T08:00:00Z in Unix seconds -> 06/11/2025
      entry_ts: 1762416000,
      proposal_details: {
        proposal_id: '33333333-3333-4333-8333-333333333333',
      },
      form_v_data: {
        NomineeName: 'Subir Kumar Das',
      },
    },
    nomineePool: {
      pool_id: '22222222-2222-4222-8222-222222222222',
      proj_cd: 'KOCP',
      pooled_acreage: 2.5,
      status: 'APPLICATION_SUBMITTED',
    },
    project: {
      proj_cd: 'KOCP',
      proj_nm: 'Kunustoria OCP',
      total_approved_area: 20.0,
      total_emp_sanctioned: 10,
      total_emp_completed: 2,
      project_mines: [
        {
          proj_cd: 'KOCP',
          mine_cd: 'KOCP-MINE',
          is_primary: true,
          mine: {
            mine_cd: 'KOCP-MINE',
            mine_en: 'Kunustoria Colliery',
            area: {
              area_cd: 'KUNUSTORIA',
              area_en: 'Kunustoria Area',
            },
          },
        },
      ],
    },
    projectApproval: {
      aprv_cd: '9001',
      proj_cd: 'KOCP',
      aprv_area: 24.5,
      emp_sanc: 12,
      aprv_ref_no: 'CIL/BRD/2025/412',
      aprv_dt: new Date('2025-03-15'),
    },
    proposal: {
      proposal_id: '33333333-3333-4333-8333-333333333333',
      proposal_no: 'PROP/KOCP/2026/01',
      proj_cd: 'KOCP',
      tot_aprv_area: 18.0,
      tot_acq_area: 12.0,
      proposal_dt: new Date('2026-01-10'),
      cmd_admin_approval_ref: 'CMD/APPR/2026/09',
      pr_scheme_ref_no: 'PR/KOCP/2025/02',
      area: {
        area_cd: 'KUNUSTORIA',
        area_en: 'Kunustoria Area',
      },
      mine: {
        mine_cd: 'KOCP-MINE',
        mine_en: 'Kunustoria Colliery',
        area: {
          area_cd: 'KUNUSTORIA',
          area_en: 'Kunustoria Area',
        },
      },
    },
    jobConsumedCount: 3,
  }
}

describe('FORM_X Template, Signature Alignment, Dynamic Fields & Rendering', () => {
  describe('1. Form-X-Template.docx XML Integrity & 1:1 Signature Alignment', () => {
    it('contains all 20 clean single-run placeholders (13 data + 7 signatures) and aligns 1:1 with document_template_signature & role.seed.ts', () => {
      const zip = new PizZip(fs.readFileSync(FORM_X_TEMPLATE_PATH))
      const xml = zip.file('word/document.xml')?.asText() ?? ''

      expect(xml.length).toBeGreaterThan(1000)
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)

      const plainText = xml.replace(/<[^>]+>/g, '')
      const tags = plainText.match(/\{[^}]+\}/g) ?? []
      const expectedAll20 = [
        ...EXPECTED_13_DATA_TAGS,
        ...EXPECTED_7_SIGNATURE_TAGS.map((s) => s.key),
      ]

      expect(tags).toHaveLength(20)
      expect(tags.map((t) => t.slice(1, -1))).toEqual(expectedAll20)

      // Every tag must be an unbroken single-run <w:t>{TagName}</w:t> element
      const exactWtTags = xml.match(/<w:t>\{[A-Za-z0-9_]+\}<\/w:t>/g) ?? []
      expect(exactWtTags).toHaveLength(20)
      for (const key of expectedAll20) {
        expect(xml).toContain(`<w:t>{${key}}</w:t>`)
      }

      // Legacy mismatched signature tags must be absent
      expect(plainText).not.toContain('{SurveyOfficerSignature}')
      expect(plainText).not.toContain('{AreaPMSignature}')

      // Signatory block retains all 7 statutory role labels (decode XML entities via parsed DOM textContent)
      const decodedPlainText = parsed.documentElement?.textContent ?? ''
      for (const sigMeta of EXPECTED_7_SIGNATURE_TAGS) {
        expect(decodedPlainText).toContain(sigMeta.label)
      }

      // 1:1 alignment with document_template_signature.seed.ts & role.seed.ts
      const formXSigs = DOCUMENT_TEMPLATE_SIGNATURES.filter((s) => s.template_code === 'FORM_X')
      expect(formXSigs).toHaveLength(7)
      expect(formXSigs.map((s) => s.sig_permission)).toEqual(
        EXPECTED_7_SIGNATURE_TAGS.map((s) => s.permission)
      )
      expect(formXSigs.map((s) => s.workflow_state)).toEqual(
        EXPECTED_7_SIGNATURE_TAGS.map((s) => s.stage)
      )
      expect(formXSigs.map((s) => s.placeholders.placeholder_key)).toEqual(
        EXPECTED_7_SIGNATURE_TAGS.map((s) => s.key)
      )

      for (const sig of formXSigs) {
        expect(sig.workflow_state).not.toBeNull()
        expect(sig.workflow_state).toMatch(/^[A-Z0-9_]+$/)
        expect(tags).toContain(`{${sig.placeholders.placeholder_key}}`)
        expect(CANONICAL_PERMS).toContain(sig.sig_permission)
      }

      for (const sigMeta of EXPECTED_7_SIGNATURE_TAGS) {
        expect(roleDefinitions[sigMeta.role].permissions).toContain(sigMeta.permission)
        expect(roleDefinitions[ROLE_NAMES.CITIZEN].permissions).not.toContain(sigMeta.permission)
      }
    })
  })

  describe('2. Seed Configuration, M124 SQL, i18n Keys & Bengali Purity', () => {
    it('registers FORM_X under MODULE_CODES.EMPLOYMENT_APP (EMPLOYMENT) with 5 i18n-keyed fields, M124 SQL guards, and pure Bengali translations', async () => {
      const { formXTemplate, formXFields } = await collectSeededFormXData()

      expect(formXTemplate).toBeDefined()
      expect(formXTemplate?.template_name).toBe('Form-X: Prior Employments & Quota Certificate')
      expect(formXTemplate?.storage_path).toBe('Form-X-Template.docx')
      expect(formXTemplate?.config).toEqual({
        category: 'EMPLOYMENT',
        module_code: MODULE_CODES.EMPLOYMENT_APP,
      })

      expect(formXFields).toHaveLength(5)
      expect(formXFields.map((f) => f.field_key)).toEqual(
        EXPECTED_FORM_X_FIELDS.map((e) => e.key)
      )
      expect(formXFields.map((f) => f.field_type)).toEqual(
        EXPECTED_FORM_X_FIELDS.map((e) => e.type)
      )
      expect(formXFields.map((f) => f.is_required)).toEqual(
        EXPECTED_FORM_X_FIELDS.map((e) => e.required)
      )
      expect(formXFields.map((f) => f.label)).toEqual(
        EXPECTED_FORM_X_FIELDS.map((e) => e.label)
      )
      expect(formXFields.map((f) => f.display_order)).toEqual([1, 2, 3, 4, 5])

      // Bengali purity across all modules + full coverage of all 5 FORM_X keys
      const DEVANAGARI_FULL_RANGE = /[\u0900-\u097F]/
      const DEVANAGARI_STRICT_RANGE = /[\u0900-\u0963\u0966-\u097F]/
      for (const [mod, entries] of Object.entries(bengaliTranslations)) {
        for (const [k, val] of Object.entries(entries)) {
          expect(
            DEVANAGARI_STRICT_RANGE.test(val),
            `Bengali translation ${mod}.${k} contains Devanagari`
          ).toBe(false)
        }
      }

      const translationsSeedSrc = fs.readFileSync(TRANSLATIONS_SEED_PATH, 'utf8')
      for (const expected of EXPECTED_FORM_X_FIELDS) {
        const empBn = bengaliTranslations.employment[expected.label]
        const subKey = expected.label.replace(/^form_x\./, '')
        const directBn = bengaliTranslations.form_x[subKey]
        expect(empBn).toBeTruthy()
        expect(directBn).toBeTruthy()
        expect(DEVANAGARI_FULL_RANGE.test(empBn)).toBe(false)
        expect(DEVANAGARI_FULL_RANGE.test(directBn)).toBe(false)
        expect(translationsSeedSrc).toContain(`"${expected.label}"`)
        expect(translationsSeedSrc).toContain(`"${subKey}"`)
      }

      // Verify M124 SQL script includes NULL-state cleanup, form_x.sign.am_pcde, 7 signatures, 5 fields, and verification block
      const sql = fs.readFileSync(M124_SQL_PATH, 'utf8')
      expect(sql).toContain('DELETE FROM public.document_template_signature')
      expect(sql).toContain("template_code = 'FORM_X'")
      expect(sql).toContain('workflow_state IS NULL')
      expect(sql).toContain("'Form-X: Prior Employments & Quota Certificate'")
      expect(sql).toContain("'EMPLOYMENT'")
      expect(sql).toContain(`'${MODULE_CODES.EMPLOYMENT_APP}'`)
      expect(sql).toContain(`'${WORKFLOW_STAGE.DRAFTING}'`)
      expect(sql).toContain(`'${WORKFLOW_STAGE.UNIT_SUBMITTED}'`)
      expect(sql).toContain(`'${WORKFLOW_STAGE.AREA_VETTING}'`)
      for (const sigMeta of EXPECTED_7_SIGNATURE_TAGS) {
        expect(sql).toContain(`'${sigMeta.permission}'`)
        expect(sql).toContain(`'${sigMeta.key}'`)
      }
      for (const expected of EXPECTED_FORM_X_FIELDS) {
        expect(sql).toContain(`'${expected.key}'`)
        expect(sql).toContain(`'${expected.label}'`)
      }
    })
  })

  describe('3. buildDynamicFormSchema Validation for All 5 FORM_X Fields', () => {
    it('validates optional override payloads via safeParse and rejects invalid date/number inputs with validation.* i18n keys', async () => {
      const { formXFields } = await collectSeededFormXData()
      const fieldDefs: DynamicFormFieldDefinition[] = formXFields.map((f) => ({
        field_key: String(f.field_key),
        label: String(f.label),
        field_type: String(f.field_type) as DynamicFormFieldDefinition['field_type'],
        is_required: Boolean(f.is_required),
        show_if: (f.show_if as DynamicFormFieldDefinition['show_if']) ?? null,
        options: Array.isArray(f.options) ? (f.options as string[]) : undefined,
      }))

      const schema = buildDynamicFormSchema(fieldDefs)

      // All 5 override fields are optional
      const emptyRes = schema.safeParse({})
      expect(emptyRes.success).toBe(true)

      // Invalid date fails with validation.invalid_date
      const invalidDateRes = schema.safeParse({
        ApprovalReference: 'ECL/BOARD/398/2026',
        ApprovalDate: 'not-a-valid-date',
      })
      expect(invalidDateRes.success).toBe(false)
      if (!invalidDateRes.success) {
        expect(invalidDateRes.error.issues.map((i) => i.path.join('.'))).toEqual([
          'ApprovalDate',
        ])
        expect(invalidDateRes.error.issues[0].message).toBe('validation.invalid_date')
      }

      // Invalid numeric fields fail with validation.invalid_number
      const invalidNumRes = schema.safeParse({
        EmploymentsAlreadyOffered: 'abc',
        CurrentEmploymentSerialNo: 'xyz',
      })
      expect(invalidNumRes.success).toBe(false)
      if (!invalidNumRes.success) {
        expect(invalidNumRes.error.issues.map((i) => i.path.join('.'))).toEqual([
          'EmploymentsAlreadyOffered',
          'CurrentEmploymentSerialNo',
        ])
        expect(invalidNumRes.error.issues.map((i) => i.message)).toEqual([
          'validation.invalid_number',
          'validation.invalid_number',
        ])
      }

      // Full valid Form-X override payload passes safeParse
      const validFullRes = schema.safeParse({
        ApprovalReference: 'ECL/BOARD/398/2026',
        ApprovalDate: '2026-09-25',
        EmploymentsAlreadyOffered: 5,
        CurrentEmploymentSerialNo: '6',
        Remarks: 'Verified against Computerized Land Information System (LIS) Register Vol-III',
      })
      expect(validFullRes.success).toBe(true)
    })
  })

  describe('4. DocxGeneratorEngine Rendering for Form-X-Template.docx with FormXResolver', () => {
    it('renders Form-X-Template.docx cleanly from FormXResolver output (13+7 tags) with zero leftover template placeholders', async () => {
      const queryService: IDocumentQueryService = {
        getProposal: vi.fn(),
        getProposalByProjectOrNumber: vi.fn(),
        getProject: vi.fn(),
        getMineMaster: vi.fn(),
        getAreaMaster: vi.fn(),
        getPlots: vi.fn(),
        getAllMines: vi.fn(),
        getAllAreas: vi.fn(),
        getFormAContext: vi.fn(),
        getFormBContext: vi.fn(),
        getFormCContext: vi.fn(),
        getFormDContext: vi.fn(),
        getFormXContext: vi.fn().mockResolvedValue(buildSampleFormXBatchContext()),
        getFileStoragePath: vi.fn(),
      }

      const resolver = new FormXResolver(queryService)
      const resolved = await resolver.resolve('11111111-1111-4111-8111-111111111111', {
        form_data: {
          ApprovalReference: 'ECL/BOARD/398/2026',
          ApprovalDate: '2026-09-25',
          EmploymentsAlreadyOffered: 5,
          CurrentEmploymentSerialNo: 6,
          Remarks: 'Verified against LIS Register & Board Approval',
        },
      })

      expect(resolved.fields.Status).toBe(FORM_X_CONFIG.resolvedStatus)

      // 4A. Render with all 7 signatures populated
      const signedBuf = DocxGeneratorEngine.generate('Form-X-Template.docx', {
        ...(resolved.fields as Record<string, unknown>),
        ...(resolved.tables as Record<string, unknown>),
        LandClerkSignature: '[SIGNED: Land Clerk]',
        SurveyorSignature: '[SIGNED: Unit Surveyor]',
        ManagerSignature: '[SIGNED: Colliery Manager]',
        AgentSignature: '[SIGNED: Project Agent]',
        AreaLandOfficerSignature: '[SIGNED: Area Land Officer]',
        AreaPersonnelManagerSignature: '[SIGNED: Area Personnel Manager]',
        AMPCDESignature: '[SIGNED: AM (PCDE)]',
      })
      expect(Buffer.isBuffer(signedBuf)).toBe(true)
      expect(signedBuf.subarray(0, 2).toString('ascii')).toBe('PK')

      const signedXml = new PizZip(signedBuf).file('word/document.xml')?.asText() ?? ''
      const signedDoc = new DOMParser().parseFromString(signedXml, 'application/xml')
      expect(signedDoc.getElementsByTagName('parsererror')).toHaveLength(0)
      const signedText = signedDoc.documentElement?.textContent ?? ''

      expect(signedText).toContain('Kunustoria Area')
      expect(signedText).toContain('Kunustoria OCP')
      expect(signedText).toContain('EMP/KOCP/2026/001')
      expect(signedText).toContain('06/11/2025')
      expect(signedText).toContain('Subir Kumar Das')
      expect(signedText).toContain('24.5000')
      expect(signedText).toContain('12')
      expect(signedText).toContain('ECL/BOARD/398/2026')
      expect(signedText).toContain('25/09/2026')
      expect(signedText).toContain('5')
      expect(signedText).toContain('6')
      expect(signedText).toContain('Verified against LIS Register & Board Approval')
      expect(signedText).toContain('[SIGNED: Land Clerk]')
      expect(signedText).toContain('[SIGNED: Unit Surveyor]')
      expect(signedText).toContain('[SIGNED: Colliery Manager]')
      expect(signedText).toContain('[SIGNED: Project Agent]')
      expect(signedText).toContain('[SIGNED: Area Land Officer]')
      expect(signedText).toContain('[SIGNED: Area Personnel Manager]')
      expect(signedText).toContain('[SIGNED: AM (PCDE)]')
      expect(signedText.match(/\{[^}]+\}/g) ?? []).toEqual([])

      // 4B. Pre-signature generation (default DB values without overrides) leaves zero unmerged placeholder tags
      const defaultResolved = await resolver.resolve('11111111-1111-4111-8111-111111111111')
      const unsignedBuf = DocxGeneratorEngine.generate('Form-X-Template.docx', {
        ...(defaultResolved.fields as Record<string, unknown>),
        ...(defaultResolved.tables as Record<string, unknown>),
      })
      const unsignedXml = new PizZip(unsignedBuf).file('word/document.xml')?.asText() ?? ''
      const unsignedDoc = new DOMParser().parseFromString(unsignedXml, 'application/xml')
      expect(unsignedDoc.getElementsByTagName('parsererror')).toHaveLength(0)
      const unsignedText = unsignedDoc.documentElement?.textContent ?? ''
      expect(unsignedText).toContain('CIL/BRD/2025/412')
      expect(unsignedText).toContain('15/03/2025')
      expect(unsignedText).toContain('8')
      expect(unsignedText.match(/\{[^}]+\}/g) ?? []).toEqual([])
    })
  })
})
