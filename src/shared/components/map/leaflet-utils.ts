import type * as LeafletType from 'leaflet'

let patchedL: typeof LeafletType | null = null

/**
 * Safely initialize Leaflet and apply defensive monkey-patches
 * against the notorious `_leaflet_pos` crash in React / Next.js.
 */
export async function initLeaflet(): Promise<typeof LeafletType> {
  if (typeof window === 'undefined') {
    throw new Error('Leaflet cannot be loaded on the server')
  }

  if (patchedL) {
    return patchedL
  }

  const mod = await import('leaflet')
  const L = (mod.default || mod) as typeof LeafletType

  // Defensive Patch 1: L.DomUtil.getPosition
  // When map or markers are unmounted/cleared while zoom/pan or autopan animations
  // are running, Leaflet calls getPosition(el). If el is null/undefined, this throws
  // "Cannot read properties of undefined (reading '_leaflet_pos')".
  if (L.DomUtil && !(L.DomUtil as any)._safe_pos_patched) {
    (L.DomUtil as any)._safe_pos_patched = true

    const origGetPosition = L.DomUtil.getPosition
    L.DomUtil.getPosition = function (el: HTMLElement | null | undefined): LeafletType.Point {
      if (!el) {
        return new L.Point(0, 0)
      }
      try {
        const pos = origGetPosition.call(this, el)
        return pos || new L.Point(0, 0)
      } catch {
        return (el as any)?._leaflet_pos || new L.Point(0, 0)
      }
    }

    // Defensive Patch 2: L.DomUtil.setPosition
    const origSetPosition = L.DomUtil.setPosition
    L.DomUtil.setPosition = function (el: HTMLElement | null | undefined, point: LeafletType.Point): void {
      if (!el) return
      try {
        origSetPosition.call(this, el, point)
      } catch {
        if (el) {
          ;(el as any)._leaflet_pos = point
        }
      }
    }
  }

  // Defensive Patch 3: Default Marker Icon Fix in Next.js / Webpack
  if (L.Icon && L.Icon.Default) {
    try {
      delete (L.Icon.Default.prototype as any)._getIconUrl
      L.Icon.Default.mergeOptions({
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      })
    } catch {
      // Ignore if cannot merge options
    }
  }

  patchedL = L
  return L
}

/**
 * Validates whether latitude and longitude are valid finite numbers within bounds.
 */
export function isValidLatLng(lat: unknown, lng: unknown): boolean {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false
  const numLat = typeof lat === 'number' ? lat : Number(lat)
  const numLng = typeof lng === 'number' ? lng : Number(lng)

  return (
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    !Number.isNaN(numLat) &&
    !Number.isNaN(numLng) &&
    numLat >= -90 &&
    numLat <= 90 &&
    numLng >= -180 &&
    numLng <= 180
  )
}

/**
 * Extracts and sanitizes a 2D ring of [lat, lng] coordinates suitable for Leaflet from
 * arbitrary GeoJSON or coordinates data. Always guarantees valid finite numbers.
 */
export function sanitizeRing(raw: unknown): [number, number][] {
  if (!raw) return []

  // If passed GeoJSON Feature or Geometry
  let candidate: any = raw
  if ((raw as any).type === 'Feature' && (raw as any).geometry) {
    candidate = (raw as any).geometry.coordinates
  } else if ((raw as any).type === 'Polygon' && (raw as any).coordinates) {
    candidate = (raw as any).coordinates
  } else if ((raw as any).coordinates && Array.isArray((raw as any).coordinates)) {
    candidate = (raw as any).coordinates
  }

  // Handle 3D [[[lng, lat], ...]] (GeoJSON Polygon ring)
  if (Array.isArray(candidate) && candidate.length > 0 && Array.isArray(candidate[0])) {
    if (Array.isArray(candidate[0][0])) {
      // 3D array: pick first ring
      candidate = candidate[0]
    }
  }

  if (!Array.isArray(candidate) || candidate.length === 0) return []

  const validPoints: [number, number][] = []

  for (const pt of candidate) {
    if (!pt) continue

    if (Array.isArray(pt) && pt.length >= 2) {
      // GeoJSON is [lng, lat], but some callers may pass [lat, lng]
      const [first, second] = pt
      // Check if standard GeoJSON [lng, lat]
      if (isValidLatLng(second, first)) {
        validPoints.push([Number(second), Number(first)])
      } else if (isValidLatLng(first, second)) {
        // Fallback: [lat, lng]
        validPoints.push([Number(first), Number(second)])
      }
    } else if (typeof pt === 'object' && pt !== null) {
      const lat = (pt as any).lat ?? (pt as any).latitude
      const lng = (pt as any).lng ?? (pt as any).longitude
      if (isValidLatLng(lat, lng)) {
        validPoints.push([Number(lat), Number(lng)])
      }
    }
  }

  return validPoints
}

/**
 * Computes a safe centroid for an array of [lat, lng] coordinates.
 */
export function safeCentroid(
  points: [number, number][],
  fallback: [number, number] = [23.7, 86.0]
): [number, number] {
  if (!points || points.length === 0) return fallback

  let sumLat = 0
  let sumLng = 0
  let count = 0

  for (const [lat, lng] of points) {
    if (isValidLatLng(lat, lng)) {
      sumLat += lat
      sumLng += lng
      count++
    }
  }

  if (count === 0) return fallback
  const cLat = sumLat / count
  const cLng = sumLng / count

  return isValidLatLng(cLat, cLng) ? [cLat, cLng] : fallback
}

/**
 * Safely fit map bounds without triggering asynchronous animation frame race conditions.
 */
export function safeFitBounds(
  map: any,
  bounds: any,
  padding: [number, number] = [40, 40]
): void {
  if (!map || !bounds) return
  try {
    if (typeof bounds.isValid === 'function' && !bounds.isValid()) return
    map.fitBounds(bounds, { padding, animate: false })
  } catch (err) {
    console.warn('[Leaflet] fitBounds suppressed error:', err)
  }
}

/**
 * Safely clean up and destroy a Leaflet map instance, canceling all animations and listeners.
 */
export function safeDestroyMap(
  mapRef: { current: any },
  containerRef?: React.RefObject<HTMLDivElement | null>
): void {
  const map = mapRef.current
  if (map) {
    try {
      map.stop?.()
      map.off?.()
      map.remove?.()
    } catch (err) {
      console.warn('[Leaflet] safeDestroyMap error:', err)
    } finally {
      mapRef.current = null
    }
  }

  if (containerRef?.current) {
    try {
      delete (containerRef.current as any)._leaflet_id
      containerRef.current.replaceChildren()
    } catch {
      ;(containerRef.current as any)._leaflet_id = null
    }
  }
}

/**
 * Safe DivIcon creator for vertex markers.
 */
export function createVertexIcon(L: any, isFirst: boolean): any {
  return L.divIcon({
    className: 'leaflet-vertex-marker',
    html: `<div style="width: 12px; height: 12px; border-radius: 50%; background: ${
      isFirst ? '#16a34a' : '#ffffff'
    }; border: 2.5px solid #16a34a; box-sizing: border-box; box-shadow: 0 1px 3px rgba(0,0,0,0.3);"></div>`,
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  })
}
