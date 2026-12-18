import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EmploymentChecklistResolver } from '@/modules/employment/services/EmploymentChecklistResolver'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    application: {
      findUnique: vi.fn(),
    },
    process: {
      findFirst: vi.fn(),
    },
    plot_schedule_land_type: {
      findFirst: vi.fn(),
    },
  },
}))

describe('EmploymentChecklistResolver - Patta Land and Gender Evaluation', () => {
  let resolver: EmploymentChecklistResolver

  beforeEach(() => {
    vi.clearAllMocks()
    resolver = new EmploymentChecklistResolver()
  })

  it('detects has_patta_land = true when contributing share has owner_type PATTA_HOLDER', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce({
      application_id: 'app-patta-1',
      application_code: 'EMP/2026/001',
      proj_cd: 'PROJ-01',
      pool_id: 'pool-01',
      nominee_pan_hash: 'pan-hash-1',
      nominee_name: 'Ramesh Sardar',
      nominee_gender: 'M',
      nominee_category: 'ST',
      state: 'AREA_VERIFICATION',
      project: {
        approved_patta_area: 0,
      },
      nominee_pool: {
        pooled_acreage: 2.5,
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [
          {
            id: 'npc-1',
            status: 'ACTIVE',
            share_acres: 2.5,
            share_register: {
              share_reg_id: 'sr-1',
              schedule_id: BigInt(101),
              owner_type: 'PATTA_HOLDER',
            },
          },
        ],
      },
    } as any)

    const context = await resolver.resolve('app-patta-1')

    expect(context.has_patta_land).toBe(true)
    expect(context.pool_has_patta_land).toBe(true)
    expect(context.current_state).toBe('AREA_VERIFICATION')
    expect(context.nominee_gender).toBe('M')
    expect(context.has_female_nominee).toBe(false)
  })

  it('detects has_patta_land = true when project master has approved_patta_area > 0', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce({
      application_id: 'app-patta-2',
      application_code: 'EMP/2026/002',
      proj_cd: 'PROJ-02',
      pool_id: 'pool-02',
      nominee_pan_hash: 'pan-hash-2',
      nominee_name: 'Anita Majhi',
      nominee_gender: 'F',
      nominee_category: 'SC',
      state: 'AREA_VERIFICATION',
      project: {
        approved_patta_area: 15.5,
      },
      nominee_pool: {
        pooled_acreage: 2.2,
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [
          {
            id: 'npc-2',
            status: 'ACTIVE',
            share_acres: 2.2,
            share_register: {
              share_reg_id: 'sr-2',
              schedule_id: BigInt(102),
              owner_type: 'CITIZEN',
            },
          },
        ],
      },
    } as any)

    const context = await resolver.resolve('app-patta-2')

    expect(context.has_patta_land).toBe(true)
    expect(context.nominee_gender).toBe('F')
    expect(context.has_female_nominee).toBe(true)
    expect(context.is_female_nominee).toBe(true)
  })

  it('detects has_patta_land = true when plot schedule land type contains PATTA', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce({
      application_id: 'app-patta-3',
      application_code: 'EMP/2026/003',
      proj_cd: 'PROJ-03',
      pool_id: 'pool-03',
      nominee_pan_hash: 'pan-hash-3',
      nominee_name: 'Sunil Karmakar',
      nominee_gender: 'M',
      nominee_category: 'OBC',
      state: 'AREA_VERIFICATION',
      project: {
        approved_patta_area: 0,
      },
      nominee_pool: {
        pooled_acreage: 2.0,
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [
          {
            id: 'npc-3',
            status: 'ACTIVE',
            share_acres: 2.0,
            share_register: {
              share_reg_id: 'sr-3',
              schedule_id: BigInt(103),
              owner_type: 'CITIZEN',
            },
          },
        ],
      },
    } as any)

    vi.mocked(db.plot_schedule_land_type.findFirst).mockResolvedValueOnce({
      id: 1,
      schedule_id: BigInt(103),
      landt_id: BigInt(45),
    } as any)

    const context = await resolver.resolve('app-patta-3')

    expect(context.has_patta_land).toBe(true)
    expect(db.plot_schedule_land_type.findFirst).toHaveBeenCalledWith({
      where: {
        schedule_id: { in: [BigInt(103)] },
        landtype: {
          land_type: { contains: 'PATTA', mode: 'insensitive' },
        },
      },
    })
  })

  it('resolves has_patta_land = false for standard raiyati tenancy land', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce({
      application_id: 'app-raiyati-1',
      application_code: 'EMP/2026/004',
      proj_cd: 'PROJ-04',
      pool_id: 'pool-04',
      nominee_pan_hash: 'pan-hash-4',
      nominee_name: 'Manoj Kumar Roy',
      nominee_gender: 'M',
      nominee_category: 'General',
      state: 'AREA_VERIFICATION',
      project: {
        approved_patta_area: 0,
      },
      nominee_pool: {
        pooled_acreage: 2.1,
        status: 'THRESHOLD_MET',
        nominee_pool_contribution: [
          {
            id: 'npc-4',
            status: 'ACTIVE',
            share_acres: 2.1,
            share_register: {
              share_reg_id: 'sr-4',
              schedule_id: BigInt(104),
              owner_type: 'CITIZEN',
            },
          },
        ],
      },
    } as any)

    vi.mocked(db.plot_schedule_land_type.findFirst).mockResolvedValueOnce(null)

    const context = await resolver.resolve('app-raiyati-1')

    expect(context.has_patta_land).toBe(false)
    expect(context.pool_has_patta_land).toBe(false)
    expect(context.nominee_gender).toBe('M')
    expect(context.has_female_nominee).toBe(false)
  })

  it('honors contextBuilder entity flag overrides for has_patta_land', async () => {
    const mockContextBuilder = {
      buildContext: vi.fn().mockResolvedValueOnce({
        toDictionary: () => ({
          has_patta_land: true,
          override_source: 'MANUAL_LAND_CELL_INSPECTION',
        }),
      }),
    } as any

    const customResolver = new EmploymentChecklistResolver(mockContextBuilder)

    vi.mocked(db.application.findUnique).mockResolvedValueOnce({
      application_id: 'app-override-1',
      application_code: 'EMP/2026/005',
      proj_cd: 'PROJ-05',
      pool_id: 'pool-05',
      nominee_pan_hash: 'pan-hash-5',
      nominee_name: 'Priyanka Ghosh',
      nominee_gender: 'F',
      state: 'HQ_SCREENING',
      project: { approved_patta_area: 0 },
      nominee_pool: { pooled_acreage: 2.4, status: 'THRESHOLD_MET', nominee_pool_contribution: [] },
    } as any)

    const context = await customResolver.resolve('app-override-1')

    expect(context.has_patta_land).toBe(true)
    expect(context.has_female_nominee).toBe(true)
    expect(context.override_source).toBe('MANUAL_LAND_CELL_INSPECTION')
  })
})

describe('EmploymentChecklistResolver - acq_mode_id derivation', () => {
  let resolver: EmploymentChecklistResolver

  beforeEach(() => {
    vi.clearAllMocks()
    resolver = new EmploymentChecklistResolver()
    vi.mocked(db.plot_schedule_land_type.findFirst).mockResolvedValue(null)
  })

  const appWith = (contributions: any[], project: any = {}) => ({
    application_id: 'app-acq-1',
    application_code: 'EMP/2026/ACQ',
    proj_cd: 'PROJ-ACQ',
    pool_id: 'pool-acq',
    nominee_pan_hash: 'pan-acq',
    nominee_name: 'Test Nominee',
    nominee_gender: 'M',
    nominee_category: 'ST',
    state: 'HQ_SCREENING',
    project: { approved_patta_area: 0, acq_proposal: [], ...project },
    nominee_pool: { pooled_acreage: 2.0, status: 'THRESHOLD_MET', nominee_pool_contribution: contributions },
  })

  const contrib = (id: string, mode: number | null) => ({
    id,
    status: 'ACTIVE',
    share_acres: 1.0,
    share_register: { share_reg_id: `sr-${id}`, schedule_id: BigInt(200), acq_mode_id: mode },
  })

  it('derives acq_mode_id from contributions when all plot modes are equal', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce(
      appWith([contrib('a', 1), contrib('b', 1)], { acq_proposal: [{ acq_mode_id: 99 }] }) as any
    )
    expect((await resolver.resolve('app-acq-1')).acq_mode_id).toBe(1)
  })

  it('falls back to project acq_proposal when plot modes are mixed', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce(
      appWith([contrib('a', 1), contrib('b', 2)], { acq_proposal: [{ acq_mode_id: 5 }] }) as any
    )
    expect((await resolver.resolve('app-acq-1')).acq_mode_id).toBe(5)
  })

  it('falls back to project acq_proposal when no contribution has a mode', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce(
      appWith([contrib('a', null)], { acq_proposal: [{ acq_mode_id: 7 }] }) as any
    )
    expect((await resolver.resolve('app-acq-1')).acq_mode_id).toBe(7)
  })

  it('returns null when neither contributions nor project provide a mode', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce(
      appWith([], { acq_proposal: [] }) as any
    )
    expect((await resolver.resolve('app-acq-1')).acq_mode_id).toBeNull()
  })
})

