'use client'

import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Loader2, Landmark, Building2, TreePine } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { ScheduleDetail } from '../types'
import { formatINRCompact } from '@/lib/utils/formatters'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export function UpdateRatesDialog({
  schedule,
  children,
}: {
  schedule: ScheduleDetail
  children: React.ReactNode
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const t = useAppTranslation('land_acquisition')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [form, setForm] = useState({
    rate_tenancy_land_with_emp: Number(schedule.rate_tenancy_with_emp ?? schedule.rate_tenancy_land_with_emp ?? 0),
    rate_tenancy_land_no_emp: Number(schedule.rate_tenancy_no_emp ?? schedule.rate_tenancy_land_no_emp ?? 0),
    rate_govt_land: Number(schedule.rate_govt_land ?? 0),
    rate_forest_land: Number(schedule.rate_forest_land ?? 0),
  })

  React.useEffect(() => {
    if (open) {
      setForm({
        rate_tenancy_land_with_emp: Number(schedule.rate_tenancy_with_emp ?? schedule.rate_tenancy_land_with_emp ?? 0),
        rate_tenancy_land_no_emp: Number(schedule.rate_tenancy_no_emp ?? schedule.rate_tenancy_land_no_emp ?? 0),
        rate_govt_land: Number(schedule.rate_govt_land ?? 0),
        rate_forest_land: Number(schedule.rate_forest_land ?? 0),
      })
    }
  }, [open, schedule])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await fetch(`/api/proposals/${schedule.id}/rates`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(form),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to update valuation rates')

      toast.success('Per-acre valuation rates updated successfully')
      setOpen(false)
      queryClient.invalidateQueries({ queryKey: ['proposal-cost-sheet', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['proposal-detail', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['proposals', schedule.id, 'limits'] })
      queryClient.invalidateQueries({ queryKey: ['proposal', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['schedules', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['schedule', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['proposal-section-status', schedule.id] })
      queryClient.invalidateQueries({ queryKey: ['workflow-snapshot'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-routing-history'] })
      router.refresh()
    } catch (error: any) {
      toast.error(error.message || 'An error occurred')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[480px]">
        <form onSubmit={handleSave}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <Landmark className="h-4 w-4 text-brand" /> Edit Per-Acre Land Valuation & Compensation Rates
            </DialogTitle>
            <DialogDescription className="text-xs">
              Update normative per-acre rates (₹ / Acre) for land acquisition valuation. Updating these rates recalculates the budget ceiling and cost estimates.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4 space-y-3.5 text-xs">
            {/* Tenancy Rate with Emp */}
            <div className="space-y-1">
              <Label className="text-xs font-medium flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-success" />
                  Tenancy Rate (With Employment)
                </span>
                <span className="font-mono text-muted-foreground">{formatINRCompact(form.rate_tenancy_land_with_emp)} / Ac</span>
              </Label>
              <div className="relative">
                <span className="absolute left-2.5 top-2 text-muted-foreground font-mono">₹</span>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={form.rate_tenancy_land_with_emp || ''}
                  onChange={(e) => setForm({ ...form, rate_tenancy_land_with_emp: parseFloat(e.target.value) || 0 })}
                  placeholder="e.g. 10000000"
                  className="h-8 pl-7 font-mono text-xs"
                />
              </div>
            </div>

            {/* Tenancy Rate without Emp */}
            <div className="space-y-1">
              <Label className="text-xs font-medium flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-warning" />
                  Tenancy Rate (Monetary / No Emp)
                </span>
                <span className="font-mono text-muted-foreground">{formatINRCompact(form.rate_tenancy_land_no_emp)} / Ac</span>
              </Label>
              <div className="relative">
                <span className="absolute left-2.5 top-2 text-muted-foreground font-mono">₹</span>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={form.rate_tenancy_land_no_emp || ''}
                  onChange={(e) => setForm({ ...form, rate_tenancy_land_no_emp: parseFloat(e.target.value) || 0 })}
                  placeholder="e.g. 10000000"
                  className="h-8 pl-7 font-mono text-xs"
                />
              </div>
            </div>

            {/* Govt Land Rate */}
            <div className="space-y-1">
              <Label className="text-xs font-medium flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Landmark className="h-3.5 w-3.5 text-info" />
                  Govt Land Rate (Transfer Fee)
                </span>
                <span className="font-mono text-muted-foreground">{formatINRCompact(form.rate_govt_land)} / Ac</span>
              </Label>
              <div className="relative">
                <span className="absolute left-2.5 top-2 text-muted-foreground font-mono">₹</span>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={form.rate_govt_land || ''}
                  onChange={(e) => setForm({ ...form, rate_govt_land: parseFloat(e.target.value) || 0 })}
                  placeholder="e.g. 10000000"
                  className="h-8 pl-7 font-mono text-xs"
                />
              </div>
            </div>

            {/* Forest Land Rate */}
            <div className="space-y-1">
              <Label className="text-xs font-medium flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <TreePine className="h-3.5 w-3.5 text-brand" />
                  Forest Land Rate (NPV & CA)
                </span>
                <span className="font-mono text-muted-foreground">{formatINRCompact(form.rate_forest_land)} / Ac</span>
              </Label>
              <div className="relative">
                <span className="absolute left-2.5 top-2 text-muted-foreground font-mono">₹</span>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={form.rate_forest_land || ''}
                  onChange={(e) => setForm({ ...form, rate_forest_land: parseFloat(e.target.value) || 0 })}
                  placeholder="e.g. 10000000"
                  className="h-8 pl-7 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading} className="bg-brand hover:bg-brand/90 text-white">
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Rates
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
