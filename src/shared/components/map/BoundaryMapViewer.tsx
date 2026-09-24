'use client'

import 'leaflet/dist/leaflet.css'
import * as React from 'react'
import { MapPin } from 'lucide-react'
import {
  initLeaflet,
  sanitizeRing,
  safeCentroid,
  safeFitBounds,
  safeDestroyMap,
} from './leaflet-utils'

interface BoundaryMapViewerProps {
  /** GeoJSON-style coordinates: [[[lng, lat], ...]] or [[lat, lng], ...] */
  coordinates?: any
  color?: string
  height?: number
}

/**
 * BoundaryMapViewer — read-only Leaflet map showing the project boundary on OSM tiles.
 * Fully defensive against Next.js Turbopack / React 19 unmount and _leaflet_pos errors.
 */
export function BoundaryMapViewer({ coordinates, color = '#16a34a', height = 380 }: BoundaryMapViewerProps) {
  const containerRef = React.useRef<HTMLDivElement>(null)
  const mapRef = React.useRef<any>(null)
  const polygonRef = React.useRef<any>(null)
  const LRef = React.useRef<any>(null)
  const [mapReady, setMapReady] = React.useState(false)

  // Sanitize coordinates to valid [lat, lng][] pairs
  const sanitizedRing = React.useMemo(() => {
    return sanitizeRing(coordinates)
  }, [coordinates])

  // Initialize Leaflet map once on client mount
  React.useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    let isCancelled = false

    initLeaflet()
      .then((L) => {
        if (isCancelled || !containerRef.current || mapRef.current) return
        LRef.current = L

        const center = safeCentroid(sanitizedRing, [23.7, 86.0])

        const map = L.map(containerRef.current, {
          center,
          zoom: sanitizedRing.length >= 3 ? 12 : 10,
          zoomControl: true,
          scrollWheelZoom: true,
        })

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
          maxZoom: 19,
        }).addTo(map)

        mapRef.current = map
        setMapReady(true)
      })
      .catch((err) => {
        console.error('[BoundaryMapViewer] Leaflet init error:', err)
      })

    return () => {
      isCancelled = true
      setMapReady(false)
      if (polygonRef.current) {
        try {
          polygonRef.current.remove()
        } catch {}
        polygonRef.current = null
      }
      safeDestroyMap(mapRef, containerRef)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // mount once

  // Update polygon when sanitized coordinates, color, or map readiness changes
  React.useEffect(() => {
    const map = mapRef.current
    const L = LRef.current
    if (!mapReady || !map || !L) return

    // Clean up existing polygon layer
    if (polygonRef.current) {
      try {
        polygonRef.current.remove()
      } catch {}
      polygonRef.current = null
    }

    if (sanitizedRing.length >= 3) {
      try {
        map.invalidateSize()

        const polygon = L.polygon(sanitizedRing, {
          color,
          weight: 2.5,
          fillColor: color,
          fillOpacity: 0.18,
          dashArray: '7 4',
        }).addTo(map)

        polygonRef.current = polygon

        const bounds = polygon.getBounds()
        safeFitBounds(map, bounds, [40, 40])
      } catch (err) {
        console.warn('[BoundaryMapViewer] Polygon render error:', err)
      }
    }
  }, [sanitizedRing, color, mapReady])

  const hasValidBoundary = sanitizedRing.length >= 3

  return (
    <div className="relative w-full rounded-lg overflow-hidden border bg-background" style={{ height }}>
      {/* Map container DOM element */}
      <div ref={containerRef} className="h-full w-full z-0" />

      {/* Empty State Overlay */}
      {!hasValidBoundary && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-background/80 backdrop-blur-sm text-muted-foreground">
          <MapPin className="h-6 w-6 opacity-40" />
          <span className="text-sm font-medium">No Project Boundary</span>
          <span className="text-xs max-w-[200px] text-center text-muted-foreground/80">
            Edit the boundary to draw or upload GeoJSON coordinates.
          </span>
        </div>
      )}
    </div>
  )
}
