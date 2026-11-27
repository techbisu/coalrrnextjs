import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    acq_proposal: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    compensation_payroll: {
      findFirst: vi.fn(),
    },
    compensation_payroll_line: {
      findUnique: vi.fn(),
    },
    form_i_claim: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    grievance: {
      count: vi.fn(),
    },
    encroachment: {
      count: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    satellite_freeze: {
      count: vi.fn(),
    },
    document_instance: {
      findFirst: vi.fn(),
    },
    order: {
      findFirst: vi.fn(),
    },
    order_line: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
    form_d_ledger: {
      findFirst: vi.fn(),
    },
    payroll: {
      findMany: vi.fn(),
    },
    exchange: {
      findFirst: vi.fn(),
    },
    paf_family: {
      findFirst: vi.fn(),
    },
    plot_schedule: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    possession_proposal: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
    record: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    mobile_device: {
      findMany: vi.fn(),
    },
  },
}))

import { db } from '@/lib/db'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { RESOLVED_EVICTION_STATUSES } from '@/shared/schemas/encroachment.schema'
import { PrismaPossessionRepository } from '@/infrastructure/persistence/repositories/PrismaPossessionRepository'
import { PrismaEncroachmentRepository } from '@/infrastructure/persistence/repositories/PrismaEncroachmentRepository'
import { PrismaConvergenceRepository } from '@/infrastructure/persistence/repositories/PrismaConvergenceRepository'
import {
  CheckUnlockGateUseCase,
  ERR_RFCTLARR_PAYMENT_PREREQUISITE,
} from '@/application/use-cases/possession/CheckUnlockGateUseCase'
import {
  ConvergenceService,
  CONVERGENCE_PILLARS,
} from '@/modules/disbursement/services/ConvergenceService'

const PROPOSAL_ID = '11111111-1111-4111-8111-111111111111'
const CLAIM_ID = '22222222-2222-4222-8222-222222222222'
const PAYROLL_LINE_ID = '33333333-3333-4333-8333-333333333333'

describe('Phase 14 Plan 02: M5 Unlock Gate, BR-33/Proposal Persistence & M8 §38 Convergence Inversion', () => {
  let possRepo: PrismaPossessionRepository

  beforeEach(() => {
    vi.clearAllMocks()
    possRepo = new PrismaPossessionRepository()

    // Baseline healthy defaults for SQL fallback triggers in checkUnlockGate
    ;(db.$queryRaw as any).mockRejectedValue(new Error('force TS fallback in unit test'))
    ;(db.compensation_payroll.findFirst as any).mockResolvedValue({
      id: 'cp-1',
      state: WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED,
    })
    ;(db.form_i_claim.findFirst as any).mockResolvedValue(null)
    ;(db.grievance.count as any).mockResolvedValue(0)
    ;(db.encroachment.count as any).mockResolvedValue(0)
    ;(db.satellite_freeze.count as any).mockResolvedValue(1)
    ;(db.document_instance.findFirst as any).mockResolvedValue({ document_instance_id: 'form-ii-uuid-1' })
    ;(db.order.findFirst as any).mockResolvedValue(null)
    ;(db.order_line.findFirst as any).mockResolvedValue(null)
    ;(db.order_line.findUnique as any).mockResolvedValue(null)
    ;(db.form_d_ledger.findFirst as any).mockResolvedValue(null)
    ;(db.payroll.findMany as any).mockResolvedValue([])
    ;(db.exchange.findFirst as any).mockResolvedValue(null)
    ;(db.paf_family.findFirst as any).mockResolvedValue({ census_state: 'LOCKED' })
  })

  describe('CBA Mode 1 7-point Unlock Gate', () => {
    it('blocks with S11_GAZETTE_NOT_PUBLISHED when gazette_s11_dt is null', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        gazette_s11_dt: null,
        deed_reg_dt: null,
      })

      const gate = await possRepo.checkUnlockGate(PROPOSAL_ID)

      expect(gate.can_dispatch).toBe(false)
      expect(gate.acq_mode_id).toBe(ACQ_MODE_ID.CBA)
      expect(gate.s11_notified).toBe(false)
      expect(gate.blockers).toContain('S11_GAZETTE_NOT_PUBLISHED')
    })

    it('blocks with ACTIVE_ENCROACHMENT_PRESENT when open encroachment exists on proposal', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        gazette_s11_dt: new Date('2025-01-10'),
        deed_reg_dt: null,
      })
      ;(db.encroachment.count as any).mockResolvedValue(2)

      const gate = await possRepo.checkUnlockGate(PROPOSAL_ID)

      expect(gate.can_dispatch).toBe(false)
      expect(gate.active_encroachment_count).toBe(2)
      expect(gate.blockers).toContain('ACTIVE_ENCROACHMENT_PRESENT')
    })

    it('blocks with FREEZE_BASELINE_MISSING when satellite_freeze baseline is absent', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        gazette_s11_dt: new Date('2025-01-10'),
        deed_reg_dt: null,
      })
      ;(db.satellite_freeze.count as any).mockResolvedValue(0)

      const gate = await possRepo.checkUnlockGate(PROPOSAL_ID)

      expect(gate.can_dispatch).toBe(false)
      expect(gate.freeze_baseline_captured).toBe(false)
      expect(gate.blockers).toContain('FREEZE_BASELINE_MISSING')
    })

    it('passes Mode 1 when all pre-dispatch checks succeed and populates new M101 gate signals', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        gazette_s11_dt: new Date('2025-01-10'),
        deed_reg_dt: null,
      })

      const gate = await possRepo.checkUnlockGate(PROPOSAL_ID)

      expect(gate.can_dispatch).toBe(true)
      expect(gate.s11_notified).toBe(true)
      expect(gate.active_encroachment_count).toBe(0)
      expect(gate.freeze_baseline_captured).toBe(true)
      expect(gate.form_ii_verified).toBe(true)
      expect(gate.rr_payment_cleared).toBe(true)
      expect(gate.blockers).toHaveLength(0)
    })

    it('fails closed when proposal acq_mode_id is missing (never silent fallback to CBA/DP)', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: null,
        gazette_s11_dt: null,
        deed_reg_dt: null,
      })

      const gate = await possRepo.checkUnlockGate(PROPOSAL_ID)

      expect(gate.can_dispatch).toBe(false)
      expect(gate.acq_mode_id).toBe(0)
      expect(gate.blockers).toContain('ACQUISITION_MODE_MISSING')
    })

    it('hydrates all 7-point SQL check_unlock_gate columns when DB procedure responds', async () => {
      ;(db.$queryRaw as any).mockResolvedValueOnce([
        {
          can_dispatch: true,
          acq_mode_id: 1,
          mode_name: 'CBA (A&D) Act',
          award_published: true,
          window_cleared: true,
          active_grievance_count: 0,
          deed_executed: false,
          payment_recorded: false,
          s11_notified: true,
          active_encroachment_count: 0,
          freeze_baseline_captured: true,
          form_ii_verified: true,
          rr_payment_cleared: true,
          blockers: [],
        },
      ])

      const gate = await possRepo.checkUnlockGate(PROPOSAL_ID)

      expect(gate.can_dispatch).toBe(true)
      expect(gate.s11_notified).toBe(true)
      expect(gate.active_encroachment_count).toBe(0)
      expect(gate.freeze_baseline_captured).toBe(true)
      expect(gate.form_ii_verified).toBe(true)
      expect(gate.rr_payment_cleared).toBe(true)
    })
  })

  describe('RFCTLARR Mode 2 Unlock Gate & CheckUnlockGateUseCase (§38 payment prerequisite)', () => {
    it('blocks Mode 2 dispatch with SECTION_38_DEPOSIT_PENDING and ERR_RFCTLARR_PAYMENT_PREREQUISITE when unsettled', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        gazette_s11_dt: null,
        deed_reg_dt: null,
      })
      ;(db.order.findFirst as any).mockResolvedValue(null)

      const useCase = new CheckUnlockGateUseCase(possRepo)
      const res = await useCase.execute({
        proposalId: PROPOSAL_ID,
        enforceRfctlarrPayment: true,
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain(ERR_RFCTLARR_PAYMENT_PREREQUISITE)
    })

    it('blocks Mode 2 dispatch when land payment is settled but R&R payroll settlement is still pending', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        gazette_s11_dt: null,
        deed_reg_dt: null,
      })
      ;(db.order.findFirst as any)
        .mockResolvedValueOnce({ order_id: 'ord-land', status: disbursementConfig.orderStatuses.SETTLED })
        .mockResolvedValueOnce(null)
      ;(db.payroll.findMany as any).mockResolvedValue([
        {
          id: 'rnr-1',
          state: WORKFLOW_STATES.RNR_PAYROLL.RNR_AWARD_APPROVED,
          total_award: 750000,
        },
      ])

      const gate = await possRepo.checkUnlockGate(PROPOSAL_ID)

      expect(gate.can_dispatch).toBe(false)
      expect(gate.payment_recorded).toBe(true)
      expect(gate.rr_payment_cleared).toBe(false)
      expect(gate.blockers).toContain('SECTION_38_DEPOSIT_PENDING')
    })

    it('unlocks Mode 2 dispatch when order is SETTLED/EXECUTED and R&R is cleared', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        gazette_s11_dt: null,
        deed_reg_dt: null,
      })
      ;(db.order.findFirst as any)
        .mockResolvedValueOnce({ order_id: 'ord-land', status: disbursementConfig.orderStatuses.SETTLED })
        .mockResolvedValueOnce({ order_id: 'ord-rnr', status: disbursementConfig.orderStatuses.EXECUTED })
      ;(db.payroll.findMany as any).mockResolvedValue([
        {
          id: 'rnr-1',
          state: WORKFLOW_STATES.RNR_PAYROLL.RNR_AWARD_APPROVED,
          total_award: 750000,
        },
      ])

      const useCase = new CheckUnlockGateUseCase(possRepo)
      const res = await useCase.execute({
        proposalId: PROPOSAL_ID,
        enforceRfctlarrPayment: true,
      })

      expect(res.isSuccess).toBe(true)
      if (res.isSuccess) {
        expect(res.value.can_dispatch).toBe(true)
        expect(res.value.payment_recorded).toBe(true)
        expect(res.value.rr_payment_cleared).toBe(true)
        expect(res.value.blockers).toHaveLength(0)
      }
    })
  })

  describe('Direct Purchase Mode 6 Unlock Gate', () => {
    it('requires deed_reg_dt and payment_recorded, ignoring CBA S11 and award', async () => {
      ;(db.compensation_payroll.findFirst as any).mockResolvedValue(null)
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
        gazette_s11_dt: null,
        deed_reg_dt: null,
      })

      const blockedGate = await possRepo.checkUnlockGate(PROPOSAL_ID)
      expect(blockedGate.can_dispatch).toBe(false)
      expect(blockedGate.blockers).toContain('DEED_NOT_EXECUTED')
      expect(blockedGate.blockers).toContain('DISBURSEMENT_NOT_RECORDED')
      expect(blockedGate.blockers).not.toContain('AWARD_NOT_PUBLISHED')
      expect(blockedGate.blockers).not.toContain('S11_GAZETTE_NOT_PUBLISHED')

      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
        gazette_s11_dt: null,
        deed_reg_dt: new Date('2026-01-15'),
      })
      ;(db.order.findFirst as any).mockResolvedValue({
        order_id: 'ord-dp',
        status: disbursementConfig.orderStatuses.EXECUTED,
      })

      const clearGate = await possRepo.checkUnlockGate(PROPOSAL_ID)
      expect(clearGate.can_dispatch).toBe(true)
      expect(clearGate.blockers).toHaveLength(0)
    })
  })

  describe('BR-33, Form-IV, Geofence, Mobile Devices & Canonical possession_proposal Persistence', () => {
    it('executeDirectPossession evaluates geofence dynamically, avoids DOC-FORM-IV stubs, and never writes plot_schedule poss_status=TAKEN', async () => {
      const squareGeoJson = JSON.stringify({
        type: 'Polygon',
        coordinates: [
          [
            [87.0, 23.0],
            [87.1, 23.0],
            [87.1, 23.1],
            [87.0, 23.1],
            [87.0, 23.0],
          ],
        ],
      })

      ;(db.$queryRaw as any)
        // 1. findProjectBoundaryByProposalId
        .mockResolvedValueOnce([{ boundary: squareGeoJson }])
        // 2. validateGeofence SQL throws -> ray-casting fallback returns true
        .mockRejectedValueOnce(new Error('SQL validate_geofence unavailable'))

      const txMock = {
        record: {
          create: vi.fn().mockImplementation(async ({ data }) => data),
          findUnique: vi.fn().mockImplementation(async ({ where }) => ({
            possession_id: where.possession_id,
            proposal_id: PROPOSAL_ID,
            schedule_ids: [BigInt(101)],
            handover_type: 'SYMBOLIC',
            pillars: [],
            closure_error_meters: 0,
            deed_reference: 'DEED-2026-01',
            collector_memo_no: 'ORD-01',
            geofence_valid: true,
            form_iv_instance_id: null,
            status: WORKFLOW_STATES.POSSESSION.SIGNED_LOCKED,
            gps_trace: [],
            photo_file_ids: [],
            structure_check: [],
            freeze_diff: {},
            manager_signed: true,
            collector_signed: false,
            seller_acknowledged: true,
            taken_by: 'off-1',
            taken_ts: BigInt(1760000000),
          })),
        },
        plot_schedule: {
          findMany: vi.fn().mockResolvedValue([{ schedule_id: BigInt(101), poss_status: 'TAKEN' }]),
          updateMany: vi.fn(),
        },
      }
      ;(db.$transaction as any).mockImplementation(async (cb: any) => cb(txMock))

      const res = await possRepo.executeDirectPossession({
        proposal_id: PROPOSAL_ID,
        schedule_ids: [101],
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        deed_reference: 'DEED-2026-01',
        disbursement_reference: 'ORD-01',
        boundary_demarcation: {
          gps_trace: [
            { lat: 23.05, lon: 87.05, accuracy_m: 1.0, pillar_name: 'P-01' },
            { lat: 23.06, lon: 87.05, accuracy_m: 1.0, pillar_name: 'P-02' },
            { lat: 23.06, lon: 87.06, accuracy_m: 1.0, pillar_name: 'P-03' },
          ],
        },
        structure_check: [],
        manager_signature_text: 'Agent Manager',
        seller_acknowledged: true,
        officer_user_id: 'off-1',
      })

      const createPayload = txMock.record.create.mock.calls[0][0].data
      expect(createPayload.form_iv_instance_id).toBeNull()
      expect(createPayload.geofence_valid).toBe(true)
      expect(createPayload.handover_type).toBe('SYMBOLIC')
      expect(createPayload.pillars).toHaveLength(3)
      expect(typeof createPayload.closure_error_meters).toBe('number')
      expect(typeof createPayload.taken_ts).toBe('bigint')
      // BR-33: TypeScript must never write plot_schedule.poss_status = 'TAKEN'
      expect(txMock.plot_schedule.updateMany).not.toHaveBeenCalled()
      expect(txMock.plot_schedule.findMany).toHaveBeenCalledTimes(1)
      expect(res.form_iv_instance_id).toBeNull()
    })

    it('createCbaPossessionProposal inserts PP/<projCd>/<seq> in possession_proposal + AWAITING_DISPATCH record without touching acq_proposal or poss_status', async () => {
      const txMock = {
        acq_proposal: {
          findUnique: vi.fn().mockResolvedValue({
            proposal_id: PROPOSAL_ID,
            proj_cd: 'ECL/SODEPUR',
            mine_cd: 'M-1',
            area_cd: 'A-1',
            acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
          }),
          create: vi.fn(),
        },
        plot_schedule: {
          findMany: vi.fn().mockResolvedValue([
            {
              schedule_id: BigInt(201),
              plot_no: '101',
              to_be_acquired_area: '1.2500',
              poss_status: 'PENDING',
              acq_status: 'AWARDED',
            },
            {
              schedule_id: BigInt(202),
              plot_no: '102',
              to_be_acquired_area: '0.7500',
              poss_status: 'PENDING',
              acq_status: 'AWARDED',
            },
          ]),
          updateMany: vi.fn().mockResolvedValue({ count: 2 }),
        },
        possession_proposal: {
          findMany: vi.fn().mockResolvedValue([{ poss_proposal_ref: 'PP/ECL_SODEPUR/0001' }]),
          create: vi.fn().mockImplementation(async ({ data }) => ({
            poss_proposal_id: '44444444-4444-4444-8444-444444444444',
            ...data,
          })),
        },
        record: {
          create: vi.fn().mockImplementation(async ({ data }) => data),
        },
      }
      ;(db.$transaction as any).mockImplementation(async (cb: any) => cb(txMock))

      const res = await possRepo.createCbaPossessionProposal({
        parent_proposal_id: PROPOSAL_ID,
        proposal_no: 'PP/ECL_SODEPUR/0002',
        proj_cd: 'ECL/SODEPUR',
        purpose_justification: 'Stage-1 pit expansion',
        schedule_ids: [201, 202],
        officer_name: 'Unit Nodal Officer',
      })

      expect(res.poss_proposal_ref).toBe('PP/ECL_SODEPUR/0002')
      expect(res.total_area).toBe(2)
      expect(res.status).toBe(WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH)
      expect(txMock.acq_proposal.create).not.toHaveBeenCalled()
      expect(txMock.possession_proposal.create).toHaveBeenCalledTimes(1)
      expect(txMock.record.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            poss_proposal_id: '44444444-4444-4444-8444-444444444444',
            status: WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH,
          }),
        })
      )
      const plotUpdateCall = txMock.plot_schedule.updateMany.mock.calls[0][0]
      expect(plotUpdateCall.data.poss_status).toBeUndefined()
      expect(plotUpdateCall.data.poss_proposal_id).toBe('44444444-4444-4444-8444-444444444444')
    })

    it('findRegisteredMobileDevices returns active devices ordered cleanly', async () => {
      ;(db.mobile_device.findMany as any).mockResolvedValue([
        {
          device_id: 'DEV-01',
          user_id: 'usr-1',
          device_name: 'Field Tablet 01',
          platform: 'ANDROID',
          app_version: '2.1.0',
          status: 'ACTIVE',
          registered_ts: BigInt(1760000000),
          last_sync_ts: null,
        },
      ])

      const devices = await possRepo.findRegisteredMobileDevices()
      expect(devices).toHaveLength(1)
      expect(devices[0].device_id).toBe('DEV-01')
      expect(db.mobile_device.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: 'ACTIVE' } })
      )
    })
  })

  describe('Durable PrismaEncroachmentRepository (DB Mode)', () => {
    it('creates, queries active plot encroachments, and updates status in db.encroachment using epoch seconds', async () => {
      const repo = new PrismaEncroachmentRepository()

      ;(db.encroachment.create as any).mockImplementation(async ({ data }) => data)
      ;(db.encroachment.findUnique as any).mockResolvedValue({
        encroachment_id: 'enc-1',
        proposal_id: PROPOSAL_ID,
        plot_id: 'PLOT-10',
        schedule_id: BigInt(10),
        encroacher_name: 'Illegal Shed',
        encroached_area_acres: '0.2500',
        encroachment_type: 'COMMERCIAL',
        eviction_status: 'DETECTED',
        photo_file_ids: ['file-1'],
        detection_date: '2026-03-01',
        entry_ts: BigInt(1760000000),
      })
      ;(db.encroachment.findMany as any).mockImplementation(async () => [
        {
          encroachment_id: 'enc-1',
          proposal_id: PROPOSAL_ID,
          plot_id: 'PLOT-10',
          schedule_id: BigInt(10),
          encroacher_name: 'Illegal Shed',
          encroached_area_acres: '0.2500',
          encroachment_type: 'COMMERCIAL',
          eviction_status: 'DETECTED',
          photo_file_ids: ['file-1'],
          detection_date: '2026-03-01',
          entry_ts: BigInt(1760000000),
        },
      ])
      ;(db.encroachment.update as any).mockImplementation(async ({ where, data }) => ({
        encroachment_id: where.encroachment_id,
        proposal_id: PROPOSAL_ID,
        plot_id: 'PLOT-10',
        schedule_id: BigInt(10),
        encroacher_name: 'Illegal Shed',
        encroached_area_acres: '0.2500',
        encroachment_type: 'COMMERCIAL',
        photo_file_ids: ['file-1'],
        detection_date: '2026-03-01',
        ...data,
      }))

      const created = await repo.create({
        proposal_id: PROPOSAL_ID,
        plot_id: 'PLOT-10',
        schedule_id: '10',
        encroacher_name: 'Illegal Shed',
        encroached_area_acres: 0.25,
        encroachment_type: 'COMMERCIAL',
        photo_file_ids: ['file-1'],
        detection_date: '2026-03-01',
      })

      expect(typeof created.entry_ts).toBe('bigint')
      // Sanity check epoch seconds (< year 3000 in seconds, not milliseconds)
      expect(Number(created.entry_ts)).toBeLessThan(100_000_000_000)

      const active = await repo.findActiveByPlotIds(['PLOT-10'])
      expect(active).toHaveLength(1)
      expect(db.encroachment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            plot_id: { in: ['PLOT-10'] },
            eviction_status: { notIn: [...RESOLVED_EVICTION_STATUSES] },
          },
        })
      )

      const resolved = await repo.update('enc-1', {
        eviction_status: 'DEMOLISHED_VACATED',
        resolution_type: 'DEMOLISHED_VACATED',
        resolved_ts: (created.entry_ts ?? BigInt(0)) + BigInt(60),
      })
      expect(resolved.eviction_status).toBe('DEMOLISHED_VACATED')
      expect(typeof resolved.updt_ts).toBe('bigint')
      expect(Number(resolved.updt_ts)).toBeLessThan(100_000_000_000)
      expect(typeof resolved.resolved_ts).toBe('bigint')
    })
  })

  describe('M8 ConvergenceService & PrismaConvergenceRepository (§38 Inversion)', () => {
    it('converges Mode 2 RFCTLARR for ANY order_type prior to SIGNED_LOCKED possession while preserving CBA Mode 1 block', () => {
      const convService = new ConvergenceService()

      const mode2RegularLand = convService.evaluateCandidate({
        claim_id: CLAIM_ID,
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        order_type: disbursementConfig.orderTypes.LAND,
        award_state: 'AwardPublished',
        claim_state: 'PaymentEligible',
        possession_status: 'PENDING',
        census_state: 'LOCKED',
      })

      expect(mode2RegularLand.is_converged).toBe(true)
      expect(mode2RegularLand.missing_pillars).toHaveLength(0)
      expect(mode2RegularLand.details.is_section_38_deposit).toBe(true)
      expect(mode2RegularLand.details.possession_taken).toBe(true)
      expect(mode2RegularLand.details.pillar_3_possession_locked).toBe(true)
      expect(mode2RegularLand.details.pillar_3_reason).toContain('RFCTLARR 2013 §38')

      const mode2Rnr = convService.evaluateCandidate({
        claim_id: CLAIM_ID,
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        order_type: disbursementConfig.orderTypes.RNR,
        award_state: 'AwardPublished',
        claim_state: 'PaymentEligible',
        possession_status: 'PENDING',
        census_state: 'LOCKED',
      })
      expect(mode2Rnr.is_converged).toBe(true)

      const mode1Cba = convService.evaluateCandidate({
        claim_id: CLAIM_ID,
        acq_mode_id: ACQ_MODE_ID.CBA,
        order_type: disbursementConfig.orderTypes.LAND,
        award_state: 'AwardPublished',
        claim_state: 'PaymentEligible',
        possession_status: 'PENDING',
        census_state: 'LOCKED',
      })
      expect(mode1Cba.is_converged).toBe(false)
      expect(mode1Cba.missing_pillars).toContain(CONVERGENCE_PILLARS.POSSESSION_NOT_TAKEN)
    })

    it('PrismaConvergenceRepository hydrates acq_mode_id, deed_reg_no, order_type, and is_section_38_deposit cleanly', async () => {
      ;(db.form_i_claim.findUnique as any).mockResolvedValue({
        id: CLAIM_ID,
        proposal_id: PROPOSAL_ID,
        owner_id: 'owner-1',
        plot_id: 'plot-rf-1',
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        state: 'PaymentEligible',
        compensation_payroll_line: [
          {
            id: PAYROLL_LINE_ID,
            payroll_id: 'pay-1',
            compensation_payroll: { state: 'AwardPublished' },
          },
        ],
      })
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        deed_reg_no: null,
      })
      ;(db.order_line.findFirst as any).mockResolvedValue({
        order: { order_type: disbursementConfig.orderTypes.LAND },
      })
      ;(db.record.findFirst as any).mockResolvedValue(null)
      ;(db.plot_schedule.findFirst as any).mockResolvedValue(null)

      const convRepo = new PrismaConvergenceRepository()
      const convService = new ConvergenceService(convRepo)

      const claimDiagnosis = await convService.checkClaim(CLAIM_ID)
      expect(claimDiagnosis.is_converged).toBe(true)
      expect(claimDiagnosis.details.is_section_38_deposit).toBe(true)
      expect(claimDiagnosis.details.pillar_3_reason).toContain('RFCTLARR 2013 §38')

      ;(db.compensation_payroll_line.findUnique as any).mockResolvedValue({
        id: PAYROLL_LINE_ID,
        payroll_id: 'pay-1',
        claim_id: CLAIM_ID,
        compensation_payroll: {
          proposal_id: PROPOSAL_ID,
          acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
          state: 'AwardPublished',
        },
        form_i_claim: { state: 'PaymentEligible', plot_id: 'plot-rf-1' },
      })
      ;(db.order_line.findUnique as any).mockResolvedValue({
        order: { order_type: disbursementConfig.orderTypes.COMBINED },
      })

      const hydratedLine = await convRepo.getLineConvergenceData(PAYROLL_LINE_ID)
      expect(hydratedLine?.acq_mode_id).toBe(ACQ_MODE_ID.RFCTLARR)
      expect(hydratedLine?.order_type).toBe(disbursementConfig.orderTypes.COMBINED)
      expect(hydratedLine?.is_section_38_deposit).toBe(true)
      expect(hydratedLine?.plot_id).toBe('plot-rf-1')
    })
  })
})
