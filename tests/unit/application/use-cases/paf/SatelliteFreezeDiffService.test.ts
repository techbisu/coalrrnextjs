import { describe, it, expect } from 'vitest'
import {
  SatelliteFreezeDiffService,
  type ISatelliteFreezeBaselineLoader,
  type SatelliteFreezeBaseline,
  isPointInBounds,
  isPointInPolygon,
  extractLatLng,
} from '@/modules/paf/services/SatelliteFreezeDiffService'

const PROPOSAL_ID = '123e4567-e89b-42d3-a456-426614174000'
const BASELINE_TS = BigInt(1700000000000)

describe('SatelliteFreezeDiffService', () => {
  describe('Helper functions', () => {
    it('extractLatLng correctly parses varied geometry shapes', () => {
      expect(extractLatLng({ lat: 23.5, lng: 85.3 })).toEqual({ lat: 23.5, lng: 85.3 })
      expect(extractLatLng({ latitude: 23.5, longitude: 85.3 })).toEqual({ lat: 23.5, lng: 85.3 })
      expect(extractLatLng({ type: 'Point', coordinates: [85.3, 23.5] })).toEqual({ lat: 23.5, lng: 85.3 })
      expect(extractLatLng([23.5, 85.3])).toEqual({ lat: 23.5, lng: 85.3 })
      expect(extractLatLng(JSON.stringify({ lat: 23.5, lng: 85.3 }))).toEqual({ lat: 23.5, lng: 85.3 })
      expect(extractLatLng(null)).toBeNull()
      expect(extractLatLng('invalid json')).toBeNull()
    })

    it('isPointInBounds detects points inside and outside bounding box', () => {
      const bounds = { minLat: 20.0, maxLat: 30.0, minLng: 80.0, maxLng: 90.0 }
      expect(isPointInBounds(25.0, 85.0, bounds)).toBe(true)
      expect(isPointInBounds(19.9, 85.0, bounds)).toBe(false)
      expect(isPointInBounds(25.0, 90.1, bounds)).toBe(false)
    })

    it('isPointInPolygon evaluates containment in 2D polygon', () => {
      const polygon: [number, number][] = [
        [10, 10],
        [10, 20],
        [20, 20],
        [20, 10],
      ]
      expect(isPointInPolygon(15, 15, polygon)).toBe(true)
      expect(isPointInPolygon(25, 15, polygon)).toBe(false)
      expect(isPointInPolygon(5, 5, polygon)).toBe(false)
    })
  })

  describe('evaluateAsset logic', () => {
    const mockBaseline: SatelliteFreezeBaseline = {
      freeze_id: 'freeze-1',
      proposal_id: PROPOSAL_ID,
      trigger_event: 'CBA_SEC_9',
      imagery_hash: 'abc123hash',
      captured_ts: BASELINE_TS,
      bounds: { minLat: 23.0, maxLat: 24.0, minLng: 85.0, maxLng: 86.0 },
      polygon: [
        [23.0, 85.0],
        [23.0, 86.0],
        [24.0, 86.0],
        [24.0, 85.0],
      ],
    }

    const createService = (baseline: SatelliteFreezeBaseline | null = mockBaseline) => {
      const loader: ISatelliteFreezeBaselineLoader = {
        getBaseline: async (pid: string) => (pid === PROPOSAL_ID ? baseline : null),
      }
      return new SatelliteFreezeDiffService(loader)
    }

    it('always marks CROP as EXEMPT, even if no baseline exists', async () => {
      const service = createService(null)
      const res = await service.evaluateAsset(PROPOSAL_ID, {
        asset_id: 'crop-1',
        asset_class: 'CROP',
        geometry: null,
      })
      expect(res.freeze_status).toBe('EXEMPT')
    })

    it('marks non-crop assets as PENDING if no baseline exists for proposal', async () => {
      const service = createService(null)
      const res = await service.evaluateAsset(PROPOSAL_ID, {
        asset_id: 'struct-1',
        asset_class: 'STRUCTURE',
        geometry: { lat: 23.5, lng: 85.5 },
      })
      expect(res.freeze_status).toBe('PENDING')
      expect(res.reason).toContain('Satellite freeze baseline not established')
    })

    it('marks STRUCTURE as FLAGGED if built after baseline freeze captured date', async () => {
      const service = createService()
      const res = await service.evaluateAsset(PROPOSAL_ID, {
        asset_id: 'struct-after',
        asset_class: 'STRUCTURE',
        built_ts: BASELINE_TS + BigInt(10000),
        geometry: { lat: 23.5, lng: 85.5 },
      })
      expect(res.freeze_status).toBe('FLAGGED')
      expect(res.reason).toContain('after satellite baseline freeze date')
    })

    it('marks STRUCTURE as FLAGGED if GPS coordinates are missing or invalid', async () => {
      const service = createService()
      const res = await service.evaluateAsset(PROPOSAL_ID, {
        asset_id: 'struct-nogps',
        asset_class: 'STRUCTURE',
        built_ts: BASELINE_TS - BigInt(10000),
        geometry: null,
      })
      expect(res.freeze_status).toBe('FLAGGED')
      expect(res.reason).toContain('invalid or missing GPS coordinates')
    })

    it('marks STRUCTURE as FLAGGED if coordinates fall outside baseline bounding box', async () => {
      const service = createService()
      const res = await service.evaluateAsset(PROPOSAL_ID, {
        asset_id: 'struct-out-bounds',
        asset_class: 'STRUCTURE',
        built_ts: BASELINE_TS - BigInt(10000),
        geometry: { lat: 24.5, lng: 85.5 }, // lat 24.5 is outside [23.0, 24.0]
      })
      expect(res.freeze_status).toBe('FLAGGED')
      expect(res.reason).toContain('outside the freeze baseline bounding box')
    })

    it('marks STRUCTURE as FLAGGED if coordinates fall outside baseline polygon', async () => {
      // Baseline where bounding box is broad but polygon is a specific triangle
      const triangleBaseline: SatelliteFreezeBaseline = {
        ...mockBaseline,
        bounds: { minLat: 20.0, maxLat: 30.0, minLng: 80.0, maxLng: 90.0 },
        polygon: [
          [21.0, 81.0],
          [21.0, 83.0],
          [23.0, 82.0],
        ],
      }
      const service = createService(triangleBaseline)
      const res = await service.evaluateAsset(PROPOSAL_ID, {
        asset_id: 'struct-out-poly',
        asset_class: 'STRUCTURE',
        built_ts: BASELINE_TS - BigInt(10000),
        geometry: { lat: 25.0, lng: 82.0 }, // Inside bounding box, outside triangle
      })
      expect(res.freeze_status).toBe('FLAGGED')
      expect(res.reason).toContain('outside the freeze baseline boundary polygon')
    })

    it('marks STRUCTURE as MATCH when inside baseline polygon and bounding box built before baseline', async () => {
      const service = createService()
      const res = await service.evaluateAsset(PROPOSAL_ID, {
        asset_id: 'struct-valid',
        asset_class: 'STRUCTURE',
        built_ts: BASELINE_TS - BigInt(5000),
        geometry: { lat: 23.5, lng: 85.5 },
      })
      expect(res.freeze_status).toBe('MATCH')
      expect(res.reason).toBeNull()
    })

    it('evaluateAssets evaluates multiple assets in batch', async () => {
      const service = createService()
      const results = await service.evaluateAssets(PROPOSAL_ID, [
        { asset_id: 'a1', asset_class: 'CROP' },
        { asset_id: 'a2', asset_class: 'STRUCTURE', built_ts: BASELINE_TS - BigInt(5000), geometry: { lat: 23.5, lng: 85.5 } },
        { asset_id: 'a3', asset_class: 'STRUCTURE', built_ts: BASELINE_TS + BigInt(5000), geometry: { lat: 23.5, lng: 85.5 } },
      ])

      expect(results.length).toBe(3)
      expect(results[0].freeze_status).toBe('EXEMPT')
      expect(results[1].freeze_status).toBe('MATCH')
      expect(results[2].freeze_status).toBe('FLAGGED')
    })
  })
})
