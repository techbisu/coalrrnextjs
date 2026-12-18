import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import PizZip from 'pizzip'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'
import { FormCResolver } from '@/modules/document-engine/application/resolvers/FormCResolver'
import { FormAResolver } from '@/modules/document-engine/application/resolvers/FormAResolver'
import type {
  FormABatchContext,
  FormCBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import type { StorageProvider } from '@/modules/file-management/storage/StorageProvider'
import {
  buildDynamicFormSchema,
  evaluateConditions,
  type DynamicFormFieldDefinition,
} from '@/shared/schemas/dynamic-form.schema'
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { DOCUMENT_TEMPLATE_SIGNATURES } from '../../../prisma/seed/document_template_signature.seed'
import { seedDocumentTemplate } from '../../../prisma/seed/document_template.seed'
import { CANONICAL_PERMS, roleDefinitions } from '../../../prisma/seed/role.seed'
import { bengaliTranslations } from '../../../prisma/seed/translations.bn'

const FORM_C_TEMPLATE_PATH = path.join(
  process.cwd(),
  'src',
  'lib',
  'engines',
  'docx',
  'templates',
  'Form-C-Template.docx'
)

const M122_SQL_PATH = path.join(
  process.cwd(),
  'db',
  'migrations',
  'M122_rectify_form_c_template_and_fields.sql'
)

const TRANSLATIONS_SEED_PATH = path.join(
  process.cwd(),
  'prisma',
  'seed',
  'translations.seed.ts'
)

const EXPECTED_28_FORM_C_TAGS = [
  'UnitName',
  'AreaName',
  'NomineeName',
  'NomineeFatherName',
  'PresentAddress',
  'PermanentAddress',
  'VoterCardNo',
  'AadhaarNo',
  'Gender',
  'Nationality',
  'Religion',
  'EducationalQualification',
  'TechnicalQualification',
  'CommunityCategory',
  'IsPhysicallyChallenged',
  'DisabilityDetails',
  'MedicalCertificatePageNo',
  'BelongsToECLFamily',
  'ECLEmployeeName',
  'PostingPlace',
  'EmployeeDesignation',
  'EmployeeUMNo',
  'GenealogyVerified',
  'RelationshipVerified',
  'VerifiedNominator',
  'RelationshipWithNominee',
  'UnitPersonnelOfficerSignature',
  'AreaPersonnelManagerSignature',
] as const

const EXPECTED_FORM_C_FIELDS = [
  { key: 'NomineeFatherName', type: 'text', required: true, label: 'form_c.field.nominee_father_name' },
  { key: 'AadhaarNo', type: 'text', required: false, label: 'form_c.field.aadhaar_no' },
  { key: 'TechnicalQualification', type: 'text', required: false, label: 'form_c.field.technical_qualification' },
  { key: 'IsPhysicallyChallenged', type: 'select', required: true, label: 'form_c.field.is_physically_challenged' },
  {
    key: 'DisabilityDetails',
    type: 'text',
    required: false,
    label: 'form_c.field.disability_details',
    show_if: { IsPhysicallyChallenged: { $eq: 'Yes' } },
  },
  {
    key: 'MedicalCertificatePageNo',
    type: 'text',
    required: false,
    label: 'form_c.field.medical_certificate_page_no',
    show_if: { IsPhysicallyChallenged: { $eq: 'Yes' } },
  },
  { key: 'BelongsToECLFamily', type: 'select', required: true, label: 'form_c.field.belongs_to_ecl_family' },
  {
    key: 'ECLEmployeeName',
    type: 'text',
    required: false,
    label: 'form_c.field.ecl_employee_name',
    show_if: { BelongsToECLFamily: { $eq: 'Yes' } },
  },
  {
    key: 'PostingPlace',
    type: 'text',
    required: false,
    label: 'form_c.field.posting_place',
    show_if: { BelongsToECLFamily: { $eq: 'Yes' } },
  },
  {
    key: 'EmployeeDesignation',
    type: 'text',
    required: false,
    label: 'form_c.field.employee_designation',
    show_if: { BelongsToECLFamily: { $eq: 'Yes' } },
  },
  {
    key: 'EmployeeUMNo',
    type: 'text',
    required: false,
    label: 'form_c.field.employee_um_no',
    show_if: { BelongsToECLFamily: { $eq: 'Yes' } },
  },
  { key: 'GenealogyVerified', type: 'select', required: true, label: 'form_c.field.genealogy_verified' },
  { key: 'RelationshipVerified', type: 'select', required: true, label: 'form_c.field.relationship_verified' },
  { key: 'VerifiedNominator', type: 'text', required: true, label: 'form_c.field.verified_nominator' },
] as const

async function collectSeededFormCData() {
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

  const formCTemplate = createdTemplates.find((t) => t.template_code === 'FORM_C')
  const formCFields = createdFields.filter((f) => f.template_code === 'FORM_C')
  return { formCTemplate, formCFields }
}

function createSampleFormCBatchContext(): FormCBatchContext {
  const encryptedEpic = IdentityCryptoService.encrypt('WB/04/012/384910')
  const encryptedAadhaar = IdentityCryptoService.encrypt('987654321234')

  return {
    application: {
      application_id: 'app-c-001',
      application_code: 'EMP/KOCP/2026/001',
      proj_cd: 'KOCP',
      pool_id: 'pool-c-001',
      job_serial_no: 11,
      job_serial_code: 'JOB/KOCP/11',
      nominee_name: 'Subir Kumar Das',
      nominee_gender: 'M',
      nominee_category: 'OBC',
      nominee_dob: new Date('1998-05-15'),
      nominee_education: 'Diploma in Mining Engineering',
      nominee_address: 'Vill: Haripur, PO: Pandaveswar',
      nominee_phone: '9876543210',
      nominee_pan_hash: 'pan-hash-subir',
      nominee_owner_id: null,
      state: WORKFLOW_STAGE.AREA_VETTING,
      form_v_data: {
        father_husband_name: 'Late Birendra Nath Das',
        aadhaar_no_enc: encryptedAadhaar,
      },
      form_vi_data: {
        Relationship: 'Son',
      },
      form_c_data: {
        technical_qualification: 'ITI Electrician',
      },
      screening_data: {},
      proposal_details: null,
      entry_ts: 1762416000,
    },
    pool: {
      pool_id: 'pool-c-001',
      proj_cd: 'KOCP',
      owner_id: 'owner-c-001',
      nominee_name: 'Subir Kumar Das',
      nominee_pan_hash: 'pan-hash-subir',
      nominee_pan_last4: '1234',
      pooled_acreage: 2.5,
      relationship_with_landloser: 'Son',
      status: WORKFLOW_STAGE.THRESHOLD_MET,
      land_owner: {
        owner_id: 'owner-c-001',
        full_name: 'Late Birendra Nath Das',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
        pan_last4: '5678',
      },
      contributions: [
        {
          id: 'contrib-1',
          pool_id: 'pool-c-001',
          share_acres: 2.5,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-1',
          owner_id: 'owner-c-001',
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
            owner_id: 'owner-c-001',
            claim_id: 'claim-1',
          },
        },
      ],
    },
    project: {
      proj_cd: 'KOCP',
      proj_nm: 'Kunustoria OCP',
      mines: [
        {
          mine_cd: 'KOCP-MINE',
          mine_en: 'Kunustoria Colliery',
          is_primary: true,
          area_cd: 'KUNUSTORIA',
          area_en: 'Kunustoria Area',
        },
      ],
    },
    claimsById: {
      'claim-1': {
        id: 'claim-1',
        claim_code: 'CLM-2026-001',
        owner_id: 'owner-c-001',
        claimant_name: 'Late Birendra Nath Das',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        epic_no_enc: encryptedEpic,
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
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
            own_share_acres: 2.5,
            total_ror_area: 3.0,
          },
        ],
      },
    },
    ownersById: {
      'owner-c-001': {
        owner_id: 'owner-c-001',
        full_name: 'Late Birendra Nath Das',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
        pan_last4: '5678',
      },
    },
    plotSchedulesById: {
      '501': {
        schedule_id: '501',
        proposal_id: 'prop-1',
        plot_no: '1928190521101',
        plot_number: 'LR 101',
        plot_ty: '1',
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '42',
        plot_id: '101',
        total_ror_area: 3.0,
        to_be_acquired_area: 2.5,
        mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '42' },
      },
    },
    proposalsById: {
      'prop-1': {
        proposal_id: 'prop-1',
        proposal_no: 'PROP/ECL/2026/01',
        mine_cd: 'KOCP-MINE',
        area_cd: 'KUNUSTORIA',
        proj_cd: 'KOCP',
        area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
        mine: { mine_cd: 'KOCP-MINE', mine_en: 'Kunustoria Colliery' },
      },
    },
    pafFamily: {
      paf_id: 'PAF/KOCP/001',
      proposal_id: 'prop-1',
      proj_cd: 'KOCP',
      owner_id: 'owner-c-001',
      family_head_name: 'Late Birendra Nath Das',
      pan_last4: '5678',
      aadhaar_last4: '4321',
      category: 'OBC',
      sc_st_obc: 'OBC',
      has_disabled_member: false,
      socioeconomic: null,
      paf_family_member: [],
    },
  }
}

function createSampleFormABatchContext(): FormABatchContext {
  const encryptedEpic = IdentityCryptoService.encrypt('WB/04/012/384910')

  return {
    pool: {
      pool_id: '11111111-1111-4111-8111-111111111111',
      proj_cd: 'KOCP',
      nominee_name: 'Subir Kumar Das',
      nominee_pan_hash: 'pan-hash-subir',
      nominee_pan_last4: '1234',
      pooled_acreage: 2.5,
      apply_button_unlocked: true,
      relationship_with_landloser: 'Son',
      owner_id: 'owner-c-001',
      application: {
        application_id: 'app-c-001',
        application_code: 'EMP/KOCP/2026/001',
        nominee_name: 'Subir Kumar Das',
        nominee_gender: 'M',
        nominee_category: 'OBC',
        nominee_dob: new Date('1998-05-15T00:00:00.000Z'),
        nominee_education: 'Diploma in Mining Engineering',
        nominee_address: 'Vill: Haripur, PO: Pandaveswar',
        nominee_phone: '9876543210',
        form_v_data: {
          father_husband_name: 'Late Birendra Nath Das',
          reason_for_nomination: 'Primary Dependent Son',
        },
      },
      land_owner: {
        owner_id: 'owner-c-001',
        pan_hash: 'owner-pan-hash-1',
        pan_last4: '5678',
        full_name: 'Late Birendra Nath Das',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        occupation: 'Cultivator',
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
      },
      contributions: [
        {
          id: 'contrib-1',
          pool_id: '11111111-1111-4111-8111-111111111111',
          share_acres: 2.5,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-1',
          owner_id: 'owner-c-001',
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
            owner_id: 'owner-c-001',
            claim_id: 'claim-1',
          },
        },
      ],
    },
    claimsById: {
      'claim-1': {
        id: 'claim-1',
        claim_code: 'CLM-2026-001',
        owner_id: 'owner-c-001',
        claimant_name: 'Late Birendra Nath Das',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
        photo_doc_id: null,
        caste_category: 'OBC',
        occupation: 'Cultivator',
        epic_no_enc: encryptedEpic,
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
        own_share_acres: 2.5,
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
            own_share_acres: 2.5,
            total_ror_area: 3.0,
            link_deed_no: 'DEED/2024/501',
            ownership_date: null,
            transferor_name: null,
          },
        ],
      },
    },
    ownersById: {
      'owner-c-001': {
        owner_id: 'owner-c-001',
        pan_hash: 'owner-pan-hash-1',
        pan_last4: '5678',
        full_name: 'Late Birendra Nath Das',
        owner_type: 'PERSON',
        nationality: 'Indian',
        religion: 'Hindu',
        caste_category: 'OBC',
        occupation: 'Cultivator',
        present_address: 'Vill: Haripur, PO: Pandaveswar',
        permanent_address: 'Vill: Haripur, PO: Pandaveswar, Paschim Bardhaman',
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
        to_be_acquired_area: 2.5,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Pandaveswar',
          mouza_loc_vern: null,
          jl_no: '42',
        },
        acq_proposal: {
          proposal_id: 'prop-1',
          proposal_no: 'PROP/ECL/2026/01',
          acq_mode_id: ACQ_MODE_ID.CBA,
          acqu_mode: {
            acq_mode_id: ACQ_MODE_ID.CBA,
            aquisition_method: 'CBA (A&D) Act 1957',
          },
        },
      },
    },
  }
}

function decodeXmlEntities(xml: string): string {
  return xml
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

describe('FORM_C Template, Signature Alignment, Dynamic Fields & Rendering', () => {
  describe('1. Form-C-Template.docx XML Integrity & 1:1 Signature Alignment', () => {
    it('contains all 28 clean single-run placeholders including {EducationalQualification}, {VoterCardNo}, and both aligned signature placeholders', () => {
      const zip = new PizZip(fs.readFileSync(FORM_C_TEMPLATE_PATH))
      const xml = zip.file('word/document.xml')?.asText() ?? ''

      expect(xml.length).toBeGreaterThan(1000)
      const parser = new DOMParser()
      const parsed = parser.parseFromString(xml, 'application/xml')
      expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)

      const plainText = xml.replace(/<[^>]+>/g, '')
      const tags = plainText.match(/\{[^}]+\}/g) ?? []

      expect(tags).toHaveLength(28)
      expect(tags.map((t) => t.slice(1, -1))).toEqual([...EXPECTED_28_FORM_C_TAGS])

      // Every tag must be an unbroken single XML run (no split <w:r> around tag text)
      for (const key of EXPECTED_28_FORM_C_TAGS) {
        expect(xml).toContain(`{${key}}`)
      }

      // Legacy broken/mismatched tags must be completely absent
      expect(plainText).not.toContain('{AreaPersonnelOfficerName}')
      expect(plainText).not.toContain('{EducationalQualification }')

      // 1:1 alignment with document_template_signature.seed.ts & role.seed.ts
      const formCSigs = DOCUMENT_TEMPLATE_SIGNATURES.filter((s) => s.template_code === 'FORM_C')
      expect(formCSigs).toHaveLength(2)
      expect(formCSigs.map((s) => s.sig_permission)).toEqual([
        'form_c.sign.unit_officer',
        'form_c.sign.area_personnel_manager',
      ])
      expect(formCSigs.map((s) => s.workflow_state)).toEqual([
        WORKFLOW_STAGE.UNIT_SUBMITTED,
        WORKFLOW_STAGE.AREA_VETTING,
      ])
      expect(formCSigs.map((s) => s.placeholders.placeholder_key)).toEqual([
        'UnitPersonnelOfficerSignature',
        'AreaPersonnelManagerSignature',
      ])

      for (const sig of formCSigs) {
        expect(sig.workflow_state).not.toBeNull()
        expect(sig.workflow_state).toMatch(/^[A-Z0-9_]+$/)
        expect(tags).toContain(`{${sig.placeholders.placeholder_key}}`)
        expect(CANONICAL_PERMS).toContain(sig.sig_permission)
      }

      expect(roleDefinitions[ROLE_NAMES.UNIT_SURVEYOR].permissions).toContain('form_c.sign.unit_officer')
      expect(roleDefinitions[ROLE_NAMES.AREA_LAND_OFFICER].permissions).toContain(
        'form_c.sign.area_personnel_manager'
      )
    })
  })

  describe('2. Seed Configuration, M122 SQL, i18n Keys & Bengali Purity', () => {
    it('registers FORM_C under MODULE_CODES.EMPLOYMENT_APP (VERIFICATION) with 14 i18n-keyed fields, M122 SQL guards, and pure Bengali translations', async () => {
      const { formCTemplate, formCFields } = await collectSeededFormCData()

      expect(formCTemplate).toBeDefined()
      expect(formCTemplate?.template_name).toBe('Form-C: Certificate of Relationship Verification')
      expect(formCTemplate?.storage_path).toBe('Form-C-Template.docx')
      expect(formCTemplate?.config).toEqual({
        category: 'VERIFICATION',
        module_code: MODULE_CODES.EMPLOYMENT_APP,
      })

      expect(formCFields).toHaveLength(14)
      expect(formCFields.map((f) => f.field_key)).toEqual(
        EXPECTED_FORM_C_FIELDS.map((e) => e.key)
      )
      expect(formCFields.map((f) => f.field_type)).toEqual(
        EXPECTED_FORM_C_FIELDS.map((e) => e.type)
      )
      expect(formCFields.map((f) => f.is_required)).toEqual(
        EXPECTED_FORM_C_FIELDS.map((e) => e.required)
      )
      expect(formCFields.map((f) => f.label)).toEqual(
        EXPECTED_FORM_C_FIELDS.map((e) => e.label)
      )
      for (const expected of EXPECTED_FORM_C_FIELDS) {
        const seeded = formCFields.find((f) => f.field_key === expected.key)
        expect(seeded?.show_if).toEqual('show_if' in expected ? expected.show_if : undefined)
      }

      // Bengali purity across all translations + full coverage of all 14 FORM_C keys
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
      for (const expected of EXPECTED_FORM_C_FIELDS) {
        const empBn = bengaliTranslations.employment[expected.label]
        const subKey = expected.label.replace(/^form_c\./, '')
        const directBn = bengaliTranslations.form_c[subKey]
        expect(empBn).toBeTruthy()
        expect(directBn).toBeTruthy()
        expect(DEVANAGARI_FULL_RANGE.test(empBn)).toBe(false)
        expect(DEVANAGARI_FULL_RANGE.test(directBn)).toBe(false)
        expect(translationsSeedSrc).toContain(`"${expected.label}"`)
        expect(translationsSeedSrc).toContain(`"${subKey}"`)
      }

      // Verify M122 SQL script includes NULL-state cleanup, 2 signatures, 14 fields, and verification block
      const sql = fs.readFileSync(M122_SQL_PATH, 'utf8')
      expect(sql).toContain('DELETE FROM public.document_template_signature')
      expect(sql).toContain("template_code = 'FORM_C'")
      expect(sql).toContain('workflow_state IS NULL')
      expect(sql).toContain("'Form-C: Certificate of Relationship Verification'")
      expect(sql).toContain("'VERIFICATION'")
      expect(sql).toContain("'EMPLOYMENT_APP'")
      expect(sql).toContain("'form_c.sign.unit_officer'")
      expect(sql).toContain("'form_c.sign.area_personnel_manager'")
      expect(sql).toContain("'UnitPersonnelOfficerSignature'")
      expect(sql).toContain("'AreaPersonnelManagerSignature'")
      for (const expected of EXPECTED_FORM_C_FIELDS) {
        expect(sql).toContain(`'${expected.key}'`)
        expect(sql).toContain(`'${expected.label}'`)
      }
    })
  })

  describe('3. buildDynamicFormSchema Validation & Conditional show_if for All 14 FORM_C Fields', () => {
    it('rejects missing or whitespace-only required fields with validation.required and validates conditional fields cleanly', async () => {
      const { formCFields } = await collectSeededFormCData()
      const fieldDefs: DynamicFormFieldDefinition[] = formCFields.map((f) => ({
        field_key: String(f.field_key),
        label: String(f.label),
        field_type: String(f.field_type) as DynamicFormFieldDefinition['field_type'],
        is_required: Boolean(f.is_required),
        show_if: (f.show_if as DynamicFormFieldDefinition['show_if']) ?? null,
        options: Array.isArray(f.options) ? (f.options as string[]) : undefined,
      }))

      const schema = buildDynamicFormSchema(fieldDefs)

      const emptyRes = schema.safeParse({})
      expect(emptyRes.success).toBe(false)
      if (!emptyRes.success) {
        expect(emptyRes.error.issues.map((i) => i.path.join('.'))).toEqual([
          'NomineeFatherName',
          'IsPhysicallyChallenged',
          'BelongsToECLFamily',
          'GenealogyVerified',
          'RelationshipVerified',
          'VerifiedNominator',
        ])
        for (const issue of emptyRes.error.issues) {
          expect(issue.message).toBe('validation.required')
        }
      }

      const whitespaceRes = schema.safeParse({
        NomineeFatherName: '   ',
        IsPhysicallyChallenged: '\t',
        BelongsToECLFamily: ' ',
        GenealogyVerified: '\n',
        RelationshipVerified: '  ',
        VerifiedNominator: ' \t ',
      })
      expect(whitespaceRes.success).toBe(false)
      if (!whitespaceRes.success) {
        expect(whitespaceRes.error.issues).toHaveLength(6)
        for (const issue of whitespaceRes.error.issues) {
          expect(issue.message).toBe('validation.required')
        }
      }

      // Conditional visibility evaluation
      const disabilityField = fieldDefs.find((f) => f.field_key === 'DisabilityDetails')!
      const eclNameField = fieldDefs.find((f) => f.field_key === 'ECLEmployeeName')!
      expect(evaluateConditions({ IsPhysicallyChallenged: 'No' }, disabilityField.show_if)).toBe(false)
      expect(evaluateConditions({ IsPhysicallyChallenged: 'Yes' }, disabilityField.show_if)).toBe(true)
      expect(evaluateConditions({ BelongsToECLFamily: 'No' }, eclNameField.show_if)).toBe(false)
      expect(evaluateConditions({ BelongsToECLFamily: 'Yes' }, eclNameField.show_if)).toBe(true)

      const validMinimal = schema.safeParse({
        NomineeFatherName: 'Late Birendra Nath Das',
        IsPhysicallyChallenged: 'No',
        BelongsToECLFamily: 'No',
        GenealogyVerified: 'Yes',
        RelationshipVerified: 'Yes',
        VerifiedNominator: 'Late Birendra Nath Das',
      })
      expect(validMinimal.success).toBe(true)

      const validWithConditionals = buildDynamicFormSchema(fieldDefs, {
        IsPhysicallyChallenged: 'Yes',
        BelongsToECLFamily: 'Yes',
      }).safeParse({
        NomineeFatherName: 'Late Birendra Nath Das',
        AadhaarNo: '987654321234',
        TechnicalQualification: 'ITI Electrician',
        IsPhysicallyChallenged: 'Yes',
        DisabilityDetails: 'Locomotor Disability (40%)',
        MedicalCertificatePageNo: 'Page 14 / CMO',
        BelongsToECLFamily: 'Yes',
        ECLEmployeeName: 'Ramesh Das',
        PostingPlace: 'Kunustoria Colliery',
        EmployeeDesignation: 'Overman',
        EmployeeUMNo: 'UM-908712',
        GenealogyVerified: 'Yes',
        RelationshipVerified: 'Yes',
        VerifiedNominator: 'Late Birendra Nath Das',
      })
      expect(validWithConditionals.success).toBe(true)
    })
  })

  describe('4. DocxGeneratorEngine Rendering for Form-C and Form-A {VoterCardNo} Preservation', () => {
    it('renders Form-C-Template.docx cleanly from FormCResolver output including {VoterCardNo} and {EducationalQualification}, while keeping Form-A-Template.docx {VoterCardNo} intact', async () => {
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
        getFormCContext: vi.fn().mockResolvedValue(createSampleFormCBatchContext()),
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

      const formCResolver = new FormCResolver(queryService)
      const resolvedC = await formCResolver.resolve('app-c-001', {
        form_data: {
          NomineeFatherName: 'Late Birendra Nath Das',
          TechnicalQualification: 'ITI Electrician',
          IsPhysicallyChallenged: 'Yes',
          DisabilityDetails: 'Locomotor 40%',
          MedicalCertificatePageNo: 'Page 14 / CMO',
          BelongsToECLFamily: 'Yes',
          ECLEmployeeName: 'Ramesh Das',
          PostingPlace: 'Jhanjra Project',
          EmployeeDesignation: 'Overman',
          EmployeeUMNo: 'UM-908712',
          GenealogyVerified: 'Yes',
          RelationshipVerified: 'Yes',
          VerifiedNominator: 'Late Birendra Nath Das',
        },
      })

      const formCBuf = DocxGeneratorEngine.generate('Form-C-Template.docx', {
        ...(resolvedC.fields as Record<string, unknown>),
        ...(resolvedC.tables as Record<string, unknown>),
        UnitPersonnelOfficerSignature: '[SIGNED: Unit Personnel Officer]',
        AreaPersonnelManagerSignature: '[SIGNED: Area Personnel Manager]',
      })
      expect(Buffer.isBuffer(formCBuf)).toBe(true)
      expect(formCBuf.subarray(0, 2).toString('ascii')).toBe('PK')

      const renderedCXml = new PizZip(formCBuf).file('word/document.xml')?.asText() ?? ''
      const renderedCText = decodeXmlEntities(renderedCXml)

      expect(renderedCText).toContain('Kunustoria Colliery & Kunustoria Area')
      expect(renderedCText).toContain('Subir Kumar Das')
      expect(renderedCText).toContain('Late Birendra Nath Das')
      expect(renderedCText).toContain('WB/04/012/384910')
      expect(renderedCText).toContain('•••• •••• 1234')
      expect(renderedCText).toContain('Diploma in Mining Engineering &ITI Electrician')
      expect(renderedCText).toContain('Locomotor 40%_Page 14 / CMO')
      expect(renderedCText).toContain('Ramesh Das,Jhanjra Project,Overman,UM-908712')
      expect(renderedCText).toContain('[SIGNED: Unit Personnel Officer]')
      expect(renderedCText).toContain('[SIGNED: Area Personnel Manager]')
      expect(renderedCText.match(/\{[^}]+\}/g) ?? []).toEqual([])

      // Pre-signature generation also leaves zero unmerged template tags
      const unsignedCBuf = DocxGeneratorEngine.generate('Form-C-Template.docx', {
        ...(resolvedC.fields as Record<string, unknown>),
        ...(resolvedC.tables as Record<string, unknown>),
      })
      const unsignedCText = decodeXmlEntities(
        new PizZip(unsignedCBuf).file('word/document.xml')?.asText() ?? ''
      )
      expect(unsignedCText).toContain('WB/04/012/384910')
      expect(unsignedCText.match(/\{[^}]+\}/g) ?? []).toEqual([])

      // Verify Form-A-Template.docx still renders {VoterCardNo} intact via FormAResolver
      const formAResolver = new FormAResolver(queryService, storageProvider)
      const resolvedA = await formAResolver.resolve('11111111-1111-4111-8111-111111111111', {
        form_data: {
          FatherName: 'Late Mohan Das',
          NomineeFatherName: 'Late Birendra Nath Das',
          NominationReason: 'Dependent son nomination',
        },
      })
      const formABuf = DocxGeneratorEngine.generate('Form-A-Template.docx', {
        ...(resolvedA.fields as Record<string, unknown>),
        ...(resolvedA.tables as Record<string, unknown>),
        LandClerkSignature: '[SIGNED: Land Clerk]',
        SurveyorSignature: '[SIGNED: Unit Surveyor]',
        ManagerSignature: '[SIGNED: Colliery Manager]',
      })
      const renderedAText = decodeXmlEntities(
        new PizZip(formABuf).file('word/document.xml')?.asText() ?? ''
      )
      expect(renderedAText).toContain('WB/04/012/384910')
      expect(renderedAText.match(/\{[^}]+\}/g) ?? []).toEqual([])
    })
  })
})
