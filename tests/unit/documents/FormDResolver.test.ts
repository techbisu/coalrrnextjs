import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import PizZip from 'pizzip'
import { FormDCompensationRegisterResolver } from '@/modules/document-engine/application/resolvers/FormDCompensationRegisterResolver'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import {
  FormDBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import { DOCUMENT_TEMPLATES, FORM_D_CONFIG } from '@/core/config/document-engine.config'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { DocxGeneratorEngine } from '@/lib/engines/docx/generator'

function createMockQueryService(): IDocumentQueryService {
  return {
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
    getFileStoragePath: vi.fn(),
  }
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

describe('FormDCompensationRegisterResolver (DI + Batched Query + 25+5 Form-D-Template Keys)', () => {
  let queryService: IDocumentQueryService
  let resolver: FormDCompensationRegisterResolver

  beforeEach(() => {
    vi.clearAllMocks()
    queryService = createMockQueryService()
    resolver = new FormDCompensationRegisterResolver(queryService)
  })

  afterEach(() => {
    vi.resetModules()
  })

  it('throws if IDocumentQueryService is not injected', async () => {
    const uninjected = new FormDCompensationRegisterResolver()
    await expect(uninjected.resolve('ord-001')).rejects.toThrow(
      'QueryService not injected into FormDCompensationRegisterResolver'
    )
  })

  it('delegates to IDocumentQueryService.getFormDContext once per call for UUID and non-UUID IDs and emits all 25+5 Form-D-Template keys', async () => {
    const batch = buildSampleFormDBatchContext()
    vi.mocked(queryService.getFormDContext).mockResolvedValue(batch)

    const uuidResult = await resolver.resolve('11111111-1111-4111-8111-111111111111')
    const codeResult = await resolver.resolve('PAY/KOCP/2026/01')

    expect(queryService.getFormDContext).toHaveBeenCalledTimes(2)
    expect(queryService.getFormDContext).toHaveBeenNthCalledWith(
      1,
      '11111111-1111-4111-8111-111111111111'
    )
    expect(queryService.getFormDContext).toHaveBeenNthCalledWith(2, 'PAY/KOCP/2026/01')

    const expected25TemplateKeys = [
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
    ]
    const expected5SignatureKeys = [
      'SurveyorSignature',
      'ManagerSignature',
      'AgentSignature',
      'AreaLandOfficerSignature',
      'AreaFinanceManagerSignature',
    ]

    for (const key of [...expected25TemplateKeys, ...expected5SignatureKeys]) {
      expect(uuidResult.fields).toHaveProperty(key)
    }

    expect(uuidResult.fields.AwardNoAndDate).toBe('AWD/CBA/2026/55 dt. 01/10/2026')
    expect(uuidResult.fields.AwardeeName).toBe('Bimal Kanti Ghosh')
    expect(uuidResult.fields.MouzaName).toBe('Pandaveswar')
    expect(uuidResult.fields.PlotNo).toBe('LR 101')
    expect(uuidResult.fields.ApprovedArea).toBe('1.7500')
    expect(uuidResult.fields.PurchasedArea).toBe('1.5000')
    expect(uuidResult.fields.RecordedLandOwner).toBe('Bimal Kanti Ghosh')

    expect(uuidResult.fields.LandCompensationAmount).toBe('₹4,50,000.00')
    expect(uuidResult.fields.LandCompensationPaymentDate).toBe('10/11/2026')
    expect(uuidResult.fields.AssetCompensationAmount).toBe('₹50,000.00')
    expect(uuidResult.fields.AssetCompensationPaymentDate).toBe('10/11/2026')
    expect(uuidResult.fields.EmploymentCompensationAmount).toBe('₹0.00')
    expect(uuidResult.fields.EmploymentCompensationPaymentDate).toBe(FORM_D_CONFIG.emptyRefLabel)

    expect(uuidResult.fields.SubsistenceGrantAmount).toBe('₹36,000.00')
    expect(uuidResult.fields.SubsistenceGrantPaymentDate).toBe('10/11/2026')
    expect(uuidResult.fields.TransportationCostAmount).toBe('₹50,000.00')
    expect(uuidResult.fields.TransportationCostPaymentDate).toBe('10/11/2026')
    expect(uuidResult.fields.CattleShedGrantAmount).toBe('₹25,000.00')
    expect(uuidResult.fields.CattleShedGrantPaymentDate).toBe('10/11/2026')
    expect(uuidResult.fields.ArtisanGrantAmount).toBe('₹25,000.00')
    expect(uuidResult.fields.ArtisanGrantPaymentDate).toBe('10/11/2026')
    expect(String(uuidResult.fields.OtherPaymentDetails)).toContain('100% Solatium & 12% Addl Comp')
    expect(String(uuidResult.fields.OtherPaymentDetails)).toContain('Vulnerability Support Allowance')
    expect(uuidResult.fields.OtherPaymentAmount).toBe('₹5,15,000.00')
    expect(uuidResult.fields.OtherPaymentDate).toBe('10/11/2026')
    // 4,50,000 + 50,000 + 36,000 + 50,000 + 25,000 + 25,000 + 5,15,000 = 11,51,000
    expect(uuidResult.fields.TotalCompensationPaid).toBe('₹11,51,000.00')

    expect(uuidResult.fields.PayeePan).toBe('***-****-4321')
    expect(uuidResult.fields.SurveyorSignature).toBe('')
    expect(uuidResult.fields.AreaFinanceManagerSignature).toBe('')
    expect(codeResult.fields.TotalCompensationPaid).toBe('₹11,51,000.00')
  })

  it('decrypts order.bank_details_enc and falls back to claims.form_i_claim.bank_account_number / bank_ifsc masked via maskBankAccount', async () => {
    const encryptedBatch = buildSampleFormDBatchContext()
    vi.mocked(queryService.getFormDContext).mockResolvedValue(encryptedBatch)

    const encResult = await resolver.resolve('11111111-1111-4111-8111-111111111111')
    expect(encResult.fields.BankName).toBe('Punjab National Bank')
    expect(encResult.fields.BankAccountNo).toBe('•••• 5566')
    expect(encResult.fields.IfscCode).toBe('PUNB0123456')

    const claimFallbackBatch = buildSampleFormDBatchContext()
    claimFallbackBatch.order!.bank_details_enc = null
    vi.mocked(queryService.getFormDContext).mockResolvedValue(claimFallbackBatch)

    const fallbackResult = await resolver.resolve('11111111-1111-4111-8111-111111111111')
    expect(fallbackResult.fields.BankName).toBe('Bank of India')
    expect(fallbackResult.fields.BankAccountNo).toBe('•••• 5544')
    expect(fallbackResult.fields.IfscCode).toBe('BKID0009988')
  })

  it('prioritizes context.form_data overrides over DB/config defaults and recalculates TotalCompensationPaid', async () => {
    const batch = buildSampleFormDBatchContext()
    vi.mocked(queryService.getFormDContext).mockResolvedValue(batch)

    const result = await resolver.resolve('AWD/CBA/2026/55', {
      form_data: {
        SubsistenceGrantAmount: '48000',
        SubsistenceGrantPaymentDate: '2026-12-01',
        TransportationCostAmount: '60000',
        TransportationCostPaymentDate: '02/12/2026',
        CattleShedGrantAmount: '30000',
        CattleShedGrantPaymentDate: '03/12/2026',
        ArtisanGrantAmount: '35000',
        ArtisanGrantPaymentDate: '04/12/2026',
        OtherPaymentDetails: 'Special Rehabilitation Package & Solatium',
        OtherPaymentAmount: '520000',
        OtherPaymentDate: '05/12/2026',
      },
    })

    expect(result.fields.SubsistenceGrantAmount).toBe('₹48,000.00')
    expect(result.fields.SubsistenceGrantPaymentDate).toBe('01/12/2026')
    expect(result.fields.TransportationCostAmount).toBe('₹60,000.00')
    expect(result.fields.TransportationCostPaymentDate).toBe('02/12/2026')
    expect(result.fields.CattleShedGrantAmount).toBe('₹30,000.00')
    expect(result.fields.CattleShedGrantPaymentDate).toBe('03/12/2026')
    expect(result.fields.ArtisanGrantAmount).toBe('₹35,000.00')
    expect(result.fields.ArtisanGrantPaymentDate).toBe('04/12/2026')
    expect(result.fields.OtherPaymentDetails).toBe('Special Rehabilitation Package & Solatium')
    expect(result.fields.OtherPaymentAmount).toBe('₹5,20,000.00')
    expect(result.fields.OtherPaymentDate).toBe('05/12/2026')
    // 4,50,000 + 50,000 + 48,000 + 60,000 + 30,000 + 35,000 + 5,20,000 = 11,93,000
    expect(result.fields.TotalCompensationPaid).toBe('₹11,93,000.00')
  })

  it('applies FORM_D_CONFIG.monetaryInLieuDefaultAmount when payroll line marks monetary_in_lieu = true', async () => {
    const batch = buildSampleFormDBatchContext()
    batch.rnrLines = []
    batch.payroll!.compensation_payroll_line[0].monetary_in_lieu = true
    vi.mocked(queryService.getFormDContext).mockResolvedValue(batch)

    const result = await resolver.resolve('PAY/KOCP/2026/01')

    expect(result.fields.EmploymentCompensationAmount).toBe('₹5,00,000.00')
    expect(result.fields.EmploymentCompensationPaymentDate).toBe('10/11/2026')
    // 4,50,000 + 50,000 + 5,00,000 + 5,00,000 (solatium+esc) = 15,00,000
    expect(result.fields.TotalCompensationPaid).toBe('₹15,00,000.00')
  })

  it('returns NOT_FOUND with empty tables and zero fabricated SBI / Colliery Mouza / 101 / 2.0000 / new Date() fallbacks', async () => {
    vi.mocked(queryService.getFormDContext).mockResolvedValue(null)

    const result = await resolver.resolve('missing-form-d-id')

    expect(result.fields.Status).toBe(FORM_D_CONFIG.notFoundStatus)
    expect(result.fields.AwardeeName).toBe(FORM_D_CONFIG.notAvailableLabel)
    expect(result.fields.PayeeName).toBe(FORM_D_CONFIG.notAvailableLabel)
    expect(result.fields.MouzaName).toBe(FORM_D_CONFIG.emptyRefLabel)
    expect(result.fields.PlotNo).toBe(FORM_D_CONFIG.emptyRefLabel)
    expect(result.fields.ApprovedArea).toBe('0.0000')
    expect(result.fields.PurchasedArea).toBe('0.0000')
    expect(result.fields.BankName).toBe(FORM_D_CONFIG.emptyRefLabel)
    expect(result.fields.BankAccountNo).toBe(FORM_D_CONFIG.emptyRefLabel)
    expect(result.fields.IfscCode).toBe(FORM_D_CONFIG.emptyRefLabel)
    expect(result.fields.AwardDate).toBe(FORM_D_CONFIG.emptyRefLabel)
    expect(result.fields.TotalCompensationPaid).toBe(FORM_D_CONFIG.zeroCurrencyLabel)
    expect(result.tables.CompensationRegisterTable).toEqual([])
    expect(result.tables.PlotsTable).toEqual([])

    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('Colliery Mouza')
    expect(serialized).not.toContain('State Bank of India')
    expect(serialized).not.toContain('SBIN0001234')
    expect(serialized).not.toContain('9876')
    expect(serialized).not.toContain('2.0000')
    expect(serialized).not.toContain('"PlotNo":"101"')
  })

  it('catches getFormDContext errors cleanly and returns FORM_D_CONFIG.errorStatus with empty tables', async () => {
    vi.mocked(queryService.getFormDContext).mockRejectedValue(
      new Error('Database timeout while loading Form-D batch')
    )

    const result = await resolver.resolve('ord-err')

    expect(result.fields.Status).toBe(FORM_D_CONFIG.errorStatus)
    expect(result.fields.Error).toBe('Database timeout while loading Form-D batch')
    expect(result.tables.CompensationRegisterTable).toEqual([])
    expect(result.tables.PlotsTable).toEqual([])
  })

  it('registers DOCUMENT_TEMPLATES.FORM_D with DI in ResolverRegistry', () => {
    const registry = new ResolverRegistry(queryService)
    expect(registry.hasResolver(DOCUMENT_TEMPLATES.FORM_D)).toBe(true)
    expect(registry.getResolver(DOCUMENT_TEMPLATES.FORM_D)).toBeInstanceOf(
      FormDCompensationRegisterResolver
    )
  })

  it('renders Form-D-Template.docx cleanly from FormDCompensationRegisterResolver output with zero leftover placeholder tags', async () => {
    const batch = buildSampleFormDBatchContext()
    vi.mocked(queryService.getFormDContext).mockResolvedValue(batch)

    const resolved = await resolver.resolve('11111111-1111-4111-8111-111111111111')
    const mergedPayload = {
      ...(resolved.fields as Record<string, unknown>),
      ...(resolved.tables as Record<string, unknown>),
    }

    const docxBuffer = DocxGeneratorEngine.generate('Form-D-Template.docx', mergedPayload)
    const zip = new PizZip(docxBuffer)
    const xml = zip.file('word/document.xml')?.asText() ?? ''
    const plainText = xml.replace(/<[^>]+>/g, '')

    expect(plainText).toContain('AWD/CBA/2026/55 dt. 01/10/2026')
    expect(plainText).toContain('Bimal Kanti Ghosh')
    expect(plainText).toContain('Pandaveswar')
    expect(plainText).toContain('LR 101')
    expect(plainText).toContain('₹11,51,000.00')
    expect(plainText).not.toMatch(/\{[A-Za-z0-9_]+\}/)
  })

  it('guards UUID columns in PrismaDocumentQueryService.getFormDContext for non-UUID IDs and queries UUID columns for valid UUIDs', async () => {
    vi.resetModules()
    const mockDb = {
      form_d_ledger: { findFirst: vi.fn().mockResolvedValue(null) },
      order: { findFirst: vi.fn().mockResolvedValue(null), findUnique: vi.fn() },
      compensation_payroll: { findFirst: vi.fn().mockResolvedValue(null) },
      form_i_claim: { findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn() },
      acq_proposal: { findFirst: vi.fn().mockResolvedValue(null), findUnique: vi.fn() },
      payroll: { findMany: vi.fn().mockResolvedValue([]) },
      payroll_line: { findMany: vi.fn().mockResolvedValue([]) },
      share_register: { findMany: vi.fn().mockResolvedValue([]) },
      land_owner: { findMany: vi.fn().mockResolvedValue([]) },
      plot_schedule: { findMany: vi.fn().mockResolvedValue([]) },
      mouza: { findMany: vi.fn().mockResolvedValue([]) },
    }
    vi.doMock('@/lib/db', () => ({ db: mockDb }))

    const { PrismaDocumentQueryService } = await import(
      '@/modules/document-engine/infrastructure/persistence/PrismaDocumentQueryService'
    )
    const service = new PrismaDocumentQueryService()

    const nonUuidResult = await service.getFormDContext('PAY/KOCP/2026/01')
    expect(nonUuidResult).toBeNull()

    const ledgerNonUuidWhere = mockDb.form_d_ledger.findFirst.mock.calls[0][0].where.OR
    expect(ledgerNonUuidWhere.some((c: Record<string, unknown>) => 'order_id' in c)).toBe(false)

    const orderNonUuidWhere = mockDb.order.findFirst.mock.calls[0][0].where.OR
    expect(orderNonUuidWhere.some((c: Record<string, unknown>) => 'order_id' in c)).toBe(false)

    const payrollNonUuidWhere = mockDb.compensation_payroll.findFirst.mock.calls[0][0].where.OR
    expect(payrollNonUuidWhere.some((c: Record<string, unknown>) => 'proposal_id' in c)).toBe(false)

    const proposalNonUuidWhere = mockDb.acq_proposal.findFirst.mock.calls[0][0].where.OR
    expect(proposalNonUuidWhere.some((c: Record<string, unknown>) => 'proposal_id' in c)).toBe(false)

    const validUuid = '11111111-1111-4111-8111-111111111111'
    await service.getFormDContext(validUuid)

    const ledgerUuidWhere = mockDb.form_d_ledger.findFirst.mock.calls[1][0].where.OR
    expect(ledgerUuidWhere.some((c: Record<string, unknown>) => c.order_id === validUuid)).toBe(true)

    const orderUuidWhere = mockDb.order.findFirst.mock.calls[1][0].where.OR
    expect(orderUuidWhere.some((c: Record<string, unknown>) => c.order_id === validUuid)).toBe(true)
  })
})
