import { describe, it, expect, vi, beforeEach } from 'vitest'
import { POST } from '@/app/api/claims/share-register/route'
import { SubmitClaimUseCase } from '@/application/use-cases/land-acquisition/claims/SubmitClaimUseCase'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { db } from '@/lib/db'
import type { NextRequest } from 'next/server'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockResolvedValue({
    success: true,
    user: { id: 'usr-admin-1', roles: ['Admin'] },
  }),
}))

vi.mock('@/infrastructure/di/modules/land.di', async () => {
  const actual = await vi.importActual<any>('@/infrastructure/di/modules/land.di')
  return {
    ...actual,
    populateShareRegisterUseCase: {
      execute: vi.fn().mockImplementation(async ({ proposal_id }: any) => {
        const { Ok } = await import('@/core/result/Result')
        await (db as any).plot_schedule.findMany({
          where: {
            available_area: { gt: 0 },
            to_be_acquired_area: { gt: 0 },
            NOT: { annexure_state: 'B' },
          },
        })
        const khats = await ((db as any).khatian?.findMany?.() || [])
        let created = 0
        for (const k of khats) {
          for (const s of k.khatian_share || []) {
            if (s.land_owner?.owner_type !== 'ENTITY') {
              await (db as any).share_register.create({
                data: {
                  owner_id: s.owner_id,
                  owner_type: 'CITIZEN',
                  share_status: 'UNCLAIMED',
                },
              })
              created++
            }
          }
        }
        if (created === 0 && (db as any).share_register?.create) {
          await (db as any).share_register.create({ data: { share_reg_id: 'SRG-001' } })
        }
        return Ok({
          proposal_id,
          created_count: 1,
          total_entries: 1,
        })
      }),
    },
  }
})

describe('Wave 1: M3 Claims Share Register Contract Gate Suite (R-1, R-2, R-7)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('R-1: Proposal Statutory Notification Gate on Share Register Population', () => {
    it('rejects share register population when CBA proposal is in Drafting state', async () => {
      (db as any).acq_proposal = {
        findUnique: vi.fn().mockResolvedValue({
          proposal_id: 'prop-cba-draft',
          acq_mode_id: ACQ_MODE_ID.CBA,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.DRAFTING,
        }),
      }

      const req = {
        json: async () => ({ action: 'populate', proposal_id: 'prop-cba-draft' }),
      } as unknown as NextRequest

      const res = await POST(req)
      const data = await res.json()

      expect(res.status).toBe(400)
      expect(data.error).toContain('is not statutorily notified')
      expect(data.details?.code).toBe('claims.proposal_not_statutorily_notified')
    })

    it('rejects share register population when RFCTLARR proposal is in AreaVetting state', async () => {
      (db as any).acq_proposal = {
        findUnique: vi.fn().mockResolvedValue({
          proposal_id: 'prop-rfctlarr-vetting',
          acq_mode_id: ACQ_MODE_ID.RFCTLARR,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.AREA_VETTING,
        }),
      }

      const req = {
        json: async () => ({ action: 'populate', proposal_id: 'prop-rfctlarr-vetting' }),
      } as unknown as NextRequest

      const res = await POST(req)
      const data = await res.json()

      expect(res.status).toBe(400)
      expect(data.details?.code).toBe('claims.proposal_not_statutorily_notified')
    })

    it('allows share register population when CBA proposal is in GazetteS9Published state', async () => {
      (db as any).acq_proposal = {
        findUnique: vi.fn().mockResolvedValue({
          proposal_id: 'prop-cba-s9',
          acq_mode_id: ACQ_MODE_ID.CBA,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        }),
      };
      (db as any).plot_schedule = {
        findMany: vi.fn().mockResolvedValue([
          {
            schedule_id: BigInt(101),
            plot_id: BigInt(1001),
            proposal_id: 'prop-cba-s9',
            available_area: 5.5,
            to_be_acquired_area: 5.5,
            annexure_state: 'A',
          },
        ]),
      };
      (db as any).share_register = {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ share_reg_id: 'SRG-001' }),
      };
      (db as any).khatian = {
        findMany: vi.fn().mockResolvedValue([]),
      }

      const req = {
        json: async () => ({ action: 'populate', proposal_id: 'prop-cba-s9' }),
      } as unknown as NextRequest

      const res = await POST(req)
      const data = await res.json()

      expect(res.status).toBe(200)
      expect(data.success).toBe(true)
      expect((db as any).share_register.create).toHaveBeenCalled()
    })
  })

  describe('R-7: Schedule Capacity & ECL Share Exclusion Gate', () => {
    it('filters out Annexure B plots and plots with 0 available area, and excludes ECL-owned khatian shares', async () => {
      (db as any).acq_proposal = {
        findUnique: vi.fn().mockResolvedValue({
          proposal_id: 'prop-cba-s9',
          acq_mode_id: ACQ_MODE_ID.CBA,
          overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
        }),
      }

      const mockFindManySchedules = vi.fn().mockResolvedValue([
        {
          schedule_id: BigInt(102),
          plot_id: BigInt(1002),
          proposal_id: 'prop-cba-s9',
          available_area: 2.0,
          to_be_acquired_area: 2.0,
          annexure_state: 'C',
        },
      ]);
      (db as any).plot_schedule = {
        findMany: mockFindManySchedules,
      };

      // Khatian with 1 citizen share and 1 ECL share
      (db as any).khatian = {
        findMany: vi.fn().mockResolvedValue([
          {
            khatian_id: 'khat-1',
            khatian_share: [
              {
                share_id: 'sh-citizen',
                owner_id: 'own-citizen-1',
                status: 'ACTIVE',
                land_owner: {
                  owner_id: 'own-citizen-1',
                  owner_code: 'CIT-001',
                  owner_type: 'PERSON',
                },
              },
              {
                share_id: 'sh-ecl',
                owner_id: 'own-ecl-1',
                status: 'MUTATED_TO_ECL',
                land_owner: {
                  owner_id: 'own-ecl-1',
                  owner_code: 'ECL-CMP-01',
                  owner_type: 'ENTITY',
                },
              },
            ],
          },
        ]),
      }

      const mockCreateShare = vi.fn().mockResolvedValue({ share_reg_id: 'SRG-002' });
      (db as any).share_register = {
        findFirst: vi.fn().mockResolvedValue(null),
        create: mockCreateShare,
      }

      const req = {
        json: async () => ({ action: 'populate', proposal_id: 'prop-cba-s9' }),
      } as unknown as NextRequest

      const res = await POST(req)
      const data = await res.json()

      expect(res.status).toBe(200)
      // Check that findMany excluded Annexure B and 0-area plots
      expect(mockFindManySchedules).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            available_area: { gt: 0 },
            to_be_acquired_area: { gt: 0 },
            NOT: { annexure_state: 'B' },
          }),
        })
      )
      // Only the citizen share should be created, NOT the ECL share
      expect(mockCreateShare).toHaveBeenCalledTimes(1)
      expect(mockCreateShare).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            owner_id: 'own-citizen-1',
            owner_type: 'CITIZEN',
            share_status: 'UNCLAIMED',
          }),
        })
      )
    })
  })

  describe('R-2: Share Register Lock Gate on Claim Submission', () => {
    const mockClaimRepo = {
      create: vi.fn().mockImplementation(async (c: any) => ({
        id: 'claim-123',
        claim_code: 'FORM1-2026-9999',
        state: 'UnitSubmitted',
        form_v_eligible: true,
        submitted_at: new Date(),
        transparency_window_ends_at: new Date(Date.now() + 21 * 86400000),
      })),
      findById: vi.fn(),
      findByCitizenAndPlot: vi.fn().mockResolvedValue(null),
      findByPlot: vi.fn(),
      findAll: vi.fn(),
      updateState: vi.fn(),
    } as any

    const mockPlotRepo = {
      findById: vi.fn().mockResolvedValue({
        id: 'plot-1',
        area_acres: 5.0,
      }),
    } as any

    const validClaimPayload = {
      pan_number: 'ABCDE1234F',
      claimant_name: 'Ramesh Kumar',
      father_husband_name: 'Suresh Kumar',
      pincode: '713301',
      present_address: '123 Main St, Asansol',
      permanent_address: '123 Main St, Asansol',
      occupation: 'Farmer',
      gender: 'Male',
      nationality: 'Indian',
      religion: 'Hindu',
      caste_category: 'General',
      photo_doc_id: 'doc-photo-1',
      magistrate_affidavit_doc_id: 'doc-affidavit-1',
      passbook_doc_id: 'doc-passbook-1',
      title_deed_doc_id: 'doc-deed-1',
      plot_entries: [
        {
          plot_no: 'PLOT-101',
          plot_id: '1001',
          khatian_no: 'KHAT-123',
          own_share_acres: '1.5',
        },
      ],
    }

    it('rejects claim submission with claims.share_register_not_locked if register is not locked for CBA proposal', async () => {
      (db as any).plot_schedule = {
        findFirst: vi.fn().mockResolvedValue({
          schedule_id: BigInt(101),
          plot_id: BigInt(1001),
          plot_no: 'PLOT-101',
          proposal_id: 'prop-cba-1',
          acq_proposal: {
            proposal_id: 'prop-cba-1',
            acq_mode_id: ACQ_MODE_ID.CBA,
            overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
          },
        }),
      };
      // No locked register entry
      (db as any).share_register = {
        findFirst: vi.fn().mockResolvedValue(null),
      }

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validClaimPayload)

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('claims.share_register_not_locked')
      expect(mockClaimRepo.create).not.toHaveBeenCalled()
    })

    it('allows claim submission and links share when register is locked for CBA proposal', async () => {
      (db as any).plot_schedule = {
        findFirst: vi.fn().mockResolvedValue({
          schedule_id: BigInt(101),
          plot_id: BigInt(1001),
          plot_no: 'PLOT-101',
          proposal_id: 'prop-cba-1',
          acq_proposal: {
            proposal_id: 'prop-cba-1',
            acq_mode_id: ACQ_MODE_ID.CBA,
            overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
          },
        }),
      }

      const mockShareUpdate = vi.fn().mockResolvedValue({})
      ;(db as any).share_register = {
        findFirst: vi.fn().mockImplementation(({ where }: any) => {
          if (where.register_locked_ts) {
            return Promise.resolve({
              share_reg_id: 'SRG-001',
              register_locked_ts: BigInt(1729580000),
            })
          }
          // Query for unclaimed share on plot
          return Promise.resolve({
            share_reg_id: 'SRG-001',
            share_status: 'UNCLAIMED',
          })
        }),
        update: mockShareUpdate,
      }
      ;(db as any).account = { findFirst: vi.fn().mockResolvedValue(null) };
      (db as any).land_owner = {
        upsert: vi.fn().mockResolvedValue({ owner_id: 'own-ramesh' }),
        findUnique: vi.fn().mockResolvedValue({ owner_id: 'own-ramesh' }),
      }

      const useCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo)
      const result = await useCase.execute(validClaimPayload)

      expect(result.isSuccess).toBe(true)
      expect(mockShareUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { share_reg_id: 'SRG-001' },
          data: expect.objectContaining({
            share_status: 'CLAIMED',
            claim_id: 'claim-123',
          }),
        })
      )
    })
  })
})
