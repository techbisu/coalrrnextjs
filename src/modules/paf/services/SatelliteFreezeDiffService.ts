/**
 * SatelliteFreezeDiffService
 *
 * Evaluates physical assets against master.satellite_freeze anti-fraud baseline.
 *
 * Rules:
 *   - Crops (and PAF_EXEMPT_ASSET_CLASSES) are always 'EXEMPT'.
 *   - For structures:
 *       - Checks if master.satellite_freeze baseline exists for proposal_id. If missing, returns 'PENDING'.
 *       - If created/built after freeze (built_ts / entry_ts > captured_ts), returns 'FLAGGED'.
 *       - Inspects GPS geometry (lat, lng). If invalid or falls outside baseline boundary/polygon, returns 'FLAGGED'.
 *       - Otherwise returns 'MATCH'.
 */
import { db } from '@/lib/db'
import { PAF_EXEMPT_ASSET_CLASSES, type PafFreezeStatus } from '@/core/config/paf.config'

export interface BoundingBox {
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
}

export type PointCoord = [number, number] // [lat, lng]

export interface SatelliteFreezeBaseline {
  freeze_id: string
  proposal_id: string
  trigger_event: string
  imagery_hash: string
  captured_ts: bigint
  bounds?: BoundingBox
  polygon?: PointCoord[]
}

export interface ISatelliteFreezeBaselineLoader {
  getBaseline(proposalId: string): Promise<SatelliteFreezeBaseline | null>
}

export class PrismaSatelliteFreezeBaselineLoader implements ISatelliteFreezeBaselineLoader {
  async getBaseline(proposalId: string): Promise<SatelliteFreezeBaseline | null> {
    try {
      const record = await db.satellite_freeze.findFirst({
        where: { proposal_id: proposalId },
        orderBy: { captured_ts: 'desc' },
      })
      if (!record) return null

      return {
        freeze_id: record.freeze_id,
        proposal_id: record.proposal_id,
        trigger_event: record.trigger_event,
        imagery_hash: record.imagery_hash,
        captured_ts: BigInt(record.captured_ts),
      }
    } catch {
      return null
    }
  }
}

export interface AssetEvaluationInput {
  asset_id?: string
  asset_class: string
  geometry?: any
  built_ts?: bigint | number | null
  entry_ts?: bigint | number | null
}

export interface AssetEvaluationResult {
  asset_id?: string
  freeze_status: PafFreezeStatus
  reason?: string | null
}

export function extractLatLng(geom: any): { lat: number; lng: number } | null {
  if (!geom) return null
  if (typeof geom === 'string') {
    try {
      geom = JSON.parse(geom)
    } catch {
      return null
    }
  }
  if (typeof geom.lat === 'number' && typeof geom.lng === 'number') {
    return { lat: geom.lat, lng: geom.lng }
  }
  if (typeof geom.latitude === 'number' && typeof geom.longitude === 'number') {
    return { lat: geom.latitude, lng: geom.longitude }
  }
  if (geom.type === 'Point' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
    return { lat: Number(geom.coordinates[1]), lng: Number(geom.coordinates[0]) }
  }
  if (Array.isArray(geom) && geom.length >= 2) {
    return { lat: Number(geom[0]), lng: Number(geom[1]) }
  }
  return null
}

export function isPointInBounds(lat: number, lng: number, bounds: BoundingBox): boolean {
  return lat >= bounds.minLat && lat <= bounds.maxLat && lng >= bounds.minLng && lng <= bounds.maxLng
}

export function isPointInPolygon(lat: number, lng: number, polygon: PointCoord[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0]
    const yi = polygon[i][1]
    const xj = polygon[j][0]
    const yj = polygon[j][1]
    const intersect = yi > lng !== yj > lng && lat < ((xj - xi) * (lng - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

export class SatelliteFreezeDiffService {
  constructor(
    private readonly baselineLoader: ISatelliteFreezeBaselineLoader = new PrismaSatelliteFreezeBaselineLoader()
  ) {}

  async evaluateAsset(
    proposalId: string,
    asset: AssetEvaluationInput
  ): Promise<AssetEvaluationResult> {
    const assetClassUpper = (asset.asset_class || '').toUpperCase()

    // 1. Crops are always EXEMPT
    if (
      assetClassUpper === 'CROP' ||
      PAF_EXEMPT_ASSET_CLASSES.has(asset.asset_class as any)
    ) {
      return {
        asset_id: asset.asset_id,
        freeze_status: 'EXEMPT',
        reason: 'Asset class is statutorily exempt from satellite freeze diff',
      }
    }

    // 2. Fetch baseline for proposal
    const baseline = await this.baselineLoader.getBaseline(proposalId)
    if (!baseline) {
      return {
        asset_id: asset.asset_id,
        freeze_status: 'PENDING',
        reason: 'Satellite freeze baseline not established for proposal',
      }
    }

    // 3. For structures: evaluate entry/built date and GPS geometry
    if (assetClassUpper === 'STRUCTURE') {
      const builtTs = asset.built_ts != null
        ? BigInt(asset.built_ts)
        : asset.entry_ts != null
        ? BigInt(asset.entry_ts)
        : null

      // If built after satellite freeze date -> FLAGGED
      if (builtTs != null && builtTs > baseline.captured_ts) {
        return {
          asset_id: asset.asset_id,
          freeze_status: 'FLAGGED',
          reason: 'Structure constructed or entered after satellite baseline freeze date',
        }
      }

      // Check GPS coordinates
      const coords = extractLatLng(asset.geometry)
      if (!coords || isNaN(coords.lat) || isNaN(coords.lng)) {
        return {
          asset_id: asset.asset_id,
          freeze_status: 'FLAGGED',
          reason: 'Structure has invalid or missing GPS coordinates',
        }
      }

      // If baseline defines bounding box, verify containment
      if (baseline.bounds && !isPointInBounds(coords.lat, coords.lng, baseline.bounds)) {
        return {
          asset_id: asset.asset_id,
          freeze_status: 'FLAGGED',
          reason: 'Structure coordinates fall outside the freeze baseline bounding box',
        }
      }

      // If baseline defines polygon boundary, verify containment
      if (
        baseline.polygon &&
        baseline.polygon.length >= 3 &&
        !isPointInPolygon(coords.lat, coords.lng, baseline.polygon)
      ) {
        return {
          asset_id: asset.asset_id,
          freeze_status: 'FLAGGED',
          reason: 'Structure coordinates fall outside the freeze baseline boundary polygon',
        }
      }

      return {
        asset_id: asset.asset_id,
        freeze_status: 'MATCH',
        reason: null,
      }
    }

    // Non-structure, non-exempt physical assets with valid baseline
    return {
      asset_id: asset.asset_id,
      freeze_status: 'MATCH',
      reason: null,
    }
  }

  async evaluateAssets(
    proposalId: string,
    assets: AssetEvaluationInput[]
  ): Promise<AssetEvaluationResult[]> {
    return Promise.all(assets.map((a) => this.evaluateAsset(proposalId, a)))
  }
}
