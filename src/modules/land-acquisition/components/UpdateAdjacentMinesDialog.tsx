'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { Loader2, MapPin, X } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { ScheduleDetail } from '../types'
import { UpdateAdjacentMinesSchema } from '@/shared/schemas/proposal.schema'
import { AreaSelect } from '@/shared/components/coalrr/selects/AreaSelect'
import { MineSelect } from '@/shared/components/coalrr/selects/MineSelect'
import { ComboboxOption } from '@/shared/components/ui/combobox'
import { useMasterLookup } from '@/shared/hooks/useMasterLookup'

export function UpdateAdjacentMinesDialog({
  schedule,
  children,
}: {
  schedule: ScheduleDetail
  children: React.ReactNode
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selectedAreaCd, setSelectedAreaCd] = useState<string>('')

  const initialMines = useMemo(() => {
    if (Array.isArray(schedule.adjacent_collieries_raw) && schedule.adjacent_collieries_raw.length > 0) {
      return schedule.adjacent_collieries_raw
    }
    if (Array.isArray(schedule.adjacent_collieries) && schedule.adjacent_collieries.length > 0) {
      // Filter to keep only raw codes (no spaces)
      return schedule.adjacent_collieries.filter(c => !c.includes(' '))
    }
    return []
  }, [schedule])

  const [selectedMines, setSelectedMines] = useState<string[]>(initialMines)
  const [mineLabels, setMineLabels] = useState<Record<string, { label: string; areaCd?: string }>>({})

  // Fetch mine lookup to resolve display labels for existing mine codes
  const { data: allMineData } = useMasterLookup({
    masterName: 'mine',
    dependencies: { ignore_scope: 'true' },
    enabled: open,
  })

  const mineMap = useMemo(() => {
    const map: Record<string, string> = {}
    if (allMineData?.options) {
      for (const opt of allMineData.options) {
        map[opt.value] = opt.label
      }
    }
    return map
  }, [allMineData])

  useEffect(() => {
    if (open) {
      setSelectedMines(initialMines)
    }
  }, [open, initialMines])

  const handleMineSelect = (val: string | string[], option?: ComboboxOption | ComboboxOption[]) => {
    const mineCd = Array.isArray(val) ? val[0] : val
    if (!mineCd || mineCd === 'ALL') return

    // Store label mapping for chip display
    if (option) {
      const opt = Array.isArray(option) ? option[0] : option
      if (opt && opt.label) {
        setMineLabels(prev => ({
          ...prev,
          [mineCd]: { label: opt.label, areaCd: selectedAreaCd }
        }))
      }
    }

    setSelectedMines(current =>
      current.includes(mineCd) ? current : [...current, mineCd]
    )
  }

  const removeMine = (mineCd: string) => {
    setSelectedMines(current => current.filter(id => id !== mineCd))
  }

  const handleSave = async () => {
    const parsed = UpdateAdjacentMinesSchema.safeParse({ adjacent_collieries: selectedMines })
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || 'Invalid adjacent mines selection')
      return
    }

    setLoading(true)
    try {
      const res = await fetch(`/api/proposals/${schedule.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(parsed.data),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'Failed to update adjacent mines')
      
      toast.success('Adjacent mines updated successfully')
      setOpen(false)
      queryClient.invalidateQueries({ queryKey: ['workflow-snapshot'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-detail', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['proposal', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['proposal-section-status', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['proposal-section-status'] })
      router.refresh()
    } catch (error: any) {
      toast.error(error.message || 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Adjacent Mines / Collieries</DialogTitle>
          <DialogDescription>
            Select adjacent Area and Mine/Colliery using searchable dropdowns for cross-colliery plot reconciliation.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4 space-y-4">
          {/* 1. Reusable & Searchable Area Dropdown */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-foreground">Select Adjacent Area</Label>
            <AreaSelect
              ignoreScope
              value={selectedAreaCd}
              onChange={(val) => {
                const aCd = typeof val === 'string' ? val : val[0] || ''
                setSelectedAreaCd(aCd)
              }}
              placeholder="Search & select Area..."
            />
          </div>

          {/* 2. Reusable, Searchable & Cascading Mine Dropdown */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-foreground">
              Select Dependency Mine / Colliery
            </Label>
            <MineSelect
              ignoreScope
              areaCd={selectedAreaCd}
              disabled={!selectedAreaCd}
              placeholder={!selectedAreaCd ? 'Select an Area first...' : 'Search & select Colliery / Mine...'}
              onChange={handleMineSelect}
            />
          </div>

          {/* 3. Selected Mines List */}
          <div className="space-y-1.5 pt-2">
            <Label className="text-xs font-medium text-foreground">
              Selected Adjacent Collieries ({selectedMines.length})
            </Label>
            {selectedMines.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No adjacent mines selected yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2 max-h-[140px] overflow-y-auto p-1.5 border rounded-md">
                {selectedMines.map((mineCd) => {
                  const info = mineLabels[mineCd]
                  const displayName = info?.label || mineMap[mineCd] || mineCd

                  return (
                    <div
                      key={mineCd}
                      className="flex items-center gap-1.5 bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground border border-success dark:border-success text-xs px-2.5 py-1 rounded-md"
                    >
                      <MapPin className="h-3.5 w-3.5 text-success shrink-0" />
                      <span>{displayName}</span>
                      <button
                        type="button"
                        onClick={() => removeMine(mineCd)}
                        className="ml-1 text-success hover:text-success-soft-foreground dark:hover:text-success-soft-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={loading} className="bg-brand hover:bg-brand/90">
            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Changes
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}


