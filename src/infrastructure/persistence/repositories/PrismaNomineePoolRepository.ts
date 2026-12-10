import { db } from '@/lib/db'
import { Decimal } from 'decimal.js'
import { randomUUID, createHash } from 'crypto'
import { nowEpoch } from '@/shared/utils/epoch'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import {
  INomineePoolRepository,
  PoolDashboardDto,
  CreatePoolInput,
  AddContributionInput,
  NominateEmploymentInput,
  FormDNominationInput,
  CreateNomineePoolParams,
  PaginatedNomineePoolsResult
} from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

export class PrismaNomineePoolRepository implements INomineePoolRepository {
  private transactionManager: ITransactionManager

  constructor(transactionManager?: ITransactionManager) {
    this.transactionManager = transactionManager ?? new PrismaTransactionManager()
  }

  async findAllPools(params?: { proj_cd?: string; status?: string; search?: string }): Promise<any[]> {
    const where: any = {}
    if (params?.proj_cd) {
      where.proj_cd = params.proj_cd
    }
    if (params?.search) {
      const s = params.search.trim()
      if (s) {
        where.OR = [
          { nominee_name: { contains: s, mode: 'insensitive' } },
          { nominee_pan_hash: { contains: s, mode: 'insensitive' } },
          { nominee_pan_last4: { contains: s, mode: 'insensitive' } },
        ]
      }
    }

    return db.employment_nominee_pool.findMany({
      where: Object.keys(where).length > 0 ? where : {},
      include: {
        project: {
          select: { projCd: true, projNm: true }
        },
        application: {
          select: {
            application_id: true,
            application_code: true,
            state: true,
            job_serial_code: true,
            job_serial_no: true,
          },
          orderBy: { entry_ts: 'desc' },
        },
        _count: {
          select: { nominee_pool_contribution: true }
        },
      },
      orderBy: { entry_ts: 'desc' }
    })
  }

  async findPoolById(id: string): Promise<any | null> {
    return db.employment_nominee_pool.findUnique({
      where: { pool_id: id },
      include: {
        nominee_pool_contribution: true,
      }
    })
  }

  async findByNomineePan(panHash: string): Promise<any | null> {
    return db.employment_nominee_pool.findFirst({
      where: { nominee_pan_hash: panHash },
      include: {
        nominee_pool_contribution: true,
      }
    })
  }

  async listContributions(poolId: string): Promise<any[]> {
    return db.employment_nominee_pool_contribution.findMany({
      where: { pool_id: poolId },
      orderBy: { entry_ts: 'desc' }
    })
  }

  async getPoolDashboard(poolId: string): Promise<PoolDashboardDto | null> {
    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: poolId },
      include: {
        nominee_pool_contribution: true,
      }
    })

    if (!pool) return null

    const contributions = pool.nominee_pool_contribution.map((c) => ({
      id: c.id,
      share_acres: new Decimal(c.share_acres.toString()),
      source: c.nomination_source || employmentConfig.nominationSources.PORTAL,
      status: c.status || employmentConfig.contributionStatuses.ACTIVE
    }))

    return {

      id: pool.pool_id,
      nominee_name: pool.nominee_name || '',
      pooled_acreage: new Decimal(pool.pooled_acreage.toString()),
      status: pool.status,
      contributions
    }
  }

  async create(data: CreatePoolInput): Promise<any> {
    if (!data.proj_cd) {
      throw new Error('proj_cd is required to create a nominee pool')
    }
    const pool_id = randomUUID()
    return db.employment_nominee_pool.create({
      data: {
        pool_id,
        proj_cd: data.proj_cd,   // proj_cd VarChar(30), e.g. 'PROJ-2024-001'
        nominee_pan_hash: data.nominee_pan_hash,
        nominee_name: data.nominee_name,
        pooled_acreage: 0,
        apply_button_unlocked: false,
        updt_ts: nowEpoch(),
        entry_by: data.entry_by ?? 'system',
        status: employmentConfig.poolStatuses.FORMING
      }
    })
  }

  async updateStatus(poolId: string, status: string): Promise<void> {
    await db.employment_nominee_pool.update({
      where: { pool_id: poolId },
      data: {
        status,
        apply_button_unlocked: status === employmentConfig.poolStatuses.THRESHOLD_MET,
        updt_ts: nowEpoch()
      }
    })
  }

  private async recalculatePoolProgress(poolId: string, txClient?: TxClient): Promise<void> {
    const client: any = txClient ? (txClient as any) : db
    const findPool = client.employment_nominee_pool.findUnique
      ? client.employment_nominee_pool.findUnique.bind(client.employment_nominee_pool)
      : client.employment_nominee_pool.findFirst.bind(client.employment_nominee_pool)
    const pool = await findPool({
      where: { pool_id: poolId },
    })
    if (!pool || pool.status === employmentConfig.poolStatuses.CONSUMED) {
      return
    }

    const contributions = (await client.employment_nominee_pool_contribution.findMany({
      where: { pool_id: poolId },
    })) || []
    const activeContributions = contributions.filter(
      (c: any) => c.status === employmentConfig.contributionStatuses.ACTIVE
    )
    const newTotal = activeContributions.reduce(
      (acc: Decimal, c: any) => acc.add(new Decimal(c.share_acres.toString())),
      new Decimal(0)
    )

    let newStatus = pool.status
    const wasThresholdMet = pool.threshold_met === true
    // Never overwrite terminal/submitted states back to THRESHOLD_MET or FORMING
    if ([employmentConfig.poolStatuses.APPLICATION_SUBMITTED, employmentConfig.poolStatuses.CONSUMED, employmentConfig.poolStatuses.CANCELLED].includes(pool.status)) {
      newStatus = pool.status
    } else if (newTotal.lt(employmentConfig.minPoolAcreage)) {
      newStatus = employmentConfig.poolStatuses.FORMING
    } else {
      newStatus = employmentConfig.poolStatuses.THRESHOLD_MET
    }

    await client.employment_nominee_pool.update({
      where: { pool_id: poolId },
      data: {
        pooled_acreage: newTotal.toString(),
        threshold_met: newTotal.gte(employmentConfig.minPoolAcreage),
        apply_button_unlocked: newTotal.gte(employmentConfig.minPoolAcreage),
        updt_ts: nowEpoch(),
        status: newStatus,
      },
    })

    // Publish POOL_THRESHOLD_MET when threshold is first crossed
    if (!wasThresholdMet && newStatus === employmentConfig.poolStatuses.THRESHOLD_MET) {
      await EventBus.publish({
        event_name: 'POOL_THRESHOLD_MET',
        module: MODULE_CODES.EMPLOYMENT_APP,
        entity_id: poolId,
        user_id: 'system',
        data: {
          pool_id: poolId,
          pooled_acreage: newTotal.toString(),
          threshold: employmentConfig.minPoolAcreage.toString(),
          status: newStatus,
          crossed_at: new Date().toISOString(),
        },
      }, txClient)
    }
  }

  async addContribution(data: AddContributionInput): Promise<any> {
    return this.transactionManager.runInTransaction(async (tx: TxClient) => {
      const pool = await tx.employment_nominee_pool.findUnique({
        where: { pool_id: data.pool_id },
      })
      if (!pool) throw new Error('Pool not found')

      if (typeof (tx as any).$executeRaw === 'function') {
        const lockKey = `npc:${data.share_reg_id}`
        await (tx as any).$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
      }

      const existing = await tx.employment_nominee_pool_contribution.findFirst({
        where: {
          pool_id: data.pool_id,
          share_reg_id: data.share_reg_id,
        },
      })
      if (existing && existing.status !== employmentConfig.contributionStatuses.REVOKED) {
        throw new Error('Contribution already exists')
      }

      const activeElsewhere = await tx.employment_nominee_pool_contribution.findFirst({
        where: {
          share_reg_id: data.share_reg_id,
          status: { not: employmentConfig.contributionStatuses.REVOKED },
          pool_id: { not: data.pool_id },
        },
      })
      if (activeElsewhere) {
        throw new Error('STATUTORY_VIOLATION: Share is already pledged to another active or consumed nominee pool')
      }

      const now = nowEpoch()
      const created = existing
        ? await tx.employment_nominee_pool_contribution.update({
            where: { id: existing.id },
            data: {
              form_i_claim_id: data.form_i_claim_id || null,
              share_acres: new Decimal(data.share_acres.toString()).toString(),
              status: employmentConfig.contributionStatuses.ACTIVE,
              revoked_reason: null,
              revoked_at: null,
              nomination_source: data.source,
              updt_by: data.entry_by,
              updt_ts: now,
            },
          })
        : await tx.employment_nominee_pool_contribution.create({
            data: {
              id: randomUUID(),
              pool_id: data.pool_id,
              share_reg_id: data.share_reg_id,
              form_i_claim_id: data.form_i_claim_id || null,
              share_acres: new Decimal(data.share_acres.toString()).toString(),
              entry_ts: now,
              updt_ts: now,
              entry_by: data.entry_by,
              nomination_source: data.source,
              status: employmentConfig.contributionStatuses.ACTIVE,
            },
          })

      // Recalculate pool progress (safety net until M49 trigger is deployed to DB).
      // Only ACTIVE contributions count toward the threshold.
      await this.recalculatePoolProgress(data.pool_id, tx)

      return created
    })
  }

  async revokeContribution(contributionId: string, reason: string, actorId?: string): Promise<void> {
    await this.transactionManager.runInTransaction(async (tx: TxClient) => {
      const contribution = await tx.employment_nominee_pool_contribution.findUnique({
        where: { id: contributionId },
      })
      if (!contribution) throw new Error('Contribution not found')

      await tx.employment_nominee_pool_contribution.update({
        where: { id: contributionId },
        data: {
          updt_by: actorId,
          updt_ts: nowEpoch(),
          status: employmentConfig.contributionStatuses.REVOKED,
          revoked_reason: reason,
          revoked_at: nowEpoch(),
        },
      })

      await this.recalculatePoolProgress(contribution.pool_id, tx)
    })
  }

  async revokeAllForShare(shareRegId: string, reason: string): Promise<number> {
    return this.transactionManager.runInTransaction(async (tx: TxClient) => {
      const activeContributions = await tx.employment_nominee_pool_contribution.findMany({
        where: {
          share_reg_id: shareRegId,
          status: { not: employmentConfig.contributionStatuses.REVOKED },
        },
        select: { id: true, pool_id: true },
      })

      if (activeContributions.length === 0) {
        return 0
      }

      const now = nowEpoch()
      await tx.employment_nominee_pool_contribution.updateMany({
        where: {
          share_reg_id: shareRegId,
          status: { not: employmentConfig.contributionStatuses.REVOKED },
        },
        data: {
          status: employmentConfig.contributionStatuses.REVOKED,
          revoked_reason: reason,
          revoked_at: now,
          updt_ts: now,
        },
      })

      const uniquePoolIds = Array.from(new Set(activeContributions.map((c) => c.pool_id)))
      for (const poolId of uniquePoolIds) {
        await this.recalculatePoolProgress(poolId, tx)
      }

      return activeContributions.length
    })
  }

  async nominateClaim(data: NominateEmploymentInput): Promise<any> {
      const { nomineeHash, nomineeName, relationship, claimId, shareAcres, shareRegId, projCd, actorId } = data

      return this.transactionManager.runInTransaction(async (tx: TxClient) => {
        const claim = await tx.form_i_claim.findUnique({ where: { id: claimId } })
      if (!claim) {
        throw new Error('Claim not found')
      }

      const shareAcresDec = new Decimal(shareAcres.toString())
      if (shareAcresDec.lte(0)) {
        throw new Error('Share acres must be greater than 0')
      }
      if (shareAcresDec.gt(new Decimal(claim.own_share_acres as any))) {
        throw new Error('Cannot contribute more than own share')
      }

      let pool = await tx.employment_nominee_pool.findFirst({
        where: { nominee_pan_hash: nomineeHash },
      })

      const now = nowEpoch()

      // Resolve claim's project code strictly from request, proposal, plot schedule, or claim plots
      let claimProjCd = projCd || (claim as any).proj_cd
      if (!claimProjCd && claim.proposal_id) {
        const proposal = await tx.acq_proposal.findUnique({
          where: { proposal_id: claim.proposal_id },
        }).catch(() => null)
        if (proposal?.proj_cd) {
          claimProjCd = proposal.proj_cd
        }
      }
      if (!claimProjCd && claim.plot_id) {
        const schedule = await tx.plot_schedule.findFirst({
          where: { plot_no: claim.plot_id },
          include: { acq_proposal: true },
        }).catch(() => null)
        if (schedule?.acq_proposal?.proj_cd) {
          claimProjCd = schedule.acq_proposal.proj_cd
        }
      }
      if (!claimProjCd) {
        const claimPlots = await tx.form_i_claim_plot.findMany({
          where: { form_i_claim_id: claim.id },
        }).catch(() => [])
        for (const cp of claimPlots) {
          if (cp.plot_schedule_id) {
            const sched = await tx.plot_schedule.findFirst({
              where: { schedule_id: BigInt(cp.plot_schedule_id) },
              include: { acq_proposal: true },
            }).catch(() => null)
            if (sched?.acq_proposal?.proj_cd) {
              claimProjCd = sched.acq_proposal.proj_cd
              break
            }
          }
          if (cp.plot_no) {
            const sched = await tx.plot_schedule.findFirst({
              where: { plot_no: cp.plot_no },
              include: { acq_proposal: true },
            }).catch(() => null)
            if (sched?.acq_proposal?.proj_cd) {
              claimProjCd = sched.acq_proposal.proj_cd
              break
            }
          }
        }
      }

      if (!claimProjCd) {
        throw new Error(
          `PROJECT_RESOLUTION_FAILED: Cannot establish project for claim '${claimId}'. Claim has no associated plot schedule, proposal, or valid project code.`
        )
      }

      if (tx.project?.findUnique) {
        const validProject = await tx.project.findUnique({
          where: { projCd: claimProjCd },
        }).catch(() => null)
        if (!validProject && (tx.project as any).findFirst) {
          throw new Error(
            `PROJECT_RESOLUTION_FAILED: Project '${claimProjCd}' does not exist in master.project`
          )
        }
      }

      if (pool) {
        if (pool.proj_cd && pool.proj_cd !== claimProjCd) {
          throw new Error(
            `CROSS_PROJECT_POOLING_VIOLATION: Claim belongs to project '${claimProjCd}', but nominee pool is registered under project '${pool.proj_cd}'. Cross-project nominee pooling is strictly prohibited under CIL R&R Policy.`
          )
        }
      } else {
        pool = await tx.employment_nominee_pool.create({
          data: {
            pool_id: randomUUID(),
            proj_cd: claimProjCd,
            nominee_pan_hash: nomineeHash,
            nominee_name: nomineeName,
            relationship_with_landloser: relationship || null,
            pooled_acreage: 0,
            status: employmentConfig.poolStatuses.FORMING,
            apply_button_unlocked: false,
            threshold_met: false,
            entry_by: actorId || 'system',
            entry_ts: now,
            updt_ts: now,
          },
        })
      }

      let resolvedShareRegId = shareRegId
      if (!resolvedShareRegId) {
        const sr = await tx.share_register.findFirst({
          where: {
            OR: [
              { claim_id: claim.id },
              { share_reg_id: claim.id },
            ],
          },
        })
        if (!sr) {
          throw new Error(
            `No verified share_register found for claim ${claim.id}. Employment nomination requires an adjudicated and verified land share from Module 3.`
          )
        }
        resolvedShareRegId = sr.share_reg_id
      } else {
        const sr = await tx.share_register.findFirst({
          where: { share_reg_id: resolvedShareRegId },
        })
        if (!sr) {
          throw new Error(
            `Invalid share_reg_id ${resolvedShareRegId}. Verified land share record does not exist.`
          )
        }
        if (sr.claim_id && sr.claim_id !== claim.id) {
          throw new Error(
            `Invalid share_reg_id ${resolvedShareRegId}. Verified land share belongs to claim ${sr.claim_id}, not claim ${claim.id}.`
          )
        }
        if (claim.owner_id && sr.owner_id && sr.owner_id !== claim.owner_id) {
          throw new Error(
            `Invalid share_reg_id ${resolvedShareRegId}. Verified land share belongs to a different landowner.`
          )
        }
      }

      if (typeof (tx as any).$executeRaw === 'function') {
        const lockKey = `npc:${resolvedShareRegId}`
        await (tx as any).$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
      }

      const existingContrib = await tx.employment_nominee_pool_contribution.findFirst({
        where: {
          pool_id: pool.pool_id,
          OR: [
            { share_reg_id: resolvedShareRegId },
            { form_i_claim_id: claim.id },
          ],
        },
      })

      if (existingContrib && existingContrib.status !== employmentConfig.contributionStatuses.REVOKED) {
        throw new Error('This claim has already contributed to this nominee pool')
      }

      const activeElsewhere = await tx.employment_nominee_pool_contribution.findFirst({
        where: {
          share_reg_id: resolvedShareRegId,
          status: { not: employmentConfig.contributionStatuses.REVOKED },
          pool_id: { not: pool.pool_id },
        },
      })
      if (activeElsewhere) {
        throw new Error('STATUTORY_VIOLATION: Share is already pledged to another active or consumed nominee pool')
      }

      if (existingContrib) {
        await tx.employment_nominee_pool_contribution.update({
          where: { id: existingContrib.id },
          data: {
            share_reg_id: resolvedShareRegId,
            form_i_claim_id: claim.id,
            plot_id: claim.plot_id || null,
            share_acres: shareAcresDec.toString(),
            status: employmentConfig.contributionStatuses.ACTIVE,
            revoked_reason: null,
            revoked_at: null,
            updt_by: actorId || 'system',
            updt_ts: now,
          },
        })
      } else {
        await tx.employment_nominee_pool_contribution.create({
          data: {
            id: randomUUID(),
            pool_id: pool.pool_id,
            share_reg_id: resolvedShareRegId,
            form_i_claim_id: claim.id,
            plot_id: claim.plot_id || null,
            share_acres: shareAcresDec.toString(),
            status: employmentConfig.contributionStatuses.ACTIVE,
            nomination_source: employmentConfig.nominationSources.PORTAL,
            entry_by: actorId || 'system',
            entry_ts: now,
            updt_ts: now,
          },
        })
      }

      const newPooledAcreage = new Decimal(pool.pooled_acreage.toString()).plus(shareAcresDec)
      const isThresholdMet = newPooledAcreage.gte(employmentConfig.minPoolAcreage)
      pool = await tx.employment_nominee_pool.update({
        where: { pool_id: pool.pool_id },
        data: {
          pooled_acreage: newPooledAcreage.toString(),
          apply_button_unlocked: isThresholdMet,
          threshold_met: isThresholdMet,
          status: isThresholdMet
            ? employmentConfig.poolStatuses.THRESHOLD_MET
            : employmentConfig.poolStatuses.FORMING,
          updt_ts: now,
        },
      })

      await tx.form_i_claim.update({
        where: { id: claim.id },
        data: { state: 'NOMINATED' },
      })

      return {
        ...pool,
        id: pool.pool_id,
        entry_ts: pool.entry_ts ? Number(pool.entry_ts) : null,
        updt_ts: pool.updt_ts ? Number(pool.updt_ts) : null,
        threshold_met_ts: pool.threshold_met_ts ? Number(pool.threshold_met_ts) : null,
        consumed_ts: pool.consumed_ts ? Number(pool.consumed_ts) : null,
      }
    })
  }

  async saveNominationFormD(data: FormDNominationInput): Promise<any> {
    const {
      claimId,
      nomineeName,
      relationshipWithLandloser,
      nomineeAadhaarEpic,
      nomineePanNo,
      panNo,
      nominatedShareAcres,
      plotAllocations = [],
      selectedPlotIds = [],
      plotId,
      actorId = 'system',
    } = data

    const claim = await db.form_i_claim.findUnique({
      where: { id: claimId },
      include: { form_i_claim_plot: true },
    })

    if (!claim) {
      throw new Error('Form-I Claim not found')
    }

    let plotIds: string[] = []
    if (plotAllocations.length > 0) {
      plotIds = plotAllocations.map((a: any) => a.plot_id).filter(Boolean)
    } else if (selectedPlotIds.length > 0) {
      plotIds = selectedPlotIds
    } else if (plotId) {
      plotIds = [plotId]
    }

    const dbPlots = plotIds.length > 0
      ? await db.form_i_claim_plot.findMany({
        where: { id: { in: plotIds } },
        include: { form_i_claim: true },
      })
      : []

    const validPlots = dbPlots.length > 0 ? dbPlots : (claim.form_i_claim_plot || [])

    const allocationsMap = new Map<string, any>()
    plotAllocations.forEach((a: any) => {
      if (a.plot_id) allocationsMap.set(a.plot_id, a)
    })

    let computedTotalShareAcres = 0
    const claimShareMap = new Map<string, number>()

    for (const p of validPlots) {
      const alloc = allocationsMap.get(p.id)
      const allocShare = alloc?.allocated_share_acres !== undefined && !isNaN(Number(alloc.allocated_share_acres))
        ? Number(alloc.allocated_share_acres)
        : Number(p.own_share_acres || 0)

      const cId = p.form_i_claim_id || claim.id
      computedTotalShareAcres += allocShare
      claimShareMap.set(cId, (claimShareMap.get(cId) || 0) + allocShare)
    }

    if (computedTotalShareAcres === 0) {
      computedTotalShareAcres = Number(nominatedShareAcres || 1.0)
    }

    const rawNomineePan = (nomineePanNo || panNo || nomineeAadhaarEpic || '').trim().toUpperCase()
    const nomineeHash = IdentityCryptoService.hashPAN(rawNomineePan)!



    const now = nowEpoch()
    const panLast4 = (nomineePanNo || panNo || '').trim().slice(-4) || null

    // Strict fail-loud project resolution from data, claim, proposal, plot schedule, or validPlots
    let claimProjCd = data.proj_cd || data.project_id || (claim as any).proj_cd
    if (!claimProjCd && claim.proposal_id) {
      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: claim.proposal_id },
      }).catch(() => null)
      if (proposal?.proj_cd) {
        claimProjCd = proposal.proj_cd
      }
    }
    if (!claimProjCd && claim.plot_id) {
      const schedule = await db.plot_schedule.findFirst({
        where: { plot_no: claim.plot_id },
        include: { acq_proposal: true },
      }).catch(() => null)
      if (schedule?.acq_proposal?.proj_cd) {
        claimProjCd = schedule.acq_proposal.proj_cd
      }
    }
    if (!claimProjCd && validPlots.length > 0) {
      for (const vp of validPlots) {
        if (vp.plot_schedule_id) {
          const sched = await db.plot_schedule.findFirst({
            where: { schedule_id: BigInt(vp.plot_schedule_id) },
            include: { acq_proposal: true },
          }).catch(() => null)
          if (sched?.acq_proposal?.proj_cd) {
            claimProjCd = sched.acq_proposal.proj_cd
            break
          }
        }
        if (vp.plot_no) {
          const sched = await db.plot_schedule.findFirst({
            where: { plot_no: vp.plot_no },
            include: { acq_proposal: true },
          }).catch(() => null)
          if (sched?.acq_proposal?.proj_cd) {
            claimProjCd = sched.acq_proposal.proj_cd
            break
          }
        }
      }
    }

    if (!claimProjCd) {
      throw new Error(
        `PROJECT_RESOLUTION_FAILED: Cannot establish project for claim '${claim.id}'. Claim has no associated proposal, plot schedule, or valid project code.`
      )
    }

    if (db.project?.findUnique) {
      const validProject = await db.project.findUnique({
        where: { projCd: claimProjCd },
      }).catch(() => null)
      if (!validProject && (db.project as any).findFirst) {
        throw new Error(
          `PROJECT_RESOLUTION_FAILED: Project '${claimProjCd}' does not exist in master.project`
        )
      }
    }

    let pool = await db.employment_nominee_pool.findFirst({
      where: { nominee_pan_hash: nomineeHash },
    })

    const isThresholdMet = computedTotalShareAcres >= employmentConfig.minPoolAcreage

    if (!pool) {
      pool = await db.employment_nominee_pool.create({
        data: {
          pool_id: randomUUID(),
          nominee_pan_hash: nomineeHash,
          proj_cd: claimProjCd,
          nominee_name: nomineeName,
          relationship_with_landloser: relationshipWithLandloser || 'Son',
          nominee_pan_last4: panLast4,
          pooled_acreage: computedTotalShareAcres,
          apply_button_unlocked: isThresholdMet,
          threshold_met: isThresholdMet,
          status: isThresholdMet ? employmentConfig.poolStatuses.THRESHOLD_MET : employmentConfig.poolStatuses.FORMING,
          entry_by: actorId,
          entry_ts: now,
          updt_ts: now,
        },
      })
    } else {
      if (pool.proj_cd && pool.proj_cd !== claimProjCd) {
        throw new Error(
          `CROSS_PROJECT_POOLING_VIOLATION: Claim belongs to project '${claimProjCd}', but nominee pool is registered under project '${pool.proj_cd}'. Cross-project nominee pooling is strictly prohibited under CIL R&R Policy.`
        )
      }
      pool = await db.employment_nominee_pool.update({
        where: { pool_id: pool.pool_id },
        data: {
          nominee_name: nomineeName,
          relationship_with_landloser: relationshipWithLandloser || 'Son',
          nominee_pan_last4: panLast4,
          pooled_acreage: computedTotalShareAcres,
          apply_button_unlocked: isThresholdMet,
          threshold_met: isThresholdMet,
          status: isThresholdMet ? employmentConfig.poolStatuses.THRESHOLD_MET : employmentConfig.poolStatuses.FORMING,
          updt_ts: now,
        },
      })
    }

    for (const [cId, share] of claimShareMap.entries()) {
      const sr = await db.share_register.findFirst({
        where: {
          OR: [
            { claim_id: cId },
            { share_reg_id: cId },
          ],
        },
      })
      if (!sr) {
        throw new Error(
          `No verified share_register found for claim ${cId}. Employment nomination requires an adjudicated and verified land share from Module 3.`
        )
      }

      const existingContrib = await db.employment_nominee_pool_contribution.findFirst({
        where: {
          pool_id: pool.pool_id,
          OR: [
            { share_reg_id: sr.share_reg_id },
            { form_i_claim_id: cId },
          ],
        },
      })

      if (existingContrib?.status === employmentConfig.contributionStatuses.CONSUMED) {
        throw new Error('This contribution has already been consumed for an employment appointment')
      }

      if (!existingContrib || existingContrib.status === employmentConfig.contributionStatuses.REVOKED) {
        const activeElsewhere = await db.employment_nominee_pool_contribution.findFirst({
          where: {
            share_reg_id: sr.share_reg_id,
            status: { not: employmentConfig.contributionStatuses.REVOKED },
            pool_id: { not: pool.pool_id },
          },
        })
        if (activeElsewhere) {
          throw new Error('STATUTORY_VIOLATION: Share is already pledged to another active or consumed nominee pool')
        }
      }

      if (existingContrib) {
        await db.employment_nominee_pool_contribution.update({
          where: { id: existingContrib.id },
          data: {
            share_acres: share,
            form_i_claim_id: cId,
            status: employmentConfig.contributionStatuses.ACTIVE,
            revoked_reason: null,
            revoked_at: null,
            updt_by: actorId,
            updt_ts: now,
          },
        })
      } else {
        await db.employment_nominee_pool_contribution.create({
          data: {
            id: randomUUID(),
            share_reg_id: sr.share_reg_id,
            pool_id: pool.pool_id,
            form_i_claim_id: cId,
            share_acres: share,
            status: employmentConfig.contributionStatuses.ACTIVE,
            nomination_source: employmentConfig.nominationSources.PORTAL,
            entry_by: actorId,
            entry_ts: now,
            updt_ts: now,
          },
        })
      }
    }

    await this.recalculatePoolProgress(pool.pool_id)
    const updatedPool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: pool.pool_id },
    })
    return updatedPool || pool
  }

  async updateSignedFormADocId(poolId: string, signedFormADocId: string, actorId?: string): Promise<void> {
    const existing = await db.file_attachment.findFirst({
      where: {
        file_id: signedFormADocId,
        entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL'] },
        entity_id: poolId,
      },
    })

    if (existing) {
      await db.file_attachment.update({
        where: { file_attachment_id: existing.file_attachment_id },
        data: { updt_ts: new Date() },
      })
    } else {
      await db.file_attachment.create({
        data: {
          file_attachment_id: randomUUID(),
          file_id: signedFormADocId,
          entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
          entity_id: poolId,
          module: MODULE_CODES.EMPLOYMENT_APP,
          attached_by: actorId ?? 'system',
          updt_ts: new Date(),
        },
      })
    }
  }

  async getNominationFormDOverview(userFilter?: { userId?: string; userEmail?: string; userAadhaarHash?: string; isCitizen?: boolean }): Promise<any> {
    let allClaims = await db.form_i_claim.findMany({
      include: {
        form_i_claim_plot: true,
      },
      orderBy: { entry_ts: 'desc' },
    })

    if (userFilter?.isCitizen) {
      const userEmail = (userFilter.userEmail || '').toLowerCase().trim()
      const userId = (userFilter.userId || '').toLowerCase().trim()
      const userAadhaarHash = (userFilter.userAadhaarHash || '').toLowerCase().trim()

      allClaims = allClaims.filter((c: any) => {
        const entryBy = (c.entry_by || '').toLowerCase().trim()
        const citizenIdHash = (c.citizen_id_hash || '').toLowerCase().trim()

        const matchesEntryBy = entryBy && (entryBy === userId || entryBy === userEmail || entryBy.includes(userEmail) || userId.includes(entryBy))
        const matchesAadhaar = userAadhaarHash && citizenIdHash && (userAadhaarHash === citizenIdHash || citizenIdHash.includes(userAadhaarHash))

        return matchesEntryBy || matchesAadhaar
      })
    }

    const form3Instances = await db.document_instance.findMany({
      where: { template_code: 'FORM_III' },
      select: { application_id: true },
    })
    const form3ClaimIdsSet = new Set<string>()
    for (const inst of form3Instances) {
      if (inst.application_id) {
        inst.application_id.split(',').map((s) => s.trim()).filter(Boolean).forEach((id) => form3ClaimIdsSet.add(id))
      }
    }

    const contributions = await db.employment_nominee_pool_contribution.findMany({
      include: {
        nominee_pool: true,
      },
    })
    const contributionMap = new Map(
      contributions.map((c) => [c.form_i_claim_id, c])
    )

    const eligibleClaims = allClaims
      .filter((c: any) => {
        const isApproved = c.state === WORKFLOW_STAGE.APPROVED || c.ecl_approval_status === WORKFLOW_STAGE.APPROVED || c.is_approved === true
        const hasForm3 = form3ClaimIdsSet.has(c.id) || form3ClaimIdsSet.has(c?.claim_code)

        const rawPlots = Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : []
        const isUnopted = (p: any) =>
          p.opted_monetary_in_lieu !== true &&
          String(p.opted_monetary_in_lieu).toLowerCase() !== 'true' &&
          p.opted_monetary_in_lieu_of_employment !== true &&
          String(p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true'
        const unoptedPlots = rawPlots.filter(isUnopted)

        return isApproved && hasForm3 && unoptedPlots.length > 0
      })
      .map((c: any) => {
        const rawPlots = Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : []
        const isUnopted = (p: any) =>
          p.opted_monetary_in_lieu !== true &&
          String(p.opted_monetary_in_lieu).toLowerCase() !== 'true' &&
          p.opted_monetary_in_lieu_of_employment !== true &&
          String(p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true'
        const unoptedPlots = rawPlots.filter(isUnopted)

        const unoptedShareAcres = unoptedPlots.reduce((sum: number, p: any) => sum + (Number(p.own_share_acres || (p as any).share_acres) || 0), 0)
        const plotNumbersStr = unoptedPlots.map((p: any) => (p as any).display_plot_no || p.plot_no || (p as any).plot_number).filter(Boolean).join(', ')

        const contrib = contributionMap.get(c.id)
        return {
          ...c,
          own_share_acres: unoptedShareAcres > 0 ? unoptedShareAcres : c.own_share_acres,
          plot_number: plotNumbersStr || c.plot_number,
          plots: unoptedPlots,
          form_i_claim_plot: unoptedPlots,
          nominee_info: contrib
            ? {
              id: contrib.id,
              pool_id: contrib.pool_id,
              nominee_name: contrib.nominee_pool.nominee_name,
              pooled_acreage: Number(contrib.nominee_pool.pooled_acreage ?? 0),
              apply_button_unlocked: contrib.nominee_pool.apply_button_unlocked,
              share_acres: Number(contrib.share_acres ?? 0),
              status: 'NOMINATED',
            }
            : null,
        }
      })

    const eligiblePlots: any[] = []
    for (const c of eligibleClaims) {
      const rawPlots = Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : []
      const unoptedPlots = rawPlots.filter((p: any) => p.opted_monetary_in_lieu_of_employment !== true && String(p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

      for (const p of unoptedPlots) {
        eligiblePlots.push({
          plot_id: p.id,
          claim_id: c.id,
          claim_code: c?.claim_code,
          claimant_name: c.claimant_name,
          plot_number: (p as any).display_plot_no || p.plot_no || (p as any).plot_number || c.plot_number,
          mouza: (p as any).mouza || c.mouza || 'N/A',
          khatian_no: (p as any).khatian_no || c.khatian_no || 'N/A',
          own_share_acres: Number(p.own_share_acres || (p as any).share_acres || 0) || Number(c.own_share_acres || 0),
          can_handover_possession: c.can_handover_possession !== false,
          opted_monetary_in_lieu_of_employment: false,
          form3_generated: true,
          nominee_info: c.nominee_info,
        })
      }
    }

    const submittedPools = await db.employment_nominee_pool.findMany({
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
        application: true,
      },
      orderBy: { updt_ts: 'desc' },
    })

    const poolIds = submittedPools.map((p) => p.pool_id)
    const signedAttachments = poolIds.length > 0
      ? await db.file_attachment.findMany({
        where: {
          entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL'] },
          entity_id: { in: poolIds },
        },
      })
      : []
    const signedDocMap = new Map(signedAttachments.map((a) => [a.entity_id, a.file_id]))

    const ndAllContribs = submittedPools.flatMap((p) => p.nominee_pool_contribution ?? [])
    const ndClaimIds = [...new Set(ndAllContribs.map((c) => c.form_i_claim_id ?? c.share_register?.claim_id).filter(Boolean))] as string[]
    const ndClaimRows = ndClaimIds.length
      ? await db.form_i_claim.findMany({
        where: { id: { in: ndClaimIds } },
        select: { id: true, claim_code: true, citizen_id_hash: true, claimant_name: true, form_i_claim_plot: true },
      })
      : []
    const ndClaimMap = new Map(ndClaimRows.map((c) => [c.id, c]))

    const owners = await db.land_owner.findMany()
    const ownerMap = new Map(owners.map((o: any) => [o.pan_hash, o]))

    const submittedNominations = submittedPools.map((pool) => {
      const poolContribs = (pool.nominee_pool_contribution ?? []).map((c: any) => ({
        ...c,
        form_i_claim: ndClaimMap.get(c.form_i_claim_id ?? c.share_register?.claim_id ?? '') ?? null,
      }))
      const claims = poolContribs.map((c) => c.form_i_claim).filter(Boolean)
      const allPlots = claims.flatMap((c: any) => c?.form_i_claim_plot || [])

      const claimantNames = Array.from(new Set(claims.map((c: any) => {
        const o: any = ownerMap.get(c.citizen_id_hash)
        return o?.full_name || c.claimant_name
      }).filter(Boolean))).join(', ') || 'N/A'
      const claimCodes = Array.from(new Set(claims.map((c) => c?.claim_code).filter(Boolean))).join(', ') || 'N/A'
      const plotNumbers = Array.from(new Set(allPlots.map((p: any) => getDisplayPlotNo(p.plot_no)).filter(Boolean))).join(', ') || 'N/A'

      return {
        id: pool.pool_id,
        nominee_name: pool.nominee_name,
        relationship_with_landloser: pool.relationship_with_landloser || 'Son',
        signed_form_a_doc_id: signedDocMap.get(pool.pool_id) || (pool as any).signed_form_a_doc_id || null,
        pooled_acreage: Number(pool.pooled_acreage ?? 0),
        apply_button_unlocked: pool.apply_button_unlocked,
        claimant_name: claimantNames,
        claim_code: claimCodes,
        plot_numbers: plotNumbers,
        entry_ts: pool.entry_ts,
        updt_ts: pool.updt_ts,
        has_application: Array.isArray(pool.application) && pool.application.length > 0,
        plots_count: allPlots.length,
      }
    })

    return {
      claims: eligibleClaims,
      plots: eligiblePlots,
      submitted_nominations: submittedNominations,
      total_eligible_count: eligiblePlots.length,
      nominated_count: eligiblePlots.filter((p: any) => p.nominee_info).length,
      pending_nomination_count: eligiblePlots.filter((p: any) => !p.nominee_info).length,
    }
  }

  async createNomineePoolWithContributions(params: CreateNomineePoolParams, tx?: any): Promise<any> {
    const client = tx || db
    const pool_id = params.pool_id || randomUUID()
    const now = nowEpoch()

    const pool = await client.employment_nominee_pool.create({
      data: {
        pool_id,
        proj_cd: params.proj_cd,
        nominee_pan_hash: params.nominee_pan_hash,
        nominee_name: params.nominee_name,
        nominee_pan_last4: params.nominee_pan_last4 || params.nominee_pan_hash.slice(-4),
        relationship_with_landloser: params.relationship_with_landloser,
        owner_id: params.owner_id || null,
        pooled_acreage: params.pooled_acreage.toString(),
        threshold_met: params.threshold_met,
        apply_button_unlocked: params.apply_button_unlocked,
        status: params.status,
        threshold_met_ts: params.threshold_met ? now : null,
        entry_by: params.entry_by,
        entry_ts: now,
        updt_ts: now,
      },
    })

    const createdContributions: any[] = []
    for (const contrib of params.contributions) {
      const contribution = await client.employment_nominee_pool_contribution.create({
        data: {
          id: randomUUID(),
          pool_id,
          share_reg_id: contrib.share_reg_id,
          share_acres: contrib.share_acres.toString(),
          owner_id: contrib.owner_id || null,
          plot_id: contrib.plot_id || null,
          form_i_claim_id: contrib.form_i_claim_id || null,
          status: employmentConfig.contributionStatuses.ACTIVE,
          xor_checked: true,
          nomination_source: employmentConfig.nominationSources.PORTAL,
          entry_by: params.entry_by,
          entry_ts: now,
          updt_ts: now,
        },
      })
      createdContributions.push(contribution)

      // BR-2 XOR Burn: Record area consumption in entitlement ledger to block cash-in-lieu
      await client.entitlement_ledger.create({
        data: {
          entry_id: randomUUID(),
          proj_cd: params.proj_cd,
          delta_type: 'AREA_CONSUMED',
          payee_pan_hash: params.nominee_pan_hash,
          share_reg_id: contrib.share_reg_id,
          nominee_pool_id: pool_id,
          area_delta_acres: contrib.share_acres.toString(),
          reason: 'XOR burn: land share pledged to nominee pool for statutory employment',
          entry_by: params.entry_by,
          entry_ts: now,
        },
      })
    }

    return {
      ...pool,
      nominee_pool_contribution: createdContributions,
    }
  }

  async findActiveContributionByShare(shareRegId: string, tx?: any): Promise<any | null> {
    const client = tx || db
    return client.employment_nominee_pool_contribution.findFirst({
      where: {
        share_reg_id: shareRegId,
        status: employmentConfig.contributionStatuses.ACTIVE,
      },
      include: {
        nominee_pool: true,
      },
    })
  }

  async verifyPool(poolId: string, actorId: string, remarks?: string, tx?: any): Promise<any> {
    const client = tx || db
    const now = nowEpoch()
    return client.employment_nominee_pool.update({
      where: { pool_id: poolId },
      data: {
        threshold_met: true,
        apply_button_unlocked: true,
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        threshold_met_ts: now,
        updt_by: actorId,
        updt_ts: now,
      },
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
      },
    })
  }

  async findPoolsPaginated(query: { page: number; limit: number; status?: string; proj_cd?: string; search?: string }): Promise<PaginatedNomineePoolsResult> {
    const { page, limit, status, proj_cd, search } = query
    const skip = (page - 1) * limit

    const where: any = {}
    if (status) {
      where.status = status
    }
    if (proj_cd) {
      where.proj_cd = proj_cd
    }
    if (search) {
      where.OR = [
        { nominee_name: { contains: search, mode: 'insensitive' } },
        { nominee_pan_hash: { contains: search } },
      ]
    }

    const [pools, total] = await Promise.all([
      db.employment_nominee_pool.findMany({
        where,
        skip,
        take: limit,
        orderBy: { entry_ts: 'desc' },
        include: {
          nominee_pool_contribution: true,
          application: true,
        },
      }),
      db.employment_nominee_pool.count({ where }),
    ])

    return { pools, total }
  }

  async findPoolDetail(poolId: string): Promise<any | null> {
    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: poolId },
      include: {
        project: true,
        land_owner: true,
        application: {
          orderBy: { entry_ts: 'desc' },
        },
        nominee_pool_contribution: {
          include: {
            share_register: {
              include: {
                khatian_share: {
                  include: {
                    khatian: true,
                    land_owner: true,
                  },
                },
              },
            },
          },
        },
      },
    })

    if (!pool) return null

    const contributingPlots: Array<{
      contribution_id: string
      plot_no: string
      khata_no: string
      mouza_name: string
      village_name: string
      share_acres: string
      poss_status: string
      xor_exhausted: boolean
      status: string
    }> = []

    const nominatingPafs: Array<{
      paf_id: string
      family_head_name: string
      village_name: string
      claim_code: string
      claimant_name: string
      relationship: string
    }> = []

    const pafSeen = new Set<string>()
    let anyPlotXorExhausted = false

    for (const contrib of pool.nominee_pool_contribution || []) {
      const shareReg = contrib.share_register
      const khatianShare = shareReg?.khatian_share
      const khatian = khatianShare?.khatian
      const landOwner = khatianShare?.land_owner ?? pool.land_owner

      let possStatus = 'NOT_INITIATED'
      let plotNo = ''
      let mouzaLgd: bigint | null = null
      let villageName = ''
      let mouzaName = ''

      if (shareReg?.schedule_id) {
        try {
          const scheduleIdBigInt = typeof shareReg.schedule_id === 'bigint'
            ? shareReg.schedule_id
            : BigInt(shareReg.schedule_id)
          const plotSchedule = await db.plot_schedule.findUnique({
            where: { schedule_id: scheduleIdBigInt },
          })
          if (plotSchedule) {
            possStatus = plotSchedule.poss_status ?? 'NOT_INITIATED'
            plotNo = plotSchedule.plot_no ?? plotSchedule.plot_number ?? ''
            if (plotSchedule.mouza_lgd) {
              mouzaLgd = typeof plotSchedule.mouza_lgd === 'bigint'
                ? plotSchedule.mouza_lgd
                : BigInt(plotSchedule.mouza_lgd)
            }
          }
        } catch {}
      }

      if (!plotNo && (contrib.plot_id || shareReg?.plot_id)) {
        const rawPlotId = contrib.plot_id || shareReg?.plot_id
        try {
          const plotIdBigInt = typeof rawPlotId === 'bigint'
            ? rawPlotId
            : BigInt(rawPlotId!)
          const landPlot = await db.land_plot.findUnique({
            where: { plot_id: plotIdBigInt },
          })
          if (landPlot) {
            plotNo = landPlot.plot_number ?? ''
            if (!mouzaLgd && landPlot.mouza_lgd) {
              mouzaLgd = typeof landPlot.mouza_lgd === 'bigint'
                ? landPlot.mouza_lgd
                : BigInt(landPlot.mouza_lgd)
            }
          }
        } catch {}
      }

      if (!mouzaLgd && khatian?.mouza_lgd) {
        mouzaLgd = typeof khatian.mouza_lgd === 'bigint'
          ? khatian.mouza_lgd
          : BigInt(khatian.mouza_lgd)
      }

      if (mouzaLgd) {
        try {
          const mouza = await db.mouza.findUnique({
            where: { mouza_lgd: mouzaLgd },
          })
          if (mouza) {
            mouzaName = mouza.mouza_en || mouza.mouza_loc_vern || ''
          }
        } catch {}
      }

      const khataNo = khatian?.khatian_no || ''

      // Check XOR status: Query db.entitlement_ledger for AREA_EXHAUSTED_MONETARY, form_i_claim_plot, or isShareMonetaryExhausted
      let xorExhausted = false
      if (contrib.share_reg_id) {
        const shareExhaustion = await this.isShareMonetaryExhausted(contrib.share_reg_id)
        if (shareExhaustion.isExhausted) {
          xorExhausted = true
        }
      }
      if (!xorExhausted && pool.nominee_pan_hash) {
        const panExhaustion = await this.isMonetaryExhausted({ nomineePanHash: pool.nominee_pan_hash })
        if (panExhaustion) {
          xorExhausted = true
        }
      }
      if (xorExhausted) {
        anyPlotXorExhausted = true
      }

      // Lookup claim if form_i_claim_id or shareReg.claim_id is present
      const claimId = contrib.form_i_claim_id || shareReg?.claim_id
      let claimCode = ''
      let claimantName = ''
      let claimVillageLgd: string | null = null

      if (claimId) {
        try {
          const claim = await db.form_i_claim.findUnique({
            where: { id: claimId },
          })
          if (claim) {
            claimCode = claim.claim_code ?? ''
            claimantName = claim.claimant_name ?? ''
            claimVillageLgd = claim.village_lgd
          }
        } catch {}
      }

      if (claimVillageLgd) {
        try {
          const v = await db.village.findUnique({
            where: { village_lgd: BigInt(claimVillageLgd) },
          })
          if (v) villageName = v.village_name || ''
        } catch {}
      }
      if (!villageName) {
        villageName = mouzaName
      }

      contributingPlots.push({
        contribution_id: contrib.id,
        plot_no: getDisplayPlotNo(plotNo) || 'Plot-Unassigned',
        khata_no: khataNo || '-',
        mouza_name: mouzaName || 'Unspecified',
        village_name: villageName || 'Unspecified',
        share_acres: new Decimal(contrib.share_acres.toString()).toFixed(4),
        poss_status: possStatus,
        xor_exhausted: xorExhausted,
        status: contrib.status || employmentConfig.contributionStatuses.ACTIVE,
      })

      // Query paf.paf_family matching owner_id (or claimant's PAN hash) within proj_cd
      const ownerId = contrib.owner_id || shareReg?.owner_id || landOwner?.owner_id || pool.owner_id
      let pafFamily: any = null
      if (ownerId) {
        try {
          pafFamily = await db.paf_family.findFirst({
            where: {
              owner_id: ownerId,
              ...(pool.proj_cd ? { proj_cd: pool.proj_cd } : {}),
            },
          })
        } catch {}
      }

      if (!pafFamily && pool.nominee_pan_hash) {
        try {
          pafFamily = await db.paf_family.findFirst({
            where: {
              pan_hash: pool.nominee_pan_hash,
              ...(pool.proj_cd ? { proj_cd: pool.proj_cd } : {}),
            },
          })
        } catch {}
      }

      if (pafFamily && !pafSeen.has(pafFamily.paf_id)) {
        pafSeen.add(pafFamily.paf_id)
        nominatingPafs.push({
          paf_id: pafFamily.paf_id,
          family_head_name: pafFamily.family_head_name,
          village_name: villageName || mouzaName || 'Unspecified',
          claim_code: claimCode || '-',
          claimant_name: claimantName || landOwner?.full_name || pafFamily.family_head_name,
          relationship: pool.relationship_with_landloser || 'PAF Member',
        })
      } else if (!pafFamily && landOwner && !pafSeen.has(landOwner.owner_id)) {
        pafSeen.add(landOwner.owner_id)
        nominatingPafs.push({
          paf_id: `PAF-LO-${landOwner.owner_id.slice(0, 8)}`,
          family_head_name: landOwner.full_name ?? 'Land Owner',
          village_name: villageName || mouzaName || 'Unspecified',
          claim_code: claimCode || '-',
          claimant_name: claimantName || landOwner.full_name || 'Land Owner',
          relationship: pool.relationship_with_landloser || 'Owner',
        })
      }
    }

    const [hasJob, hasAppointed] = await Promise.all([
      pool.nominee_pan_hash ? this.hasJobConsumed(pool.nominee_pan_hash) : false,
      pool.nominee_pan_hash ? this.hasAppointedApplication(pool.nominee_pan_hash) : false,
    ])

    const br1_clear = !hasJob && !hasAppointed
    const br1_message = br1_clear
      ? 'Nominee PAN verified: no prior job appointments or quota consumption found (BR-1 compliant)'
      : 'Nominee PAN already has an appointed application or consumed job quota (BR-1 violation)'

    const br2_clear = !anyPlotXorExhausted
    const br2_message = br2_clear
      ? 'All contributing plot shares cleared: no monetary exhaustion detected (BR-2 compliant)'
      : 'One or more contributing plot shares or nominee PAN is marked as monetary exhausted (BR-2 violation)'

    return {
      ...pool,
      project_name: pool.project?.projNm ?? '',
      contributing_plots: contributingPlots,
      nominating_pafs: nominatingPafs,
      eligibility: {
        br1_clear,
        br1_message,
        br2_clear,
        br2_message,
      },
    }
  }

  async hasAppointedApplication(nomineePanHash: string): Promise<boolean> {
    const application = await db.application.findFirst({
      where: {
        nominee_pan_hash: nomineePanHash,
        // Canonical terminal appointment state is APPOINTED; legacy records or transitions
        // may temporarily reference APPROVED or COMPLETED before final sync.
        state: { in: [employmentConfig.appStates.APPOINTED, 'APPROVED', 'COMPLETED'] },
      },
      select: { application_id: true },
    })
    return !!application
  }

  async hasJobConsumed(nomineePanHash: string): Promise<boolean> {
    const ledger = await db.entitlement_ledger.findFirst({
      where: {
        payee_pan_hash: nomineePanHash,
        delta_type: 'JOB_CONSUMED',
      },
      select: { entry_id: true },
    })
    return !!ledger
  }

  async isMonetaryExhausted(params: { nomineePanHash?: string; shareRegId?: string }): Promise<boolean> {
    const ledgerOr: any[] = []
    if (params.nomineePanHash) ledgerOr.push({ payee_pan_hash: params.nomineePanHash })
    if (params.shareRegId) ledgerOr.push({ share_reg_id: params.shareRegId })
    if (ledgerOr.length === 0) return false

    const monetaryExhausted = await db.entitlement_ledger.findFirst({
      where: {
        OR: ledgerOr,
        delta_type: 'AREA_EXHAUSTED_MONETARY',
      },
      select: { entry_id: true },
    })
    return !!monetaryExhausted
  }

  async hasMonetaryInLieuOpted(claimId: string): Promise<boolean> {
    const monetaryPlot = await db.form_i_claim_plot.findFirst({
      where: { form_i_claim_id: claimId, opted_monetary_in_lieu: true },
      select: { id: true },
    })
    return !!monetaryPlot
  }

  async getShareAndPlotStatus(shareRegId: string): Promise<{ shareStatus: string; possStatus?: string | null } | null> {
    const share = await db.share_register.findUnique({
      where: { share_reg_id: shareRegId },
      select: { share_status: true, schedule_id: true },
    })
    if (!share) return null

    let possStatus: string | null = null
    if (share.schedule_id) {
      const plot = await db.plot_schedule.findUnique({
        where: { schedule_id: typeof share.schedule_id === 'bigint' ? share.schedule_id : BigInt(share.schedule_id) },
        select: { poss_status: true },
      })
      possStatus = plot?.poss_status ?? null
    }

    return { shareStatus: share.share_status, possStatus }
  }

  async hasCandidateJobConsumed(candidateHashes: string[]): Promise<boolean> {
    const consumedJob = await db.entitlement_ledger.findFirst({
      where: {
        payee_pan_hash: { in: candidateHashes },
        delta_type: 'JOB_CONSUMED',
      },
      select: { entry_id: true },
    })
    return !!consumedJob
  }

  async hasCandidateAppointedApplication(candidateHashes: string[]): Promise<boolean> {
    const appointedApp = await db.application.findFirst({
      where: {
        nominee_pan_hash: { in: candidateHashes },
        state: employmentConfig.appStates.APPOINTED,
      },
      select: { application_id: true },
    })
    return !!appointedApp
  }

  async hasActiveNomineePoolForCandidates(candidateHashes: string[]): Promise<boolean> {
    const existingPool = await db.employment_nominee_pool.findFirst({
      where: {
        nominee_pan_hash: { in: candidateHashes },
        status: {
          in: [
            employmentConfig.poolStatuses.FORMING,
            employmentConfig.poolStatuses.THRESHOLD_MET,
            employmentConfig.poolStatuses.CONSUMED,
          ],
        },
      },
      select: { pool_id: true },
    })
    return !!existingPool
  }

  async isPafMemberUnderage(candidateHashes: string[]): Promise<boolean> {
    const pafMember = await db.paf_family_member.findFirst({
      where: { pan_hash: { in: candidateHashes } },
      select: { age: true },
    })
    return !!(pafMember && pafMember.age !== null && pafMember.age < 18)
  }

  async isShareMonetaryExhausted(shareRegId: string): Promise<{ isExhausted: boolean; reason?: 'LEDGER_MONETARY' | 'SHARE_STATUS' | 'OPTED_MONETARY_IN_LIEU' }> {
    const monetaryLedger = await db.entitlement_ledger.findFirst({
      where: {
        share_reg_id: shareRegId,
        delta_type: 'AREA_EXHAUSTED_MONETARY',
      },
      select: { entry_id: true },
    })
    if (monetaryLedger) return { isExhausted: true, reason: 'LEDGER_MONETARY' }

    const shareRecord = await db.share_register.findUnique({
      where: { share_reg_id: shareRegId },
      select: { share_status: true },
    })
    if (shareRecord?.share_status === 'EXHAUSTED_MONETARY') {
      return { isExhausted: true, reason: 'SHARE_STATUS' }
    }

    const monetaryClaimPlot = await db.form_i_claim_plot.findFirst({
      where: {
        share_reg_id: shareRegId,
        opted_monetary_in_lieu: true,
      },
      select: { id: true },
    })
    if (monetaryClaimPlot) return { isExhausted: true, reason: 'OPTED_MONETARY_IN_LIEU' }

    return { isExhausted: false }
  }

  async hasShareOptedMonetaryInLieu(shareRegId: string): Promise<boolean> {
    const monetaryClaimPlot = await db.form_i_claim_plot.findFirst({
      where: {
        share_reg_id: shareRegId,
        opted_monetary_in_lieu: true,
      },
      select: { id: true },
    })
    return !!monetaryClaimPlot
  }

  async findSharePlotDetails(query: { form_i_claim_id?: string; share_reg_id?: string }): Promise<{ own_share_acres: any; opted_monetary_in_lieu: boolean | null } | null> {
    const sharePlot = await db.form_i_claim_plot.findFirst({
      where: query.share_reg_id ? { share_reg_id: query.share_reg_id } : (query.form_i_claim_id ? { form_i_claim_id: query.form_i_claim_id } : {}),
      select: { own_share_acres: true, opted_monetary_in_lieu: true },
    })
    if (!sharePlot) return null
    return {
      own_share_acres: sharePlot.own_share_acres,
      opted_monetary_in_lieu: sharePlot.opted_monetary_in_lieu,
    }
  }

  async countSignedFormAContributions(poolId: string, tx?: any): Promise<number> {
    const client = tx || db
    const contribs = await client.employment_nominee_pool_contribution.findMany({
      where: {
        pool_id: poolId,
        status: employmentConfig.contributionStatuses.ACTIVE,
      },
      select: { id: true },
    })
    if (contribs.length === 0) return 0
    const contribIds = contribs.map((c) => c.id)
    const attachments = await client.file_attachment.findMany({
      where: {
        entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION, 'nominee_pool_contribution', 'NOMINEE_POOL_CONTRIBUTION'] },
        entity_id: { in: contribIds },
        // Exclude GENERATED_FORM_A_DRAFT file records
        NOT: {
          file_id: { contains: 'DRAFT' },
        },
      },
      select: { entity_id: true, file_id: true },
    })
    const signedContribIds = new Set(attachments.map((a) => a.entity_id))
    return contribs.filter((c) => signedContribIds.has(c.id)).length
  }

  async countActiveContributions(poolId: string, tx?: any): Promise<number> {
    const client = tx || db
    return client.employment_nominee_pool_contribution.count({
      where: {
        pool_id: poolId,
        status: employmentConfig.contributionStatuses.ACTIVE,
      },
    })
  }
}
