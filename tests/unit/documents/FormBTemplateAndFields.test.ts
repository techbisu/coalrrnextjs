import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import PizZip from 'pizzip'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'
import { FormBResolver } from '@/modules/document-engine/application/resolvers/FormBResolver'
import type {
  FormBBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import {
  buildDynamicFormSchema,
  type DynamicFormFieldDefinition,
} from '@/shared/schemas/dynamic-form.schema'
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { DOCUMENT_TEMPLATE_SIGNATURES } from '../../../prisma/seed/document_template_signature.seed'
import { seedDocumentTemplate } from '../../../prisma/seed/document_template.seed'
import { CANONICAL_PERMS, roleDefinitions } from '../../../prisma/seed/role.seed'
import { bengaliTranslations } from '../../../prisma/seed/translations.bn'

const FORM_B_TEMPLATE_PATH = path.join(
  process.cwd(),
  'src',
  'lib',
  'engines',
  'docx',
  'templates',
  'Form-B-Template.docx'
)

const M121_SQL_PATH = path.join(
  process.cwd(),
  'db',
  'migrations',
  'M121_rectify_form_b_template_and_fields.sql'
)

const EXPECTED_FORM_B_FIELDS = [
  { key: 'PackageDealReference', type: 'text', required: false, label: 'form_b.field.package_deal_reference' },
  { key: 'RelaxationReference', type: 'text', required: false, label: 'form_b.field.relaxation_reference' },
  { key: 'ObjectionStatus', type: 'text', required: false, label: 'form_b.field.objection_status' },
  { key: 'WorkingAreaStatus', type: 'select', required: true, label: 'form_b.field.working_area_status' },
  { key: 'PreviousAcquisitionStatus', type: 'text', required: true, label: 'form_b.field.previous_acquisition_status' },
  { key: 'ErstwhileManagementStatus', type: 'text', required: true, label: 'form_b.field.erstwhile_management_status' },
  { key: 'NationalizationDamageStatus', type: 'text', required: true, label: 'form_b.field.nationalization_damage_status' },
  { key: 'StateGovernmentLandStatus', type: 'text', required: true, label: 'form_b.field.state_government_land_status' },
  { key: 'MutationStatus', type: 'text', required: true, label: 'form_b.field.mutation_status' },
  { key: 'LandInventoryStatus', type: 'text', required: true, label: 'form_b.field.land_inventory_status' },
] as const

async function collectSeededFormBData() {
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

  const formBTemplate = createdTemplates.find((t) => t.template_code === 'FORM_B')
  const formBFields = createdFields.filter((f) => f.template_code === 'FORM_B')
  return { formBTemplate, formBFields }
}

function createSampleFormBBatchContext(): FormBBatchContext {
  return {
    application: {
      application_id: 'app-b-001',
      application_code: 'EMP/ECL/2026/001',
      proj_cd: 'KOCP',
      pool_id: 'pool-b-001',
      nominee_name: 'Amit Sharma',
      state: WORKFLOW_STAGE.UNIT_SUBMITTED,
      form_v_data: {
        father_husband_name: 'Rajesh Sharma',
      },
      publication_data: null,
      publication_expires_ts: 1764230400,
      entry_ts: 1762416000,
      proposal_details: null,
      project: {
        proj_cd: 'KOCP',
        proj_nm: 'Kunustoria OCP',
      },
    },
    pool: {
      pool_id: 'pool-b-001',
      proj_cd: 'KOCP',
      nominee_name: 'Amit Sharma',
      pooled_acreage: 2.5,
      threshold_met: true,
      owner_id: 'owner-1',
      land_owner: {
        owner_id: 'owner-1',
        full_name: 'Rajesh Sharma',
        owner_type: 'PERSON',
      },
      project: {
        proj_cd: 'KOCP',
        proj_nm: 'Kunustoria OCP',
      },
      contributions: [
        {
          id: 'contrib-1',
          pool_id: 'pool-b-001',
          share_acres: 1.5,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-1',
          owner_id: 'owner-1',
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
            owner_id: 'owner-1',
            claim_id: 'claim-1',
          },
        },
        {
          id: 'contrib-2',
          pool_id: 'pool-b-001',
          share_acres: 1.0,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          share_reg_id: 'sr-2',
          owner_id: 'owner-2',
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
            owner_id: 'owner-2',
            claim_id: 'claim-2',
          },
        },
      ],
    },
    claimsById: {
      'claim-1': {
        id: 'claim-1',
        claim_code: 'CLM-2026-001',
        owner_id: 'owner-1',
        claimant_name: 'Rajesh Sharma',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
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
          },
        ],
      },
      'claim-2': {
        id: 'claim-2',
        claim_code: 'CLM-2026-002',
        owner_id: 'owner-2',
        claimant_name: 'Suresh Sharma',
        ownership_source: CLAIM_OWNERSHIP_SOURCES.INHERITED,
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
          },
        ],
      },
    },
    ownersById: {
      'owner-1': {
        owner_id: 'owner-1',
        full_name: 'Rajesh Sharma',
        owner_type: 'PERSON',
      },
      'owner-2': {
        owner_id: 'owner-2',
        full_name: 'Suresh Sharma',
        owner_type: 'PERSON',
      },
    },
    proposal: {
      proposal_id: 'prop-1',
      proposal_no: 'PROP/ECL/2026/01',
      proposal_dt: new Date('2026-01-15'),
      mine_cd: 'KOCP-MINE',
      area_cd: 'KUNUSTORIA',
      proj_cd: 'KOCP',
      acq_mode_id: ACQ_MODE_ID.CBA,
      purpose_justification: 'Open cast coal mining expansion',
      pr_scheme_ref_no: 'PR/KOCP/2026/12',
      cmd_admin_approval_ref: 'CMD/ECL/2026/APRV/09',
      tot_acq_area: 120.0,
      tot_aprv_area: 110.5,
      notification_dt: null,
      employment_proposed_count: 45,
      employment_system: 'PACKAGE_DEAL',
      gazette_s4_ref: 'S.O. 101(E)',
      gazette_s7_ref: 'S.O. 202(E)',
      gazette_s9_ref: 'S.O. 303(E)',
      gazette_s11_ref: null,
      deed_reg_no: 'DEED/ADSR/2026/77',
      deed_reg_dt: new Date('2026-07-10'),
      state_la_ref: null,
      s19_notified_dt: null,
      mutation_order_no: 'MUT/ECL/2026/55',
      mutation_dt: new Date('2026-09-01'),
      overall_status: WORKFLOW_STAGE.VERIFIED,
      project: {
        proj_cd: 'KOCP',
        proj_nm: 'Kunustoria OCP',
      },
      area: {
        area_cd: 'KUNUSTORIA',
        area_en: 'Kunustoria Area',
      },
      mine: {
        mine_cd: 'KOCP-MINE',
        mine_en: 'Kunustoria Colliery',
      },
      acqu_mode: {
        acq_mode_id: ACQ_MODE_ID.CBA,
        aquisition_method: 'CBA (A&D) Act 1957',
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
        total_poss_area: 1.5,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Madhaipur',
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
        total_poss_area: 1.0,
        mouza: {
          mouza_lgd: '2819052',
          mouza_en: 'Kajora',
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
    possessionRecord: {
      possession_id: 'poss-1',
      proposal_id: 'prop-1',
      claim_id: 'claim-1',
      status: WORKFLOW_STAGE.SIGNED_LOCKED,
      client_ts: 1762416000,
      taken_ts: 1762416000,
      collector_signed_date: new Date('2026-10-15'),
      deed_reference: null,
      collector_memo_no: 'MEMO/2026/12',
    },
    grievances: [
      {
        id: 'grv-1',
        grievance_code: 'GRV-001',
        claim_id: 'claim-1',
        capa_status: 'RESOLVED',
        resolution_type: 'DISMISSED',
        resolution_note: 'Boundary clarified',
      },
    ],
  }
}

describe('FORM_B Template, Signature Alignment, Dynamic Fields & Rendering', () => {
  describe('1. Form-B-Template.docx XML Integrity & 1:1 Signature Alignment', () => {
    it('parses cleanly, wraps Row 3 in {#Plots}...{/Plots} with {PlotTotalPossessedArea}, cleans typos/Collection, and aligns 4 signatures 1:1', () => {
      const zip = new PizZip(fs.readFileSync(FORM_B_TEMPLATE_PATH))
      const xml = zip.file('word/document.xml')?.asText() ?? ''

      expect(xml.length).toBeGreaterThan(1000)
      const parser = new DOMParser()
      const parsed = parser.parseFromString(xml, 'application/xml')
      expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)

      const plainText = xml.replace(/<[^>]+>/g, '')
      const tags = plainText.match(/\{[^}]+\}/g) ?? []

      expect(tags).toContain('{#Plots}')
      expect(tags).toContain('{/Plots}')
      expect(tags.filter((t) => t === '{#Plots}').length).toBe(1)
      expect(tags.filter((t) => t === '{/Plots}').length).toBe(1)
      expect(tags).toContain('{PlotTotalPossessedArea}')

      // Verify Table 0 Row 3 specifically contains {#Plots}{SerialNo} ... {PlotTotalPossessedArea}{/Plots}
      const firstTableMatch = xml.match(/<w:tbl[\s\S]*?<\/w:tbl>/)
      expect(firstTableMatch).not.toBeNull()
      const rows = firstTableMatch![0].match(/<w:tr[\s\S]*?<\/w:tr>/g) ?? []
      expect(rows.length).toBeGreaterThanOrEqual(5)
      const row3Plain = rows[3].replace(/<[^>]+>/g, '')
      expect(row3Plain.startsWith('{#Plots}{SerialNo}')).toBe(true)
      expect(row3Plain.endsWith('{PlotTotalPossessedArea}{/Plots}')).toBe(true)

      // Verify typo & stray 'Collection' cleanup
      expect(plainText).not.toContain('Weather')
      expect(plainText).toContain('Whether any relaxation')
      expect(plainText).not.toMatch(/Status\}Collection/)
      expect(plainText).not.toContain('{SurveyOfficerSignature}')

      // Verify 1:1 alignment with document_template_signature.seed.ts & role.seed.ts
      const formBSigs = DOCUMENT_TEMPLATE_SIGNATURES.filter((s) => s.template_code === 'FORM_B')
      expect(formBSigs).toHaveLength(4)
      expect(formBSigs.map((s) => s.sig_permission)).toEqual([
        'form_b.sign.land_clerk',
        'form_b.sign.surveyor',
        'form_b.sign.colliery_manager',
        'form_b.sign.project_agent',
      ])
      expect(formBSigs.map((s) => s.workflow_state)).toEqual([
        WORKFLOW_STAGE.DRAFTING,
        WORKFLOW_STAGE.DRAFTING,
        WORKFLOW_STAGE.UNIT_SUBMITTED,
        WORKFLOW_STAGE.UNIT_SUBMITTED,
      ])
      expect(formBSigs.map((s) => s.placeholders.placeholder_key)).toEqual([
        'LandClerkSignature',
        'SurveyorSignature',
        'ManagerSignature',
        'AgentSignature',
      ])

      for (const sig of formBSigs) {
        expect(sig.workflow_state).not.toBeNull()
        expect(sig.workflow_state).toMatch(/^[A-Z0-9_]+$/)
        expect(tags).toContain(`{${sig.placeholders.placeholder_key}}`)
        expect(CANONICAL_PERMS).toContain(sig.sig_permission)
      }

      expect(roleDefinitions[ROLE_NAMES.LAND_CLERK].permissions).toContain('form_b.sign.land_clerk')
    })
  })

  describe('2. Seed Configuration, M121 SQL, i18n Keys & Bengali Purity', () => {
    it('registers FORM_B under MODULE_CODES.EMPLOYMENT_APP with 10 i18n-keyed fields, M121 SQL guards, and pure Bengali translations', async () => {
      const { formBTemplate, formBFields } = await collectSeededFormBData()

      expect(formBTemplate).toBeDefined()
      expect(formBTemplate?.template_name).toBe('Form-B: Certificate of Possession of Land')
      expect(formBTemplate?.storage_path).toBe('Form-B-Template.docx')
      expect(formBTemplate?.config).toEqual({
        category: 'EMPLOYMENT',
        module_code: MODULE_CODES.EMPLOYMENT_APP,
      })

      expect(formBFields).toHaveLength(10)
      expect(formBFields.map((f) => f.field_key)).toEqual(
        EXPECTED_FORM_B_FIELDS.map((e) => e.key)
      )
      expect(formBFields.map((f) => f.field_type)).toEqual(
        EXPECTED_FORM_B_FIELDS.map((e) => e.type)
      )
      expect(formBFields.map((f) => f.is_required)).toEqual(
        EXPECTED_FORM_B_FIELDS.map((e) => e.required)
      )
      expect(formBFields.map((f) => f.label)).toEqual(
        EXPECTED_FORM_B_FIELDS.map((e) => e.label)
      )

      // Bengali purity across all translations + full coverage of all 10 FORM_B keys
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

      for (const expected of EXPECTED_FORM_B_FIELDS) {
        const empBn = bengaliTranslations.employment[expected.label]
        const subKey = expected.label.replace(/^form_b\./, '')
        const directBn = bengaliTranslations.form_b[subKey]
        expect(empBn).toBeTruthy()
        expect(directBn).toBeTruthy()
        expect(DEVANAGARI_FULL_RANGE.test(empBn)).toBe(false)
        expect(DEVANAGARI_FULL_RANGE.test(directBn)).toBe(false)
      }

      // Verify M121 SQL script includes NULL-state cleanup, 4 signatures, 10 fields, and verification block
      const sql = fs.readFileSync(M121_SQL_PATH, 'utf8')
      expect(sql).toContain("DELETE FROM public.document_template_signature")
      expect(sql).toContain("template_code = 'FORM_B'")
      expect(sql).toContain("workflow_state IS NULL")
      expect(sql).toContain("'form_b.sign.land_clerk'")
      expect(sql).toContain("'LandClerkSignature'")
      expect(sql).toContain("'SurveyorSignature'")
      expect(sql).toContain("'ManagerSignature'")
      expect(sql).toContain("'AgentSignature'")
      for (const expected of EXPECTED_FORM_B_FIELDS) {
        expect(sql).toContain(`'${expected.key}'`)
        expect(sql).toContain(`'${expected.label}'`)
      }
    })
  })

  describe('3. buildDynamicFormSchema Validation for All 10 FORM_B Fields', () => {
    it('rejects missing or whitespace-only required fields with validation.required and accepts valid payloads with/without optional fields', async () => {
      const { formBFields } = await collectSeededFormBData()
      const fieldDefs: DynamicFormFieldDefinition[] = formBFields.map((f) => ({
        field_key: String(f.field_key),
        label: String(f.label),
        field_type: String(f.field_type) as DynamicFormFieldDefinition['field_type'],
        is_required: Boolean(f.is_required),
        options: Array.isArray(f.options) ? (f.options as string[]) : undefined,
      }))

      const schema = buildDynamicFormSchema(fieldDefs)

      const emptyRes = schema.safeParse({})
      expect(emptyRes.success).toBe(false)
      if (!emptyRes.success) {
        expect(emptyRes.error.issues.map((i) => i.path.join('.'))).toEqual([
          'WorkingAreaStatus',
          'PreviousAcquisitionStatus',
          'ErstwhileManagementStatus',
          'NationalizationDamageStatus',
          'StateGovernmentLandStatus',
          'MutationStatus',
          'LandInventoryStatus',
        ])
        for (const issue of emptyRes.error.issues) {
          expect(issue.message).toBe('validation.required')
        }
      }

      const whitespaceRes = schema.safeParse({
        WorkingAreaStatus: '   ',
        PreviousAcquisitionStatus: '\t',
        ErstwhileManagementStatus: ' ',
        NationalizationDamageStatus: '\n',
        StateGovernmentLandStatus: '   ',
        MutationStatus: '  ',
        LandInventoryStatus: '\t ',
      })
      expect(whitespaceRes.success).toBe(false)
      if (!whitespaceRes.success) {
        expect(whitespaceRes.error.issues).toHaveLength(7)
        for (const issue of whitespaceRes.error.issues) {
          expect(issue.message).toBe('validation.required')
        }
      }

      const validMinimal = schema.safeParse({
        WorkingAreaStatus: 'Yes',
        PreviousAcquisitionStatus: 'Never acquired/purchased by ECL before',
        ErstwhileManagementStatus: 'No',
        NationalizationDamageStatus: 'No',
        StateGovernmentLandStatus: 'No / Lawfully vested',
        MutationStatus: 'Yes, mutated in favor of ECL',
        LandInventoryStatus: 'Recorded in bound paged register & digital inventory',
      })
      expect(validMinimal.success).toBe(true)

      const validWithOptionals = schema.safeParse({
        PackageDealReference: 'CIL/PKG/2026/12',
        RelaxationReference: 'BOARD/REL/2026/04',
        ObjectionStatus: 'Nil objections pending',
        WorkingAreaStatus: 'Yes',
        PreviousAcquisitionStatus: 'Never acquired/purchased by ECL before',
        ErstwhileManagementStatus: 'No',
        NationalizationDamageStatus: 'No',
        StateGovernmentLandStatus: 'No / Lawfully vested',
        MutationStatus: 'Yes, mutated in favor of ECL',
        LandInventoryStatus: 'Recorded in bound paged register & digital inventory',
      })
      expect(validWithOptionals.success).toBe(true)
    })
  })

  describe('4. DocxGeneratorEngine End-to-End Rendering with FormBResolver Output', () => {
    it('renders Form-B-Template.docx cleanly from FormBResolver output across multiple Plots rows with zero unmerged tags', async () => {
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
        getFormBContext: vi.fn().mockResolvedValue(createSampleFormBBatchContext()),
        getFormCContext: vi.fn(),
        getFormDContext: vi.fn(),
        getFormXContext: vi.fn(),
        getFileStoragePath: vi.fn(),
      }

      const resolver = new FormBResolver(queryService)
      const resolved = await resolver.resolve('app-b-001', {
        form_data: {
          PackageDealReference: 'CIL/PKG/2026/OVERRIDE',
          RelaxationReference: 'BOARD/RELAX/2026/7',
          ObjectionStatus: '1 objection resolved; Nil pending',
          WorkingAreaStatus: 'Yes',
          PreviousAcquisitionStatus: 'Never acquired by ECL previously',
          ErstwhileManagementStatus: 'No erstwhile management acquisition',
          NationalizationDamageStatus: 'No pre-nationalization damage',
          StateGovernmentLandStatus: 'No state govt vested parcel',
          MutationStatus: 'Mutated via Case No. 88/2026',
          LandInventoryStatus: 'Recorded in Register Page 44 & Digital Inventory',
        },
      })

      const payload = {
        ...(resolved.fields as Record<string, unknown>),
        ...(resolved.tables as Record<string, unknown>),
        LandClerkSignature: '[SIGNED: Land Clerk]',
        SurveyorSignature: '[SIGNED: Unit Surveyor]',
        ManagerSignature: '[SIGNED: Colliery Manager]',
        AgentSignature: '[SIGNED: Project Agent]',
      }

      const buf = DocxGeneratorEngine.generate('Form-B-Template.docx', payload)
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

      // Header, overrides & date assertions
      expect(renderedText).toContain('Kunustoria Colliery / Kunustoria Area')
      expect(renderedText).toContain('Amit Sharma')
      expect(renderedText).toContain('CIL/PKG/2026/OVERRIDE')
      expect(renderedText).toContain('BOARD/RELAX/2026/7')
      expect(renderedText).toContain('Mutated via Case No. 88/2026')
      expect(renderedText).toContain('06/11/2025')
      expect(renderedText).toContain('DEED/ADSR/2026/77 dt. 10/07/2026')

      // Expanded Plots loop rows & Col 11 PlotTotalPossessedArea assertions
      const tbl = renderedXml.match(/<w:tbl[\s\S]*?<\/w:tbl>/)?.[0] ?? ''
      const renderedRows = tbl.match(/<w:tr[\s\S]*?<\/w:tr>/g) ?? []
      expect(renderedRows).toHaveLength(6) // 3 header rows + 2 plot rows + 1 total row
      expect(renderedText).toContain('Madhaipur')
      expect(renderedText).toContain('LR 101')
      expect(renderedText).toContain('1.5000')
      expect(renderedText).toContain('Kajora')
      expect(renderedText).toContain('LR 102')
      expect(renderedText).toContain('1.0000')
      expect(renderedText).toContain('2.5000')

      // Signatures rendered
      expect(renderedText).toContain('[SIGNED: Land Clerk]')
      expect(renderedText).toContain('[SIGNED: Unit Surveyor]')
      expect(renderedText).toContain('[SIGNED: Colliery Manager]')
      expect(renderedText).toContain('[SIGNED: Project Agent]')

      // No typos, no stray Collection after items 12-18, and zero unmerged template tags
      expect(renderedText).not.toContain('Weather')
      expect(renderedText).not.toMatch(/No pre-nationalization damage\s*Collection/)
      expect(renderedText.match(/\{[^}]+\}/g) ?? []).toEqual([])

      // Pre-signature generation also succeeds cleanly with zero unmerged template tags
      const unsignedBuf = DocxGeneratorEngine.generate('Form-B-Template.docx', {
        ...(resolved.fields as Record<string, unknown>),
        ...(resolved.tables as Record<string, unknown>),
      })
      expect(unsignedBuf.subarray(0, 2).toString('ascii')).toBe('PK')
      const unsignedText = (
        new PizZip(unsignedBuf).file('word/document.xml')?.asText() ?? ''
      ).replace(/<[^>]+>/g, '')
      expect(unsignedText.match(/\{[^}]+\}/g) ?? []).toEqual([])
    })
  })
})
