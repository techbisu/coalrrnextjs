import { db } from '@/lib/db'
import { ok, badRequest, serverError, readJson } from '../_lib'
import type { NextRequest } from 'next/server'
import { Decimal } from 'decimal.js'
import { randomUUID } from 'crypto'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { employmentConfig } from '@/core/config/employment.config'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi(['pool.contribute', 'pool.create', 'employment.apply'])
  if (auth.error) return auth.error

  try {
    const body = await readJson<{
      nominee_aadhaar_hash?: string
      nominee_pan_hash?: string
      nominee_name?: string
      relationship?: string
      claimId?: string
      share_acres?: string
      share_reg_id?: string
      proj_cd?: string
      project_id?: string
    }>(req)

    const nomineeHash = body?.nominee_pan_hash || body?.nominee_aadhaar_hash
    if (!nomineeHash || !body?.nominee_name || !body.claimId || !body.share_acres) {
      return badRequest('nominee_aadhaar_hash (or nominee_pan_hash), nominee_name, claimId, share_acres required')
    }

    const claim = await db.form_i_claim.findUnique({
      where: { id: body.claimId },
      include: { form_i_claim_plot: true },
    })
    if (!claim) return badRequest('Claim not found')

    const totalOwnShare = (claim.form_i_claim_plot || []).reduce((acc, p) => acc.add(new Decimal(p.own_share_acres ? String(p.own_share_acres) : '0')), new Decimal(0))
    const share_acres = new Decimal(body.share_acres)
    if (share_acres.lte(0)) return badRequest('Share acres must be greater than 0')
    if (totalOwnShare.gt(0) && share_acres.gt(totalOwnShare)) return badRequest('Cannot contribute more than own share')

    // Start a transaction to create/update the pool and add contribution
    const result = await db.$transaction(async (tx) => {
      let pool = await tx.employment_nominee_pool.findFirst({
        where: { nominee_pan_hash: nomineeHash }
      })

      const nowEpoch = BigInt(Math.floor(Date.now() / 1000))

      if (!pool) {
        let projCd = body.proj_cd || body.project_id
        if (!projCd && claim.plot_id) {
          const schedule = await tx.plot_schedule.findFirst({
            where: { plot_no: claim.plot_id },
            include: { acq_proposal: true }
          }).catch(() => null)
          if (schedule?.acq_proposal?.proj_cd) {
            projCd = schedule.acq_proposal.proj_cd
          }
        }
        if (!projCd) {
          const projectClient = (tx as any).Project ?? tx.project
          const anyProj = await projectClient.findFirst().catch(() => null)
          projCd = anyProj?.projCd || 'PROJ_001'
        }
        const targetProjCd: string = projCd || 'PROJ_001'

        pool = await tx.employment_nominee_pool.create({
          data: {
            pool_id: randomUUID(),
            proj_cd: targetProjCd,
            nominee_pan_hash: nomineeHash,
            nominee_name: body.nominee_name!,
            relationship_with_landloser: body.relationship || null,
            pooled_acreage: 0,
            status: employmentConfig.poolStatuses.FORMING,
            apply_button_unlocked: false,
            threshold_met: false,
            entry_by: 'system',
            entry_ts: nowEpoch,
            updt_ts: nowEpoch,
          }
        })
      }

      // Check if this claim is already contributed to this pool
      const existingContrib = await tx.employment_nominee_pool_contribution.findFirst({
        where: {
          pool_id: pool.pool_id,
          form_i_claim_id: claim.id
        }
      })

      if (existingContrib) {
        throw new Error('This claim has already contributed to this nominee pool')
      }

      let shareRegId = body.share_reg_id
      if (!shareRegId) {
        const sr = await tx.share_register.findFirst({
          where: { claim_id: claim.id }
        }).catch(() => null)
        if (sr) {
          shareRegId = sr.share_reg_id
        } else {
          const anySr = await tx.share_register.findFirst().catch(() => null)
          if (anySr) {
            shareRegId = anySr.share_reg_id
          } else {
            const newSrId = randomUUID()
            await tx.share_register.create({
              data: {
                share_reg_id: newSrId,
                proposal_id: randomUUID(),
                schedule_id: BigInt(1),
                acq_mode_id: BigInt(1),
                plot_id: BigInt(1),
                claim_id: claim.id,
                entry_by: 'system',
                entry_ts: nowEpoch,
              }
            }).catch(() => null)
            shareRegId = newSrId
          }
        }
      }

      // Create contribution
      await tx.employment_nominee_pool_contribution.create({
        data: {
          id: randomUUID(),
          pool_id: pool.pool_id,
          share_reg_id: shareRegId,
          form_i_claim_id: claim.id,
          plot_id: claim.plot_id || null,
          share_acres: share_acres.toString(),
          status: employmentConfig.contributionStatuses.ACTIVE,
          nomination_source: employmentConfig.nominationSources.PORTAL,
          entry_by: 'system',
          entry_ts: nowEpoch,
          updt_ts: nowEpoch,
        }
      })

      // Update pooled acreage
      const newPooledAcreage = new Decimal(pool.pooled_acreage.toString()).plus(share_acres)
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
          updt_ts: nowEpoch,
        }
      })

      // Update claim state if needed
      await tx.form_i_claim.update({
        where: { id: claim.id },
        data: { status: 'Nominated' }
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

    return ok(result, { status: 201 })
  } catch (e) {
    return serverError('Failed to nominate', e instanceof Error ? e.message : String(e))
  }
}
