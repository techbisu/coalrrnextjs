'use client'

import * as React from 'react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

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
  const t = useAppTranslation('possession')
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
              {t('ui.workspace.tab_evidence')}
            </CardTitle>
            {possession?.geofence_valid ? (
              <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground text-xs">
                <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-success" /> {t('ui.workspace.badge_unlocked')}</Badge>
            ) : (
              <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground text-xs">
                <XCircle className="mr-1 h-3.5 w-3.5 text-destructive" /> {t('ui.workspace.badge_blocked')}</Badge>
            )}
          </div>
          <CardDescription className="text-xs">
            {t('ui.workspace.evidence_desc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {gpsPoints.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              {t('ui.workspace.no_coords_title')}
            </div>
          ) : (
            <>
              {/* {t('ui.workspace.tab_evidence')} */}
              <div className="rounded-lg border overflow-hidden bg-card">
                <div className="px-3 py-2 border-b bg-muted/30 flex items-center justify-between text-xs">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 text-primary" />
                    {t('ui.workspace.tab_evidence')}
                  </span>
                  <Badge variant="outline" className="text-xs font-mono">
                    {t('ui.workspace.waypoints_count', { count: gpsPoints.length })}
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
                    <th className="py-2 px-3">{t('ui.workspace.col_lat')}</th>
                    <th className="py-2 px-3">{t('ui.workspace.col_lon')}</th>
                    <th className="py-2 px-3">{t('ui.workspace.col_accuracy')}</th>
                    <th className="py-2 px-3">{t('ui.workspace.col_timestamp')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono">
                  {gpsPoints.map((pt, i) => (
                    <tr key={i} className="hover:bg-muted/20">
                      <td className="py-2 px-3">{i + 1}</td>
                      <td className="py-2 px-3">{pt.lat.toFixed(6)}</td>
                      <td className="py-2 px-3">{pt.lon.toFixed(6)}</td>
                      <td className="py-2 px-3">{pt.accuracy_m ? `±${pt.accuracy_m}m` : t('ui.workspace.value_na')}</td>
                      <td className="py-2 px-3">
                        {pt.ts ? new Date(pt.ts * 1000).toLocaleTimeString() : t('ui.workspace.value_na')}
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
                {t('ui.workspace.photo_card_title')}
              </CardTitle>
              <CardDescription className="text-xs">
                {t('ui.workspace.photo_card_desc')}
              </CardDescription>
            </div>
            {possession && (
              <EntityFileManagerTrigger
                entityType="possession_record"
                entityId={possession.possession_id}
                label={t('ui.workspace.manage_photos')}
              />
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-lg border border-border/70 p-4 bg-muted/20">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-foreground">{t('ui.workspace.photo_section_label')}</span>
              <p className="text-xs text-muted-foreground">
                {photoIds.length > 0
                  ? `${t('ui.workspace.kpi_possessed', { count: photoIds.length })}`
                  : t('ui.workspace.no_photos_title')}
              </p>
            </div>
            <Badge variant="secondary" className="font-mono text-xs">
              {t('ui.workspace.files_count', { count: photoIds.length })}
            </Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
