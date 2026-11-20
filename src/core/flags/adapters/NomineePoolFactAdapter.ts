import { IFactSourceAdapter } from '@/core/flags/interfaces/IFactSourceAdapter'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import { db } from '@/lib/db'

export class NomineePoolFactAdapter implements IFactSourceAdapter {
  readonly entityType = CHECKABLE_ENTITY_TYPES.NOMINEE_POOL

  async resolveDomainFacts(entityId: string): Promise<Record<string, any>> {
    let pool: any = null

    // Try looking up by application.application_id — get pool via nominee_pool_id FK
    const app = await db.application.findUnique({
      where: { application_id: entityId },
      select: { pool_id: true }
    }).catch(() => null)

    if (app?.pool_id) {
      pool = await db.employment_nominee_pool.findUnique({
        where: { pool_id: app.pool_id },
        include: {
          nominee_pool_contribution: {
            include: {
              share_register: true,
            },
          },
        },
      })
    } else {
      // Try direct pool lookup by pool_id
      const directPool = await db.employment_nominee_pool.findUnique({
        where: { pool_id: entityId },
        include: {
          nominee_pool_contribution: {
            include: {
              share_register: true,
            },
          },
        },
      })
      if (directPool) {
        pool = directPool
      }
    }

    if (!pool) {
      return {}
    }

    const pooledAcreage = Number(pool.pooled_acreage || 0)
    const contributions = pool.nominee_pool_contribution || []

    // Count only ACTIVE contributions — not REVOKED, not CONSUMED.
    const activeContributions = contributions.filter((c: any) => c.status === employmentConfig.contributionStatuses.ACTIVE)
    const activeCount  = activeContributions.length
    const revokedCount = contributions.filter((c: any) => c.status === employmentConfig.contributionStatuses.REVOKED).length
    const consumedCount = contributions.filter((c: any) => c.status === employmentConfig.contributionStatuses.CONSUMED).length
    const hasExhaustedShare = contributions.some((c: any) => c.revoked_reason === 'MONETARY_PAYOUT')

    // Detect Patta land among contributing shares
    const hasPattaLand = activeContributions.some((c: any) => {
      const ownerType = c.share_register?.owner_type ? String(c.share_register.owner_type).toUpperCase() : ''
      return ownerType === 'PATTA_HOLDER' || ownerType.includes('PATTA')
    })

    return {
      // Trust DB state — never recompute status or apply_button_unlocked from acreage.
      // A CONSUMED pool must never silently re-emit THRESHOLD_MET.
      pool_threshold_met:         pooledAcreage >= employmentConfig.minPoolAcreage,
      pool_pooled_acreage:        pooledAcreage,
      pool_status:                pool.status ?? employmentConfig.poolStatuses.FORMING,
      pool_apply_unlocked:        Boolean(pool.apply_button_unlocked),
      // PAN only — no aadhaar fallback (PAN-as-sole-identity invariant)
      pool_nominee_pan_last4:     pool.nominee_pan_hash?.slice(-4) ?? '',
      pool_contribution_count:    contributions.length,
      pool_active_contributions:  activeCount,
      pool_consumed_contributions: consumedCount,
      pool_revoked_contributions: revokedCount,
      pool_has_exhausted_share:   hasExhaustedShare,
      pool_has_patta_land:        hasPattaLand,
      has_patta_land:             hasPattaLand,
    }
  }
}

