import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Decimal } from 'decimal.js'
import { createHash } from 'crypto'
import { CreateNomineePoolUseCase } from '@/application/use-cases/employment/CreateNomineePoolUseCase'
import { VerifyNomineePoolUseCase } from '@/application/use-cases/employment/VerifyNomineePoolUseCase'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

const hashPan = (pan: string) => IdentityCryptoService.hashPAN(pan)!

let pools: any[] = []
let contributions: any[] = []
let entitlementLedgers: any[] = []
let applications: any[] = []
let pafMembers: any[] = []
let shareRegisters: any[] = []
let claimPlots: any[] = []

vi.mock('@/lib/db', () => {
  return {
    db: {
      $transaction: vi.fn(async (cb) => cb(db)),
      employment_nominee_pool: {
        findFirst: vi.fn(async ({ where }) => {
          return pools.find((p) => {
            let panMatch = false
            if (where.nominee_pan_hash?.in) {
              panMatch = where.nominee_pan_hash.in.includes(p.nominee_pan_hash)
            } else {
              panMatch = p.nominee_pan_hash === where.nominee_pan_hash
            }
            if (where.status?.in) {
              return panMatch && where.status.in.includes(p.status)
            }
            return panMatch
          }) || null
        }),
        findUnique: vi.fn(async ({ where }) => {
          const pool = pools.find((p) => p.pool_id === where.pool_id)
          if (!pool) return null
          return {
            ...pool,
            nominee_pool_contribution: contributions.filter((c) => c.pool_id === pool.pool_id),
          }
        }),
        create: vi.fn(async ({ data }) => {
          pools.push(data)
          return data
        }),
        update: vi.fn(async ({ where, data }) => {
          const pool = pools.find((p) => p.pool_id === where.pool_id)
          if (pool) Object.assign(pool, data)
          return pool
        }),
      },
      employment_nominee_pool_contribution: {
        findFirst: vi.fn(async ({ where }) => {
          return contributions.find((c) => {
            return c.share_reg_id === where.share_reg_id && (!where.status || c.status === where.status)
          }) || null
        }),
        create: vi.fn(async ({ data }) => {
          contributions.push(data)
          return data
        }),
      },
      entitlement_ledger: {
        findFirst: vi.fn(async ({ where }) => {
          return entitlementLedgers.find((l) => {
            if (where.payee_pan_hash) {
              if (where.payee_pan_hash.in) {
                if (!where.payee_pan_hash.in.includes(l.payee_pan_hash)) return false
              } else if (l.payee_pan_hash !== where.payee_pan_hash) {
                return false
              }
            }
            if (where.delta_type && l.delta_type !== where.delta_type) return false
            if (where.share_reg_id && l.share_reg_id !== where.share_reg_id) return false
            return true
          }) || null
        }),
        create: vi.fn(async ({ data }) => {
          entitlementLedgers.push(data)
          return data
        }),
      },
      application: {
        findFirst: vi.fn(async ({ where }) => {
          return applications.find((a) => {
            let panMatch = false
            if (where.nominee_pan_hash?.in) {
              panMatch = where.nominee_pan_hash.in.includes(a.nominee_pan_hash)
            } else {
              panMatch = a.nominee_pan_hash === where.nominee_pan_hash
            }
            return panMatch && (!where.state || a.state === where.state)
          }) || null
        }),
      },
      paf_family_member: {
        findFirst: vi.fn(async ({ where }) => {
          return pafMembers.find((m) => {
            if (where.pan_hash?.in) {
              return where.pan_hash.in.includes(m.pan_hash)
            }
            return m.pan_hash === where.pan_hash
          }) || null
        }),
      },
      share_register: {
        findUnique: vi.fn(async ({ where }) => {
          return shareRegisters.find((s) => s.share_reg_id === where.share_reg_id) || null
        }),
      },
      form_i_claim_plot: {
        findFirst: vi.fn(async ({ where }) => {
          return claimPlots.find((p) => {
            return p.share_reg_id === where.share_reg_id && (where.opted_monetary_in_lieu === undefined || p.opted_monetary_in_lieu === where.opted_monetary_in_lieu)
          }) || null
        }),
      },
    },
  }
})

describe('Wave 3: Nominee Pool Aggregation & Employment Eligibility (BR-10, BR-1, BR-2)', () => {
  let createUseCase: CreateNomineePoolUseCase
  let verifyUseCase: VerifyNomineePoolUseCase
  let mockRepo: INomineePoolRepository

  beforeEach(() => {
    pools = []
    contributions = []
    entitlementLedgers = []
    applications = []
    pafMembers = []
    shareRegisters = []
    claimPlots = []
    vi.clearAllMocks()

    mockRepo = {
      createNomineePoolWithContributions: vi.fn(async (params) => {
        const pool = {
          pool_id: 'pool-test-uuid',
          proj_cd: params.proj_cd,
          nominee_pan_hash: params.nominee_pan_hash,
          nominee_name: params.nominee_name,
          relationship_with_landloser: params.relationship_with_landloser,
          pooled_acreage: params.pooled_acreage.toString(),
          threshold_met: params.threshold_met,
          apply_button_unlocked: params.apply_button_unlocked,
          status: params.status,
        }
        pools.push(pool)
        for (const c of params.contributions) {
          const contrib = {
            id: `contrib-${c.share_reg_id}`,
            pool_id: pool.pool_id,
            share_reg_id: c.share_reg_id,
            share_acres: c.share_acres.toString(),
            status: 'ACTIVE',
            xor_checked: true,
          }
          contributions.push(contrib)
          entitlementLedgers.push({
            entry_id: `ledger-${c.share_reg_id}`,
            proj_cd: params.proj_cd,
            delta_type: 'AREA_CONSUMED',
            payee_pan_hash: params.nominee_pan_hash,
            share_reg_id: c.share_reg_id,
            nominee_pool_id: pool.pool_id,
            area_delta_acres: c.share_acres.toString(),
          })
        }
        return {
          ...pool,
          nominee_pool_contribution: contributions.filter((c) => c.pool_id === pool.pool_id),
        }
      }),
      findActiveContributionByShare: vi.fn(async (shareRegId) => {
        return contributions.find((c) => c.share_reg_id === shareRegId && c.status === 'ACTIVE') || null
      }),
      findPoolById: vi.fn(async (poolId) => {
        const p = pools.find((p) => p.pool_id === poolId)
        if (!p) return null
        return {
          ...p,
          nominee_pool_contribution: contributions.filter((c) => c.pool_id === poolId),
        }
      }),
      verifyPool: vi.fn(async (poolId, actorId, remarks) => {
        const p = pools.find((p) => p.pool_id === poolId)
        if (p) {
          p.threshold_met = true
          p.apply_button_unlocked = true
          p.status = employmentConfig.poolStatuses.THRESHOLD_MET
          p.updt_by = actorId
          p.remarks = remarks
        }
        return p
      }),
      findAllPools: vi.fn(),
      findByNomineePan: vi.fn(),
      listContributions: vi.fn(),
      getPoolDashboard: vi.fn(),
      create: vi.fn(),
      updateStatus: vi.fn(),
      addContribution: vi.fn(),
      revokeContribution: vi.fn(),
      revokeAllForShare: vi.fn(),
      nominateClaim: vi.fn(),
      saveNominationFormD: vi.fn(),
      updateSignedFormADocId: vi.fn(),
      getNominationFormDOverview: vi.fn(),
      findPoolsPaginated: vi.fn(),
      findPoolDetail: vi.fn(),
      hasAppointedApplication: vi.fn(async () => false),
      hasJobConsumed: vi.fn(async () => false),
      isMonetaryExhausted: vi.fn(async () => false),
      hasMonetaryInLieuOpted: vi.fn(async () => false),
      getShareAndPlotStatus: vi.fn(async () => null),
      hasCandidateJobConsumed: vi.fn(async (candidateHashes) => {
        return entitlementLedgers.some((l) => candidateHashes.includes(l.payee_pan_hash) && l.delta_type === 'JOB_CONSUMED')
      }),
      hasCandidateAppointedApplication: vi.fn(async (candidateHashes) => {
        return applications.some((a) => candidateHashes.includes(a.nominee_pan_hash) && a.state === employmentConfig.appStates.APPOINTED)
      }),
      hasActiveNomineePoolForCandidates: vi.fn(async (candidateHashes) => {
        return pools.some((p) => candidateHashes.includes(p.nominee_pan_hash) && [employmentConfig.poolStatuses.FORMING, employmentConfig.poolStatuses.THRESHOLD_MET, employmentConfig.poolStatuses.CONSUMED].includes(p.status))
      }),
      isPafMemberUnderage: vi.fn(async (candidateHashes) => {
        return pafMembers.some((m) => candidateHashes.includes(m.pan_hash) && m.age !== null && m.age < 18)
      }),
      isShareMonetaryExhausted: vi.fn(async (shareRegId) => {
        const monetaryLedger = entitlementLedgers.some((l) => l.share_reg_id === shareRegId && l.delta_type === 'AREA_EXHAUSTED_MONETARY')
        if (monetaryLedger) return { isExhausted: true, reason: 'LEDGER_MONETARY' as const }
        const shareRecord = shareRegisters.find((s) => s.share_reg_id === shareRegId)
        if (shareRecord?.share_status === 'EXHAUSTED_MONETARY') return { isExhausted: true, reason: 'SHARE_STATUS' as const }
        const monetaryClaimPlot = claimPlots.some((p) => p.share_reg_id === shareRegId && p.opted_monetary_in_lieu)
        if (monetaryClaimPlot) return { isExhausted: true, reason: 'OPTED_MONETARY_IN_LIEU' as const }
        return { isExhausted: false }
      }),
      hasShareOptedMonetaryInLieu: vi.fn(async (shareRegId) => {
        return claimPlots.some((p) => p.share_reg_id === shareRegId && p.opted_monetary_in_lieu)
      }),
      findSharePlotDetails: vi.fn(async (query) => {
        const p = claimPlots.find((cp) => query.form_i_claim_id ? cp.form_i_claim_id === query.form_i_claim_id : cp.id === query.share_reg_id)
        if (!p) return null
        return { own_share_acres: p.own_share_acres, opted_monetary_in_lieu: p.opted_monetary_in_lieu }
      }),
      countSignedFormAContributions: vi.fn(async (poolId) => {
        return contributions.filter((c) => c.pool_id === poolId && c.status === 'ACTIVE' && Boolean(c.signed_form_a_doc_id)).length
      }),
      countActiveContributions: vi.fn(async (poolId) => {
        return contributions.filter((c) => c.pool_id === poolId && c.status === 'ACTIVE').length
      }),
    }

    createUseCase = new CreateNomineePoolUseCase(mockRepo)
    verifyUseCase = new VerifyNomineePoolUseCase(mockRepo)
  })

  describe('1. Exact 2.0000-Acre Threshold Boundary (BR-10 / C10)', () => {
    it('Rejects pooling if total pooled acreage is 1.9999 acres (< 2.0000)', async () => {
      const result = await createUseCase.execute({
        nominee_name: 'Rajesh Soren',
        nominee_pan: 'ABCDE1234F',
        relationship_with_landloser: 'SON',
        proj_cd: 'PROJ_001',
        actor_id: 'officer-1',
        contributions: [
          { share_reg_id: 'sr-1', share_acres: '1.9999' },
        ],
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error).toBe('employment.insufficient_pooled_acreage')
      expect(pools.length).toBe(0)
    })

    it('Accepts pooling if total pooled acreage is exactly 2.0000 acres', async () => {
      const result = await createUseCase.execute({
        nominee_name: 'Rajesh Soren',
        nominee_pan: 'ABCDE1234F',
        relationship_with_landloser: 'SON',
        proj_cd: 'PROJ_001',
        actor_id: 'officer-1',
        contributions: [
          { share_reg_id: 'sr-1', share_acres: '2.0000' },
        ],
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value.pooled_acreage).toBe('2')
      expect(result.value.threshold_met).toBe(true)
      expect(result.value.apply_button_unlocked).toBe(true)
      expect(result.value.status).toBe(employmentConfig.poolStatuses.THRESHOLD_MET)
    })
  })

  describe('2. Multi-Share Co-Sharer Aggregation', () => {
    it('Aggregates multiple contributing co-sharers (0.7500 + 0.5000 + 0.7500 = 2.0000 acres)', async () => {
      const result = await createUseCase.execute({
        nominee_name: 'Amit Hansda',
        nominee_pan: 'VWXYZ5678G',
        relationship_with_landloser: 'BROTHER',
        proj_cd: 'PROJ_002',
        actor_id: 'officer-1',
        contributions: [
          { share_reg_id: 'sr-share-a', share_acres: '0.7500' },
          { share_reg_id: 'sr-share-b', share_acres: '0.5000' },
          { share_reg_id: 'sr-share-c', share_acres: '0.7500' },
        ],
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value.pooled_acreage).toBe('2')
      expect(result.value.threshold_met).toBe(true)
      expect(result.value.nominee_pool_contribution.length).toBe(3)
    })

    it('Rejects duplicate share_reg_id within the same pooling request', async () => {
      const result = await createUseCase.execute({
        nominee_name: 'Amit Hansda',
        nominee_pan: 'VWXYZ5678G',
        relationship_with_landloser: 'BROTHER',
        proj_cd: 'PROJ_002',
        actor_id: 'officer-1',
        contributions: [
          { share_reg_id: 'sr-share-a', share_acres: '1.0000' },
          { share_reg_id: 'sr-share-a', share_acres: '1.0000' },
        ],
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error).toBe('employment.duplicate_contributing_share')
    })
  })

  describe('3. Double-Pledging Prevention', () => {
    it('Rejects share that is already actively pledged to another nominee pool', async () => {
      // sr-already-pledged is already ACTIVE in contributions
      contributions.push({
        id: 'c-existing',
        pool_id: 'other-pool-uuid',
        share_reg_id: 'sr-already-pledged',
        share_acres: '1.5000',
        status: 'ACTIVE',
      })

      const result = await createUseCase.execute({
        nominee_name: 'Suresh Soren',
        nominee_pan: 'PQRST1234H',
        relationship_with_landloser: 'SELF',
        proj_cd: 'PROJ_001',
        actor_id: 'officer-1',
        contributions: [
          { share_reg_id: 'sr-already-pledged', share_acres: '1.5000' },
          { share_reg_id: 'sr-fresh', share_acres: '1.0000' },
        ],
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error).toBe('employment.share_already_pledged')
    })
  })

  describe('4. BR-1 Statutory Lifetime Gate (One Job per PAN)', () => {
    it('Rejects nominee PAN that has already consumed a job serial (JOB_CONSUMED)', async () => {
      const rawPan = 'ABCDE9999Z'
      const hashedPan = hashPan(rawPan)

      entitlementLedgers.push({
        entry_id: 'el-1',
        payee_pan_hash: hashedPan,
        delta_type: 'JOB_CONSUMED',
      })

      const result = await createUseCase.execute({
        nominee_name: 'Karan Murmu',
        nominee_pan: rawPan,
        relationship_with_landloser: 'SON',
        proj_cd: 'PROJ_001',
        actor_id: 'officer-1',
        contributions: [{ share_reg_id: 'sr-valid', share_acres: '2.5000' }],
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error).toBe('employment.pan_already_employed')
    })

    it('Rejects nominee PAN that already has an APPOINTED application', async () => {
      const rawPan = 'ABCDE8888Y'
      const hashedPan = hashPan(rawPan)

      applications.push({
        application_id: 'app-appointed',
        nominee_pan_hash: hashedPan,
        state: 'APPOINTED',
      })

      const result = await createUseCase.execute({
        nominee_name: 'Deepak Besra',
        nominee_pan: rawPan,
        relationship_with_landloser: 'SON',
        proj_cd: 'PROJ_001',
        actor_id: 'officer-1',
        contributions: [{ share_reg_id: 'sr-valid-2', share_acres: '2.5000' }],
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error).toBe('employment.pan_already_employed')
    })

    it('Rejects nominee who is underage (< 18 years of age) verified in PAF family member tree', async () => {
      const rawPan = 'ABCDE7777X'
      const hashedPan = hashPan(rawPan)

      pafMembers.push({
        member_id: 'mem-underage',
        pan_hash: hashedPan,
        age: 16, // Underage (< 18)
      })

      const result = await createUseCase.execute({
        nominee_name: 'Minor Nominee',
        nominee_pan: rawPan,
        relationship_with_landloser: 'DAUGHTER',
        proj_cd: 'PROJ_001',
        actor_id: 'officer-1',
        contributions: [{ share_reg_id: 'sr-valid-3', share_acres: '2.5000' }],
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error).toBe('employment.nominee_underage')
    })
  })

  describe('5. BR-2 XOR Burn Rule (Entitlement Burn & Cash In-Lieu Block)', () => {
    it('Atomically records AREA_CONSUMED in entitlement ledger for all contributed shares', async () => {
      const result = await createUseCase.execute({
        nominee_name: 'Sunil Tudu',
        nominee_pan: 'LMNOP1234Q',
        relationship_with_landloser: 'SON',
        proj_cd: 'PROJ_001',
        actor_id: 'officer-1',
        contributions: [
          { share_reg_id: 'sr-xor-1', share_acres: '1.2000' },
          { share_reg_id: 'sr-xor-2', share_acres: '0.8000' },
        ],
      })

      expect(result.isSuccess).toBe(true)
      // Check entitlement ledger has recorded AREA_CONSUMED entries
      const burnEntries = entitlementLedgers.filter((l) => l.delta_type === 'AREA_CONSUMED')
      expect(burnEntries.length).toBe(2)
      expect(burnEntries[0].share_reg_id).toBe('sr-xor-1')
      expect(burnEntries[1].share_reg_id).toBe('sr-xor-2')
    })

    it('Rejects share that has already opted for monetary compensation (AREA_EXHAUSTED_MONETARY)', async () => {
      entitlementLedgers.push({
        entry_id: 'el-monetary-1',
        share_reg_id: 'sr-burned-cash',
        delta_type: 'AREA_EXHAUSTED_MONETARY',
      })

      const result = await createUseCase.execute({
        nominee_name: 'Sunil Tudu',
        nominee_pan: 'LMNOP1234Q',
        relationship_with_landloser: 'SON',
        proj_cd: 'PROJ_001',
        actor_id: 'officer-1',
        contributions: [
          { share_reg_id: 'sr-burned-cash', share_acres: '2.5000' },
        ],
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error).toBe('employment.share_monetary_exhausted')
    })
  })

  describe('6. Scrutiny / Land Officer Verification (VerifyNomineePoolUseCase)', () => {
    it('Verifies and unlocks application button for a qualified nominee pool', async () => {
      pools.push({
        pool_id: 'pool-to-verify',
        pooled_acreage: '2.5000',
        threshold_met: false,
        apply_button_unlocked: false,
        status: employmentConfig.poolStatuses.FORMING,
      })
      contributions.push({
        id: 'contrib-1',
        pool_id: 'pool-to-verify',
        share_reg_id: 'sr-ver-1',
        share_acres: '2.5000',
        status: 'ACTIVE',
      })

      const result = await verifyUseCase.execute({
        pool_id: 'pool-to-verify',
        remarks: 'Land share verified and title certified by Land Officer',
        actor_id: 'land-officer-42',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value.threshold_met).toBe(true)
      expect(result.value.apply_button_unlocked).toBe(true)
      expect(result.value.status).toBe(employmentConfig.poolStatuses.THRESHOLD_MET)
    })

    it('Rejects verification if pool acreage is insufficient (< 2.0000)', async () => {
      pools.push({
        pool_id: 'pool-under-threshold',
        pooled_acreage: '1.5000',
        threshold_met: false,
        apply_button_unlocked: false,
        status: employmentConfig.poolStatuses.FORMING,
      })

      const result = await verifyUseCase.execute({
        pool_id: 'pool-under-threshold',
        actor_id: 'land-officer-42',
      })

      expect(result.isSuccess).toBe(false)
      expect(result.error).toBe('employment.insufficient_pooled_acreage')
    })
  })
})
