import { describe, it, expect, vi } from 'vitest'
import {
  isValidLatLng,
  sanitizeRing,
  safeCentroid,
  safeFitBounds,
  safeDestroyMap,
} from '@/shared/components/map/leaflet-utils'

describe('leaflet-utils', () => {
  describe('isValidLatLng', () => {
    it('accepts valid latitude and longitude numbers', () => {
      expect(isValidLatLng(23.7, 86.0)).toBe(true)
      expect(isValidLatLng(0, 0)).toBe(true)
      expect(isValidLatLng(-90, -180)).toBe(true)
      expect(isValidLatLng(90, 180)).toBe(true)
      expect(isValidLatLng('23.7', '86.0')).toBe(true)
    })

    it('rejects invalid, NaN, null, and out-of-bounds coordinates', () => {
      expect(isValidLatLng(null, 86.0)).toBe(false)
      expect(isValidLatLng(23.7, undefined)).toBe(false)
      expect(isValidLatLng(NaN, 86.0)).toBe(false)
      expect(isValidLatLng(23.7, NaN)).toBe(false)
      expect(isValidLatLng(91, 50)).toBe(false)
      expect(isValidLatLng(-91, 50)).toBe(false)
      expect(isValidLatLng(50, 181)).toBe(false)
      expect(isValidLatLng(50, -181)).toBe(false)
      expect(isValidLatLng('invalid', 50)).toBe(false)
    })
  })

  describe('sanitizeRing', () => {
    it('handles empty or non-array inputs gracefully', () => {
      expect(sanitizeRing(null)).toEqual([])
      expect(sanitizeRing(undefined)).toEqual([])
      expect(sanitizeRing([])).toEqual([])
      expect(sanitizeRing('not an array')).toEqual([])
    })

    it('converts GeoJSON 3D coordinates [[[lng, lat], ...]] to Leaflet [lat, lng]', () => {
      const geojson3D = [
        [
          [86.1, 23.7],
          [86.2, 23.8],
          [86.3, 23.9],
        ],
      ]
      const result = sanitizeRing(geojson3D)
      expect(result).toEqual([
        [23.7, 86.1],
        [23.8, 86.2],
        [23.9, 86.3],
      ])
    })

    it('filters out invalid points such as NaN, null, or corrupted objects', () => {
      const corrupted = [
        [
          [86.1, 23.7],
          [NaN, 23.8],
          null,
          [86.3, 'invalid'],
          [86.4, 23.9],
        ],
      ]
      const result = sanitizeRing(corrupted)
      expect(result).toEqual([
        [23.7, 86.1],
        [23.9, 86.4],
      ])
    })

    it('extracts coordinates from GeoJSON Polygon structure', () => {
      const geojsonPolygon = {
        type: 'Polygon',
        coordinates: [
          [
            [86.1, 23.7],
            [86.2, 23.8],
            [86.3, 23.9],
          ],
        ],
      }
      const result = sanitizeRing(geojsonPolygon)
      expect(result).toHaveLength(3)
      expect(result[0]).toEqual([23.7, 86.1])
    })
  })

  describe('safeCentroid', () => {
    it('returns fallback when points array is empty', () => {
      expect(safeCentroid([])).toEqual([23.7, 86.0])
    })

    it('computes correct centroid for valid points', () => {
      const pts: [number, number][] = [
        [20, 80],
        [30, 90],
      ]
      expect(safeCentroid(pts)).toEqual([25, 85])
    })

    it('ignores invalid points when calculating centroid', () => {
      const pts: any = [
        [20, 80],
        [NaN, 90],
        [30, 90],
      ]
      expect(safeCentroid(pts)).toEqual([25, 85])
    })
  })

  describe('safeFitBounds', () => {
    it('does not throw when map or bounds is null/undefined', () => {
      expect(() => safeFitBounds(null, null)).not.toThrow()
      expect(() => safeFitBounds({}, null)).not.toThrow()
    })

    it('calls map.fitBounds with animate: false when bounds is valid', () => {
      const fitBoundsMock = vi.fn()
      const mockMap = { fitBounds: fitBoundsMock }
      const mockBounds = { isValid: () => true }

      safeFitBounds(mockMap, mockBounds, [30, 30])
      expect(fitBoundsMock).toHaveBeenCalledWith(mockBounds, {
        padding: [30, 30],
        animate: false,
      })
    })

    it('skips fitBounds if bounds.isValid returns false', () => {
      const fitBoundsMock = vi.fn()
      const mockMap = { fitBounds: fitBoundsMock }
      const mockBounds = { isValid: () => false }

      safeFitBounds(mockMap, mockBounds)
      expect(fitBoundsMock).not.toHaveBeenCalled()
    })
  })

  describe('safeDestroyMap', () => {
    it('safely stops, unbinds, and removes the map instance', () => {
      const stopMock = vi.fn()
      const offMock = vi.fn()
      const removeMock = vi.fn()
      const mapWrapper = {
        current: {
          stop: stopMock,
          off: offMock,
          remove: removeMock,
        },
      }
      const dummyDiv = document.createElement('div')
      dummyDiv.setAttribute('_leaflet_id', '123')
      const containerRef = { current: dummyDiv }

      safeDestroyMap(mapWrapper, containerRef)

      expect(stopMock).toHaveBeenCalled()
      expect(offMock).toHaveBeenCalled()
      expect(removeMock).toHaveBeenCalled()
      expect(mapWrapper.current).toBeNull()
      expect((containerRef.current as any)._leaflet_id).toBeUndefined()
    })

    it('does not throw when map methods fail or are missing', () => {
      const mapWrapper = { current: {} }
      expect(() => safeDestroyMap(mapWrapper)).not.toThrow()
      expect(mapWrapper.current).toBeNull()
    })
  })
})
