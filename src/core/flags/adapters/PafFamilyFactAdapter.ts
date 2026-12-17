/**
 * PafFamilyFactAdapter
 *
 * Resolves facts for entity_type='paf_family' to the compliance flag engine.
 * Primary key `entityId` is the `paf_id` string (e.g., 'PAF/PRJ0001/0001').
 */
import { IFactSourceAdapter } from '../interfaces/IFactSourceAdapter'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'

export class PafFamilyFactAdapter implements IFactSourceAdapter {
  readonly entityType = CHECKABLE_ENTITY_TYPES.PAF_FAMILY

  async resolveDomainFacts(entityId: string): Promise<Record<string, unknown>> {
    // Use raw query until Prisma schema is regenerated after migration
    const rows = await db.$queryRaw<any[]>`
      SELECT
        f.proposal_id,
        f.proj_cd,
        p.acq_mode_id,
        f.pan_verified,
        f.category,
        f.dependency_years,
        f.is_bpl,
        f.is_female_headed,
        f.has_disabled_member,
        f.census_state,
        f.sc_st_obc,
        COUNT(DISTINCT CASE WHEN a.asset_class = 'STRUCTURE' THEN a.asset_id END) AS structure_count,
        COUNT(DISTINCT CASE WHEN a.asset_class = 'TREE' THEN a.asset_id END)      AS tree_count,
        COUNT(DISTINCT CASE WHEN a.asset_class = 'CROP' THEN a.asset_id END)      AS crop_count,
        COUNT(DISTINCT CASE WHEN a.freeze_status = 'FLAGGED' THEN a.asset_id END) AS flagged_asset_count,
        COUNT(DISTINCT m.member_id) AS member_count
      FROM paf.paf_family f
      LEFT JOIN acquisition.acq_proposal p ON p.proposal_id = f.proposal_id
      LEFT JOIN paf.paf_asset a ON a.paf_id = f.paf_id AND a.asset_state = 'ACTIVE'
      LEFT JOIN paf.paf_family_member m ON m.paf_id = f.paf_id
      WHERE f.paf_id = ${entityId}
        AND f.superseded_by IS NULL
      GROUP BY f.paf_id, f.proposal_id, f.proj_cd, p.acq_mode_id,
               f.pan_verified, f.category, f.dependency_years,
               f.is_bpl, f.is_female_headed, f.has_disabled_member,
               f.census_state, f.sc_st_obc
    `.catch(() => [] as any[])

    if (!rows.length) return {}

    const r = rows[0]
    const structureCount = Number(r.structure_count ?? 0)
    const flaggedAssetCount = Number(r.flagged_asset_count ?? 0)
    const memberCount = Number(r.member_count ?? 0)

    return {
      // Proposal & acquisition context
      proposal_id:                r.proposal_id ?? null,
      proj_cd:                    r.proj_cd ?? null,
      acq_mode_id:                r.acq_mode_id === null || r.acq_mode_id === undefined ? null : Number(r.acq_mode_id),

      // Identity & verification
      pan_verified:               Boolean(r.pan_verified),
      category:                   r.category,
      census_state:               r.census_state,
      is_locked:                  r.census_state === 'LOCKED',
      is_verified:                r.census_state === 'VERIFICATION' || r.census_state === 'LOCKED',

      // Demographics
      is_bpl:                     Boolean(r.is_bpl),
      is_female_headed:           Boolean(r.is_female_headed),
      has_disabled_member:        Boolean(r.has_disabled_member),
      is_sc_st:                   r.sc_st_obc === 'SC' || r.sc_st_obc === 'ST',
      is_landless:                r.category !== 'LANDOWNER',
      is_displaced_family:        true, // By definition — registered in PAF census
      is_tribal:                  r.category === 'LANDLESS_TRIBAL',
      dependency_years:           r.dependency_years ?? 0,

      // Assets
      structure_count:            structureCount,
      has_homestead:              structureCount > 0,
      tree_count:                 Number(r.tree_count ?? 0),
      crop_count:                 Number(r.crop_count ?? 0),
      flagged_asset_count:        flaggedAssetCount,
      has_unresolved_flagged_assets: flaggedAssetCount > 0,

      // Members
      member_count:               memberCount,
      is_large_family:            memberCount >= 6,
    }
  }
}
