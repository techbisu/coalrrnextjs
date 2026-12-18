/**
 * tests/unit/employment/employment-guards-hardening.test.ts
 *
 * Phase A Hardening Verification Suite:
 * - PrismaEmploymentRepository.getMonetaryExhaustedSharesForPool (BR-02 XOR share-level join)
 * - oneJobPerPanCleared (DB-backed PAN resolution, fail-closed on missing PAN / DB error)
 * - formAUploaded (application_id -> pool_id -> file_attachment, rejects skipFormACheck)
 * - eightGatesPass (rejects skipGatesCheck & eightGatesPass meta bypasses, blocks on Gate 9)
 * - medicalPassed (DB-backed via screening_data / manual_milestone / checklist_submission, fail-closed)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { employmentGuards } from '@/modules/employment/workflow/employment.guards'
import { GUARDS } from '@/core/workflow/spine/guards'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { PrismaEmploymentRepository } from '@/infrastructure/persistence/repositories/PrismaEmploymentRepository'
import { db } from '@/lib/db'
import type { GuardContext } from '@/core/workflow/spine/types'

describe('Phase A — M9 Employment Hardening Guards & BR-02 XOR', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('PrismaEmploymentRepository.getMonetaryExhaustedSharesForPool (BR-02 XOR Share-Level Join)', () => {
    it('joins strictly at share-level (sr.share_reg_id = npc.share_reg_id) and maps exhausted rows', async () => {
      const spy = vi.spyOn(db, '$queryRawUnsafe').mockResolvedValue([
        {
          share_reg_id: 'SR-EXH-01',
          plot_no: '212',
          owner_name: 'Kamal Das',
          reason: 'LEDGER_AREA_EXHAUSTED_MONETARY',
        },
      ] as any)

      const repo = new PrismaEmploymentRepository()
      const rows = await repo.getMonetaryExhaustedSharesForPool('pool-uuid-1')

      expect(spy).toHaveBeenCalledTimes(1)
      const [sql, paramPoolId] = spy.mock.calls[0]
      expect(paramPoolId).toBe('pool-uuid-1')
      // Must join share-level, never plot-level
      expect(sql).toContain('ON sr.share_reg_id = npc.share_reg_id')
      expect(sql).toContain("sr.share_status IN ('EXHAUSTED_MONETARY', 'CANCELLED')")
      expect(sql).toContain("el.delta_type = 'AREA_EXHAUSTED_MONETARY'")
      expect(sql).toContain('opted_monetary_in_lieu')
      expect(sql).not.toContain('npc.schedule_id')
      expect(sql).not.toContain('fcp.claim_plot_id')
      expect(sql).toContain('fcp.id = npc.form_i_claim_plot_id')

      expect(rows).toEqual([
        {
          share_reg_id: 'SR-EXH-01',
          plot_no: '212',
          owner_name: 'Kamal Das',
          reason: 'LEDGER_AREA_EXHAUSTED_MONETARY',
        },
      ])
    })

    it('returns empty array when only a co-owner on the same plot opted monetary compensation (share-level isolation)', async () => {
      vi.spyOn(db, '$queryRawUnsafe').mockResolvedValue([] as any)

      const repo = new PrismaEmploymentRepository()
      const rows = await repo.getMonetaryExhaustedSharesForPool('pool-coowner-safe')

      expect(rows).toEqual([])
    })
  })

  describe('oneJobPerPanCleared (BR-1 Fail-Closed)', () => {
    const baseCtx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-pan-1',
      fromState: 'FORM_V_SUBMITTED',
      toState: 'UNIT_VERIFICATION',
      actorId: 10,
      actorRoles: ['CollieryManager'],
    }

    it('resolves PAN from application -> nominee_pool.nominee_pan_hash and blocks existing JOB_CONSUMED', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-pan-1',
            pool_id: 'pool-pan-1',
            nominee_pan_hash: 'stale-or-matching-hash',
          }),
          findFirst: vi.fn().mockResolvedValue(null),
        },
        employment_nominee_pool: {
          findUnique: vi.fn().mockResolvedValue({
            pool_id: 'pool-pan-1',
            nominee_pan_hash: 'canonical-pool-pan-hash',
          }),
        },
        entitlement_ledger: {
          findFirst: vi.fn().mockResolvedValue({
            entry_id: 'ledger-1',
            payee_pan_hash: 'canonical-pool-pan-hash',
            delta_type: 'JOB_CONSUMED',
          }),
        },
      }

      const res = await employmentGuards.oneJobPerPanCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('BR-1')
      expect(mockTx.entitlement_ledger.findFirst).toHaveBeenCalledWith({
        where: {
          payee_pan_hash: 'canonical-pool-pan-hash',
          delta_type: 'JOB_CONSUMED',
        },
      })
    })

    it('blocks when nominee PAN already holds another APPOINTED application', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-pan-1',
            pool_id: 'pool-pan-1',
            nominee_pan_hash: 'pan-hash-1',
          }),
          findFirst: vi.fn().mockResolvedValue({
            application_id: 'app-other-appointed',
            application_code: 'EMP/KJD/0009',
            state: 'APPOINTED',
          }),
        },
        employment_nominee_pool: {
          findUnique: vi.fn().mockResolvedValue({
            pool_id: 'pool-pan-1',
            nominee_pan_hash: 'pan-hash-1',
          }),
        },
        entitlement_ledger: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }

      const res = await employmentGuards.oneJobPerPanCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('EMP/KJD/0009')
    })

    it('fails closed when PAN hash cannot be resolved from application/pool', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
        employment_nominee_pool: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
        entitlement_ledger: {
          findFirst: vi.fn(),
        },
      }

      const res = await employmentGuards.oneJobPerPanCleared({
        ...baseCtx,
        tx: mockTx,
        meta: { pan: 'SHOULD_NOT_BYPASS_MISSING_ENTITY' },
      })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Unable to resolve nominee PAN hash')
    })

    it('fails closed when DB throws an exception (never returns passed: true)', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockRejectedValue(new Error('DB connection dropped')),
        },
      }

      const res = await employmentGuards.oneJobPerPanCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('DB connection dropped')

      const spineRes = await GUARDS.oneJobPerPanCleared({ ...baseCtx, tx: mockTx })
      expect(spineRes.passed).toBe(false)
    })

    it('passes when PAN resolves cleanly and has zero JOB_CONSUMED or other APPOINTED apps', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-pan-1',
            pool_id: 'pool-pan-1',
            nominee_pan_hash: 'clean-pan-hash',
          }),
          findFirst: vi.fn().mockResolvedValue(null),
        },
        employment_nominee_pool: {
          findUnique: vi.fn().mockResolvedValue({
            pool_id: 'pool-pan-1',
            nominee_pan_hash: 'clean-pan-hash',
          }),
        },
        entitlement_ledger: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }

      const res = await employmentGuards.oneJobPerPanCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(true)
    })
  })

  describe('formAUploaded (BR-FormA via file_attachment)', () => {
    const baseCtx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-forma-1',
      fromState: 'THRESHOLD_MET',
      toState: 'FORM_V_SUBMITTED',
      actorId: 10,
      actorRoles: ['LandClerk'],
    }

    it('rejects skipFormACheck: true in meta and enforces DB file_attachment check', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-forma-1',
            pool_id: 'pool-forma-1',
            nominee_pan_hash: 'pan-forma-1',
          }),
        },
        file_attachment: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      }

      const res = await employmentGuards.formAUploaded({
        ...baseCtx,
        tx: mockTx,
        meta: { skipFormACheck: true },
      })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Form-A signed copy must be uploaded')
    })

    it('passes when all active contributions in the pool have contribution-level Form-A attachments', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-forma-1',
            pool_id: 'pool-forma-1',
            nominee_pan_hash: 'pan-forma-1',
          }),
        },
        employment_nominee_pool: {
          findMany: vi.fn().mockResolvedValue([{ pool_id: 'pool-forma-1', status: 'THRESHOLD_MET' }]),
        },
        employment_nominee_pool_contribution: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'contrib-1', status: 'ACTIVE' },
            { id: 'contrib-2', status: 'ACTIVE' },
          ]),
        },
        file_attachment: {
          findMany: vi.fn().mockResolvedValue([
            { entity_id: 'contrib-1', file_id: 'f1' },
            { entity_id: 'contrib-2', file_id: 'f2' },
          ]),
        },
      }

      const res = await employmentGuards.formAUploaded({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(true)
    })

    it('fails when multi-owner pool (2+ ACTIVE contributions) has only 1 of 2 contribution Form-As even if legacy NOMINEE_POOL attachment exists', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-forma-1',
            pool_id: 'pool-forma-1',
            nominee_pan_hash: 'pan-forma-1',
          }),
        },
        employment_nominee_pool: {
          findMany: vi.fn().mockResolvedValue([{ pool_id: 'pool-forma-1', status: 'THRESHOLD_MET' }]),
        },
        employment_nominee_pool_contribution: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'contrib-1', status: 'ACTIVE' },
            { id: 'contrib-2', status: 'ACTIVE' },
          ]),
        },
        file_attachment: {
          findMany: vi.fn().mockImplementation(async ({ where }: any) => {
            if (where?.entity_type?.in?.includes('nominee_pool_contribution')) {
              return [{ entity_id: 'contrib-1', file_id: 'f1' }]
            }
            return [{ entity_id: 'pool-forma-1', file_id: 'legacy-pool-mirror' }]
          }),
        },
      }

      const res = await employmentGuards.formAUploaded({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Form-A signed copy must be uploaded')
    })

    it('rejects GENERATED_FORM_A_DRAFT files and passes when REVOKED sibling lacks Form-A while ACTIVE contribution is signed', async () => {
      const draftTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-forma-1',
            pool_id: 'pool-forma-1',
            nominee_pan_hash: 'pan-forma-1',
          }),
        },
        employment_nominee_pool_contribution: {
          findMany: vi.fn().mockResolvedValue([{ id: 'contrib-1', status: 'ACTIVE' }]),
        },
        file_attachment: {
          findMany: vi.fn().mockResolvedValue([
            {
              entity_id: 'contrib-1',
              file_id: 'file-1',
              file_record: { tags: 'GENERATED_FORM_A_DRAFT' },
            },
          ]),
        },
      }

      const draftRes = await employmentGuards.formAUploaded({ ...baseCtx, tx: draftTx })
      expect(draftRes.passed).toBe(false)

      const revokedSiblingTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-forma-1',
            pool_id: 'pool-forma-1',
            nominee_pan_hash: 'pan-forma-1',
          }),
        },
        employment_nominee_pool: {
          findMany: vi.fn().mockResolvedValue([
            { pool_id: 'pool-forma-1', status: 'THRESHOLD_MET' },
            { pool_id: 'pool-consumed-old', status: 'CONSUMED' },
            { pool_id: 'pool-cancelled-old', status: 'CANCELLED' },
          ]),
        },
        employment_nominee_pool_contribution: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'contrib-1', status: 'ACTIVE' },
            { id: 'contrib-revoked', status: 'REVOKED' },
          ]),
        },
        file_attachment: {
          findMany: vi.fn().mockResolvedValue([{ entity_id: 'contrib-1', file_id: 'signed-f1' }]),
        },
      }

      const okRes = await employmentGuards.formAUploaded({ ...baseCtx, tx: revokedSiblingTx })
      expect(okRes.passed).toBe(true)
    })

    it('fails when another active pool for the same nominee PAN lacks a signed Form-A attachment', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-forma-1',
            pool_id: 'pool-forma-1',
            nominee_pan_hash: 'pan-forma-1',
          }),
        },
        employment_nominee_pool: {
          findMany: vi.fn().mockResolvedValue([
            { pool_id: 'pool-forma-1', status: 'THRESHOLD_MET' },
            { pool_id: 'pool-forma-other', status: 'FORMING' },
          ]),
        },
        file_attachment: {
          findMany: vi
            .fn()
            .mockResolvedValueOnce([{ entity_id: 'pool-forma-1', file_id: 'f1' }])
            .mockResolvedValueOnce([]), // other pool missing attachment
        },
      }

      const res = await employmentGuards.formAUploaded({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('All nomination pools for this nominee must have signed Form-A')
    })
  })

  describe('eightGatesPass (No Meta Bypass, Includes Gate 9)', () => {
    const baseCtx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-8g-1',
      fromState: 'WEBSITE_PUBLICATION',
      toState: 'APPOINTED',
      actorId: 1,
      actorRoles: ['GM_LRE'],
    }

    it('rejects skipGatesCheck: true and eightGatesPass: true when application fails Gate 9 in DB', async () => {
      vi.spyOn(db.application, 'findUnique').mockResolvedValue({
        application_id: 'app-8g-1',
        application_code: 'EMP/PRJ/0001',
        pool_id: 'pool-8g-1',
        proj_cd: 'PRJ01',
        nominee_pan_hash: 'pan-8g-1',
        nominee_name: 'Candidate',
        nominee_gender: 'M',
        state: 'WEBSITE_PUBLICATION',
        publication_expires_ts: BigInt(1000000000),
        nominee_pool: {
          pool_id: 'pool-8g-1',
          status: 'THRESHOLD_MET',
          pooled_acreage: 2.5,
          nominee_pool_contribution: [{ status: 'ACTIVE', share_reg_id: 'SR-EXH' }],
        },
      } as any)
      vi.spyOn(db.project, 'findUnique').mockResolvedValue({ projCd: 'PRJ01', totalEmpSanctioned: 50 } as any)
      vi.spyOn(db.workflow_freeze, 'findMany').mockResolvedValue([] as any)
      vi.spyOn(db.grievance, 'findMany').mockResolvedValue([] as any)
      vi.spyOn(db.entitlement_ledger, 'findFirst').mockResolvedValue(null)
      vi.spyOn(db.entitlement_ledger, 'count').mockResolvedValue(0)
      vi.spyOn(db, '$queryRawUnsafe').mockResolvedValue([] as any) // Gate 8 unpossessed plots = 0
      vi.spyOn(db.manual_milestone, 'findFirst').mockResolvedValue(null) // Gate 9 missing statutory milestones
      vi.spyOn(db.employment_nominee_pool_contribution, 'findMany').mockResolvedValue([
        { id: 'contrib-8g-fail', status: 'ACTIVE' },
      ] as any)
      vi.spyOn(db.file_attachment, 'findMany').mockResolvedValue([
        { entity_id: 'contrib-8g-fail', file_id: 'signed-form-a-8g-fail' },
      ] as any)

      const res1 = await employmentGuards.eightGatesPass({
        ...baseCtx,
        meta: { skipGatesCheck: true, eightGatesPass: true },
      })
      expect(res1.passed).toBe(false)
      expect(res1.reason).toContain('Statutory Offline Milestones Cleared')
      expect(res1.reason).toContain('Missing offline milestone clearances')

      const res2 = await GUARDS.eightGatesPass({
        ...baseCtx,
        meta: { skipGatesCheck: true, eightGatesPass: true },
      })
      expect(res2.passed).toBe(false)
      expect(res2.reason).toContain('Statutory Offline Milestones Cleared')
      expect(res2.reason).toContain('Missing offline milestone clearances')
    })

    it('passes when all 10 gates pass in DB', async () => {
      vi.spyOn(db.application, 'findUnique').mockResolvedValue({
        application_id: 'app-8g-ok',
        application_code: 'EMP/PRJ/0002',
        pool_id: 'pool-8g-ok',
        proj_cd: 'PRJ01',
        nominee_pan_hash: 'pan-8g-ok',
        nominee_name: 'Candidate OK',
        nominee_gender: 'M',
        state: 'WEBSITE_PUBLICATION',
        publication_expires_ts: BigInt(1000000000),
        nominee_pool: {
          pool_id: 'pool-8g-ok',
          status: 'THRESHOLD_MET',
          pooled_acreage: 2.5,
          nominee_pool_contribution: [{ status: 'ACTIVE', share_reg_id: 'SR-OK' }],
        },
      } as any)
      vi.spyOn(db.project, 'findUnique').mockResolvedValue({ projCd: 'PRJ01', totalEmpSanctioned: 50 } as any)
      vi.spyOn(db.workflow_freeze, 'findMany').mockResolvedValue([] as any)
      vi.spyOn(db.grievance, 'findMany').mockResolvedValue([] as any)
      vi.spyOn(db.entitlement_ledger, 'findFirst').mockResolvedValue(null)
      vi.spyOn(db.entitlement_ledger, 'count').mockResolvedValue(0)
      vi.spyOn(db, '$queryRawUnsafe').mockResolvedValue([] as any)
      vi.spyOn(db.manual_milestone, 'findFirst').mockResolvedValue({
        id: 'ms-1',
        milestone_type: 'CMD_SANCTION',
        outcome: 'COMPLETED',
      } as any)
      vi.spyOn(db.employment_nominee_pool_contribution, 'findMany').mockResolvedValue([
        { id: 'contrib-8g-ok', status: 'ACTIVE' },
      ] as any)
      vi.spyOn(db.file_attachment, 'findMany').mockResolvedValue([
        { entity_id: 'contrib-8g-ok', file_id: 'signed-form-a-8g-ok' },
      ] as any)

      const res = await GUARDS.eightGatesPass(baseCtx)
      expect(res.passed).toBe(true)
    })
  })

  describe('medicalPassed (DB-Backed IME / Medical Board Fitness)', () => {
    const baseCtx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-med-1',
      fromState: 'WEBSITE_PUBLICATION',
      toState: 'APPOINTED',
      actorId: 1,
      actorRoles: ['GM_LRE'],
    }

    it('fails closed when no medical fitness record exists in DB (even if meta.medicalPassed is true)', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-med-1',
            screening_data: null,
          }),
        },
        manual_milestone: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        checklist_submission: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }

      const res = await employmentGuards.medicalPassed({
        ...baseCtx,
        tx: mockTx,
        meta: { medicalPassed: true },
      })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Offline milestone not cleared: MEDICAL_FITNESS_CERTIFICATE')
    })

    it('fails when screening_data indicates UNFIT or medical_fitness_verified === false', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-med-1',
            screening_data: { medical_status: 'UNFIT', medical_fitness_verified: false },
          }),
        },
        manual_milestone: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        checklist_submission: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }

      const res = await employmentGuards.medicalPassed({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('medically unfit')
    })

    it('fails when MEDICAL_FITNESS_CERTIFICATE milestone outcome is UNFIT/REJECTED even if screening_data was fit', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-med-1',
            screening_data: { medical_fitness_verified: true },
          }),
        },
        manual_milestone: {
          findFirst: vi.fn().mockResolvedValue({
            milestone_type: 'MEDICAL_FITNESS_CERTIFICATE',
            outcome: 'UNFIT',
          }),
        },
        checklist_submission: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }

      const res = await employmentGuards.medicalPassed({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('UNFIT/REJECTED')
    })

    it('fails when screening_data is fit but MEDICAL_FITNESS_CERTIFICATE milestone is missing (milestone is the single check)', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-med-1',
            screening_data: {
              medical_fitness_verified: true,
              medical_board: { medical_status: 'FIT' },
            },
          }),
        },
        manual_milestone: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        checklist_submission: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }

      const res = await employmentGuards.medicalPassed({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Offline milestone not cleared: MEDICAL_FITNESS_CERTIFICATE')
    })

    it('fails when nested medical_board.medical_status is UNFIT or DEFERRED even with a COMPLETED milestone', async () => {
      for (const status of ['UNFIT', 'DEFERRED']) {
        const mockTx = {
          application: {
            findUnique: vi.fn().mockResolvedValue({
              application_id: 'app-med-1',
              screening_data: { medical_board: { medical_status: status } },
            }),
          },
          manual_milestone: {
            findFirst: vi.fn().mockResolvedValue({
              milestone_type: 'MEDICAL_FITNESS_CERTIFICATE',
              outcome: 'COMPLETED',
            }),
          },
          checklist_submission: {
            findFirst: vi.fn().mockResolvedValue(null),
          },
        }

        const res = await employmentGuards.medicalPassed({ ...baseCtx, tx: mockTx })
        expect(res.passed).toBe(false)
      }
    })

    it('passes when MEDICAL_FITNESS_CERTIFICATE milestone outcome is COMPLETED', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-med-1',
            screening_data: null,
          }),
        },
        manual_milestone: {
          findFirst: vi.fn().mockResolvedValue({
            milestone_type: 'MEDICAL_FITNESS_CERTIFICATE',
            outcome: 'COMPLETED',
          }),
        },
        checklist_submission: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      }

      const res = await GUARDS.medicalPassed({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(true)
    })

    it('fails when only EMP_CL_005 checklist submission is APPROVED without the milestone (checklist does not block or pass)', async () => {
      const mockTx = {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-med-1',
            screening_data: null,
          }),
        },
        manual_milestone: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
        checklist_submission: {
          findFirst: vi.fn().mockResolvedValue({
            status: 'APPROVED',
          }),
        },
      }

      const res = await employmentGuards.medicalPassed({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
    })
  })

  describe('br02XorCleared (BR-02 XOR Real Schema Checks, Fail-Closed)', () => {
    const baseCtx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-xor-1',
      fromState: 'FORM_V_SUBMITTED',
      toState: 'ACCEPTED',
      actorId: 10,
      actorRoles: ['CollieryManager'],
    }

    function createCleanXorTx() {
      return {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-xor-1',
            pool_id: 'pool-xor-1',
            nominee_pan_hash: 'pan-xor-1',
          }),
        },
        employment_nominee_pool_contribution: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 'contrib-xor-1',
              status: 'ACTIVE',
              share_acres: '2.0000',
              share_reg_id: 'sr-xor-1',
              form_i_claim_id: 'claim-xor-1',
              form_i_claim_plot_id: 'claim-plot-xor-1',
            },
          ]),
        },
        share_register: {
          findMany: vi.fn().mockResolvedValue([
            { share_reg_id: 'sr-xor-1', share_status: 'CLAIMED', claim_id: 'claim-xor-1' },
          ]),
        },
        entitlement_ledger: {
          findMany: vi.fn().mockResolvedValue([]),
          findFirst: vi.fn().mockResolvedValue(null),
        },
        form_i_claim_plot: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        form_i_claim: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      }
    }

    it('passes when active contributions, share_register, entitlement_ledger, form_i_claim_plot, and form_i_claim have zero monetary burn', async () => {
      const mockTx = createCleanXorTx()
      const res = await employmentGuards.br02XorCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(true)
    })

    it('fails closed when zero ACTIVE contributions exist in the pool', async () => {
      const mockTx = createCleanXorTx()
      mockTx.employment_nominee_pool_contribution.findMany.mockResolvedValue([])
      const res = await employmentGuards.br02XorCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('zero ACTIVE contributions')
    })

    it('fails when claims.share_register has EXHAUSTED_MONETARY or CANCELLED status', async () => {
      const mockTx = createCleanXorTx()
      mockTx.share_register.findMany.mockResolvedValue([
        { share_reg_id: 'sr-xor-1', share_status: 'EXHAUSTED_MONETARY', claim_id: 'claim-xor-1' },
      ])
      const res = await employmentGuards.br02XorCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('EXHAUSTED_MONETARY')
    })

    it('fails when disbursement.entitlement_ledger records AREA_EXHAUSTED_MONETARY for the share', async () => {
      const mockTx = createCleanXorTx()
      mockTx.entitlement_ledger.findMany.mockResolvedValue([
        { entry_id: 'el-1', share_reg_id: 'sr-xor-1', delta_type: 'AREA_EXHAUSTED_MONETARY' },
      ])
      const res = await employmentGuards.br02XorCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('AREA_EXHAUSTED_MONETARY')
    })

    it('fails when claims.form_i_claim_plot has opted_monetary_in_lieu === true', async () => {
      const mockTx = createCleanXorTx()
      mockTx.form_i_claim_plot.findMany.mockResolvedValue([
        { id: 'claim-plot-xor-1', share_reg_id: 'sr-xor-1', opted_monetary_in_lieu: true },
      ])
      const res = await employmentGuards.br02XorCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('claim plot(s) opted for monetary compensation')
    })

    it('fails when claims.form_i_claim has opted_monetary_in_lieu_of_employment === true', async () => {
      const mockTx = createCleanXorTx()
      mockTx.form_i_claim.findMany.mockResolvedValue([
        { id: 'claim-xor-1', opted_monetary_in_lieu_of_employment: true },
      ])
      const res = await employmentGuards.br02XorCleared({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('Form-I claim(s) opted monetary compensation')
    })
  })

  describe('pattaPossession (BR-8 Patta Possession via share_register -> plot_schedule)', () => {
    const baseCtx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-patta-1',
      fromState: 'UNIT_VERIFICATION',
      toState: 'PROPOSAL_DRAFTED',
      actorId: 10,
      actorRoles: ['CollieryManager'],
    }

    function createCleanPattaTx() {
      return {
        application: {
          findUnique: vi.fn().mockResolvedValue({
            application_id: 'app-patta-1',
            pool_id: 'pool-patta-1',
            nominee_pan_hash: 'pan-patta-1',
          }),
        },
        employment_nominee_pool_contribution: {
          findMany: vi.fn().mockResolvedValue([
            { id: 'contrib-p1', status: 'ACTIVE', share_reg_id: 'sr-p1' },
          ]),
        },
        share_register: {
          findMany: vi.fn().mockResolvedValue([
            {
              share_reg_id: 'sr-p1',
              schedule_id: BigInt(101),
              share_status: 'CLAIMED',
              khatian_share: { share_id: 'ks-1', status: 'ACTIVE' },
            },
          ]),
        },
        plot_schedule: {
          findMany: vi.fn().mockResolvedValue([
            {
              schedule_id: BigInt(101),
              plot_no: '212',
              poss_status: 'TAKEN',
              acq_status: 'ACQUIRED',
            },
          ]),
        },
      }
    }

    it('passes when all linked patta plot schedules have poss_status === TAKEN, acq_status !== DROPPED, and active khatian_share', async () => {
      const mockTx = createCleanPattaTx()
      const res = await employmentGuards.pattaPossession({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(true)
    })

    it('fails when linked plot_schedule has poss_status !== TAKEN', async () => {
      const mockTx = createCleanPattaTx()
      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(101),
          plot_no: '212',
          poss_status: 'PENDING',
          acq_status: 'ACQUIRED',
        },
      ])
      const res = await employmentGuards.pattaPossession({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('poss_status != TAKEN')
    })

    it('fails when linked plot_schedule has acq_status === DROPPED', async () => {
      const mockTx = createCleanPattaTx()
      mockTx.plot_schedule.findMany.mockResolvedValue([
        {
          schedule_id: BigInt(101),
          plot_no: '212',
          poss_status: 'TAKEN',
          acq_status: 'DROPPED',
        },
      ])
      const res = await employmentGuards.pattaPossession({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('DROPPED')
    })

    it('fails when linked khatian_share (to-one) is not ACTIVE', async () => {
      const mockTx = createCleanPattaTx()
      mockTx.share_register.findMany.mockResolvedValue([
        {
          share_reg_id: 'sr-p1',
          schedule_id: BigInt(101),
          share_status: 'CLAIMED',
          khatian_share: { share_id: 'ks-1', status: 'SUPERSEDED' },
        },
      ])
      const res = await employmentGuards.pattaPossession({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('khatian_share(s) not ACTIVE')
    })

    it('fails closed when plot_schedule or contribution records are missing', async () => {
      const mockTx = createCleanPattaTx()
      mockTx.plot_schedule.findMany.mockResolvedValue([])
      const res = await employmentGuards.pattaPossession({ ...baseCtx, tx: mockTx })
      expect(res.passed).toBe(false)
      expect(res.reason).toContain('linked plot schedule(s) not found')
    })
  })
})
