import fs from 'fs'
import path from 'path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { FormXResolver } from '@/modules/document-engine/application/resolvers/FormXResolver'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import {
  FormXBatchContext,
  IDocumentQueryService,
} from '@/modules/document-engine/application/queries/IDocumentQueryService'
import {
  DOCUMENT_TEMPLATES,
  FORM_X_CONFIG,
  FORM_X_DEFAULTS,
} from '@/core/config/document-engine.config'
import { disbursementConfig } from '@/core/config/disbursement.config'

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
    getFormXContext: vi.fn(),
    getFileStoragePath: vi.fn(),
  }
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
      quota_total_at_appointment: 10,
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

describe('FormXResolver (DI + Batched Query + 13+7 Form-X-Template Keys)', () => {
  let queryService: IDocumentQueryService
  let resolver: FormXResolver

  beforeEach(() => {
    vi.clearAllMocks()
    queryService = createMockQueryService()
    resolver = new FormXResolver(queryService)
  })

  afterEach(() => {
    vi.resetModules()
  })

  it('contains zero direct @/lib/db imports, zero db.* calls, zero silent catch {}, and zero hardcoded fallbacks in FormXResolver.ts', () => {
    const resolverSource = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/modules/document-engine/application/resolvers/FormXResolver.ts'
      ),
      'utf8'
    )

    expect(resolverSource).not.toMatch(/from\s+['"]@\/lib\/db['"]/)
    expect(resolverSource).not.toMatch(/\bdb\./)
    expect(resolverSource).not.toContain('formatDDMMYYYY')
    expect(resolverSource).not.toMatch(/catch\s*\{\s*\}/)
    expect(resolverSource).not.toContain('area_name')
    expect(resolverSource).not.toContain('proj_name')
    expect(resolverSource).not.toContain('mine_name')
    expect(resolverSource).not.toContain("'Area Name'")
    expect(resolverSource).not.toContain("'Colliery Name'")
    expect(resolverSource).not.toContain("'Unit / Colliery'")
    expect(resolverSource).not.toContain("'AWARD/PENDING'")
    expect(resolverSource).not.toContain("'Board Approval'")
    expect(resolverSource).not.toContain('new Date(')
  })

  it('throws if IDocumentQueryService is not injected', async () => {
    const uninjected = new FormXResolver()
    await expect(
      uninjected.resolve('11111111-1111-4111-8111-111111111111')
    ).rejects.toThrow('QueryService not injected into FormXResolver')
  })

  it('delegates to IDocumentQueryService.getFormXContext once per resolve() call for UUID and non-UUID IDs and emits all 13+7 Form-X keys', async () => {
    const batch = buildSampleFormXBatchContext()
    vi.mocked(queryService.getFormXContext).mockResolvedValue(batch)

    const uuidResult = await resolver.resolve('11111111-1111-4111-8111-111111111111')
    const empCodeResult = await resolver.resolve('EMP/KOCP/2026/001')
    const propCodeResult = await resolver.resolve('PROP/KOCP/2026/01')

    expect(queryService.getFormXContext).toHaveBeenCalledTimes(3)
    expect(queryService.getFormXContext).toHaveBeenNthCalledWith(
      1,
      '11111111-1111-4111-8111-111111111111'
    )
    expect(queryService.getFormXContext).toHaveBeenNthCalledWith(2, 'EMP/KOCP/2026/001')
    expect(queryService.getFormXContext).toHaveBeenNthCalledWith(3, 'PROP/KOCP/2026/01')

    const expected13DataKeys = [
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
    ]
    const expected7SignatureKeys = [
      'LandClerkSignature',
      'SurveyorSignature',
      'ManagerSignature',
      'AgentSignature',
      'AreaLandOfficerSignature',
      'AreaPersonnelManagerSignature',
      'AMPCDESignature',
    ]

    for (const key of [...expected13DataKeys, ...expected7SignatureKeys]) {
      expect(uuidResult.fields).toHaveProperty(key)
    }

    expect(uuidResult.fields.AreaName).toBe('Kunustoria Area')
    expect(uuidResult.fields.ProjectName).toBe('Kunustoria OCP')
    expect(uuidResult.fields.EmploymentProposalRefNo).toBe('EMP/KOCP/2026/001')
    expect(uuidResult.fields.EmploymentProposalDate).toBe('06/11/2025')
    expect(uuidResult.fields.NomineeName).toBe('Subir Kumar Das')
    expect(uuidResult.fields.ApprovedLandArea).toBe('24.5000')
    expect(uuidResult.fields.ApprovedEmploymentCount).toBe('12')
    expect(uuidResult.fields.ApprovalReference).toBe('CIL/BRD/2025/412')
    expect(uuidResult.fields.ApprovalDate).toBe('15/03/2025')
    expect(uuidResult.fields.EmploymentsAlreadyOffered).toBe('3')
    expect(uuidResult.fields.CurrentEmploymentSerialNo).toBe('4')
    expect(uuidResult.fields.RemainingEmploymentCount).toBe('8')
    expect(uuidResult.fields.Remarks).toBe(FORM_X_CONFIG.defaultRemarks)
    expect(uuidResult.fields.Status).toBe(FORM_X_CONFIG.resolvedStatus)

    for (const sigKey of expected7SignatureKeys) {
      expect(uuidResult.fields[sigKey]).toBe('')
    }

    expect(empCodeResult.fields.RemainingEmploymentCount).toBe('8')
    expect(propCodeResult.fields.ProjectName).toBe('Kunustoria OCP')
    expect(uuidResult.tables).toEqual({})
  })

  it('derives quota arithmetic accurately across projectApproval, project, and proposal fallbacks and clamps RemainingEmploymentCount >= 0', async () => {
    // 1. Project fallback when projectApproval is null (uses Math.floor(area / acresPerEmploymentNorm) when emp_sanctioned is null)
    const fallbackBatch = buildSampleFormXBatchContext()
    fallbackBatch.projectApproval = null
    fallbackBatch.project!.total_approved_area = 11.5
    fallbackBatch.project!.total_emp_sanctioned = null
    fallbackBatch.project!.total_emp_completed = 4
    fallbackBatch.jobConsumedCount = 2 // max(2, 4) = 4
    fallbackBatch.application!.job_serial_no = null // defaults to 4 + 1 = 5
    vi.mocked(queryService.getFormXContext).mockResolvedValue(fallbackBatch)

    const fallbackRes = await resolver.resolve('EMP/KOCP/2026/001')

    expect(fallbackRes.fields.ApprovedLandArea).toBe('11.5000')
    // Math.floor(11.5 / 2) = 5
    expect(fallbackRes.fields.ApprovedEmploymentCount).toBe('5')
    expect(fallbackRes.fields.EmploymentsAlreadyOffered).toBe('4')
    expect(fallbackRes.fields.CurrentEmploymentSerialNo).toBe('5')
    // Math.max(0, 5 - 4 - 1) = 0
    expect(fallbackRes.fields.RemainingEmploymentCount).toBe('0')
    expect(fallbackRes.fields.ApprovalReference).toBe('CMD/APPR/2026/09')
    expect(fallbackRes.fields.ApprovalDate).toBe(FORM_X_CONFIG.emptyRefLabel)

    // 2. Over-consumed quota clamps at 0 (never negative)
    const overBatch = buildSampleFormXBatchContext()
    overBatch.projectApproval!.emp_sanc = 3
    overBatch.jobConsumedCount = 5
    vi.mocked(queryService.getFormXContext).mockResolvedValue(overBatch)

    const overRes = await resolver.resolve('EMP/KOCP/2026/001')
    expect(overRes.fields.RemainingEmploymentCount).toBe('0')
  })

  it('prioritizes context.form_data overrides and recalculates RemainingEmploymentCount when EmploymentsAlreadyOffered is overridden', async () => {
    const batch = buildSampleFormXBatchContext()
    vi.mocked(queryService.getFormXContext).mockResolvedValue(batch)

    const overridden = await resolver.resolve('11111111-1111-4111-8111-111111111111', {
      form_data: {
        ApprovalReference: 'ECL/BOARD/398/2026',
        ApprovalDate: '2026-09-25',
        EmploymentsAlreadyOffered: 5,
        CurrentEmploymentSerialNo: 6,
        Remarks: 'Verified with Area Register Vol-III Page 14',
      },
    })

    expect(overridden.fields.ApprovalReference).toBe('ECL/BOARD/398/2026')
    expect(overridden.fields.ApprovalDate).toBe('25/09/2026')
    expect(overridden.fields.EmploymentsAlreadyOffered).toBe('5')
    expect(overridden.fields.CurrentEmploymentSerialNo).toBe('6')
    // ApprovedEmploymentCount = 12, EmploymentsAlreadyOffered = 5 -> 12 - 5 - 1 = 6
    expect(overridden.fields.RemainingEmploymentCount).toBe('6')
    expect(overridden.fields.Remarks).toBe('Verified with Area Register Vol-III Page 14')

    // Explicit 0 override works, while blank strings do not clobber DB counts
    const zeroOverride = await resolver.resolve('11111111-1111-4111-8111-111111111111', {
      form_data: {
        ApprovalDate: '28/09/2026',
        EmploymentsAlreadyOffered: 0,
        CurrentEmploymentSerialNo: '',
      },
    })
    expect(zeroOverride.fields.ApprovalDate).toBe('28/09/2026')
    expect(zeroOverride.fields.EmploymentsAlreadyOffered).toBe('0')
    expect(zeroOverride.fields.CurrentEmploymentSerialNo).toBe('4')
    expect(zeroOverride.fields.RemainingEmploymentCount).toBe('11')
  })

  it('returns NOT_FOUND with FORM_X_CONFIG.emptyRefLabel defaults and zero fabricated fallbacks when no batch is found', async () => {
    vi.mocked(queryService.getFormXContext).mockResolvedValue(null)

    const result = await resolver.resolve('missing-form-x-id')

    expect(result.fields.Status).toBe(FORM_X_CONFIG.notFoundStatus)
    expect(result.fields.AreaName).toBe(FORM_X_CONFIG.emptyRefLabel)
    expect(result.fields.ProjectName).toBe(FORM_X_CONFIG.emptyRefLabel)
    expect(result.fields.EmploymentProposalRefNo).toBe(FORM_X_CONFIG.emptyRefLabel)
    expect(result.fields.EmploymentProposalDate).toBe(FORM_X_CONFIG.emptyRefLabel)
    expect(result.fields.NomineeName).toBe(FORM_X_CONFIG.emptyRefLabel)
    expect(result.fields.ApprovedLandArea).toBe('0.0000')
    expect(result.fields.ApprovedEmploymentCount).toBe('0')
    expect(result.fields.ApprovalReference).toBe(FORM_X_CONFIG.defaultApprovalReference)
    expect(result.fields.ApprovalDate).toBe(FORM_X_CONFIG.emptyRefLabel)
    expect(result.fields.EmploymentsAlreadyOffered).toBe('0')
    expect(result.fields.CurrentEmploymentSerialNo).toBe('0')
    expect(result.fields.RemainingEmploymentCount).toBe('0')
    expect(result.fields.Remarks).toBe(FORM_X_DEFAULTS.defaultRemarks)
    expect(result.tables).toEqual({})

    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('Area Name')
    expect(serialized).not.toContain('Colliery Name')
    expect(serialized).not.toContain('Unit / Colliery')
    expect(serialized).not.toContain('Board Approval')
    expect(serialized).not.toContain('AWARD/PENDING')
  })

  it('catches getFormXContext errors cleanly and returns FORM_X_CONFIG.errorStatus without leaking stack traces', async () => {
    vi.mocked(queryService.getFormXContext).mockRejectedValue(
      new Error('Database timeout while loading Form-X batch')
    )

    const result = await resolver.resolve('err-id')

    expect(result.fields.Status).toBe(FORM_X_CONFIG.errorStatus)
    expect(result.fields.Error).toBe('Database timeout while loading Form-X batch')
    expect(String(result.fields.Error)).not.toContain('at ')
    expect(result.tables).toEqual({})
  })

  it('registers DOCUMENT_TEMPLATES.FORM_X with DI in ResolverRegistry and exports formXResolver from document-engine.di.ts', async () => {
    const registry = new ResolverRegistry(queryService)
    expect(registry.hasResolver(DOCUMENT_TEMPLATES.FORM_X)).toBe(true)
    const registered = registry.getResolver(DOCUMENT_TEMPLATES.FORM_X)
    expect(registered).toBeInstanceOf(FormXResolver)

    const batch = buildSampleFormXBatchContext()
    vi.mocked(queryService.getFormXContext).mockResolvedValue(batch)
    const resolved = await registered.resolve('EMP/KOCP/2026/001')
    expect(queryService.getFormXContext).toHaveBeenCalledTimes(1)
    expect(resolved.fields.Status).toBe(FORM_X_CONFIG.resolvedStatus)

    vi.resetModules()
    vi.doMock('@/lib/db', () => ({ db: {} }))
    vi.doMock('@/infrastructure/di/modules/land.di', () => ({ claimRepository: {} }))
    vi.doMock('@/infrastructure/di/modules/file.di', () => ({
      storageProvider: { name: 'LOCAL' },
    }))
    vi.doMock('@/core/document-requirement/DocumentSignatureRequirementResolver', () => ({
      documentSignatureRequirementResolver: {},
    }))

    const diModule = await import('@/infrastructure/di/modules/document-engine.di')
    const { FormXResolver: ReloadedFormXResolver } = await import(
      '@/modules/document-engine/application/resolvers/FormXResolver'
    )
    expect(diModule.formXResolver).toBeInstanceOf(ReloadedFormXResolver)
  })

  it('guards UUID columns in PrismaDocumentQueryService.getFormXContext on non-UUID IDs and batches all 8 tables on valid hits', async () => {
    vi.resetModules()
    const mockDb = {
      application: { findFirst: vi.fn().mockResolvedValue(null) },
      acq_proposal: { findFirst: vi.fn().mockResolvedValue(null) },
      project: { findUnique: vi.fn().mockResolvedValue(null) },
      projAprv: { findFirst: vi.fn().mockResolvedValue(null) },
      entitlement_ledger: { count: vi.fn().mockResolvedValue(0) },
    }
    vi.doMock('@/lib/db', () => ({ db: mockDb }))

    const { PrismaDocumentQueryService } = await import(
      '@/modules/document-engine/infrastructure/persistence/PrismaDocumentQueryService'
    )
    const service = new PrismaDocumentQueryService()

    const nonUuidMissing = await service.getFormXContext('EMP/KOCP/2026/001')
    expect(nonUuidMissing).toBeNull()

    const appNonUuidOr = mockDb.application.findFirst.mock.calls[0][0].where.OR
    expect(appNonUuidOr.some((c: Record<string, unknown>) => 'application_id' in c)).toBe(false)
    expect(appNonUuidOr.some((c: Record<string, unknown>) => 'pool_id' in c)).toBe(false)
    expect(appNonUuidOr.some((c: Record<string, unknown>) => c.application_code === 'EMP/KOCP/2026/001')).toBe(true)

    const propNonUuidOr = mockDb.acq_proposal.findFirst.mock.calls[0][0].where.OR
    expect(propNonUuidOr.some((c: Record<string, unknown>) => 'proposal_id' in c)).toBe(false)
    expect(propNonUuidOr.some((c: Record<string, unknown>) => c.proposal_no === 'EMP/KOCP/2026/001')).toBe(true)

    // Now test UUID lookup with hydrated application + proposal + projAprv + entitlement_ledger
    const validAppUuid = '11111111-1111-4111-8111-111111111111'
    const validProposalUuid = '33333333-3333-4333-8333-333333333333'
    mockDb.application.findFirst.mockResolvedValueOnce({
      application_id: validAppUuid,
      application_code: 'EMP/KOCP/2026/001',
      proj_cd: 'KOCP',
      pool_id: '22222222-2222-4222-8222-222222222222',
      nominee_name: 'Subir Kumar Das',
      job_serial_no: 4,
      job_serial_code: 'JOB/KOCP/004',
      quota_total_at_appointment: 10,
      entry_ts: BigInt(1762416000),
      proposal_details: null,
      form_v_data: { NomineeName: 'Subir Kumar Das' },
      project: {
        projCd: 'KOCP',
        projNm: 'Kunustoria OCP',
        totalApprovedArea: 20,
        totalEmpSanctioned: 10,
        totalEmpCompleted: 2,
        project_mines: [
          {
            proj_cd: 'KOCP',
            mine_cd: 'KOCP-MINE',
            is_primary: true,
            mine: {
              mine_cd: 'KOCP-MINE',
              mine_en: 'Kunustoria Colliery',
              area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
            },
          },
        ],
      },
      nominee_pool: {
        pool_id: '22222222-2222-4222-8222-222222222222',
        proj_cd: 'KOCP',
        pooled_acreage: 2.5,
        status: 'APPLICATION_SUBMITTED',
        nominee_pool_contribution: [
          { share_register: { proposal_id: validProposalUuid } },
        ],
      },
    })
    mockDb.acq_proposal.findFirst.mockResolvedValueOnce({
      proposal_id: validProposalUuid,
      proposal_no: 'PROP/KOCP/2026/01',
      proj_cd: 'KOCP',
      tot_aprv_area: 18,
      tot_acq_area: 12,
      proposal_dt: new Date('2026-01-10'),
      cmd_admin_approval_ref: 'CMD/APPR/2026/09',
      pr_scheme_ref_no: 'PR/KOCP/2025/02',
      area: { area_cd: 'KUNUSTORIA', area_en: 'Kunustoria Area' },
      mine: { mine_cd: 'KOCP-MINE', mine_en: 'Kunustoria Colliery', area: null },
    })
    mockDb.projAprv.findFirst.mockResolvedValueOnce({
      aprvCd: BigInt(9001),
      projCd: 'KOCP',
      aprvArea: 24.5,
      empSanc: 12,
      aprvRefNo: 'CIL/BRD/2025/412',
      aprvDt: new Date('2025-03-15'),
    })
    mockDb.entitlement_ledger.count.mockResolvedValueOnce(3)

    const uuidResult = await service.getFormXContext(validAppUuid)
    expect(uuidResult).not.toBeNull()
    expect(uuidResult?.project?.proj_nm).toBe('Kunustoria OCP')
    expect(uuidResult?.projectApproval?.aprv_ref_no).toBe('CIL/BRD/2025/412')
    expect(uuidResult?.proposal?.area?.area_en).toBe('Kunustoria Area')
    expect(uuidResult?.jobConsumedCount).toBe(3)

    const appUuidOr = mockDb.application.findFirst.mock.calls[1][0].where.OR
    expect(appUuidOr.some((c: Record<string, unknown>) => c.application_id === validAppUuid)).toBe(true)
    expect(appUuidOr.some((c: Record<string, unknown>) => c.pool_id === validAppUuid)).toBe(true)

    expect(mockDb.projAprv.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { projCd: 'KOCP', isActive: true, delTs: null },
      })
    )
    expect(mockDb.entitlement_ledger.count).toHaveBeenCalledWith({
      where: {
        proj_cd: 'KOCP',
        delta_type: disbursementConfig.entitlementDeltaTypes.JOB_CONSUMED,
      },
    })
  })
})
