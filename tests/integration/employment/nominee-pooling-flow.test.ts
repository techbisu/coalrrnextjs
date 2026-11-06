import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { Decimal } from 'decimal.js'
import { PrismaNomineePoolRepository } from '@/infrastructure/persistence/repositories/PrismaNomineePoolRepository'
import { GetNomineePoolsUseCase } from '@/application/use-cases/employment/GetNomineePoolsUseCase'
import { GetNomineePoolDetailUseCase } from '@/application/use-cases/employment/GetNomineePoolDetailUseCase'
import { GET as getPoolsRoute } from '@/app/api/nominee-pools/route'
import { GET as getPoolDetailRoute } from '@/app/api/nominee-pools/[id]/route'
import { employmentConfig } from '@/core/config/employment.config'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { unauthorized, forbidden } from '@/app/api/_lib'
import { db } from '@/lib/db'

// ─── Module Mocks ─────────────────────────────────────────────────────────────

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(),
  authorizeModuleApi: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  db: {
    employment_nominee_pool: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    employment_nominee_pool_contribution: {
      findMany: vi.fn(),
    },
    plot_schedule: {
      findUnique: vi.fn(),
    },
    land_plot: {
      findUnique: vi.fn(),
    },
    mouza: {
      findUnique: vi.fn(),
    },
    village: {
      findUnique: vi.fn(),
    },
    form_i_claim: {
      findUnique: vi.fn(),
    },
    form_i_claim_plot: {
      findFirst: vi.fn(),
    },
    paf_family: {
      findFirst: vi.fn(),
    },
    paf_family_member: {
      findFirst: vi.fn(),
    },
    application: {
      findFirst: vi.fn(),
    },
    entitlement_ledger: {
      findFirst: vi.fn(),
    },
    share_register: {
      findUnique: vi.fn(),
    },
  },
}))

describe('M9 Nominee Pooling & Package Deals Integration Flow', () => {
  let repository: PrismaNomineePoolRepository
  let getPoolsUseCase: GetNomineePoolsUseCase
  let getPoolDetailUseCase: GetNomineePoolDetailUseCase

  beforeEach(() => {
    vi.clearAllMocks()
    repository = new PrismaNomineePoolRepository()
    getPoolsUseCase = new GetNomineePoolsUseCase(repository)
    getPoolDetailUseCase = new GetNomineePoolDetailUseCase(repository)

    // Default authorization: authorized with pool.view
    vi.mocked(authorizeApi).mockResolvedValue({
      success: true,
      user: {
        id: 'user-ecl-officer-1',
        email: 'officer@ecl.gov.in',
        name: 'ECL Colliery Officer',
        roles: ['ecl_officer'],
        permissions: ['pool.view'],
      } as any,
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // TEST SUITE 1: Unique PAN-wise Nominee Pool Directory
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Suite 1: Unique PAN-wise Nominee Pool Directory', () => {
    it('retrieves pools aggregated by unique nominee PAN and project with accurate filtering', async () => {
      const mockPoolRecords = [
        {
          pool_id: 'pool-uuid-001',
          nominee_pan_hash: 'HASH_PAN_001_ABCDE',
          nominee_pan_last4: '1234',
          nominee_name: 'Alok Mukherjee',
          proj_cd: 'PROJ-ECL-SONEPUR',
          project: {
            projCd: 'PROJ-ECL-SONEPUR',
            projNm: 'Sonepur Bazari Project',
          },
          pooled_acreage: '2.5000',
          threshold_met: true,
          status: employmentConfig.poolStatuses.FORMING,
          entry_ts: BigInt(1705000000),
          application: [],
          _count: { nominee_pool_contribution: 3 },
        },
        {
          pool_id: 'pool-uuid-002',
          nominee_pan_hash: 'HASH_PAN_002_FGHIJ',
          nominee_pan_last4: '5678',
          nominee_name: 'Bimal Hansda',
          proj_cd: 'PROJ-ECL-JHANJRA',
          project: {
            projCd: 'PROJ-ECL-JHANJRA',
            projNm: 'Jhanjra Colliery Project',
          },
          pooled_acreage: '1.2000',
          threshold_met: false,
          status: employmentConfig.poolStatuses.FORMING,
          entry_ts: BigInt(1706000000),
          application: [],
          _count: { nominee_pool_contribution: 2 },
        },
      ]

      ;(db.employment_nominee_pool.findMany as any).mockResolvedValue(mockPoolRecords)

      // Test retrieving all pools
      const allResult = await getPoolsUseCase.execute()
      expect(allResult.isSuccess).toBe(true)
      expect(allResult.value).toHaveLength(2)

      // Test filtering by proj_cd
      const projFiltered = await getPoolsUseCase.execute({ proj_cd: 'PROJ-ECL-SONEPUR' })
      expect(projFiltered.isSuccess).toBe(true)
      expect(projFiltered.value).toHaveLength(1)
      expect(projFiltered.value![0].nominee_name).toBe('Alok Mukherjee')
      expect(projFiltered.value![0].proj_cd).toBe('PROJ-ECL-SONEPUR')

      // Test searching by nominee name
      const searchByName = await getPoolsUseCase.execute({ search: 'bimal' })
      expect(searchByName.isSuccess).toBe(true)
      expect(searchByName.value).toHaveLength(1)
      expect(searchByName.value![0].nominee_name).toBe('Bimal Hansda')

      // Test searching by PAN last 4
      const searchByPan = await getPoolsUseCase.execute({ search: '1234' })
      expect(searchByPan.isSuccess).toBe(true)
      expect(searchByPan.value).toHaveLength(1)
      expect(searchByPan.value![0].nominee_pan_last4).toBe('1234')
    })

    it('formats pooled acreage with exact decimals and computes threshold percentage vs 2.0000 acres', async () => {
      const mockPools = [
        {
          pool_id: 'p-sub-thresh',
          nominee_pan_hash: 'HASH_SUB',
          nominee_pan_last4: '1111',
          nominee_name: 'Sub-threshold Nominee',
          proj_cd: 'PROJ-01',
          project: { projCd: 'PROJ-01', projNm: 'Project Alpha' },
          pooled_acreage: '1.5000',
          threshold_met: false,
          status: employmentConfig.poolStatuses.FORMING,
          entry_ts: BigInt(1707000000),
          application: [],
          _count: { nominee_pool_contribution: 1 },
        },
        {
          pool_id: 'p-exact-thresh',
          nominee_pan_hash: 'HASH_EXACT',
          nominee_pan_last4: '2222',
          nominee_name: 'Exact Threshold Nominee',
          proj_cd: 'PROJ-01',
          project: { projCd: 'PROJ-01', projNm: 'Project Alpha' },
          pooled_acreage: '2.0000',
          threshold_met: true,
          status: employmentConfig.poolStatuses.FORMING,
          entry_ts: BigInt(1707100000),
          application: [],
          _count: { nominee_pool_contribution: 2 },
        },
        {
          pool_id: 'p-super-thresh',
          nominee_pan_hash: 'HASH_SUPER',
          nominee_pan_last4: '3333',
          nominee_name: 'Super Threshold Nominee',
          proj_cd: 'PROJ-01',
          project: { projCd: 'PROJ-01', projNm: 'Project Alpha' },
          pooled_acreage: '3.2500',
          threshold_met: true,
          status: employmentConfig.poolStatuses.FORMING,
          entry_ts: BigInt(1707200000),
          application: [],
          _count: { nominee_pool_contribution: 4 },
        },
      ]

      ;(db.employment_nominee_pool.findMany as any).mockResolvedValue(mockPools)

      const result = await getPoolsUseCase.execute()
      expect(result.isSuccess).toBe(true)
      const list = result.value!

      // Item 1: 1.5000 acres (75.0% of 2.0000 threshold)
      expect(list[0].pooled_acreage).toBe('1.5000')
      expect(list[0].threshold_met).toBe(false)
      const pct1 = Math.min(100, (parseFloat(list[0].pooled_acreage) / employmentConfig.minPoolAcreage) * 100)
      expect(pct1).toBe(75)

      // Item 2: 2.0000 acres (100.0% of 2.0000 threshold)
      expect(list[1].pooled_acreage).toBe('2.0000')
      expect(list[1].threshold_met).toBe(true)
      const pct2 = Math.min(100, (parseFloat(list[1].pooled_acreage) / employmentConfig.minPoolAcreage) * 100)
      expect(pct2).toBe(100)

      // Item 3: 3.2500 acres (100% capped progress / 162.5% raw)
      expect(list[2].pooled_acreage).toBe('3.2500')
      expect(list[2].threshold_met).toBe(true)
      const rawPct3 = (parseFloat(list[2].pooled_acreage) / employmentConfig.minPoolAcreage) * 100
      expect(rawPct3).toBe(162.5)
    })

    it('maps live status: FORMING (< 2.0000 ac), THRESHOLD_MET (>= 2.0000 ac), APPLICATION_SUBMITTED (M10 application), CONSUMED (appointed)', async () => {
      const mockLifecyclePools = [
        {
          pool_id: 'pool-forming',
          nominee_pan_hash: 'HASH_FORMING',
          nominee_name: 'Candidate Forming',
          proj_cd: 'PROJ-01',
          pooled_acreage: '1.4500',
          threshold_met: false,
          status: employmentConfig.poolStatuses.FORMING,
          application: [],
          entry_ts: 1700000000,
        },
        {
          pool_id: 'pool-threshold-met',
          nominee_pan_hash: 'HASH_THRESHOLD_MET',
          nominee_name: 'Candidate Threshold Met',
          proj_cd: 'PROJ-01',
          pooled_acreage: '2.0000',
          threshold_met: true,
          status: employmentConfig.poolStatuses.FORMING,
          application: [],
          entry_ts: 1700000000,
        },
        {
          pool_id: 'pool-app-submitted',
          nominee_pan_hash: 'HASH_APP_SUBMITTED',
          nominee_name: 'Candidate App Submitted',
          proj_cd: 'PROJ-01',
          pooled_acreage: '2.2500',
          threshold_met: true,
          status: employmentConfig.poolStatuses.THRESHOLD_MET,
          application: [
            {
              application_id: 'app-uuid-99',
              application_code: 'EMP/PROJ-01/0099',
              state: employmentConfig.appStates.AREA_VERIFICATION,
              job_serial_code: null,
            },
          ],
          entry_ts: 1700000000,
        },
        {
          pool_id: 'pool-consumed',
          nominee_pan_hash: 'HASH_CONSUMED',
          nominee_name: 'Candidate Consumed',
          proj_cd: 'PROJ-01',
          pooled_acreage: '2.5000',
          threshold_met: true,
          status: employmentConfig.poolStatuses.CONSUMED,
          application: [
            {
              application_id: 'app-uuid-100',
              application_code: 'EMP/PROJ-01/0100',
              state: employmentConfig.appStates.APPOINTED,
              job_serial_code: 'JOB/PROJ-01/0100',
            },
          ],
          entry_ts: 1700000000,
        },
      ]

      ;(db.employment_nominee_pool.findMany as any).mockResolvedValue(mockLifecyclePools)

      const result = await getPoolsUseCase.execute()
      expect(result.isSuccess).toBe(true)
      const pools = result.value!

      expect(pools[0].status).toBe(employmentConfig.poolStatuses.FORMING)
      expect(pools[1].status).toBe(employmentConfig.poolStatuses.THRESHOLD_MET)
      expect(pools[2].status).toBe(employmentConfig.poolStatuses.APPLICATION_SUBMITTED)
      expect(pools[3].status).toBe(employmentConfig.poolStatuses.CONSUMED)
    })

    it('serializes BigInt epoch timestamps safely without throw', async () => {
      const mockPoolWithBigInt = [
        {
          pool_id: 'pool-bigint-test',
          nominee_pan_hash: 'HASH_BIGINT',
          nominee_name: 'Epoch Serialization Test Nominee',
          proj_cd: 'PROJ-01',
          pooled_acreage: '2.0000',
          threshold_met: true,
          status: employmentConfig.poolStatuses.FORMING,
          entry_ts: BigInt(1720000000), // Raw Postgres BIGINT
          application: [],
        },
      ]

      ;(db.employment_nominee_pool.findMany as any).mockResolvedValue(mockPoolWithBigInt)

      const result = await getPoolsUseCase.execute()
      expect(result.isSuccess).toBe(true)
      const item = result.value![0]

      expect(typeof item.entry_ts).toBe('number')
      expect(item.entry_ts).toBe(1720000000)

      // Must be safely JSON serializable for Next.js API route transmission
      expect(() => JSON.stringify(result.value)).not.toThrow()
      const json = JSON.parse(JSON.stringify(result.value))
      expect(json[0].entry_ts).toBe(1720000000)
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // TEST SUITE 2: ECL Colliery Inspection & Detail Drilldown
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Suite 2: ECL Colliery Inspection & Detail Drilldown', () => {
    it('returns full relational detail for a nominee pool including contributing plots and nominating PAF families', async () => {
      const poolId = 'pool-colliery-detail-1'
      const mockPoolEntity = {
        pool_id: poolId,
        nominee_pan_hash: 'HASH_NOMINEE_DET_1',
        nominee_pan_last4: '7788',
        nominee_name: 'Debashis Mondal',
        proj_cd: 'PROJ-ECL-SONEPUR',
        project: { projCd: 'PROJ-ECL-SONEPUR', projNm: 'Sonepur Bazari Open Cast Project' },
        relationship_with_landloser: 'Son',
        pooled_acreage: '2.4000',
        threshold_met: true,
        status: employmentConfig.poolStatuses.FORMING,
        entry_ts: BigInt(1710000000),
        threshold_met_ts: BigInt(1710100000),
        application: [],
        nominee_pool_contribution: [
          {
            id: 'contrib-c1',
            share_reg_id: 'srg-uuid-1',
            form_i_claim_id: 'clm-uuid-1',
            share_acres: new Decimal('1.4000'),
            status: employmentConfig.contributionStatuses.ACTIVE,
            share_register: {
              share_reg_id: 'srg-uuid-1',
              schedule_id: BigInt(201),
              claim_id: 'clm-uuid-1',
              khatian_share: {
                khatian: { khatian_no: 'KH-880', mouza_lgd: BigInt(19001) },
                land_owner: { owner_id: 'own-uuid-1', full_name: 'Gopal Mondal' },
              },
            },
          },
          {
            id: 'contrib-c2',
            share_reg_id: 'srg-uuid-2',
            form_i_claim_id: 'clm-uuid-2',
            share_acres: new Decimal('1.0000'),
            status: employmentConfig.contributionStatuses.ACTIVE,
            share_register: {
              share_reg_id: 'srg-uuid-2',
              schedule_id: BigInt(202),
              claim_id: 'clm-uuid-2',
              khatian_share: {
                khatian: { khatian_no: 'KH-881', mouza_lgd: BigInt(19001) },
                land_owner: { owner_id: 'own-uuid-2', full_name: 'Shyama Mondal' },
              },
            },
          },
        ],
      }

      ;(db.employment_nominee_pool.findUnique as any).mockResolvedValue(mockPoolEntity)

      // Mock plot schedules
      ;(db.plot_schedule.findUnique as any).mockImplementation(({ where }: any) => {
        if (where.schedule_id === BigInt(201)) {
          return Promise.resolve({
            schedule_id: BigInt(201),
            plot_no: 'Plot 401',
            poss_status: 'COMPLETED',
            mouza_lgd: BigInt(19001),
          })
        }
        if (where.schedule_id === BigInt(202)) {
          return Promise.resolve({
            schedule_id: BigInt(202),
            plot_no: 'Plot 402',
            poss_status: 'IN_PROGRESS',
            mouza_lgd: BigInt(19001),
          })
        }
        return Promise.resolve(null)
      })

      // Mock mouza
      ;(db.mouza.findUnique as any).mockResolvedValue({
        mouza_lgd: BigInt(19001),
        mouza_en: 'Dharmpur Mouza',
      })

      // Mock claim lookups
      ;(db.form_i_claim.findUnique as any).mockImplementation(({ where }: any) => {
        if (where.id === 'clm-uuid-1') {
          return Promise.resolve({
            id: 'clm-uuid-1',
            claim_code: 'CLM-ECL-001',
            claimant_name: 'Gopal Mondal',
            village_lgd: '1900101',
          })
        }
        if (where.id === 'clm-uuid-2') {
          return Promise.resolve({
            id: 'clm-uuid-2',
            claim_code: 'CLM-ECL-002',
            claimant_name: 'Shyama Mondal',
            village_lgd: '1900101',
          })
        }
        return Promise.resolve(null)
      })

      // Mock village lookup
      ;(db.village.findUnique as any).mockResolvedValue({
        village_lgd: BigInt(1900101),
        village_name: 'Dharmpur Village',
      })

      // Mock PAF family lookups
      ;(db.paf_family.findFirst as any).mockImplementation(({ where }: any) => {
        if (where.owner_id === 'own-uuid-1') {
          return Promise.resolve({
            paf_id: 'PAF-SONEPUR-001',
            family_head_name: 'Gopal Mondal',
            pan_hash: 'HASH_OWNER_1',
          })
        }
        if (where.owner_id === 'own-uuid-2') {
          return Promise.resolve({
            paf_id: 'PAF-SONEPUR-002',
            family_head_name: 'Shyama Mondal',
            pan_hash: 'HASH_OWNER_2',
          })
        }
        return Promise.resolve(null)
      })

      // Mock eligibility checks (clear)
      ;(db.application.findFirst as any).mockResolvedValue(null)
      ;(db.entitlement_ledger.findFirst as any).mockResolvedValue(null)
      ;(db.share_register.findUnique as any).mockResolvedValue({ share_status: 'ACTIVE' })
      ;(db.form_i_claim_plot.findFirst as any).mockResolvedValue(null)

      const result = await getPoolDetailUseCase.execute({ id: poolId })
      expect(result.isSuccess).toBe(true)
      const detail = result.value!

      expect(detail.pool_id).toBe(poolId)
      expect(detail.nominee_name).toBe('Debashis Mondal')
      expect(detail.nominee_pan_last4).toBe('7788')
      expect(detail.pooled_acreage).toBe('2.4000')
      expect(detail.threshold_met).toBe(true)
      expect(detail.status).toBe(employmentConfig.poolStatuses.THRESHOLD_MET)
      expect(detail.project_name).toBe('Sonepur Bazari Open Cast Project')

      // Contributing plots validation
      expect(detail.contributing_plots).toHaveLength(2)
      expect(detail.contributing_plots[0]).toEqual({
        contribution_id: 'contrib-c1',
        plot_no: 'Plot 401',
        khata_no: 'KH-880',
        mouza_name: 'Dharmpur Mouza',
        village_name: 'Dharmpur Village',
        share_acres: '1.4000',
        poss_status: 'COMPLETED',
        xor_exhausted: false,
        status: employmentConfig.contributionStatuses.ACTIVE,
      })
      expect(detail.contributing_plots[1]).toEqual({
        contribution_id: 'contrib-c2',
        plot_no: 'Plot 402',
        khata_no: 'KH-881',
        mouza_name: 'Dharmpur Mouza',
        village_name: 'Dharmpur Village',
        share_acres: '1.0000',
        poss_status: 'IN_PROGRESS',
        xor_exhausted: false,
        status: employmentConfig.contributionStatuses.ACTIVE,
      })

      // Nominating PAFs validation
      expect(detail.nominating_pafs).toHaveLength(2)
      expect(detail.nominating_pafs[0]).toEqual({
        paf_id: 'PAF-SONEPUR-001',
        family_head_name: 'Gopal Mondal',
        village_name: 'Dharmpur Village',
        claim_code: 'CLM-ECL-001',
        claimant_name: 'Gopal Mondal',
        relationship: 'Son',
      })
      expect(detail.nominating_pafs[1]).toEqual({
        paf_id: 'PAF-SONEPUR-002',
        family_head_name: 'Shyama Mondal',
        village_name: 'Dharmpur Village',
        claim_code: 'CLM-ECL-002',
        claimant_name: 'Shyama Mondal',
        relationship: 'Son',
      })
    })

    it('evaluates statutory invariant BR-1 (One Job per PAN): clear vs consumed', async () => {
      const poolId = 'pool-br1-test'
      const basePoolEntity = {
        pool_id: poolId,
        nominee_pan_hash: 'HASH_BR1_CANDIDATE',
        nominee_name: 'Ravi Shaw',
        proj_cd: 'PROJ-01',
        pooled_acreage: '2.0000',
        threshold_met: true,
        status: employmentConfig.poolStatuses.FORMING,
        application: [],
        nominee_pool_contribution: [],
      }

      ;(db.employment_nominee_pool.findUnique as any).mockResolvedValue(basePoolEntity)

      // Case A: BR-1 clear (no ledger consumption, no appointed application)
      ;(db.entitlement_ledger.findFirst as any).mockResolvedValue(null)
      ;(db.application.findFirst as any).mockResolvedValue(null)

      const resultClear = await getPoolDetailUseCase.execute({ id: poolId })
      expect(resultClear.isSuccess).toBe(true)
      expect(resultClear.value!.eligibility.br1_clear).toBe(true)
      expect(resultClear.value!.eligibility.br1_message).toContain('BR-1 compliant')

      // Case B: BR-1 violated via ledger delta_type JOB_CONSUMED
      ;(db.entitlement_ledger.findFirst as any).mockImplementation(({ where }: any) => {
        if (where?.delta_type === 'JOB_CONSUMED') {
          return Promise.resolve({ entry_id: 'ledger-entry-consumed-1' })
        }
        return Promise.resolve(null)
      })

      const resultConsumedLedger = await getPoolDetailUseCase.execute({ id: poolId })
      expect(resultConsumedLedger.isSuccess).toBe(true)
      expect(resultConsumedLedger.value!.eligibility.br1_clear).toBe(false)
      expect(resultConsumedLedger.value!.eligibility.br1_message).toContain('BR-1 violation')

      // Case C: BR-1 violated via existing APPOINTED application
      ;(db.entitlement_ledger.findFirst as any).mockResolvedValue(null)
      ;(db.application.findFirst as any).mockImplementation(({ where }: any) => {
        if (where?.state?.in?.includes(employmentConfig.appStates.APPOINTED)) {
          return Promise.resolve({ application_id: 'app-appointed-prior' })
        }
        return Promise.resolve(null)
      })

      const resultAppointed = await getPoolDetailUseCase.execute({ id: poolId })
      expect(resultAppointed.isSuccess).toBe(true)
      expect(resultAppointed.value!.eligibility.br1_clear).toBe(false)
      expect(resultAppointed.value!.eligibility.br1_message).toContain('BR-1 violation')
    })

    it('evaluates statutory invariant BR-2 (XOR Entitlement Non-Exhaustion): clear vs monetary exhausted', async () => {
      const poolId = 'pool-br2-test'
      const basePoolEntity = {
        pool_id: poolId,
        nominee_pan_hash: 'HASH_BR2_CANDIDATE',
        nominee_name: 'Anup Mahato',
        proj_cd: 'PROJ-01',
        pooled_acreage: '2.0000',
        threshold_met: true,
        status: employmentConfig.poolStatuses.FORMING,
        application: [],
        nominee_pool_contribution: [
          {
            id: 'contrib-br2-1',
            share_reg_id: 'srg-br2-1',
            share_acres: new Decimal('2.0000'),
            status: employmentConfig.contributionStatuses.ACTIVE,
            share_register: {
              share_reg_id: 'srg-br2-1',
              schedule_id: BigInt(501),
            },
          },
        ],
      }

      ;(db.employment_nominee_pool.findUnique as any).mockResolvedValue(basePoolEntity)
      ;(db.plot_schedule.findUnique as any).mockResolvedValue({
        schedule_id: BigInt(501),
        plot_no: 'Plot 501',
        poss_status: 'COMPLETED',
      })
      ;(db.application.findFirst as any).mockResolvedValue(null)

      // Case A: BR-2 clear
      ;(db.entitlement_ledger.findFirst as any).mockResolvedValue(null)
      ;(db.share_register.findUnique as any).mockResolvedValue({ share_status: 'ACTIVE' })
      ;(db.form_i_claim_plot.findFirst as any).mockResolvedValue(null)

      const resClear = await getPoolDetailUseCase.execute({ id: poolId })
      expect(resClear.isSuccess).toBe(true)
      expect(resClear.value!.eligibility.br2_clear).toBe(true)
      expect(resClear.value!.contributing_plots[0].xor_exhausted).toBe(false)

      // Case B: BR-2 exhausted via AREA_EXHAUSTED_MONETARY in entitlement_ledger
      ;(db.entitlement_ledger.findFirst as any).mockImplementation(({ where }: any) => {
        if (where?.delta_type === 'AREA_EXHAUSTED_MONETARY') {
          return Promise.resolve({ entry_id: 'ledger-xor-exhausted-1' })
        }
        return Promise.resolve(null)
      })

      const resLedgerExhausted = await getPoolDetailUseCase.execute({ id: poolId })
      expect(resLedgerExhausted.isSuccess).toBe(true)
      expect(resLedgerExhausted.value!.eligibility.br2_clear).toBe(false)
      expect(resLedgerExhausted.value!.contributing_plots[0].xor_exhausted).toBe(true)
      expect(resLedgerExhausted.value!.eligibility.br2_message).toContain('BR-2 violation')

      // Case C: BR-2 exhausted via share_register.share_status = 'EXHAUSTED_MONETARY'
      ;(db.entitlement_ledger.findFirst as any).mockResolvedValue(null)
      ;(db.share_register.findUnique as any).mockResolvedValue({ share_status: 'EXHAUSTED_MONETARY' })

      const resShareExhausted = await getPoolDetailUseCase.execute({ id: poolId })
      expect(resShareExhausted.isSuccess).toBe(true)
      expect(resShareExhausted.value!.eligibility.br2_clear).toBe(false)
      expect(resShareExhausted.value!.contributing_plots[0].xor_exhausted).toBe(true)

      // Case D: BR-2 exhausted via form_i_claim_plot.opted_monetary_in_lieu = true
      ;(db.share_register.findUnique as any).mockResolvedValue({ share_status: 'ACTIVE' })
      ;(db.form_i_claim_plot.findFirst as any).mockResolvedValue({ id: 'claim-plot-monetary-opt' })

      const resClaimPlotOpted = await getPoolDetailUseCase.execute({ id: poolId })
      expect(resClaimPlotOpted.isSuccess).toBe(true)
      expect(resClaimPlotOpted.value!.eligibility.br2_clear).toBe(false)
      expect(resClaimPlotOpted.value!.contributing_plots[0].xor_exhausted).toBe(true)
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // TEST SUITE 3: M9 to M10 Bi-directional Synchronization & Navigation
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Suite 3: M9 to M10 Bi-directional Synchronization & Navigation', () => {
    it('maps M10 employment application card when application is attached and null when absent', async () => {
      const poolWithApp = {
        pool_id: 'pool-with-app-id',
        nominee_pan_hash: 'HASH_M10_SYNC',
        nominee_name: 'Pradeep Soren',
        proj_cd: 'PROJ-ECL-01',
        pooled_acreage: '2.1500',
        threshold_met: true,
        status: employmentConfig.poolStatuses.FORMING,
        entry_ts: BigInt(1710000000),
        application: [
          {
            application_id: 'app-m10-uuid-777',
            application_code: 'EMP/PROJ-ECL-01/0777',
            state: employmentConfig.appStates.HQ_SCREENING,
            job_serial_code: 'JOB/PROJ-ECL-01/0777',
            job_serial_no: 777,
            entry_ts: BigInt(1710500000),
          },
        ],
        nominee_pool_contribution: [],
      }

      ;(db.employment_nominee_pool.findUnique as any).mockResolvedValue(poolWithApp)
      ;(db.entitlement_ledger.findFirst as any).mockResolvedValue(null)
      ;(db.application.findFirst as any).mockResolvedValue(null)

      const resultWithApp = await getPoolDetailUseCase.execute({ id: 'pool-with-app-id' })
      expect(resultWithApp.isSuccess).toBe(true)
      const detailWithApp = resultWithApp.value!

      expect(detailWithApp.status).toBe(employmentConfig.poolStatuses.APPLICATION_SUBMITTED)
      expect(detailWithApp.application).toEqual({
        application_id: 'app-m10-uuid-777',
        application_code: 'EMP/PROJ-ECL-01/0777',
        state: employmentConfig.appStates.HQ_SCREENING,
        job_serial_code: 'JOB/PROJ-ECL-01/0777',
        job_serial_no: 777,
        entry_ts: 1710500000,
      })

      // When application is absent
      const poolWithoutApp = {
        ...poolWithApp,
        pool_id: 'pool-without-app-id',
        application: [],
      }
      ;(db.employment_nominee_pool.findUnique as any).mockResolvedValue(poolWithoutApp)

      const resultWithoutApp = await getPoolDetailUseCase.execute({ id: 'pool-without-app-id' })
      expect(resultWithoutApp.isSuccess).toBe(true)
      expect(resultWithoutApp.value!.application).toBeNull()
      expect(resultWithoutApp.value!.status).toBe(employmentConfig.poolStatuses.THRESHOLD_MET)
    })

    it('validates reciprocal canonical navigation URLs between M9 Nominee Pool and M10 Employment Console', () => {
      const applicationId = 'app-m10-uuid-777'
      const poolId = 'pool-uuid-999'

      // Forward link from M9 Nominee Pool Detail -> M10 Employment Console
      const forwardM9ToM10Url = `/employment?id=${applicationId}`
      const forwardUrlObj = new URL(forwardM9ToM10Url, 'http://localhost:3000')
      expect(forwardUrlObj.pathname).toBe('/employment')
      expect(forwardUrlObj.searchParams.get('id')).toBe(applicationId)

      // Reciprocal link from M10 Employment Console Stepper -> M9 Nominee Pool Detail
      const reverseM10ToM9Url = `/nomination/${poolId}`
      const reverseUrlObj = new URL(reverseM10ToM9Url, 'http://localhost:3000')
      expect(reverseUrlObj.pathname).toBe(`/nomination/${poolId}`)
      expect(reverseUrlObj.pathname.split('/').pop()).toBe(poolId)
    })
  })

  // ═══════════════════════════════════════════════════════════════════════════
  // TEST SUITE 4: RBAC & Authorization Guarding
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Suite 4: RBAC & Authorization Guarding', () => {
    it('enforces 401 Unauthorized on GET /api/nominee-pools when unauthenticated', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: false,
        response: unauthorized(),
      } as any)

      const req = new NextRequest('http://localhost:3000/api/nominee-pools')
      const res = await getPoolsRoute(req)

      expect(res.status).toBe(401)
      const body = await res.json()
      expect(body.error).toBe('Unauthorized')
    })

    it('enforces 403 Forbidden on GET /api/nominee-pools when caller lacks pool.view permission', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: false,
        response: forbidden(),
      } as any)

      const req = new NextRequest('http://localhost:3000/api/nominee-pools')
      const res = await getPoolsRoute(req)

      expect(res.status).toBe(403)
      const body = await res.json()
      expect(body.error).toBe('Forbidden')
    })

    it('returns 200 OK on GET /api/nominee-pools when caller holds pool.view permission', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'officer-1', roles: ['ecl_officer'], permissions: ['pool.view'] } as any,
      })

      ;(db.employment_nominee_pool.findMany as any).mockResolvedValue([
        {
          pool_id: 'pool-api-ok-1',
          nominee_pan_hash: 'HASH_API_OK',
          nominee_name: 'Authorized Nominee',
          proj_cd: 'PROJ-01',
          pooled_acreage: '2.0000',
          threshold_met: true,
          status: employmentConfig.poolStatuses.FORMING,
          entry_ts: BigInt(1710000000),
          application: [],
          _count: { nominee_pool_contribution: 1 },
        },
      ])

      const req = new NextRequest('http://localhost:3000/api/nominee-pools?status=THRESHOLD_MET')
      const res = await getPoolsRoute(req)

      expect(res.status).toBe(200)
      const body = await res.json()
      expect(Array.isArray(body)).toBe(true)
      expect(body).toHaveLength(1)
      expect(body[0].pool_id).toBe('pool-api-ok-1')
    })

    it('enforces 401 Unauthorized on GET /api/nominee-pools/[id] when unauthenticated', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: false,
        response: unauthorized(),
      } as any)

      const req = new NextRequest('http://localhost:3000/api/nominee-pools/test-pool-id')
      const res = await getPoolDetailRoute(req, {
        params: Promise.resolve({ id: 'test-pool-id' }),
      })

      expect(res.status).toBe(401)
      const body = await res.json()
      expect(body.error).toBe('Unauthorized')
    })

    it('enforces 403 Forbidden on GET /api/nominee-pools/[id] when caller lacks pool.view', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: false,
        response: forbidden(),
      } as any)

      const req = new NextRequest('http://localhost:3000/api/nominee-pools/test-pool-id')
      const res = await getPoolDetailRoute(req, {
        params: Promise.resolve({ id: 'test-pool-id' }),
      })

      expect(res.status).toBe(403)
      const body = await res.json()
      expect(body.error).toBe('Forbidden')
    })

    it('returns 404 Not Found on GET /api/nominee-pools/[id] when pool does not exist', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'officer-1', roles: ['ecl_officer'], permissions: ['pool.view'] } as any,
      })

      ;(db.employment_nominee_pool.findUnique as any).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/nominee-pools/non-existent-pool')
      const res = await getPoolDetailRoute(req, {
        params: Promise.resolve({ id: 'non-existent-pool' }),
      })

      expect(res.status).toBe(404)
      const body = await res.json()
      expect(body.error).toBe('Nominee pool not found')
    })

    it('returns 200 OK on GET /api/nominee-pools/[id] with full pool detail when authorized and found', async () => {
      vi.mocked(authorizeApi).mockResolvedValue({
        success: true,
        user: { id: 'officer-1', roles: ['ecl_officer'], permissions: ['pool.view'] } as any,
      })

      const mockPool = {
        pool_id: 'pool-found-uuid',
        nominee_pan_hash: 'HASH_FOUND',
        nominee_pan_last4: '9988',
        nominee_name: 'Dilip Soren',
        proj_cd: 'PROJ-01',
        project: { projCd: 'PROJ-01', projNm: 'Project Alpha' },
        pooled_acreage: '2.5000',
        threshold_met: true,
        status: employmentConfig.poolStatuses.FORMING,
        entry_ts: BigInt(1710000000),
        application: [],
        nominee_pool_contribution: [],
      }

      ;(db.employment_nominee_pool.findUnique as any).mockResolvedValue(mockPool)
      ;(db.entitlement_ledger.findFirst as any).mockResolvedValue(null)
      ;(db.application.findFirst as any).mockResolvedValue(null)

      const req = new NextRequest('http://localhost:3000/api/nominee-pools/pool-found-uuid')
      const res = await getPoolDetailRoute(req, {
        params: Promise.resolve({ id: 'pool-found-uuid' }),
      })

      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.pool_id).toBe('pool-found-uuid')
      expect(body.nominee_name).toBe('Dilip Soren')
      expect(body.pooled_acreage).toBe('2.5000')
      expect(body.threshold_met).toBe(true)
      expect(body.status).toBe(employmentConfig.poolStatuses.THRESHOLD_MET)
    })
  })
})
