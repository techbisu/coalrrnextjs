'use client'

import * as React from 'react'
import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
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
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/shared/components/ui/table'
import { toast } from 'sonner'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import {
  MapPin,
  Crosshair,
  Upload,
  Plus,
  Trash2,
  Camera,
  Building,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  FileCode,
} from 'lucide-react'

interface CoordinateRow {
  pillar_name: string
  lat: number | ''
  lon: number | ''
  accuracy_m: number | ''
  remarks: string
}

interface PhotoItem {
  file_id: string
  caption: string
  preview_name: string
}

interface StructureItem {
  id: string
  structure_type?: string
  paf_family_name?: string
  paf_code?: string
  structure?: string
  status: 'DEMOLISHED' | 'VACATED' | 'STANDING' | 'NOT_FOUND'
  remarks?: string
}

interface FieldInspectionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposalId: string
  possessionId?: string
  onSaved?: () => void
}

export function FieldInspectionModal({
  open,
  onOpenChange,
  proposalId,
  possessionId,
  onSaved,
}: FieldInspectionModalProps) {
  const t = useAppTranslation('possession')
  const qc = useQueryClient()

  // 1. Coordinates State - Clean initial state without fabricated points
  const [coords, setCoords] = useState<CoordinateRow[]>([])

  // 2. Photos State - Clean initial state without fabricated evidence
  const [photos, setPhotos] = useState<PhotoItem[]>([])
  const [newCaption, setNewCaption] = useState('')

  // 3. Structures State - Initialized from PAF census only
  const [structures, setStructures] = useState<StructureItem[]>([])
  const [incompleteReason, setIncompleteReason] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')
  const [locating, setLocating] = useState(false)

  // Fetch Plot Schedule to default schedule_ids
  const { data: plotData } = useQuery<{ data: any[] }>({
    queryKey: ['possession_plots', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=plots`)
      if (!res.ok) throw new Error('Failed to fetch plots')
      return res.json()
    },
    enabled: open,
  })

  // Fetch PAF Structures for this proposal
  const { data: pafData, isLoading: structuresLoading } = useQuery<{ data: any[] }>({
    queryKey: ['possession_structures', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=structures`)
      if (!res.ok) throw new Error('Failed to fetch structures')
      return res.json()
    },
    enabled: open,
  })

  useEffect(() => {
    if (pafData?.data && pafData.data.length > 0) {
      setStructures(
        pafData.data.map((item: any) => ({
          id: String(item.id || item.asset_id || item.paf_code),
          structure_type: item.structure_type || 'STRUCTURE',
          paf_family_name: item.paf_family_name || 'PAF Family',
          paf_code: item.paf_code,
          structure: item.structure || item.description || 'Dwelling / Asset',
          status: 'DEMOLISHED',
          remarks: '',
        }))
      )
    } else {
      // Empty if none in PAF - never inject fabricated structure records
      setStructures([])
    }
  }, [pafData])

  // Coordinate handlers
  const handleAddRow = () => {
    setCoords((prev) => [
      ...prev,
      { pillar_name: `P-${prev.length + 1}`, lat: '', lon: '', accuracy_m: '', remarks: '' },
    ])
  }

  const handleRemoveRow = (index: number) => {
    setCoords((prev) => prev.filter((_, i) => i !== index))
  }

  const handleUpdateRow = (index: number, field: keyof CoordinateRow, value: any) => {
    setCoords((prev) => {
      const copy = [...prev]
      copy[index] = { ...copy[index], [field]: value }
      return copy
    })
  }

  // Detect current location
  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported by your browser')
      return
    }

    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        const newRow: CoordinateRow = {
          pillar_name: `GPS-NOW-${coords.length + 1}`,
          lat: Number(pos.coords.latitude.toFixed(6)),
          lon: Number(pos.coords.longitude.toFixed(6)),
          accuracy_m: Number(pos.coords.accuracy.toFixed(1)),
          remarks: 'Captured via browser location',
        }
        setCoords((prev) => [...prev, newRow])
        toast.success(`Location captured: ${newRow.lat}, ${newRow.lon} (±${newRow.accuracy_m}m)`)
      },
      (err) => {
        setLocating(false)
        toast.error(`Geolocation error: ${err.message}`)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  // File upload parser (GeoJSON / KML)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string
        if (file.name.endsWith('.json') || file.name.endsWith('.geojson')) {
          const parsed = JSON.parse(text)
          const newPoints: CoordinateRow[] = []
          const extractCoords = (coordsArray: any[]) => {
            if (Array.isArray(coordsArray[0])) {
              coordsArray.forEach(extractCoords)
            } else if (coordsArray.length >= 2 && typeof coordsArray[0] === 'number') {
              newPoints.push({
                pillar_name: `GEO-${newPoints.length + 1}`,
                lon: Number(coordsArray[0]),
                lat: Number(coordsArray[1]),
                accuracy_m: 5,
                remarks: 'Imported from GeoJSON',
              })
            }
          }
          if (parsed.features) {
            parsed.features.forEach((f: any) => extractCoords(f.geometry?.coordinates || []))
          } else if (parsed.coordinates) {
            extractCoords(parsed.coordinates)
          }

          if (newPoints.length > 0) {
            setCoords((prev) => [...prev, ...newPoints])
            toast.success(`Imported ${newPoints.length} points from GeoJSON`)
          } else {
            toast.warning('No valid coordinates found in GeoJSON')
          }
        } else if (file.name.endsWith('.kml')) {
          // Parse KML coordinates
          const regex = /<coordinates>([\s\S]*?)<\/coordinates>/gi
          let match
          const newPoints: CoordinateRow[] = []
          while ((match = regex.exec(text)) !== null) {
            const raw = match[1].trim()
            const tuples = raw.split(/\s+/)
            for (const t of tuples) {
              const parts = t.split(',')
              if (parts.length >= 2) {
                const lon = parseFloat(parts[0])
                const lat = parseFloat(parts[1])
                if (!isNaN(lat) && !isNaN(lon)) {
                  newPoints.push({
                    pillar_name: `KML-${newPoints.length + 1}`,
                    lat,
                    lon,
                    accuracy_m: 5,
                    remarks: 'Imported from KML',
                  })
                }
              }
            }
          }
          if (newPoints.length > 0) {
            setCoords((prev) => [...prev, ...newPoints])
            toast.success(`Imported ${newPoints.length} points from KML`)
          } else {
            toast.warning('No <coordinates> elements found in KML file')
          }
        } else {
          toast.error('Supported formats: .geojson, .json, .kml')
        }
      } catch (err: any) {
        toast.error(`File parse error: ${err.message}`)
      }
    }
    reader.readAsText(file)
  }

  // Photo addition
  const handleAddPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const newPhoto: PhotoItem = {
      file_id: `FILE-${Date.now().toString().slice(-6)}`,
      caption: newCaption || file.name,
      preview_name: file.name,
    }
    setPhotos((prev) => [...prev, newPhoto])
    setNewCaption('')
    toast.success(`Photo attached: ${file.name}`)
  }

  const handleRemovePhoto = (fileId: string) => {
    setPhotos((prev) => prev.filter((p) => p.file_id !== fileId))
  }

  // Structure status change
  const handleStructureStatusChange = (index: number, status: StructureItem['status']) => {
    setStructures((prev) => {
      const copy = [...prev]
      copy[index] = { ...copy[index], status }
      return copy
    })
  }

  const handleStructureRemarksChange = (index: number, remarks: string) => {
    setStructures((prev) => {
      const copy = [...prev]
      copy[index] = { ...copy[index], remarks }
      return copy
    })
  }

  // Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      const validGps = coords
        .filter((c) => c.lat !== '' && c.lon !== '')
        .map((c) => ({
          lat: Number(c.lat),
          lon: Number(c.lon),
          accuracy_m: c.accuracy_m !== '' ? Number(c.accuracy_m) : 5,
          pillar_name: c.pillar_name || undefined,
          remarks: c.remarks || undefined,
          ts: Math.floor(Date.now() / 1000),
        }))

      if (validGps.length === 0) {
        throw new Error(t('possession.error.at_least_one_coord', 'At least one valid boundary coordinate is required'))
      }

      const scheduleIds = (plotData?.data || [])
        .map((p) => p.schedule_id)
        .filter((id): id is number => typeof id === 'number' && !isNaN(id))

      if (scheduleIds.length === 0) {
        throw new Error(
          t(
            'possession.error.no_plot_schedule',
            'No land schedule plots found for this proposal. Please ensure schedule plots are configured before recording field inspection.'
          )
        )
      }

      const payload = {
        action: 'web_field_capture',
        possession_id: possessionId || undefined,
        proposal_id: proposalId,
        schedule_ids: scheduleIds,
        gps_trace: validGps,
        photo_file_ids: photos.map((p) => p.file_id),
        structure_check: structures.map((s) => ({
          id: s.id,
          structure_type: s.structure_type,
          paf_family_name: s.paf_family_name,
          paf_code: s.paf_code,
          structure: s.structure,
          status: s.status,
          remarks: s.remarks,
        })),
        incomplete_reason: incompleteReason || undefined,
        follow_up_date: followUpDate || undefined,
      }

      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit field inspection')
      }
      return data
    },
    onSuccess: (data) => {
      toast.success(
        `Field inspection recorded successfully. Status: ${data?.data?.status || 'CAPTURED'}`
      )
      onOpenChange(false)
      if (onSaved) onSaved()
      qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Error recording inspection')
    },
  })

  const hasStandingStructures = structures.some((s) => s.status === 'STANDING')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <MapPin className="h-5 w-5 text-primary" />
            Web Field Inspection &amp; Boundary Demarcation
          </DialogTitle>
          <DialogDescription className="text-xs">
            Record physical boundary pillar coordinates, photo evidence, and PAF structure verification on-site.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-2">
          {/* SECTION 1: COORDINATES */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <div>
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-primary" /> Boundary Coordinates Table
                </h4>
                <p className="text-xs text-muted-foreground">
                  Enter pillar/corner coordinates manually, import KML/GeoJSON, or fetch GPS from browser.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleDetectLocation}
                  disabled={locating}
                  className="h-8 text-xs gap-1"
                >
                  {locating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crosshair className="h-3.5 w-3.5 text-primary" />}
                  Detect Location
                </Button>

                <Label
                  htmlFor="kml-upload"
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-input bg-background hover:bg-accent hover:text-accent-foreground text-xs cursor-pointer font-medium"
                >
                  <FileCode className="h-3.5 w-3.5 text-primary" />
                  Import KML / GeoJSON
                </Label>
                <input
                  id="kml-upload"
                  type="file"
                  accept=".kml,.geojson,.json"
                  className="hidden"
                  onChange={handleFileUpload}
                />

                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleAddRow}
                  className="h-8 text-xs gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Point
                </Button>
              </div>
            </div>

            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50 text-xs">
                    <TableHead className="w-[120px]">Pillar / Mark</TableHead>
                    <TableHead className="w-[140px]">Latitude (°N)</TableHead>
                    <TableHead className="w-[140px]">Longitude (°E)</TableHead>
                    <TableHead className="w-[100px]">Accuracy (m)</TableHead>
                    <TableHead>Remarks</TableHead>
                    <TableHead className="w-[50px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="text-xs">
                  {coords.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-6 text-muted-foreground">
                        <div className="flex flex-col items-center justify-center gap-1">
                          <MapPin className="h-6 w-6 text-muted-foreground/50 mb-1" />
                          <p className="font-medium">{t('possession.no_coords_title', 'No boundary coordinates recorded')}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {t('possession.no_coords_desc', 'Add points manually, import KML / GeoJSON, or detect current GPS location.')}
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    coords.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell className="p-2">
                          <Input
                            value={row.pillar_name}
                            onChange={(e) => handleUpdateRow(i, 'pillar_name', e.target.value)}
                            placeholder="P-1"
                            className="h-7 text-xs"
                          />
                        </TableCell>
                        <TableCell className="p-2">
                          <Input
                            type="number"
                            step="0.000001"
                            value={row.lat}
                            onChange={(e) => handleUpdateRow(i, 'lat', e.target.value === '' ? '' : parseFloat(e.target.value))}
                            placeholder="23.712100"
                            className="h-7 text-xs font-mono"
                          />
                        </TableCell>
                        <TableCell className="p-2">
                          <Input
                            type="number"
                            step="0.000001"
                            value={row.lon}
                            onChange={(e) => handleUpdateRow(i, 'lon', e.target.value === '' ? '' : parseFloat(e.target.value))}
                            placeholder="86.953400"
                            className="h-7 text-xs font-mono"
                          />
                        </TableCell>
                        <TableCell className="p-2">
                          <Input
                            type="number"
                            step="0.1"
                            value={row.accuracy_m}
                            onChange={(e) => handleUpdateRow(i, 'accuracy_m', e.target.value === '' ? '' : parseFloat(e.target.value))}
                            placeholder="3.5"
                            className="h-7 text-xs"
                          />
                        </TableCell>
                        <TableCell className="p-2">
                          <Input
                            value={row.remarks}
                            onChange={(e) => handleUpdateRow(i, 'remarks', e.target.value)}
                            placeholder="Pillar marker / peg description"
                            className="h-7 text-xs"
                          />
                        </TableCell>
                        <TableCell className="p-2 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveRow(i)}
                            className="h-7 w-7 text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* SECTION 2: PHOTO EVIDENCE */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <div>
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <Camera className="h-4 w-4 text-primary" /> Boundary Photo Evidence
                </h4>
                <p className="text-xs text-muted-foreground">
                  Attach geotagged field photos of pillars, boundary flags, and cleared structures.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Input
                  value={newCaption}
                  onChange={(e) => setNewCaption(e.target.value)}
                  placeholder="Optional photo caption..."
                  className="h-8 text-xs w-48"
                />
                <Label
                  htmlFor="photo-upload"
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-input bg-background hover:bg-accent hover:text-accent-foreground text-xs cursor-pointer font-medium"
                >
                  <Upload className="h-3.5 w-3.5 text-primary" />
                  Attach Photo
                </Label>
                <input
                  id="photo-upload"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAddPhoto}
                />
              </div>
            </div>

            {photos.length === 0 ? (
              <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                <Camera className="h-5 w-5 mx-auto mb-1 text-muted-foreground/50" />
                <p className="font-medium">{t('possession.no_photos_title', 'No boundary photos attached')}</p>
                <p className="text-[11px] text-muted-foreground">
                  {t('possession.no_photos_desc', 'Attach geotagged field photos of pillars and boundary demarcation.')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {photos.map((p) => (
                  <div key={p.file_id} className="rounded-md border p-2 flex items-center justify-between text-xs bg-muted/20">
                    <div className="flex items-center gap-2 overflow-hidden">
                      <Camera className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="truncate">
                        <p className="font-medium truncate">{p.caption}</p>
                        <p className="text-[10px] text-muted-foreground">{p.preview_name}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemovePhoto(p.file_id)}
                      className="h-6 w-6 text-destructive hover:text-destructive shrink-0"
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SECTION 3: PAF STRUCTURE INSPECTION */}
          <div className="space-y-3">
            <div className="border-b pb-2">
              <h4 className="text-sm font-semibold flex items-center gap-1.5">
                <Building className="h-4 w-4 text-primary" /> PAF Census Structure Verification
              </h4>
              <p className="text-xs text-muted-foreground">
                Confirm status of surveyed structures against census records. Standing structures mark possession as INCOMPLETE.
              </p>
            </div>

            {structuresLoading ? (
              <div className="flex items-center justify-center p-4">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : structures.length === 0 ? (
              <div className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                <Building className="h-5 w-5 mx-auto mb-1 text-muted-foreground/50" />
                <p className="font-medium">{t('possession.no_structures_title', 'No PAF census structures mapped to this proposal')}</p>
                <p className="text-[11px] text-muted-foreground">
                  {t('possession.no_structures_desc', 'If dwellings or assets exist on ground, ensure PAF census records are uploaded and linked.')}
                </p>
              </div>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50 text-xs">
                      <TableHead>Structure Ref</TableHead>
                      <TableHead>Family Head</TableHead>
                      <TableHead>Type / Description</TableHead>
                      <TableHead className="w-[160px]">Ground Status</TableHead>
                      <TableHead>Officer Remarks</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="text-xs">
                    {structures.map((s, i) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-mono font-medium">{s.id}</TableCell>
                        <TableCell>{s.paf_family_name || 'N/A'}</TableCell>
                        <TableCell>{s.structure}</TableCell>
                        <TableCell>
                          <select
                            value={s.status}
                            onChange={(e) => handleStructureStatusChange(i, e.target.value as any)}
                            className="h-7 w-full rounded border border-border bg-background px-2 text-xs font-medium"
                          >
                            <option value="DEMOLISHED">DEMOLISHED ✅</option>
                            <option value="VACATED">VACATED ✅</option>
                            <option value="STANDING">STANDING ❌</option>
                            <option value="NOT_FOUND">NOT_FOUND ⚠️</option>
                          </select>
                        </TableCell>
                        <TableCell>
                          <Input
                            value={s.remarks || ''}
                            onChange={(e) => handleStructureRemarksChange(i, e.target.value)}
                            placeholder="Inspection observations..."
                            className="h-7 text-xs"
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {hasStandingStructures && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-medium text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4" />
                  Structures Remain Standing: Possession Will Be Saved As INCOMPLETE
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <Label className="text-[11px]">Incomplete Reason / Ground Justification</Label>
                    <Input
                      value={incompleteReason}
                      onChange={(e) => setIncompleteReason(e.target.value)}
                      placeholder="e.g. Relocation assistance pending, crop standing..."
                      className="h-8 text-xs mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[11px]">Follow-Up Inspection Date</Label>
                    <Input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      className="h-8 text-xs mt-1"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saveMutation.isPending}
            className="text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="text-xs gap-1.5"
          >
            {saveMutation.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Submitting Inspection...
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Submit Field Inspection
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
