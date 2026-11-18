import { describe, it, expect, vi } from 'vitest'
import { PrismaShareRegisterRepository } from '@/infrastructure/persistence/repositories/PrismaShareRegisterRepository'
import { db } from '@/lib/db'

describe('Share Register Multi-Khatian & Area Validation', () => {
  it('should reject batch entries when requested area exceeds remaining area', async () => {
    const repo = new PrismaShareRegisterRepository()

    // Mock proposal lookup
    vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
      acq_mode_id: BigInt(1),
    } as any)

    // Mock plot_schedule lookup with 1.0000 acre total area
    vi.spyOn(db.plot_schedule, 'findUnique').mockResolvedValue({
      schedule_id: BigInt(101),
      plot_id: BigInt(501),
      mouza_lgd: BigInt(19001),
      to_be_acquired_area: 1.0000 as any,
    } as any)

    // Mock existing khatian_plots with 0.6000 acre already allocated
    vi.spyOn(db.khatian_plot, 'findMany').mockResolvedValue([
      { plot_id: BigInt(501), plot_share_acres: 0.6000 as any },
    ] as any)

    // Trying to add 0.5000 acre (0.6000 + 0.5000 = 1.1000 > 1.0000)
    await expect(
      repo.addBatchEntries({
        proposal_id: 'prop-test-uuid',
        schedule_id: '101',
        actor: 'test-user',
        entries: [
          {
            khatian_no: '345/1',
            khatian_type: '1',
            owner_name: 'Land Owner A',
            owner_type: 'CITIZEN',
            share_acres: 0.5000,
          },
        ],
      })
    ).rejects.toThrow(/Area exceeds remaining: requested 0.5000 Ac, remaining 0.4000 Ac/)
  })

  it('should accept batch entries when requested area is within remaining area', async () => {
    const repo = new PrismaShareRegisterRepository()

    vi.spyOn(db.acq_proposal, 'findUnique').mockResolvedValue({
      acq_mode_id: BigInt(1),
    } as any)

    vi.spyOn(db.plot_schedule, 'findUnique').mockResolvedValue({
      schedule_id: BigInt(102),
      plot_id: BigInt(502),
      mouza_lgd: BigInt(19001),
      to_be_acquired_area: 1.5000 as any,
    } as any)

    vi.spyOn(db.khatian_plot, 'findMany').mockResolvedValue([
      { plot_id: BigInt(502), plot_share_acres: 0.5000 as any },
    ] as any)

    vi.spyOn(db.khatian, 'upsert').mockResolvedValue({} as any)
    vi.spyOn(db.khatian_plot, 'upsert').mockResolvedValue({ khatian_plot_id: 'kp-uuid' } as any)
    vi.spyOn(db.share_register, 'create').mockResolvedValue({} as any)

    // Trying to add 2 khatians totaling 0.8000 acre (0.5000 + 0.8000 = 1.3000 <= 1.5000)
    const result = await repo.addBatchEntries({
      proposal_id: 'prop-test-uuid',
      schedule_id: '102',
      actor: 'test-user',
      entries: [
        {
          khatian_no: '100/1',
          khatian_type: '1',
          owner_name: 'Land Owner 1',
          owner_type: 'CITIZEN',
          share_acres: 0.3000,
        },
        {
          khatian_no: '100/2',
          khatian_type: '1',
          owner_name: 'Land Owner 2',
          owner_type: 'CITIZEN',
          share_acres: 0.5000,
        },
      ],
    })

    expect(result.created).toBe(2)
    expect(result.share_reg_ids.length).toBe(2)
  })

  it('should accurately calculate plot allocated and remaining area', async () => {
    const repo = new PrismaShareRegisterRepository()

    vi.spyOn(db.plot_schedule, 'findUnique').mockResolvedValue({
      schedule_id: BigInt(103),
      plot_id: BigInt(503),
      to_be_acquired_area: 2.0000 as any,
    } as any)

    vi.spyOn(db.khatian_plot, 'findMany').mockResolvedValue([
      { plot_id: BigInt(503), plot_share_acres: 0.7500 as any },
      { plot_id: BigInt(503), plot_share_acres: 0.4500 as any },
    ] as any)

    const area = await repo.getPlotAllocatedArea('103')
    expect(area.total_area).toBe(2.0000)
    expect(area.allocated_area).toBe(1.2000)
    expect(area.remaining_area).toBe(0.8000)
  })

  it('should disentangle claimed vs confirmed shares and include poss_status in getShareRegisterView', async () => {
    const repo = new PrismaShareRegisterRepository()

    vi.spyOn(db.acq_proposal, 'findMany').mockResolvedValue([
      {
        proposal_id: 'prop-1',
        proposal_no: 'PROP/2026/001',
        proj_cd: 'PROJ-1',
        tot_acq_area: 10.5 as any,
        overall_status: 'ACTIVE',
        acq_mode_id: BigInt(1),
      },
    ] as any)

    vi.spyOn(db.share_register, 'findMany').mockResolvedValue([
      {
        share_reg_id: 'reg-1',
        proposal_id: 'prop-1',
        schedule_id: BigInt(201),
        plot_id: BigInt(501),
        share_status: 'CLAIMED',
        register_locked_ts: null,
        entry_ts: BigInt(1000),
      },
      {
        share_reg_id: 'reg-2',
        proposal_id: 'prop-1',
        schedule_id: BigInt(201),
        plot_id: BigInt(501),
        share_status: 'CONFIRMED',
        register_locked_ts: null,
        entry_ts: BigInt(1001),
      },
      {
        share_reg_id: 'reg-3',
        proposal_id: 'prop-1',
        schedule_id: BigInt(202),
        plot_id: BigInt(502),
        share_status: 'PAID',
        register_locked_ts: null,
        entry_ts: BigInt(1002),
      },
      {
        share_reg_id: 'reg-4',
        proposal_id: 'prop-1',
        schedule_id: BigInt(202),
        plot_id: BigInt(502),
        share_status: 'UNCLAIMED',
        register_locked_ts: null,
        entry_ts: BigInt(1003),
      },
      {
        share_reg_id: 'reg-5',
        proposal_id: 'prop-1',
        schedule_id: BigInt(202),
        plot_id: BigInt(502),
        share_status: 'AUTO_CLAIMED',
        register_locked_ts: null,
        entry_ts: BigInt(1004),
      },
    ] as any);

    (vi.spyOn(db.plot_schedule as any, 'findMany') as any).mockImplementation(async (args: any) => {
      if (args?.where?.proposal_id) {
        return [
          {
            schedule_id: BigInt(201),
            plot_id: BigInt(501),
            plot_no: '101',
            bata_no: null,
            plot_ty: '1',
            poss_status: 'TAKEN',
            state_lgd: BigInt(19),
            mouza_lgd: BigInt(19001),
            to_be_acquired_area: 1.0 as any,
            total_ror_area: 2.0 as any,
            mouza: { mouza_en: 'Mouza A', mouza_loc_vern: 'মৌজা এ' },
          },
          {
            schedule_id: BigInt(202),
            plot_id: BigInt(502),
            plot_no: '102',
            bata_no: null,
            plot_ty: '1',
            poss_status: null,
            state_lgd: BigInt(19),
            mouza_lgd: BigInt(19001),
            to_be_acquired_area: 1.5 as any,
            total_ror_area: 3.0 as any,
            mouza: { mouza_en: 'Mouza A', mouza_loc_vern: 'মৌজা এ' },
          },
        ] as any
      }
      return []
    })

    vi.spyOn(db.khatian_plot, 'findMany').mockResolvedValue([])
    vi.spyOn(db.land_owner, 'findMany').mockResolvedValue([])
    vi.spyOn(db.khatian, 'findMany').mockResolvedValue([])
    vi.spyOn(db.form_i_claim, 'findMany').mockResolvedValue([])

    const view = await repo.getShareRegisterView('prop-1')

    // Disentangled KPI verification
    expect(view.kpi.claimedShares).toBe(1)
    expect(view.kpi.confirmedShares).toBe(2) // 1 CONFIRMED + 1 PAID
    expect(view.kpi.unclaimedShares).toBe(1)
    expect(view.kpi.autoClaimedShares).toBe(1)
    expect(view.kpi.totalShares).toBe(5)

    // Plot schedules poss_status verification
    expect(view.plot_schedules).toHaveLength(2)
    expect(view.plot_schedules[0].poss_status).toBe('TAKEN')
    expect(view.plot_schedules[1].poss_status).toBe('PENDING')
  })
})

