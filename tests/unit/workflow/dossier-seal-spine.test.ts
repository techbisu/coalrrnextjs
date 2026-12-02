/**
 * tests/unit/workflow/dossier-seal-spine.test.ts
 *
 * Apex Sanction Dossier Sealing Gate (DEC-9/BR-21) and Downstream M3 Plot Release Tests (Phase 7 Wave 4).
 *
 * Verifies:
 * 1. Automatic dossier sealing on apex sanction entry producing byte-carrying ZIP + SHA-256 manifest.
 * 2. Immutable audit recording: DOSSIER_SEALED action logged in public.workflow_action.
 * 3. Tamper prevention: post-seal mutations outside whitelist are rejected (CR4 / DEC-9).
 * 4. Terminal release: ReleasePlotsToM3UseCase populates claims.share_register and unlocks citizen claim intake.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID } from '@/core/config/module-codes.config'

// Shared in-memory database simulation for unit testing
const memDb = {
  proposals: new Map<string, any>(),
  plotSchedules: new Map<string, any>(),
  shareRegisters: new Map<string, any>(),
  processes: new Map<string, any>(),
  processInstances: new Map<string, any>(),
  workflowActions: [] as any[],
  timelineEvents: [] as any[],
  checklistSubmissions: new Map<string, any>(),
  documents: new Map<string, any>(),
  attachments: new Map<string, any>(),
  fileRecords: new Map<string, any>(),
  exchanges: new Map<string, any>(),
  reset() {
    this.proposals.clear()
    this.plotSchedules.clear()
    this.shareRegisters.clear()
    this.processes.clear()
    this.processInstances.clear()
    this.workflowActions = []
    this.timelineEvents = []
    this.checklistSubmissions.clear()
    this.documents.clear()
    this.attachments.clear()
    this.fileRecords.clear()
    this.exchanges.clear()
  },
}

vi.mock('@/lib/db', () => {
  const db: any = {
    acq_proposal: {
      findUnique: vi.fn(async ({ where }: any) => {
        return memDb.proposals.get(where.proposal_id) ?? null
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = memDb.proposals.get(where.proposal_id)
        if (!p) throw new Error('Proposal not found')
        const updated = { ...p, ...data }
        memDb.proposals.set(where.proposal_id, updated)
        return updated
      }),
    },
    plot_schedule: {
      findMany: vi.fn(async ({ where }: any) => {
        return Array.from(memDb.plotSchedules.values()).filter((ps) => {
          if (where.proposal_id && ps.proposal_id !== where.proposal_id) return false
          if (where.del_ts === null && ps.del_ts !== null) return false
          if (where.NOT?.annexure_state && ps.annexure_state === where.NOT.annexure_state) return false
          return true
        })
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const ps = memDb.plotSchedules.get(where.schedule_id)
        if (!ps) throw new Error('Plot schedule not found')
        const updated = { ...ps, ...data }
        memDb.plotSchedules.set(where.schedule_id, updated)
        return updated
      }),
    },
    share_register: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const sr of memDb.shareRegisters.values()) {
          if (where.proposal_id && sr.proposal_id !== where.proposal_id) continue
          if (where.schedule_id && sr.schedule_id !== where.schedule_id) continue
          return { ...sr }
        }
        return null
      }),
      create: vi.fn(async ({ data }: any) => {
        memDb.shareRegisters.set(data.share_reg_id, { ...data })
        return { ...data }
      }),
      count: vi.fn(async ({ where }: any) => {
        let count = 0
        for (const sr of memDb.shareRegisters.values()) {
          if (where.proposal_id && sr.proposal_id === where.proposal_id) count++
        }
        return count
      }),
    },
    process: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const p of memDb.processes.values()) {
          if (where.entity_id && p.entity_id === where.entity_id) return { ...p }
          if (where.id && p.id === where.id) return { ...p }
          if (where.OR) {
            for (const orCond of where.OR) {
              if (orCond.id && p.id === orCond.id) return { ...p }
              if (orCond.entity_id && p.entity_id === orCond.entity_id) return { ...p }
            }
          }
        }
        return null
      }),
    },
    process_instance: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const pi of memDb.processInstances.values()) {
          if (where.entity_id && pi.entity_id === where.entity_id) return { ...pi }
          if (where.id && pi.id === where.id) return { ...pi }
        }
        return null
      }),
    },
    workflow_action: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ...data }
        memDb.workflowActions.push(row)
        return row
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return memDb.workflowActions.filter(
          (a) => !where?.process_id || a.process_id === where.process_id
        )
      }),
    },
    timeline_event: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: `tle-${Date.now()}`, ...data, created_at: new Date() }
        memDb.timelineEvents.push(row)
        return row
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return memDb.timelineEvents
          .filter((e) => {
            if (where?.event_type && e.event_type !== where.event_type) return false
            if (where?.process_instance_id && e.process_instance_id !== where.process_instance_id) return false
            return true
          })
          .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      }),
    },
    checklist_submission: {
      findMany: vi.fn(async ({ where }: any) => {
        return Array.from(memDb.checklistSubmissions.values()).filter(
          (cs) => cs.checkable_id === where.checkable_id
        )
      }),
      findFirst: vi.fn(async () => null),
    },
    document: {
      findMany: vi.fn(async () => Array.from(memDb.documents.values())),
    },
    file_attachment: {
      findMany: vi.fn(async () => Array.from(memDb.attachments.values())),
      create: vi.fn(async ({ data }: any) => data),
    },
    file_version: {
      findFirst: vi.fn(async () => null),
    },
    file_record: {
      create: vi.fn(async ({ data }: any) => {
        memDb.fileRecords.set(data.file_id, data)
        return data
      }),
    },
    exchange: {
      findFirst: vi.fn(async () => null),
    },
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(db)),
  }

  return { db }
})

import { SealDossierUseCase } from '@/core/workflow/services/SealDossierUseCase'
import { ReleasePlotsToM3UseCase } from '@/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase'

describe('Apex Sanction Dossier Sealing Gate & M3 Plot Release', () => {
  let sealUseCase: SealDossierUseCase
  let releaseUseCase: ReleasePlotsToM3UseCase

  beforeEach(() => {
    memDb.reset()
    sealUseCase = new SealDossierUseCase()
    releaseUseCase = new ReleasePlotsToM3UseCase({
      eventBus: { publish: vi.fn().mockResolvedValue(undefined) },
    })

    // Mock collectArtifacts for sealUseCase
    vi.spyOn(sealUseCase as any, 'collectArtifacts').mockResolvedValue([
      {
        kind: 'checklist_submission',
        id: 'cs-01',
        name: 'cs-01.json',
        sha256: 'a1b2c3d4e5f60123456789abcdef0123456789abcdef0123456789abcdef0123',
        size_bytes: 120,
      },
      {
        kind: 'document',
        id: 'doc-01',
        name: 'Form-II_Vetted.pdf',
        sha256: 'b2c3d4e5f6a10123456789abcdef0123456789abcdef0123456789abcdef0123',
        size_bytes: 2048,
      },
    ])
  })

  // ==========================================================================
  // 1. Apex Entry Dossier Sealing & Hash Generation
  // ==========================================================================
  describe('Apex Sanction Dossier Sealing (DEC-9/BR-21)', () => {
    const proposalId = 'prop-apex-seal-01'

    it('should generate byte-carrying ZIP and SHA-256 manifest on apex sanction entry', async () => {
      // Seed process and proposal
      memDb.processes.set('proc-apex-01', {
        id: 'proc-apex-01',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposalId,
        state: 'ADMINISTRATIVE_APPROVAL',
      })

      memDb.proposals.set(proposalId, {
        proposal_id: proposalId,
        proposal_no: 'PROP/2026/001',
        workflow_code: 'LAND_SCHEDULE_CBA',
        acq_mode_id: ACQ_MODE_ID.CBA,
      })

      // Execute seal for AdministrativeApproval entry
      const sealResult = await sealUseCase.seal({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: proposalId,
        triggerState: 'ADMINISTRATIVE_APPROVAL',
        actorUserId: 101,
        actorRole: 'CMD',
        processInstanceId: 'proc-apex-01',
      })

      expect(sealResult.isSuccess).toBe(true)
      const sealRecord = sealResult.value!

      // Check SHA-256 hashes generated
      expect(sealRecord.manifestSha256).toBeDefined()
      expect(sealRecord.manifestSha256.length).toBe(64) // SHA-256 64 hex characters
      expect(sealRecord.zipSha256).toBeDefined()
      expect(sealRecord.zipSha256!.length).toBe(64)
      expect(sealRecord.manifest.artifact_count).toBe(2)
      expect(sealRecord.triggerState).toBe('ADMINISTRATIVE_APPROVAL')

      // Verify DOSSIER_SEALED action logged in workflow_action
      expect(memDb.workflowActions.length).toBeGreaterThan(0)
      const actionRow = memDb.workflowActions[0]
      expect(actionRow.action).toBe('DOSSIER_SEALED')
      expect(actionRow.process_id).toBe('proc-apex-01')
      expect(actionRow.meta.manifest_sha256).toBe(sealRecord.manifestSha256)
    })

    it('should refuse to seal an empty dossier docket (fail-closed integrity)', async () => {
      // Seed process
      memDb.processes.set('proc-empty-01', {
        id: 'proc-empty-01',
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: 'prop-empty-dossier',
        state: 'CMD_SANCTION_PENDING',
      })

      // Mock zero artifacts
      vi.spyOn(sealUseCase as any, 'collectArtifacts').mockResolvedValueOnce([])

      const emptyResult = await sealUseCase.seal({
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: 'prop-empty-dossier',
        triggerState: 'CMD_SANCTION_PENDING',
        actorUserId: 101,
        processInstanceId: 'proc-empty-01',
        allowEmpty: false,
      })

      expect(emptyResult.isFailure).toBe(true)
      expect(emptyResult.error).toContain('zero whitelist artifacts')
      expect(emptyResult.error).toContain('BR-21')
    })
  })

  // ==========================================================================
  // 2. Tamper Prevention: Post-Seal Mutation Gating (CR4 / DEC-9)
  // ==========================================================================
  describe('Tamper Prevention & Mutation Gating (CR4 / DEC-9)', () => {
    const sealedProposalId = 'prop-sealed-locked'

    it('should reject non-whitelisted mutations post-seal with fail-closed error', async () => {
      // Seed process and active seal timeline event
      memDb.processes.set('proc-sealed-01', {
        id: 'proc-sealed-01',
        entity_id: sealedProposalId,
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      })

      memDb.timelineEvents.push({
        id: 'tle-seal-1',
        process_instance_id: 'proc-sealed-01',
        event_type: 'DOSSIER_SEALED',
        created_at: new Date(Date.now() - 10000),
        metadata_json: {
          manifest_sha256: 'manifest-hash-1234567890abcdef',
          trigger_state: 'ADMINISTRATIVE_APPROVAL',
          manifest: { artifacts: [] },
        },
      })

      // Attempt non-whitelisted edit: checklist_submission -> REJECTED
      const checkRes = await sealUseCase.assertMutationAllowed({
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: sealedProposalId,
        mutation: 'checklist_submission',
      })

      expect(checkRes.isFailure).toBe(true)
      expect(checkRes.error).toContain('DOSSIER_SEALED')
      expect(checkRes.error).toContain('frozen under seal')

      // Attempt non-whitelisted edit: document upload -> REJECTED
      const docRes = await sealUseCase.assertMutationAllowed({
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: sealedProposalId,
        mutation: 'document',
      })

      expect(docRes.isFailure).toBe(true)
      expect(docRes.error).toContain('DOSSIER_SEALED')
    })

    it('should allow whitelisted addendum mutations post-seal', async () => {
      const addendumRes = await sealUseCase.assertMutationAllowed({
        checkableType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        checkableId: sealedProposalId,
        mutation: 'APPROVED_ADDENDUM',
      })

      expect(addendumRes.isSuccess).toBe(true)
      expect(addendumRes.value).toBe(true)
    })
  })

  // ==========================================================================
  // 3. Materialization of Plot Schedules into claims.share_register
  // ==========================================================================
  describe('Terminal Plot Release Hand-off (ReleasePlotsToM3UseCase)', () => {
    const proposalId = 'prop-published-release'

    beforeEach(() => {
      // Seed proposal
      memDb.proposals.set(proposalId, {
        proposal_id: proposalId,
        proposal_no: 'PROP/2026/CBA-88',
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: 'MUTATION_PENDING',
      })

      // Seed 3 plot schedules (2 unencumbered, 1 Annexure B fully acquired)
      memDb.plotSchedules.set('sched-01', {
        schedule_id: 'sched-01',
        proposal_id: proposalId,
        plot_no: 'Plot-101',
        plot_id: BigInt(10101),
        total_ror_area: 5.5,
        previously_purchased_area: 0.0,
        available_area: 5.5,
        annexure_state: 'C',
        acq_status: 'PENDING_MUTATION',
        del_ts: null,
      })

      memDb.plotSchedules.set('sched-02', {
        schedule_id: 'sched-02',
        proposal_id: proposalId,
        plot_no: 'Plot-102',
        plot_id: BigInt(10102),
        total_ror_area: 4.0,
        previously_purchased_area: 1.0,
        available_area: 3.0,
        annexure_state: 'C',
        acq_status: 'PENDING_MUTATION',
        del_ts: null,
      })

      memDb.plotSchedules.set('sched-03-annex-b', {
        schedule_id: 'sched-03-annex-b',
        proposal_id: proposalId,
        plot_no: 'Plot-103',
        plot_id: BigInt(10103),
        total_ror_area: 2.0,
        previously_purchased_area: 2.0,
        available_area: 0.0,
        annexure_state: 'B', // Fully purchased prior - excluded from claim release
        acq_status: 'ACQUIRED',
        del_ts: null,
      })
    })

    it('should atomically release unencumbered plot schedules and lock acreage in claims.share_register', async () => {
      const releaseResult = await releaseUseCase.execute({
        proposalId,
        actorUserId: 101,
      })

      expect(releaseResult.isSuccess).toBe(true)
      const data = releaseResult.value!

      // Verified 2 unencumbered plots released (Annexure B excluded)
      expect(data.releasedPlotsCount).toBe(2)
      expect(data.totalSlicesCreated).toBe(2)
      // Acreage locked: 5.5 + 3.0 = 8.5 Acres
      expect(data.totalAcreageLocked).toBe(8.5)
      expect(data.status).toBe('RELEASED')

      // Verify plots are marked PUBLISHED in Module 3
      const sched1 = memDb.plotSchedules.get('sched-01')
      const sched2 = memDb.plotSchedules.get('sched-02')
      expect(sched1.acq_status).toBe('PUBLISHED')
      expect(sched2.acq_status).toBe('PUBLISHED')

      // Verify Annexure B plot was NOT altered
      const sched3 = memDb.plotSchedules.get('sched-03-annex-b')
      expect(sched3.acq_status).toBe('ACQUIRED')

      // Verify claims.share_register rows created
      expect(memDb.shareRegisters.size).toBe(2)
    })

    it('should fail cleanly if proposal does not exist', async () => {
      const failRes = await releaseUseCase.execute({
        proposalId: 'non-existent-prop',
      })

      expect(failRes.isFailure).toBe(true)
      expect(failRes.error).toContain('PROPOSAL_NOT_FOUND')
    })
  })
})
