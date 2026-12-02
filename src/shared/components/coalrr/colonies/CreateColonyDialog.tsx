'use client'

import * as React from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Building2, CheckCircle2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import { Input } from '@/shared/components/ui/input'
import { Button } from '@/shared/components/ui/button'
import { Switch } from '@/shared/components/ui/switch'
import { ProjectSelect } from '@/shared/components/coalrr/selects/ProjectSelect'
import { MouzaSelect } from '@/shared/components/coalrr/selects/MouzaSelect'
import { CreateColonySchema, type CreateColonyInput } from '@/shared/schemas/colony.schema'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface CreateColonyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: (newColony: any) => void
}

const defaultValues: CreateColonyInput = {
  colony_code: '',
  colony_name: '',
  proj_cd: '',
  mouza_lgd: undefined as any,
  total_plots: 50,
  is_urban: false,
}

export function CreateColonyDialog({
  open,
  onOpenChange,
  onSuccess,
}: CreateColonyDialogProps) {
  const queryClient = useQueryClient()
  const t = useAppTranslation('rnr')
  const [selectedProjectMouzaLgds, setSelectedProjectMouzaLgds] = React.useState<string[] | null>(null)

  const form = useForm<CreateColonyInput>({
    resolver: zodResolver(CreateColonySchema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues,
  })

  const watchedProjCd = form.watch('proj_cd')
  const watchedTotalPlots = form.watch('total_plots')
  const prevProjCdRef = React.useRef(watchedProjCd)

  const hasNoMappedMouzas =
    Boolean(watchedProjCd) &&
    Array.isArray(selectedProjectMouzaLgds) &&
    selectedProjectMouzaLgds.length === 0

  // Auto-reset mouza_lgd when proj_cd changes
  React.useEffect(() => {
    if (prevProjCdRef.current && prevProjCdRef.current !== watchedProjCd) {
      form.setValue('mouza_lgd', undefined as any, {
        shouldValidate: !!form.formState.touchedFields.mouza_lgd,
      })
    }
    prevProjCdRef.current = watchedProjCd
  }, [watchedProjCd, form])

  // Reset form when dialog closes
  React.useEffect(() => {
    if (!open) {
      setSelectedProjectMouzaLgds(null)
      form.reset(defaultValues)
    }
  }, [open, form])

  const createColonyMutation = useMutation({
    mutationFn: async (payload: CreateColonyInput) => {
      const res = await fetch('/api/rnr-payrolls/colonies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to create resettlement colony')
      }
      return await res.json()
    },
    onSuccess: (data) => {
      const colony = data?.data || data
      toast.success('Resettlement Colony Created', {
        description: `Colony ${form.getValues('colony_code')} established with ${form.getValues('total_plots') || 50} plots`,
      })
      queryClient.invalidateQueries({ queryKey: ['resettlement-colonies'] })
      queryClient.invalidateQueries({ queryKey: ['colonies'] })
      onSuccess?.(colony)
      setSelectedProjectMouzaLgds(null)
      onOpenChange(false)
      form.reset(defaultValues)
    },
    onError: (err: Error) => {
      toast.error('Colony Creation Failed', { description: err.message })
    },
  })

  const onSubmit = (values: CreateColonyInput) => {
    createColonyMutation.mutate(values)
  }

  const handleClose = () => {
    setSelectedProjectMouzaLgds(null)
    form.reset(defaultValues)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(next) : handleClose())}>
      <DialogContent className="max-w-lg w-full max-h-[88vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-6 pb-3 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-success-600" />
            Register Resettlement Colony
          </DialogTitle>
          <DialogDescription className="text-xs">
            Establish a new statutory township master site and batch-generate demarcated vacant parcels.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex flex-col flex-1 min-h-0 overflow-hidden"
          >
            {/* Scrollable form body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
              {/* Colony Code */}
              <FormField
                control={form.control}
                name="colony_code"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">
                      Colony Code (Unique Alphanumeric) *
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. COL-SAL-01"
                        {...field}
                        value={field.value || ''}
                        onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                        className="font-mono uppercase text-xs"
                        disabled={createColonyMutation.isPending}
                        aria-invalid={!!fieldState.error}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              {/* Colony Name */}
              <FormField
                control={form.control}
                name="colony_name"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">
                      Colony Township Name *
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. Dalmiya Model Resettlement Township"
                        {...field}
                        value={field.value || ''}
                        className="text-xs"
                        disabled={createColonyMutation.isPending}
                        aria-invalid={!!fieldState.error}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              {/* Parent Project Code - Full Width to allow long project names */}
              <FormField
                control={form.control}
                name="proj_cd"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1 min-w-0">
                    <FormLabel className="text-xs font-medium">
                      Parent Project Code *
                    </FormLabel>
                    <FormControl className="min-w-0">
                      <ProjectSelect
                        value={field.value}
                        onChange={(val, option) => {
                          const nextProj = Array.isArray(val) ? val[0] : val
                          const selectedOpt = Array.isArray(option) ? option[0] : option
                          const nextMouzas = Array.isArray(selectedOpt?.data?.mouza_lgds)
                            ? selectedOpt.data.mouza_lgds
                                .map(String)
                                .filter((m: string) => m !== '' && m !== '0')
                            : null
                          setSelectedProjectMouzaLgds(nextProj ? nextMouzas : null)
                          field.onChange(nextProj)
                          form.setValue('mouza_lgd', undefined as any, {
                            shouldValidate: !!form.formState.touchedFields.mouza_lgd,
                          })
                        }}
                        onBlur={field.onBlur}
                        disabled={createColonyMutation.isPending}
                        aria-invalid={!!fieldState.error}
                        className="w-full min-w-0 max-w-full"
                        placeholder="Select Mining Project..."
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              {/* Mouza LGD Code - Full Width to allow long mouza names with JL No */}
              <FormField
                control={form.control}
                name="mouza_lgd"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1 min-w-0">
                    <FormLabel className="text-xs font-medium">
                      Mouza LGD Code *
                    </FormLabel>
                    <FormControl className="min-w-0">
                      <MouzaSelect
                        projCd={watchedProjCd || undefined}
                        disabled={!watchedProjCd || createColonyMutation.isPending}
                        value={field.value}
                        onChange={(val) => {
                          const rawVal = Array.isArray(val) ? val[0] : val
                          field.onChange(rawVal ? String(rawVal) : undefined)
                        }}
                        onBlur={field.onBlur}
                        aria-invalid={!!fieldState.error}
                        aria-describedby={hasNoMappedMouzas ? 'colony-mouza-no-mapping-hint' : undefined}
                        className="w-full min-w-0 max-w-full"
                        placeholder="Search Mouza by name, JL No, or LGD..."
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                    {hasNoMappedMouzas && (
                      <p
                        id="colony-mouza-no-mapping-hint"
                        className="text-xs font-medium text-warning"
                      >
                        {t(
                          'colony.no_mapped_mouza',
                          'This project has no mouzas mapped or baseline-approved. Map mouzas in Project Master before registering a colony.'
                        )}
                      </p>
                    )}
                  </FormItem>
                )}
              />

              {/* Initial Plots Count */}
              <FormField
                control={form.control}
                name="total_plots"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">
                      Initial Plots Count (1 - 2000) *
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        max={2000}
                        {...field}
                        value={field.value ?? ''}
                        onChange={(e) => {
                          const val = e.target.value
                          field.onChange(val === '' ? ('' as any) : parseInt(val, 10))
                        }}
                        className="text-xs"
                        disabled={createColonyMutation.isPending}
                        aria-invalid={!!fieldState.error}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              {/* Urban Switch */}
              <FormField
                control={form.control}
                name="is_urban"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border border-border/70 p-3 shadow-xs">
                    <div className="space-y-0.5">
                      <FormLabel className="text-xs font-medium cursor-pointer">
                        Urban Zone Classification
                      </FormLabel>
                      <p className="text-xs text-muted-foreground">
                        {field.value
                          ? 'Urban standard: 100 sqm plot demarcation per displaced family'
                          : 'Rural standard: 150 sqm plot demarcation per displaced family'}
                      </p>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        disabled={createColonyMutation.isPending}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

              {/* Batch generation banner */}
              <div className="rounded-lg bg-success-50/70 dark:bg-success-950/30 border border-success-300/50 dark:border-success-900/50 p-2.5 text-xs text-success-900 dark:text-success-200 space-y-1">
                <span className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-600 dark:text-success-400" />
                  Automatic Cadastral Batch Generation
                </span>
                <p className="text-success-800/90 dark:text-success-300">
                  The platform will automatically generate plots <code>P-001</code> through{' '}
                  <code>P-{String(watchedTotalPlots || 50).padStart(3, '0')}</code> in <code>VACANT</code> status ready for displaced PAF pairing.
                </p>
              </div>
            </div>

            {/* Pinned Dialog Footer */}
            <DialogFooter className="border-t bg-muted/20 px-6 py-3 shrink-0 gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClose}
                disabled={createColonyMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={createColonyMutation.isPending}
                className="bg-success-600 hover:bg-success-700 text-white gap-2"
              >
                {createColonyMutation.isPending && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Create Colony & Generate Plots
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
