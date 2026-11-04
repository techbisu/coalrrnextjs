import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockResolvedValue({
    success: true,
    user: { id: 'citizen-1', tenant_id: 'public', roles: ['citizen'] },
  }),
}))

vi.mock('@/lib/db', () => ({
  db: {
    plot_schedule: {
      findMany: vi.fn(),
    },
    share_register: {
      findMany: vi.fn(),
    },
  },
}))

import { GET } from '@/app/api/claims/plot-search/route'
import { db } from '@/lib/db'

describe('GET /api/claims/plot-search', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('enforces CBA (Mode 1) Section 9 Gazette search with Contract C3 / BR-9 invariants', async () => {
    const mockSchedule = {
      schedule_id: BigInt(101),
      proposal_id: 'prop-cba-1',
      plot_no: 'LR 45',
      jl_no: '12',
      plot_ty: 'LR',
      total_ror_area: 5.5,
      to_be_acquired_area: 3.5,
      available_area: 3.5,
      annexure_state: 'A',
      acq_status: 'PUBLISHED',
      remarks: null,
      state_lgd: BigInt(19),
      district_lgd: BigInt(704),
      block_lgd: BigInt(2802),
      mouza_lgd: BigInt(2802004),
      mouza: { mouza_en: 'Raniganj', jl_no: '12' },
      acq_proposal: {
        proposal_id: 'prop-cba-1',
        acq_mode_id: BigInt(1),
        deed_reg_no: null,
        deed_reg_dt: null,
        gazette_s9_ref: 'G/123/S9',
        gazette_s9_dt: new Date('2026-05-10'),
        s19_notified_dt: null,
      },
    }

    const mockSlice = {
      share_reg_id: 'SRG-101',
      schedule_id: BigInt(101),
      share_id: 'SH-1',
      owner_id: 'own-1',
      share_status: 'UNCLAIMED',
      khatian_share: {
        share_acres: 1.75,
        khatian: { khatian_no: '450', khatian_type: 'RAIYATI' },
        land_owner: { full_name: 'Amartya Sen' },
      },
    }

    ;((db as any).plot_schedule.findMany as any).mockResolvedValue([mockSchedule])
    ;((db as any).share_register.findMany as any).mockResolvedValue([mockSlice])

    const req = new NextRequest('http://localhost:3000/api/claims/plot-search?mode_id=1&query=Raniganj')
    const res = await GET(req)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.count).toBe(1)
    expect(json.plots[0].plot_no).toBe('LR 45')
    expect(json.plots[0].mouza_name).toBe('Raniganj')
    expect(json.plots[0].khatian_no).toBe('450')
    expect(json.plots[0].available_area).toBe(3.5)
    expect(json.plots[0].slices.length).toBe(1)
    expect(json.plots[0].slices[0].owner_name).toBe('Amartya Sen')

    // Verify Contract C3/BR-9 query constraints
    expect((db as any).plot_schedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          del_ts: null,
          acq_status: 'PUBLISHED',
          NOT: { annexure_state: 'B' },
          available_area: { gt: 0 },
          acq_proposal: expect.objectContaining({
            acq_mode_id: 1,
            gazette_s9_dt: { not: null },
          }),
        }),
      })
    )
  })

  it('enforces RFCTLARR (Mode 2) Section 19 Notice search with Contract C3 / BR-9 invariants', async () => {
    ;((db as any).plot_schedule.findMany as any).mockResolvedValue([])
    ;((db as any).share_register.findMany as any).mockResolvedValue([])

    const req = new NextRequest('http://localhost:3000/api/claims/plot-search?mode_id=2&query=201')
    const res = await GET(req)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect((db as any).plot_schedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          del_ts: null,
          acq_status: 'PUBLISHED',
          NOT: { annexure_state: 'B' },
          available_area: { gt: 0 },
          acq_proposal: expect.objectContaining({
            acq_mode_id: 2,
            s19_notified_dt: { not: null },
          }),
        }),
      })
    )
  })

  it('enforces Direct Purchase (Mode 6) search by deed_reg_no', async () => {
    const mockSchedule = {
      schedule_id: BigInt(601),
      proposal_id: 'prop-dp-1',
      plot_no: 'DP 88',
      jl_no: '05',
      plot_ty: 'DP',
      total_ror_area: 2.0,
      to_be_acquired_area: 2.0,
      available_area: 2.0,
      annexure_state: 'A',
      acq_status: 'PUBLISHED',
      remarks: 'Deed Seller: Joydev Roy',
      state_lgd: BigInt(19),
      district_lgd: BigInt(704),
      block_lgd: BigInt(2802),
      mouza_lgd: BigInt(2802004),
      mouza: { mouza_en: 'Asansol', jl_no: '05' },
      acq_proposal: {
        proposal_id: 'prop-dp-1',
        acq_mode_id: BigInt(6),
        deed_reg_no: 'DEED-2026-WB-8877',
        deed_reg_dt: new Date('2026-06-15'),
        gazette_s9_ref: null,
        gazette_s9_dt: null,
        s19_notified_dt: null,
      },
    }

    ;((db as any).plot_schedule.findMany as any).mockResolvedValue([mockSchedule])
    ;((db as any).share_register.findMany as any).mockResolvedValue([])

    const req = new NextRequest('http://localhost:3000/api/claims/plot-search?mode_id=6&query=DEED-2026')
    const res = await GET(req)
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.success).toBe(true)
    expect(json.plots[0].deed_reg_no).toBe('DEED-2026-WB-8877')
    expect(json.plots[0].deed_date).toBe('2026-06-15')
    expect(json.plots[0].mode_id).toBe(6)

    expect((db as any).plot_schedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          acq_proposal: expect.objectContaining({
            acq_mode_id: 6,
          }),
        }),
      })
    )
  })
})
