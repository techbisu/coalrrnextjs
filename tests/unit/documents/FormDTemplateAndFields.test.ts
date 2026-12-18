import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import PizZip from 'pizzip'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'
import { FormDCompensationRegisterResolver } from '@/modules/document-engine/application/resolvers/FormDCompensationRegisterResolver'
import type {
  FormDBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import {
  buildDynamicFormSchema,
  type DynamicFormFieldDefinition,
} from '@/shared/schemas/dynamic-form.schema'
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { PAYROLL_STATES } from '@/core/workflow/flows/payroll.flow'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { DOCUMENT_TEMPLATE_SIGNATURES } from '../../../prisma/seed/document_template_signature.seed'
import { seedDocumentTemplate } from '../../../prisma/seed/document_template.seed'
import { CANONICAL_PERMS, roleDefinitions } from '../../../prisma/seed/role.seed'
import { bengaliTranslations } from '../../../prisma/seed/translations.bn'

const FORM_D_TEMPLATE_PATH = path.join(
  process.cwd(),
  'src',
  'lib',
  'engines',
  'docx',
  'templates',
  'Form-D-Template.docx'
)

const M123_SQL_PATH = path.join(
  process.cwd(),
  'db',
  'migrations',
  'M123_rectify_form_d_template_and_fields.sql'
)

const TRANSLATIONS_SEED_PATH = path.join(
  process.cwd(),
  'prisma',
  'seed',
  'translations.seed.ts'
)

const EXPECTED_25_REGISTER_TAGS = [
  'AwardNoAndDate',
  'AwardeeName',
  'MouzaName',
  'PlotNo',
  'ApprovedArea',
  'PurchasedArea',
  'RecordedLandOwner',
  'LandCompensationAmount',
  'LandCompensationPaymentDate',
  'AssetCompensationAmount',
  'AssetCompensationPaymentDate',
  'EmploymentCompensationAmount',
  'EmploymentCompensationPaymentDate',
  'SubsistenceGrantAmount',
  'SubsistenceGrantPaymentDate',
  'TransportationCostAmount',
  'TransportationCostPaymentDate',
  'CattleShedGrantAmount',
  'CattleShedGrantPaymentDate',
  'ArtisanGrantAmount',
  'ArtisanGrantPaymentDate',
  'OtherPaymentDetails',
  'OtherPaymentAmount',
  'OtherPaymentDate',
  'TotalCompensationPaid',
] as const

const EXPECTED_5_SIGNATURE_TAGS = [
  {
    key: 'SurveyorSignature',
    permission: 'form_d.sign.surveyor',
    stage: PAYROLL_STATES.DRAFTING,
    label: 'Unit Surveyor / RI / Amin',
    role: ROLE_NAMES.UNIT_SURVEYOR,
  },
  {
    key: 'ManagerSignature',
    permission: 'form_d.sign.colliery_manager',
    stage: PAYROLL_STATES.UNIT_SUBMITTED,
    label: 'Colliery Manager',
    role: ROLE_NAMES.COLLIERY_MANAGER,
  },
  {
    key: 'AgentSignature',
    permission: 'form_d.sign.project_agent',
    stage: PAYROLL_STATES.UNIT_SUBMITTED,
    label: 'Project Agent',
    role: ROLE_NAMES.PROJECT_AGENT,
  },
  {
    key: 'AreaLandOfficerSignature',
    permission: 'form_d.sign.area_land_officer',
    stage: PAYROLL_STATES.AREA_VETTING,
    label: 'Area Land Dealing Officer',
    role: ROLE_NAMES.AREA_LAND_OFFICER,
  },
  {
    key: 'AreaFinanceManagerSignature',
    permission: 'form_d.sign.area_finance_manager',
    stage: PAYROLL_STATES.AREA_VETTING,
    label: 'Area Finance Manager',
    role: ROLE_NAMES.AREA_FINANCE_MANAGER,
  },
] as const

const EXPECTED_FORM_D_FIELDS = [
  { key: 'SubsistenceGrantAmount', type: 'text', required: false, label: 'form_d.field.subsistence_grant_amount' },
  { key: 'SubsistenceGrantPaymentDate', type: 'date', required: false, label: 'form_d.field.subsistence_grant_payment_date' },
  { key: 'TransportationCostAmount', type: 'text', required: false, label: 'form_d.field.transportation_cost_amount' },
  { key: 'TransportationCostPaymentDate', type: 'date', required: false, label: 'form_d.field.transportation_cost_payment_date' },
  { key: 'CattleShedGrantAmount', type: 'text', required: false, label: 'form_d.field.cattle_shed_grant_amount' },
  { key: 'CattleShedGrantPaymentDate', type: 'date', required: false, label: 'form_d.field.cattle_shed_grant_payment_date' },
  { key: 'ArtisanGrantAmount', type: 'text', required: false, label: 'form_d.field.artisan_grant_amount' },
  { key: 'ArtisanGrantPaymentDate', type: 'date', required: false, label: 'form_d.field.artisan_grant_payment_date' },
  { key: 'OtherPaymentDetails', type: 'text', required: false, label: 'form_d.field.other_payment_details' },
  { key: 'OtherPaymentAmount', type: 'text', required: false, label: 'form_d.field.other_payment_amount' },
  { key: 'OtherPaymentDate', type: 'date', required: false, label: 'form_d.field.other_payment_date' },
] as const

async function collectSeededFormDData() {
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

  const formDTemplate = createdTemplates.find((t) => t.template_code === 'FORM_D')
  const formDFields = createdFields.filter((f) => f.template_code === 'FORM_D')
  return { formDTemplate, formDFields }
}

function buildSampleFormDBatchContext(): FormDBatchContext {
  const encryptedBank = IdentityCryptoService.encrypt(
    JSON.stringify({
      bank_name: 'Punjab National Bank',
      account_number: '112233445566',
      ifsc: 'PUNB0123456',
    })
  )

  return {
    ledger: {
      id: 'fdl-2026-001',
      order_id: '11111111-1111-4111-8111-111111111111',
      proposal_id: '22222222-2222-4222-8222-222222222222',
      plot_id: '1928190521101',
      payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
      payee_pan_hash: 'a'.repeat(64),
      payee_dept_code: null,
      payee_name: 'Bimal Kanti Ghosh',
      amount_land: 1000000,
      amount_rnr: 151000,
      rtgs_utr_reference: 'UTR-PNB-2026-001',
      row_hash: '0xdeadbeef12345678',
      idempotency_key: 'IDEMP-FORM-D-001',
      paid_at: new Date('2026-11-10'),
      state: 'settled',
    },
    order: {
      order_id: '11111111-1111-4111-8111-111111111111',
      order_no: 'DO/KOCP/2026/001',
      proposal_id: '22222222-2222-4222-8222-222222222222',
      order_type: disbursementConfig.orderTypes.COMBINED,
      payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
      owner_id: '33333333-3333-4333-8333-333333333333',
      payee_pan_hash: 'a'.repeat(64),
      payee_pan_last4: '4321',
      bank_details_enc: encryptedBank,
      total_amount: 1151000,
      amount_land: 1000000,
      amount_rnr: 151000,
      status: disbursementConfig.orderStatuses.EXECUTED,
      rtgs_urn: 'RTGS-URN-001',
      executed_ts: 1762732800,
      order_line: [
        {
          line_id: 'ol-land-1',
          order_id: '11111111-1111-4111-8111-111111111111',
          source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
          payroll_id: 'pay-001',
          payroll_line_id: 'pl-001',
          share_reg_id: 'sr-001',
          claim_id: 'claim-001',
          paf_id: null,
          covers_land: true,
          plots: null,
          amount: 1000000,
          ledger_entry_id: 'fdl-2026-001',
          monetary_in_lieu: false,
          status: disbursementConfig.orderStatuses.EXECUTED,
          share_register: {
            share_reg_id: 'sr-001',
            proposal_id: '22222222-2222-4222-8222-222222222222',
            schedule_id: '501',
            acq_mode_id: ACQ_MODE_ID.CBA,
            plot_id: '1928190521101',
            khatian_id: 'kh-501',
            owner_id: '33333333-3333-4333-8333-333333333333',
            claim_id: 'claim-001',
            share_id: 'sh-501',
            pan_hash: 'a'.repeat(64),
            khatian_share: {
              share_id: 'sh-501',
              owner_id: '33333333-3333-4333-8333-333333333333',
              share_acres: 1.5,
            },
          },
        },
      ],
    },
    payroll: {
      id: 'pay-001',
      proj_cd: 'KOCP',
      payroll_code: 'PAY/KOCP/2026/01',
      award_no: 'AWD/CBA/2026/55',
      proposal_id: '22222222-2222-4222-8222-222222222222',
      acq_mode_id: ACQ_MODE_ID.CBA,
      total_award: 1000000,
      state: WORKFLOW_STAGE.HQ_SANCTIONED,
      entry_ts: new Date('2026-10-01'),
      compensation_payroll_line: [
        {
          id: 'pl-001',
          payroll_id: 'pay-001',
          landowner_name: 'Bimal Kanti Ghosh',
          plot_reference: 'LR 101',
          land_value: 450000,
          asset_value: 50000,
          solatium_amount: 450000,
          escalation_amount: 50000,
          total_award: 1000000,
          share_reg_id: 'sr-001',
          claim_id: 'claim-001',
          form_i_claim_plot_id: 'cplot-001',
          owner_id: '33333333-3333-4333-8333-333333333333',
          payee_pan_hash: 'a'.repeat(64),
          payee_pan_last4: '4321',
          payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
          monetary_in_lieu: false,
          plot_no: '1928190521101',
          khatian_no: 'KH-45/1',
          mouza_lgd: '2819052',
          own_share_acres: 1.5,
          payment_status: 'PAID',
        },
      ],
    },
    rnrLines: [
      {
        id: 'rnr-1',
        payroll_id: 'rnr-pay-1',
        line_kind: 'SUBSISTENCE',
        paf_id: 'PAF/KOCP/001',
        payee_name: 'Bimal Kanti Ghosh',
        asset_class: null,
        asset_description: '12 Months Subsistence Grant',
        amount: 36000,
        owner_id: '33333333-3333-4333-8333-333333333333',
        payee_pan_hash: 'a'.repeat(64),
        payee_pan_last4: '4321',
        plot_no: '1928190521101',
      },
      {
        id: 'rnr-2',
        payroll_id: 'rnr-pay-1',
        line_kind: 'TRANSPORT',
        paf_id: 'PAF/KOCP/001',
        payee_name: 'Bimal Kanti Ghosh',
        asset_class: null,
        asset_description: 'Shifting & Transportation Cost',
        amount: 50000,
        owner_id: '33333333-3333-4333-8333-333333333333',
        payee_pan_hash: 'a'.repeat(64),
        payee_pan_last4: '4321',
        plot_no: '1928190521101',
      },
      {
        id: 'rnr-3',
        payroll_id: 'rnr-pay-1',
        line_kind: 'CATTLE_SHED',
        paf_id: 'PAF/KOCP/001',
        payee_name: 'Bimal Kanti Ghosh',
        asset_class: null,
        asset_description: 'Cattle Shed Assistance',
        amount: 25000,
        owner_id: '33333333-3333-4333-8333-333333333333',
        payee_pan_hash: 'a'.repeat(64),
        payee_pan_last4: '4321',
        plot_no: '1928190521101',
      },
      {
        id: 'rnr-4',
        payroll_id: 'rnr-pay-1',
        line_kind: 'ARTISAN',
        paf_id: 'PAF/KOCP/001',
        payee_name: 'Bimal Kanti Ghosh',
        asset_class: 'ARTISAN',
        asset_description: 'One-Time Artisan Grant',
        amount: 25000,
        owner_id: '33333333-3333-4333-8333-333333333333',
        payee_pan_hash: 'a'.repeat(64),
        payee_pan_last4: '4321',
        plot_no: '1928190521101',
      },
      {
        id: 'rnr-5',
        payroll_id: 'rnr-pay-1',
        line_kind: 'VULNERABLE',
        paf_id: 'PAF/KOCP/001',
        payee_name: 'Bimal Kanti Ghosh',
        asset_class: null,
        asset_description: 'Vulnerability Support Allowance',
        amount: 15000,
        owner_id: '33333333-3333-4333-8333-333333333333',
        payee_pan_hash: 'a'.repeat(64),
        payee_pan_last4: '4321',
        plot_no: '1928190521101',
      },
    ],
    proposal: {
      proposal_id: '22222222-2222-4222-8222-222222222222',
      proposal_no: 'PROP/KOCP/2026/01',
      proj_cd: 'KOCP',
      mine_cd: 'KOCP-MINE',
      area_cd: 'KUNUSTORIA',
      tot_aprv_area: 2.0,
      tot_acq_area: 1.5,
      project: { proj_cd: 'KOCP', proj_nm: 'Kunustoria OCP' },
      area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
      mine: { mine_cd: 'KOCP-MINE', mine_en: 'Kunustoria Colliery' },
    },
    claimsById: {
      'claim-001': {
        id: 'claim-001',
        claim_code: 'CLM/KOCP/2026/01',
        proposal_id: '22222222-2222-4222-8222-222222222222',
        owner_id: '33333333-3333-4333-8333-333333333333',
        claimant_name: 'Bimal Kanti Ghosh',
        bank_name: 'Bank of India',
        bank_branch: 'Asansol',
        bank_account_number: '998877665544',
        bank_ifsc: 'BKID0009988',
        own_share_acres: 1.5,
        form_i_claim_plot: [
          {
            id: 'cplot-001',
            form_i_claim_id: 'claim-001',
            share_reg_id: 'sr-001',
            khatian_id: 'kh-501',
            plot_id: '1928190521101',
            plot_schedule_id: '501',
            plot_no: '1928190521101',
            khatian_no: 'KH-45/1',
            khatian_type: '1',
            own_share_acres: 1.5,
            total_ror_area: 2.0,
          },
        ],
      },
    },
    ownersById: {
      '33333333-3333-4333-8333-333333333333': {
        owner_id: '33333333-3333-4333-8333-333333333333',
        full_name: 'Bimal Kanti Ghosh',
        owner_type: 'PERSON',
        pan_last4: '4321',
      },
    },
    plotSchedulesByKey: {
      'schedule:501': {
        schedule_id: '501',
        proposal_id: '22222222-2222-4222-8222-222222222222',
        plot_id: '1928190521101',
        plot_no: '1928190521101',
        plot_number: 'LR 101',
        plot_ty: '1',
        state_lgd: '19',
        mouza_lgd: '2819052',
        jl_no: '45',
        total_ror_area: 2.0,
        to_be_acquired_area: 1.75,
        total_poss_area: 1.5,
        mouza: { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '45' },
      },
    },
    mouzasByLgd: {
      '2819052': { mouza_lgd: '2819052', mouza_en: 'Pandaveswar', jl_no: '45' },
    },
  }
}

describe('FORM_D Template, Signature Alignment, Dynamic Fields & Rendering', () => {
  describe('1. Form-D-Template.docx XML Integrity & 1:1 Signature Alignment', () => {
    it('contains all 30 clean single-run placeholders (25 register + 5 signatures) and aligns 1:1 with document_template_signature & payroll.flow.ts', () => {
      const zip = new PizZip(fs.readFileSync(FORM_D_TEMPLATE_PATH))
      const xml = zip.file('word/document.xml')?.asText() ?? ''

      expect(xml.length).toBeGreaterThan(1000)
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)

      const plainText = xml.replace(/<[^>]+>/g, '')
      const tags = plainText.match(/\{[^}]+\}/g) ?? []
      const expectedAll30 = [
        ...EXPECTED_25_REGISTER_TAGS,
        ...EXPECTED_5_SIGNATURE_TAGS.map((s) => s.key),
      ]

      expect(tags).toHaveLength(30)
      expect(tags.map((t) => t.slice(1, -1))).toEqual(expectedAll30)

      // Every tag must be an unbroken single-run <w:t>{TagName}</w:t> element
      const exactWtTags = xml.match(/<w:t>\{[A-Za-z0-9_]+\}<\/w:t>/g) ?? []
      expect(exactWtTags).toHaveLength(30)
      for (const key of expectedAll30) {
        expect(xml).toContain(`<w:t>{${key}}</w:t>`)
      }

      // Signatory block includes all 5 statutory role labels
      for (const sigMeta of EXPECTED_5_SIGNATURE_TAGS) {
        expect(plainText).toContain(sigMeta.label)
      }

      // 1:1 alignment with document_template_signature.seed.ts, payroll.flow.ts & role.seed.ts
      const formDSigs = DOCUMENT_TEMPLATE_SIGNATURES.filter((s) => s.template_code === 'FORM_D')
      expect(formDSigs).toHaveLength(5)
      expect(formDSigs.map((s) => s.sig_permission)).toEqual(
        EXPECTED_5_SIGNATURE_TAGS.map((s) => s.permission)
      )
      expect(formDSigs.map((s) => s.workflow_state)).toEqual(
        EXPECTED_5_SIGNATURE_TAGS.map((s) => s.stage)
      )
      expect(formDSigs.map((s) => s.placeholders.placeholder_key)).toEqual(
        EXPECTED_5_SIGNATURE_TAGS.map((s) => s.key)
      )

      for (const sig of formDSigs) {
        expect(sig.workflow_state).not.toBeNull()
        expect(sig.workflow_state).toMatch(/^[A-Z0-9_]+$/)
        expect(tags).toContain(`{${sig.placeholders.placeholder_key}}`)
        expect(CANONICAL_PERMS).toContain(sig.sig_permission)
      }

      for (const sigMeta of EXPECTED_5_SIGNATURE_TAGS) {
        expect(roleDefinitions[sigMeta.role].permissions).toContain(sigMeta.permission)
        expect(roleDefinitions[ROLE_NAMES.CITIZEN].permissions).not.toContain(sigMeta.permission)
      }
    })
  })

  describe('2. Seed Configuration, M123 SQL, i18n Keys & Bengali Purity', () => {
    it('registers FORM_D under MODULE_CODES.COMPENSATION_PAYROLL (DISBURSEMENT) with 11 i18n-keyed fields, M123 SQL guards, and pure Bengali translations', async () => {
      const { formDTemplate, formDFields } = await collectSeededFormDData()

      expect(formDTemplate).toBeDefined()
      expect(formDTemplate?.template_name).toBe('Form-D: Compensation Disbursement Register')
      expect(formDTemplate?.storage_path).toBe('Form-D-Template.docx')
      expect(formDTemplate?.config).toEqual({
        category: 'DISBURSEMENT',
        module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      })

      expect(formDFields).toHaveLength(11)
      expect(formDFields.map((f) => f.field_key)).toEqual(
        EXPECTED_FORM_D_FIELDS.map((e) => e.key)
      )
      expect(formDFields.map((f) => f.field_type)).toEqual(
        EXPECTED_FORM_D_FIELDS.map((e) => e.type)
      )
      expect(formDFields.map((f) => f.is_required)).toEqual(
        EXPECTED_FORM_D_FIELDS.map((e) => e.required)
      )
      expect(formDFields.map((f) => f.label)).toEqual(
        EXPECTED_FORM_D_FIELDS.map((e) => e.label)
      )
      expect(formDFields.map((f) => f.display_order)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
      ])

      // Bengali purity across all modules + full coverage of all 11 FORM_D keys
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
      for (const expected of EXPECTED_FORM_D_FIELDS) {
        const plBn = bengaliTranslations.payment_ledger[expected.label]
        const pbBn = bengaliTranslations.payroll_builder[expected.label]
        const subKey = expected.label.replace(/^form_d\./, '')
        const directBn = bengaliTranslations.form_d[subKey]
        expect(plBn).toBeTruthy()
        expect(pbBn).toBeTruthy()
        expect(directBn).toBeTruthy()
        expect(DEVANAGARI_FULL_RANGE.test(plBn)).toBe(false)
        expect(DEVANAGARI_FULL_RANGE.test(pbBn)).toBe(false)
        expect(DEVANAGARI_FULL_RANGE.test(directBn)).toBe(false)
        expect(translationsSeedSrc).toContain(`"${expected.label}"`)
        expect(translationsSeedSrc).toContain(`"${subKey}"`)
      }

      // Verify M123 SQL script includes NULL-state cleanup, 5 signatures, 11 fields, and verification block
      const sql = fs.readFileSync(M123_SQL_PATH, 'utf8')
      expect(sql).toContain('DELETE FROM public.document_template_signature')
      expect(sql).toContain("template_code = 'FORM_D'")
      expect(sql).toContain('workflow_state IS NULL')
      expect(sql).toContain("'Form-D: Compensation Disbursement Register'")
      expect(sql).toContain("'DISBURSEMENT'")
      expect(sql).toContain(`'${MODULE_CODES.COMPENSATION_PAYROLL}'`)
      expect(sql).toContain(`'${WORKFLOW_STAGE.DRAFTING}'`)
      expect(sql).toContain(`'${WORKFLOW_STAGE.UNIT_SUBMITTED}'`)
      expect(sql).toContain(`'${WORKFLOW_STAGE.AREA_VETTING}'`)
      for (const sigMeta of EXPECTED_5_SIGNATURE_TAGS) {
        expect(sql).toContain(`'${sigMeta.permission}'`)
        expect(sql).toContain(`'${sigMeta.key}'`)
      }
      for (const expected of EXPECTED_FORM_D_FIELDS) {
        expect(sql).toContain(`'${expected.key}'`)
        expect(sql).toContain(`'${expected.label}'`)
      }
    })
  })

  describe('3. buildDynamicFormSchema Validation for All 11 FORM_D Fields', () => {
    it('validates optional R&R / additional disbursement payloads via safeParse and rejects invalid date inputs with validation.invalid_date', async () => {
      const { formDFields } = await collectSeededFormDData()
      const fieldDefs: DynamicFormFieldDefinition[] = formDFields.map((f) => ({
        field_key: String(f.field_key),
        label: String(f.label),
        field_type: String(f.field_type) as DynamicFormFieldDefinition['field_type'],
        is_required: Boolean(f.is_required),
        show_if: (f.show_if as DynamicFormFieldDefinition['show_if']) ?? null,
        options: Array.isArray(f.options) ? (f.options as string[]) : undefined,
      }))

      const schema = buildDynamicFormSchema(fieldDefs)

      // All 11 override fields are optional
      const emptyRes = schema.safeParse({})
      expect(emptyRes.success).toBe(true)

      // Invalid non-empty date string fails with validation.invalid_date
      const invalidDateRes = schema.safeParse({
        SubsistenceGrantAmount: '48000',
        SubsistenceGrantPaymentDate: 'not-a-valid-date',
      })
      expect(invalidDateRes.success).toBe(false)
      if (!invalidDateRes.success) {
        expect(invalidDateRes.error.issues.map((i) => i.path.join('.'))).toEqual([
          'SubsistenceGrantPaymentDate',
        ])
        expect(invalidDateRes.error.issues[0].message).toBe('validation.invalid_date')
      }

      // Full valid R&R / additional disbursement override payload passes safeParse
      const validFullRes = schema.safeParse({
        SubsistenceGrantAmount: '48000',
        SubsistenceGrantPaymentDate: '2026-12-01',
        TransportationCostAmount: '60000',
        TransportationCostPaymentDate: '2026-12-02',
        CattleShedGrantAmount: '30000',
        CattleShedGrantPaymentDate: '2026-12-03',
        ArtisanGrantAmount: '35000',
        ArtisanGrantPaymentDate: '2026-12-04',
        OtherPaymentDetails: 'Special Rehabilitation Package & Solatium',
        OtherPaymentAmount: '520000',
        OtherPaymentDate: '2026-12-05',
      })
      expect(validFullRes.success).toBe(true)
    })
  })

  describe('4. DocxGeneratorEngine Rendering for Form-D-Template.docx with FormDCompensationRegisterResolver', () => {
    it('renders Form-D-Template.docx cleanly from FormDCompensationRegisterResolver output (25+5 tags) with zero leftover template placeholders', async () => {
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
        getFormDContext: vi.fn().mockResolvedValue(buildSampleFormDBatchContext()),
        getFileStoragePath: vi.fn(),
      }

      const resolver = new FormDCompensationRegisterResolver(queryService)
      const resolved = await resolver.resolve('11111111-1111-4111-8111-111111111111', {
        form_data: {
          SubsistenceGrantAmount: '48000',
          SubsistenceGrantPaymentDate: '2026-12-01',
          TransportationCostAmount: '60000',
          TransportationCostPaymentDate: '2026-12-02',
          CattleShedGrantAmount: '30000',
          CattleShedGrantPaymentDate: '2026-12-03',
          ArtisanGrantAmount: '35000',
          ArtisanGrantPaymentDate: '2026-12-04',
          OtherPaymentDetails: 'Special Rehabilitation Package & Solatium',
          OtherPaymentAmount: '520000',
          OtherPaymentDate: '2026-12-05',
        },
      })

      // 4A. Render with all 5 signatures populated
      const signedBuf = DocxGeneratorEngine.generate('Form-D-Template.docx', {
        ...(resolved.fields as Record<string, unknown>),
        ...(resolved.tables as Record<string, unknown>),
        SurveyorSignature: '[SIGNED: Unit Surveyor]',
        ManagerSignature: '[SIGNED: Colliery Manager]',
        AgentSignature: '[SIGNED: Project Agent]',
        AreaLandOfficerSignature: '[SIGNED: Area Land Officer]',
        AreaFinanceManagerSignature: '[SIGNED: Area Finance Manager]',
      })
      expect(Buffer.isBuffer(signedBuf)).toBe(true)
      expect(signedBuf.subarray(0, 2).toString('ascii')).toBe('PK')

      const signedXml = new PizZip(signedBuf).file('word/document.xml')?.asText() ?? ''
      const signedDoc = new DOMParser().parseFromString(signedXml, 'application/xml')
      expect(signedDoc.getElementsByTagName('parsererror')).toHaveLength(0)
      const signedText = signedDoc.documentElement?.textContent ?? ''

      expect(signedText).toContain('AWD/CBA/2026/55 dt. 01/10/2026')
      expect(signedText).toContain('Bimal Kanti Ghosh')
      expect(signedText).toContain('Pandaveswar')
      expect(signedText).toContain('LR 101')
      expect(signedText).toContain('₹48,000.00')
      expect(signedText).toContain('01/12/2026')
      expect(signedText).toContain('₹60,000.00')
      expect(signedText).toContain('₹30,000.00')
      expect(signedText).toContain('₹35,000.00')
      expect(signedText).toContain('Special Rehabilitation Package & Solatium')
      expect(signedText).toContain('₹5,20,000.00')
      expect(signedText).toContain('₹11,93,000.00')
      expect(signedText).toContain('[SIGNED: Unit Surveyor]')
      expect(signedText).toContain('[SIGNED: Colliery Manager]')
      expect(signedText).toContain('[SIGNED: Project Agent]')
      expect(signedText).toContain('[SIGNED: Area Land Officer]')
      expect(signedText).toContain('[SIGNED: Area Finance Manager]')
      expect(signedText.match(/\{[^}]+\}/g) ?? []).toEqual([])

      // 4B. Pre-signature generation also leaves zero unmerged placeholder tags
      const unsignedBuf = DocxGeneratorEngine.generate('Form-D-Template.docx', {
        ...(resolved.fields as Record<string, unknown>),
        ...(resolved.tables as Record<string, unknown>),
      })
      const unsignedXml = new PizZip(unsignedBuf).file('word/document.xml')?.asText() ?? ''
      const unsignedDoc = new DOMParser().parseFromString(unsignedXml, 'application/xml')
      const unsignedText = unsignedDoc.documentElement?.textContent ?? ''
      expect(unsignedText).toContain('AWD/CBA/2026/55 dt. 01/10/2026')
      expect(unsignedText.match(/\{[^}]+\}/g) ?? []).toEqual([])
    })
  })
})
