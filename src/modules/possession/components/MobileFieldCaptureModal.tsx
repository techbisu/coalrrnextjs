'use client'

import * as React from 'react'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { toast } from 'sonner'
import {
  Smartphone,
  MapPin,
  Camera,
  Home,
  Wifi,
  WifiOff,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Play,
  Square,
} from 'lucide-react'

interface MobileFieldCaptureModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposalId: string
  possessionId?: string
  onSynced?: () => void
}

export function MobileFieldCaptureModal({
  open,
  onOpenChange,
  proposalId,
  possessionId,
  onSynced,
}: MobileFieldCaptureModalProps) {
  const [isOnline, setIsOnline] = useState(true)
  const [isWalking, setIsWalking] = useState(false)
  const [pointsCount, setPointsCount] = useState(24)
  const [capturedPhotos, setCapturedPhotos] = useState<string[]>([
    'IMG-BOUND-01.jpg',
    'IMG-DEMOL-02.jpg',
    'IMG-MARKER-03.jpg',
  ])
  const [structureStatuses, setStructureStatuses] = useState<Record<string, string>>({
    'STR-001': 'DEMOLISHED',
    'STR-002': 'DEMOLISHED',
    'STR-003': 'VACATED',
    'STR-004': 'VACATED',
  })
  const qc = useQueryClient()

  // Generate mock GPS perimeter
  const mockGpsTrace = [
    { lat: 23.7121, lon: 86.9534, accuracy_m: 3.5, ts: Math.floor(Date.now() / 1000) - 300 },
    { lat: 23.7125, lon: 86.9542, accuracy_m: 4.1, ts: Math.floor(Date.now() / 1000) - 240 },
    { lat: 23.7131, lon: 86.9548, accuracy_m: 3.8, ts: Math.floor(Date.now() / 1000) - 180 },
    { lat: 23.7138, lon: 86.9539, accuracy_m: 4.0, ts: Math.floor(Date.now() / 1000) - 120 },
    { lat: 23.7121, lon: 86.9534, accuracy_m: 3.5, ts: Math.floor(Date.now() / 1000) - 60 },
  ]

  const syncMutation = useMutation({
    mutationFn: async () => {
      const clientTs = Math.floor(Date.now() / 1000)
      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync',
          device_id: '00000000-0000-0000-0000-000000000001',
          client_ts: clientTs,
          signature: 'SIG-MOCK-DEV01-ED25519',
          payload: {
            possession_id: possessionId,
            proposal_id: proposalId,
            schedule_ids: [1, 2, 3],
            gps_trace: mockGpsTrace,
            photo_file_ids: capturedPhotos,
            structure_check: Object.entries(structureStatuses).map(([id, status]) => ({
              id,
              status,
            })),
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to sync offline capture packet')
      return data
    },
    onSuccess: (data) => {
      const isGeofenceValid = data?.data?.geofence_valid
      if (isGeofenceValid) {
        toast.success('Offline Capture Packet Synced', {
          description: 'GPS boundary geofence verified. State advanced to GEOTAG_VERIFIED.',
        })
      } else {
        toast.error('Geofence Check Failed', {
          description: data?.data?.rejection_reason || 'GPS trace outside project boundary.',
        })
      }
      qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
      onSynced?.()
      onOpenChange(false)
    },
    onError: (err: any) => {
      toast.error('Sync Packet Failed', { description: err.message })
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-primary" />
              Mobile Field Capture Simulator (Offline-Capable)
            </DialogTitle>
            <button
              onClick={() => setIsOnline(!isOnline)}
              className="flex items-center gap-1 text-xs px-2 py-1 rounded-full border bg-muted/30 hover:bg-muted font-medium"
            >
              {isOnline ? (
                <span className="flex items-center text-emerald-600 gap-1">
                  <Wifi className="h-3 w-3" /> Online
                </span>
              ) : (
                <span className="flex items-center text-rose-600 gap-1">
                  <WifiOff className="h-3 w-3" /> Offline Mode
                </span>
              )}
            </button>
          </div>
          <DialogDescription className="text-xs">
            Officer: R. Sharma · Device: MOBILE-A1923 · Immutable Client Timestamp: {new Date().toLocaleTimeString()}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Section 1: GPS Walking Trace */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-primary" /> GPS Boundary Perimeter Walking
                </span>
                {isWalking ? (
                  <Badge variant="outline" className="border-amber-500 text-amber-700 bg-amber-50 text-[10px] animate-pulse">
                    ● Recording
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px]">
                    Saved ({pointsCount} pts)
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg border bg-muted/20 text-center font-mono">
                <div>
                  <span className="text-[10px] text-muted-foreground block font-sans">Points</span>
                  <span className="font-bold">{pointsCount}</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block font-sans">Accuracy</span>
                  <span className="font-bold text-emerald-600">±3.8m</span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block font-sans">Est. Area</span>
                  <span className="font-bold">5.32 ac</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!isWalking ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setIsWalking(true)
                      setPointsCount((c) => c + 4)
                    }}
                    className="h-8 text-xs gap-1.5 flex-1"
                  >
                    <Play className="h-3 w-3 text-emerald-600" /> Start Walking Boundary
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setIsWalking(false)}
                    className="h-8 text-xs gap-1.5 flex-1 border-rose-300 text-rose-700"
                  >
                    <Square className="h-3 w-3" /> Stop &amp; Save Perimeter
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Section 2: Photo Evidence */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5 text-primary" /> Boundary &amp; Structure Photos
                </span>
                <span className="font-mono text-[11px]">{capturedPhotos.length} Attached</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {capturedPhotos.map((photo, i) => (
                  <Badge key={i} variant="secondary" className="font-mono text-[11px] py-1 px-2">
                    📷 {photo}
                  </Badge>
                ))}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setCapturedPhotos((p) => [...p, `IMG-EXTRA-0${p.length + 1}.jpg`])}
                className="h-7 text-xs gap-1"
              >
                + Snap Additional Photo
              </Button>
            </CardContent>
          </Card>

          {/* Section 3: Structure Check */}
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Home className="h-3.5 w-3.5 text-primary" /> PAF Census Structure Verification
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="space-y-1.5">
                {[
                  { id: 'STR-001', name: 'House #1 (B. Mahato)' },
                  { id: 'STR-002', name: 'Cattle Shed (B. Mahato)' },
                  { id: 'STR-003', name: 'House #3 (S. Hansda)' },
                  { id: 'STR-004', name: 'Well (R. Das)' },
                ].map((s) => (
                  <div key={s.id} className="flex items-center justify-between p-2 rounded-md border bg-muted/10">
                    <span className="font-medium text-foreground">{s.name}</span>
                    <select
                      value={structureStatuses[s.id] || 'DEMOLISHED'}
                      onChange={(e) =>
                        setStructureStatuses((prev) => ({ ...prev, [s.id]: e.target.value }))
                      }
                      className="h-7 rounded border bg-background px-2 text-[11px]"
                    >
                      <option value="DEMOLISHED">DEMOLISHED</option>
                      <option value="VACATED">VACATED</option>
                      <option value="STANDING">STANDING (Blocks Lock)</option>
                      <option value="NOT_FOUND">NOT_FOUND</option>
                    </select>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Outbox Queue */}
          <div className="rounded-lg border border-border p-3 bg-muted/20 flex items-center justify-between">
            <div className="space-y-0.5">
              <span className="font-semibold block">Local Outbox Queue</span>
              <span className="text-[11px] text-muted-foreground">
                1 sync package ready ({capturedPhotos.length} photos, {pointsCount} GPS coordinates)
              </span>
            </div>
            <Badge variant="outline" className="border-primary text-primary">
              Ready to Push
            </Badge>
          </div>
        </div>

        <DialogFooter className="pt-2 border-t flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} className="text-xs">
            Cancel
          </Button>

          <Button
            size="sm"
            onClick={() => syncMutation.mutate()}
            disabled={!isOnline || syncMutation.isPending}
            className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {syncMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" />
            )}
            Sync Packet to Server
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
