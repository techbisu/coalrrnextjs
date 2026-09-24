'use client'

import * as React from 'react'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { StateBadge } from '@/shared/components/coalrr/StateBadge'
import { GISMapViewer } from '@/shared/components/coalrr/GISMapViewer'
import { EntityFileManagerTrigger } from '@/shared/components/coalrr/file-manager/EntityFileManagerTrigger'
import { MapPin, CheckCircle2, XCircle, Camera, ShieldCheck, FileCheck2, Compass } from 'lucide-react'
import { PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository'

interface PossessionEvidenceTabProps {
  possession?: PossessionRecordEntity | null
}

export function PossessionEvidenceTab({ possession }: PossessionEvidenceTabProps) {
  const gpsPoints = possession?.gps_trace || []
  const photoIds = possession?.photo_file_ids || []

  // Format GPS points as coordinates for GISMapViewer
  const traceCoords = gpsPoints.map((p) => [p.lon, p.lat])
  const polygonCoords = traceCoords.length >= 3 ? [...traceCoords, traceCoords[0]] : []

  return (
    <div className="space-y-6">
      {/* Geofence Status Card */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" />
              Server-Side Geofence Verification (PostGIS ST_Contains)
            </CardTitle>
            {possession?.geofence_valid ? (
              <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs">
                <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-success" />
                Valid Project Boundary
              </Badge>
            ) : (
              <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground text-xs">
                <XCircle className="mr-1 h-3.5 w-3.5 text-destructive" />
                Unverified / Outside Boundary
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs">
            Every GPS waypoint captured offline by the mobile application is checked against the authoritative project boundary polygon.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {gpsPoints.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              No offline GPS trace synced yet. Field officer must capture perimeter coordinates on the plot.
            </div>
          ) : (
            <>
              {/* Visual GIS Boundary Map Overlay */}
              <div className="rounded-lg border overflow-hidden bg-card">
                <div className="px-3 py-2 border-b bg-muted/30 flex items-center justify-between text-xs">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 text-primary" />
                    Boundary Perimeter Map Visualizer (GIS Vector)
                  </span>
                  <Badge variant="outline" className="text-xs font-mono">
                    {gpsPoints.length} Waypoints Plotted
                  </Badge>
                </div>
                <GISMapViewer
                  boundary={
                    polygonCoords.length >= 3
                      ? {
                          coordinates: [polygonCoords],
                          color: possession?.geofence_valid ? '#16a34a' : '#dc2626',
                        }
                      : undefined
                  }
                  height={240}
                />
              </div>

              {/* Coordinates Audit Table */}
              <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-xs text-left">
                <thead className="border-b bg-muted/40 text-muted-foreground font-semibold">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Latitude</th>
                    <th className="py-2 px-3">Longitude</th>
                    <th className="py-2 px-3">Accuracy (m)</th>
                    <th className="py-2 px-3">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono">
                  {gpsPoints.map((pt, i) => (
                    <tr key={i} className="hover:bg-muted/20">
                      <td className="py-2 px-3">{i + 1}</td>
                      <td className="py-2 px-3">{pt.lat.toFixed(6)}</td>
                      <td className="py-2 px-3">{pt.lon.toFixed(6)}</td>
                      <td className="py-2 px-3">{pt.accuracy_m ? `±${pt.accuracy_m}m` : 'N/A'}</td>
                      <td className="py-2 px-3">
                        {pt.ts ? new Date(pt.ts * 1000).toLocaleTimeString() : 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Photographic Evidence via EntityFileManagerTrigger */}
      <Card className="border-border bg-card shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Camera className="h-4 w-4 text-primary" />
                Site Boundary & Demolition Photos
              </CardTitle>
              <CardDescription className="text-xs">
                Watermarked photographs showing cleared boundary pillars, vacated dwellings, and site condition.
              </CardDescription>
            </div>
            {possession && (
              <EntityFileManagerTrigger
                entityType="possession_record"
                entityId={possession.possession_id}
                label="Manage Possession Photos"
              />
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-lg border border-border/70 p-4 bg-muted/20">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-foreground">Attached Photo Records</span>
              <p className="text-xs text-muted-foreground">
                {photoIds.length > 0
                  ? `${photoIds.length} photo evidence files attached to this possession record.`
                  : 'No photo evidence files attached yet.'}
              </p>
            </div>
            <Badge variant="secondary" className="font-mono text-xs">
              {photoIds.length} Files
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
