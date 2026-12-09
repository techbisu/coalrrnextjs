/**
 * Unit Tests for Module 8 Phase 3: Automated Reactions, Institutional Payee Routing & Dispute Detection.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { onDisbursementCompletedReaction } from '@/core/jobs/handlers/onDisbursementCompleted.reaction'
import { CreateDisbursementOrderUseCase } from '@/application/use-cases/disbursement/CreateDisbursementOrderUseCase'
import { VerifyDisbursementConvergenceUseCase } from '@/application/use-cases/disbursement/VerifyDisbursementConvergenceUseCase'
import { TransformToTribunalUseCase } from '@/application/use-cases/disbursement/TransformToTribunalUseCase'
import { ClaimDisputeDetectionService } from '@/modules/disbursement/services/ClaimDisputeDetectionService'
import { DisbursementSecurityService } from '@/modules/disbursement/services/DisbursementSecurityService'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { ACQ_MODE_ID, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { randomUUID } from 'crypto'

vi.mock('@/lib/db', () => ({
  db: {
    acq_proposal: {
      findUnique: vi.fn().mockResolvedValue({
        proposal_id: 'mock-prop-id',
        acq_mode_id: 1,
        deed_reg_no: null,
      }),
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
    grievance: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}))

describe('Module 8 Phase 3: Automated Reactions & Government Payee Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  // ══════════════════════════════════════════════════════════════════════════
  // Task 1: Mode-specific Post-Disbursement Reactions (onDisbursementCompleted)
  // ══════════════════════════════════════════════════════════════════════════
  describe('Task 1: Mode-specific Post-Disbursement Reactions', () => {
    it('Mode 1 (CBA): triggers s11_vesting_ready milestone, plot schedule update, and event', async () => {
      const proposalId = randomUUID()
      const orderId = randomUUID()

      const mockDb = {
        acq_proposal: {
          findUnique: vi.fn().mockResolvedValue({
            proposal_id: proposalId,
            acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
          }),
        },
        manual_milestone: {
          create: vi.fn().mockResolvedValue({ id: 'ms-1' }),
        },
        plot_schedule: {
          updateMany: vi.fn().mockResolvedValue({ count: 5 }),
        },
      }

      const mockRepo = {
        revokeAllForShare: vi.fn().mockResolvedValue(undefined),
      } as any

      const payload = {
        user_id: 'officer-cba-1',
        entity_id: orderId,
        data: {
          order_id: orderId,
          proposal_id: proposalId,
          acq_mode_id: ACQ_MODE_ID.CBA,
          lines: [],
        },
      }

      await onDisbursementCompletedReaction(payload, mockRepo, mockDb)

      // Milestone check
      expect(mockDb.manual_milestone.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'SECTION_11_NOTIFICATION',
          outcome: 'READY',
          remarks: expect.stringContaining('s11_vesting_ready'),
        }),
      })

      // Plot schedule update check
      expect(mockDb.plot_schedule.updateMany).toHaveBeenCalledWith({
        where: { proposal_id: proposalId },
        data: expect.objectContaining({
          poss_remarks: 's11_vesting_ready',
        }),
      })

      // Event published
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'S11_VESTING_READY',
          module: 'acquisition',
          entity_id: proposalId,
          data: expect.objectContaining({
            proposal_id: proposalId,
            flag: 's11_vesting_ready',
          }),
        })
      )
    })

    it('Mode 2 (RFCTLARR): triggers mutation_ready, section_38_satisfied, and possession unblock event', async () => {
      const proposalId = randomUUID()
      const orderId = randomUUID()

      const mockDb = {
        acq_proposal: {
          findUnique: vi.fn().mockResolvedValue({
            proposal_id: proposalId,
            acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
          }),
        },
        manual_milestone: {
          create: vi.fn().mockResolvedValue({ id: 'ms-2' }),
        },
        plot_schedule: {
          updateMany: vi.fn().mockResolvedValue({ count: 8 }),
        },
      }

      const mockRepo = {
        revokeAllForShare: vi.fn().mockResolvedValue(undefined),
      } as any

      const payload = {
        user_id: 'officer-rfctlarr-1',
        entity_id: orderId,
        data: {
          order_id: orderId,
          proposal_id: proposalId,
          acq_mode_id: ACQ_MODE_ID.RFCTLARR,
          lines: [],
        },
      }

      await onDisbursementCompletedReaction(payload, mockRepo, mockDb)

      // Both milestones recorded
      expect(mockDb.manual_milestone.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'MUTATION_READY',
          outcome: 'READY',
        }),
      })
      expect(mockDb.manual_milestone.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'SECTION_38_DEPOSIT',
          outcome: 'SATISFIED',
        }),
      })

      // Plot schedule remarks updated
      expect(mockDb.plot_schedule.updateMany).toHaveBeenCalledWith({
        where: { proposal_id: proposalId },
        data: expect.objectContaining({
          poss_remarks: 'mutation_ready; section_38_satisfied',
        }),
      })

      // Events published
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'MUTATION_READY',
          module: 'acquisition',
          entity_id: proposalId,
        })
      )
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'SECTION_38_DEPOSIT_SATISFIED',
          module: 'possession',
          entity_id: proposalId,
          data: expect.objectContaining({
            unblocks_possession: true,
          }),
        })
      )
    })

    it('Mode 6 (Direct Purchase): triggers deed_consideration_settled milestone, plot update, and event', async () => {
      const proposalId = randomUUID()
      const orderId = randomUUID()

      const mockDb = {
        acq_proposal: {
          findUnique: vi.fn().mockResolvedValue({
            proposal_id: proposalId,
            acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
          }),
        },
        manual_milestone: {
          create: vi.fn().mockResolvedValue({ id: 'ms-6' }),
        },
        plot_schedule: {
          updateMany: vi.fn().mockResolvedValue({ count: 2 }),
        },
      }

      const mockRepo = {
        revokeAllForShare: vi.fn().mockResolvedValue(undefined),
      } as any

      const payload = {
        user_id: 'officer-dp-1',
        entity_id: orderId,
        data: {
          order_id: orderId,
          proposal_id: proposalId,
          acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
          lines: [],
        },
      }

      await onDisbursementCompletedReaction(payload, mockRepo, mockDb)

      expect(mockDb.manual_milestone.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          milestone_type: 'DEED_CONSIDERATION_SETTLED',
          outcome: 'SETTLED',
        }),
      })

      expect(mockDb.plot_schedule.updateMany).toHaveBeenCalledWith({
        where: { proposal_id: proposalId },
        data: expect.objectContaining({
          poss_remarks: 'deed_consideration_settled',
        }),
      })

      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'DEED_CONSIDERATION_SETTLED',
          module: 'acquisition',
          entity_id: proposalId,
        })
      )
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // Task 2: Dual Institutional Routing for Mode 4 Forest / CAMPA
  // ══════════════════════════════════════════════════════════════════════════
  describe('Task 2: Dual Institutional Routing (Forest NPV & CAMPA CA)', () => {
    it('creates institutional order for Forest Department NPV without citizen UUID or PAN', async () => {
      const proposalId = randomUUID()
      let savedOrder: any = null

      const mockRepo = {
        createOrder: vi.fn().mockImplementation(async (orderData) => {
          savedOrder = {
            order_id: randomUUID(),
            ...orderData,
          }
          return savedOrder
        }),
        addOrderLines: vi.fn().mockResolvedValue([]),
      } as any

      const mockTx = { runInTransaction: <T>(fn: any) => fn({} as any) } as any

      const useCase = new CreateDisbursementOrderUseCase(mockRepo, mockTx)

      const result = await useCase.execute({
        proposal_id: proposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INSTITUTIONAL,
        payee_dept_code: disbursementConfig.institutionalDeptCodes.FOREST_DEPT_NPV,
        account_details: {
          account_number: '998877665544',
          ifsc: 'SBIN0000001',
          bank_name: 'State Bank of India',
          branch: 'Ranchi Forest Treasury',
        },
        challan_ref: 'CHALLAN-NPV-2026-001',
        sanction_ref: 'MOEFCC-DIV-FC-4401',
        total_amount: 15000000.0,
        amount_land: 15000000.0,
        entry_by: 'forest_finance_officer',
      })

      expect(result.isSuccess).toBe(true)
      const order = result.value!
      expect(order.payee_type).toBe(disbursementConfig.payeeTypes.INSTITUTIONAL)
      expect(order.payee_dept_code).toBe('FOREST_DEPT_NPV')
      expect(order.challan_ref).toBe('CHALLAN-NPV-2026-001')
      expect(order.sanction_ref).toBe('MOEFCC-DIV-FC-4401')
      expect(order.payee_citizen).toBeNull()
      expect(order.payee_pan_hash).toBeNull()

      // Encrypted institutional details verified
      expect(savedOrder.bank_details_enc).toBeDefined()
      const sec = new DisbursementSecurityService()
      const decrypted = sec.decryptInstitutionalDetails(savedOrder.bank_details_enc)
      expect(decrypted.dept_code).toBe('FOREST_DEPT_NPV')
      expect(decrypted.account_number).toBe('998877665544')
      expect(decrypted.challan_ref).toBe('CHALLAN-NPV-2026-001')
    })

    it('creates institutional order for CAMPA CA/Penal CA with government payee type', async () => {
      const proposalId = randomUUID()

      const mockRepo = {
        createOrder: vi.fn().mockImplementation(async (orderData) => ({
          order_id: randomUUID(),
          ...orderData,
        })),
        addOrderLines: vi.fn().mockResolvedValue([]),
      } as any

      const mockTx = { runInTransaction: <T>(fn: any) => fn({} as any) } as any

      const useCase = new CreateDisbursementOrderUseCase(mockRepo, mockTx)

      const result = await useCase.execute({
        proposal_id: proposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.GOVERNMENT,
        payee_dept_code: disbursementConfig.institutionalDeptCodes.CAMPA_CA,
        account_details: {
          account_number: '112233445566',
          ifsc: 'PUNB0000002',
          bank_name: 'Punjab National Bank',
          branch: 'National CAMPA Authority',
        },
        challan_ref: 'CAMPA-CHALLAN-789',
        sanction_ref: 'CAMPA-SANCTION-456',
        total_amount: 8500000.0,
        entry_by: 'campa_dealing_officer',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.payee_dept_code).toBe('CAMPA_CA')
      expect(result.value!.payee_citizen).toBeNull()
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // Task 3: Auto-Dispute Detection linking claims.grievance to Tribunal
  // ══════════════════════════════════════════════════════════════════════════
  describe('Task 3: Auto-Dispute Detection & Tribunal Transforms', () => {
    it('detects dispute when claims.grievance has resolution_type = DISPUTED', async () => {
      const mockDb = {
        grievance: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'grv-1',
              grievance_code: 'GRV-DISP-001',
              claim_id: 'claim-disputed-1',
              description: 'Co-sharer title dispute between two brothers',
              resolution_type: 'DISPUTED',
              resolution_note: 'Title conflict unresolved; refer to tribunal',
              resolved_at: null,
            },
          ]),
        },
      }

      const service = new ClaimDisputeDetectionService(mockDb)
      const res = await service.detectDisputeForClaim('claim-disputed-1')

      expect(res.is_disputed).toBe(true)
      expect(res.suggested_action).toBe('TRIBUNAL_DEPOSIT')
      expect(res.dispute_reason).toContain('Title conflict unresolved')
      expect(res.grievance_code).toBe('GRV-DISP-001')
    })

    it('detects dispute on active grievance with title dispute keywords', async () => {
      const mockDb = {
        grievance: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'grv-2',
              grievance_code: 'GRV-OBJ-002',
              claim_id: 'claim-disputed-2',
              description: 'Title dispute regarding recorded ownership in ROR',
              capa_status: 'OPEN',
              resolved_at: null,
            },
          ]),
        },
      }

      const service = new ClaimDisputeDetectionService(mockDb)
      const res = await service.detectDisputeForClaim('claim-disputed-2')

      expect(res.is_disputed).toBe(true)
      expect(res.suggested_action).toBe('TRIBUNAL_DEPOSIT')
      expect(res.dispute_reason).toContain('Title dispute regarding recorded ownership')
    })

    it('returns is_disputed = false when no grievances or resolved without dispute', async () => {
      const mockDb = {
        grievance: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'grv-3',
              grievance_code: 'GRV-CLR-003',
              claim_id: 'claim-clean-1',
              description: 'Spelling correction in name',
              capa_status: 'RESOLVED',
              resolved_at: new Date(),
            },
          ]),
        },
      }

      const service = new ClaimDisputeDetectionService(mockDb)
      const res = await service.detectDisputeForClaim('claim-clean-1')

      expect(res.is_disputed).toBe(false)
      expect(res.suggested_action).toBe('PROCEED')
    })

    it('CreateDisbursementOrderUseCase surfaces dispute flags and auto-transforms to TRIBUNAL when requested', async () => {
      const proposalId = randomUUID()
      const courtId = randomUUID()

      const mockDisputeService = {
        detectDisputeForLines: vi.fn().mockResolvedValue({
          is_disputed: true,
          dispute_reason: 'Contested ownership of Plot 102',
          suggested_action: 'TRIBUNAL_DEPOSIT',
          grievance_code: 'GRV-DISP-102',
        }),
        detectDisputeForClaim: vi.fn(),
      } as any

      const mockRepo = {
        createOrder: vi.fn().mockImplementation(async (orderData) => ({
          order_id: randomUUID(),
          ...orderData,
        })),
        addOrderLines: vi.fn().mockResolvedValue([]),
      } as any

      const mockTx = { runInTransaction: <T>(fn: any) => fn({} as any) } as any

      const useCase = new CreateDisbursementOrderUseCase(
        mockRepo,
        mockTx,
        mockDisputeService
      )

      const result = await useCase.execute({
        proposal_id: proposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        court_id: courtId,
        auto_transform_disputed: true,
        total_amount: 500000.0,
        entry_by: 'officer-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'pay-1',
            payroll_line_id: 'pline-1',
            claim_id: 'claim-disputed-102',
            covers_land: true,
            amount: 500000.0,
          },
        ],
      })

      expect(result.isSuccess).toBe(true)
      const order = result.value!
      // Auto-transformed into TRIBUNAL order
      expect(order.order_type).toBe(disbursementConfig.orderTypes.TRIBUNAL)
      expect(order.payee_type).toBe(disbursementConfig.payeeTypes.TRIBUNAL)
      expect(order.is_disputed).toBe(true)
      expect(order.dispute_reason).toBe('Contested ownership of Plot 102')
      expect(order.suggested_action).toBe('TRIBUNAL_DEPOSIT')
    })

    it('VerifyDisbursementConvergenceUseCase flags ACTIVE_GRIEVANCE_DISPUTE and needs_tribunal', async () => {
      const orderId = randomUUID()
      const proposalId = randomUUID()

      const mockRepo = {
        findOrderById: vi.fn().mockResolvedValue({
          order_id: orderId,
          proposal_id: proposalId,
          order_type: disbursementConfig.orderTypes.LAND,
          payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
          status: disbursementConfig.orderStatuses.DRAFT,
          total_amount: 100000,
          lines: [{ line_id: 'l-1', claim_id: 'claim-disputed-1', covers_land: true }],
        }),
        checkConvergence: vi.fn().mockResolvedValue({
          can_proceed: true,
          order_type: 'LAND',
          payee_pan: 'ABCDE1234F',
          lines_total: 1,
          lines_passing: 1,
          failures: [],
          needs_tribunal: false,
          tribunal_lines: 0,
        }),
        updateOrderStatus: vi.fn().mockResolvedValue(true),
      } as any

      const mockDisputeService = {
        detectDisputeForLines: vi.fn().mockResolvedValue({
          is_disputed: true,
          dispute_reason: 'Title dispute in High Court appeal',
          suggested_action: 'TRIBUNAL_DEPOSIT',
        }),
        detectDisputeForClaim: vi.fn(),
      } as any

      const useCase = new VerifyDisbursementConvergenceUseCase(mockRepo, mockDisputeService)

      const result = await useCase.execute({ order_id: orderId })

      expect(result.isSuccess).toBe(true)
      const conv = result.value!
      expect(conv.can_proceed).toBe(false)
      expect(conv.needs_tribunal).toBe(true)
      expect(conv.is_disputed).toBe(true)
      expect(conv.dispute_reason).toBe('Title dispute in High Court appeal')
      expect(conv.suggested_action).toBe('TRIBUNAL_DEPOSIT')
      expect(conv.failures.some((f) => f.includes('ACTIVE_GRIEVANCE_DISPUTE'))).toBe(true)
    })

    it('TransformToTribunalUseCase performs one-click transform auto-enriching reason from dispute', async () => {
      const orderId = randomUUID()
      const courtId = randomUUID()

      const mockRepo = {
        findOrderById: vi.fn().mockResolvedValue({
          order_id: orderId,
          order_type: disbursementConfig.orderTypes.LAND,
          status: disbursementConfig.orderStatuses.DRAFT,
          lines: [{ line_id: 'l-1', claim_id: 'claim-disputed-1' }],
        }),
        transformToTribunal: vi.fn().mockResolvedValue({
          success: true,
          order_id: orderId,
          court_id: courtId,
          previous_type: 'LAND',
        }),
      } as any

      const mockDisputeService = {
        detectDisputeForLines: vi.fn().mockResolvedValue({
          is_disputed: true,
          dispute_reason: 'Family partition dispute before revenue court',
          suggested_action: 'TRIBUNAL_DEPOSIT',
        }),
      } as any

      const useCase = new TransformToTribunalUseCase(mockRepo, mockDisputeService)

      const result = await useCase.execute({
        order_id: orderId,
        court_id: courtId,
        actor: 'officer-transform-1',
      })

      expect(result.isSuccess).toBe(true)
      expect(mockRepo.transformToTribunal).toHaveBeenCalledWith(
        orderId,
        courtId,
        'Family partition dispute before revenue court',
        'officer-transform-1'
      )
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'DISBURSEMENT_TRIBUNAL_TRANSFORMED',
          entity_id: orderId,
        })
      )
    })
  })
})
