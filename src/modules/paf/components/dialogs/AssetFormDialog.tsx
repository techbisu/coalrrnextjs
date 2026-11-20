'use client'

import * as React from 'react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { PlusCircle, Edit3, Loader2, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import {
  PAF_ASSET_CLASSES,
  PAF_ASSET_UNITS_BY_CLASS,
  PAF_FILE_ENTITY_TYPES,
  type PafAssetClass,
} from '@/core/config/paf.config'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'
import { DocumentUploader } from '@/shared/components/coalrr/DocumentUploader'
import { z } from 'zod'

const AssetFormSchema = z.object({
  asset_class: z.enum(PAF_ASSET_CLASSES),
  asset_type: z.string().min(1, { message: 'validation.asset_type_required' }),
  quantity: z.number().positive({ message: 'validation.positive_quantity' }),
  unit: z.string().min(1, { message: 'validation.unit_required' }),
  plot_no: z.string().optional().nullable(),
  schedule_id: z.number().optional().nullable(),
  length_ft: z.number().optional().nullable(),
  width_ft: z.number().optional().nullable(),
  plinth_area_sqft: z.number().optional().nullable(),
  lat: z.number().optional().nullable(),
  lng: z.number().optional().nullable(),
  description: z.string().optional().nullable(),
  photo_file_id: z.string().optional().nullable(),
})

type AssetFormInput = z.infer<typeof AssetFormSchema>

export interface AssetFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pafId: string
  proposalId?: string
  asset?: any | null
  onSuccess: () => void
}

export function AssetFormDialog({
  open,
  onOpenChange,
  pafId,
  proposalId,
  asset,
  onSuccess,
}: AssetFormDialogProps) {
  const t = useTranslations('paf_census')
  const [submitting, setSubmitting] = useState(false)
  const [proposalPlots, setProposalPlots] = useState<Array<{ schedule_id: number; plot_no: string; mouza_name?: string }>>([])
  const isEdit = Boolean(asset && asset.asset_id)

  const form = useForm<AssetFormInput>({
    resolver: zodResolver(AssetFormSchema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      asset_class: 'STRUCTURE',
      asset_type: 'RESIDENTIAL',
      quantity: 1,
      unit: 'SQFT',
      plot_no: '',
      schedule_id: null,
      length_ft: null,
      width_ft: null,
      plinth_area_sqft: null,
      lat: null,
      lng: null,
      description: '',
      photo_file_id: null,
    },
  })

  const selectedClass = form.watch('asset_class') as PafAssetClass
  const allowedUnits = PAF_ASSET_UNITS_BY_CLASS[selectedClass] || ['EACH']

  // Load proposal plots if proposalId is available
  useEffect(() => {
    if (proposalId && open) {
      fetch(`/api/proposals/${proposalId}/plots`)
        .then((res) => (res.ok ? res.json() : []))
        .then((plots) => {
          if (Array.isArray(plots)) {
            setProposalPlots(
              plots.map((p: any) => ({
                schedule_id: p.schedule_id || p.id,
                plot_no: p.plot_no || String(p.plot_number || ''),
                mouza_name: p.mouza_name || p.village,
              }))
            )
          }
        })
        .catch(() => {})
    }
  }, [proposalId, open])

  // Reset form when dialog opens or asset changes
  useEffect(() => {
    if (open) {
      if (asset) {
        const dims = asset.dimensions || {}
        const geo = asset.geometry || {}
        form.reset({
          asset_class: asset.asset_class || 'STRUCTURE',
          asset_type: asset.asset_type || 'RESIDENTIAL',
          quantity: asset.quantity != null ? Number(asset.quantity) : 1,
          unit: asset.unit || 'SQFT',
          plot_no: asset.plot_no || '',
          schedule_id: asset.schedule_id != null ? Number(asset.schedule_id) : null,
          length_ft: dims.length_ft != null ? Number(dims.length_ft) : null,
          width_ft: dims.width_ft != null ? Number(dims.width_ft) : null,
          plinth_area_sqft: dims.plinth_area_sqft != null ? Number(dims.plinth_area_sqft) : null,
          lat: geo.lat != null ? Number(geo.lat) : null,
          lng: geo.lng != null ? Number(geo.lng) : null,
          description: asset.description || '',
          photo_file_id: dims.photo_file_id || asset.photo_file_id || null,
        })
      } else {
        form.reset({
          asset_class: 'STRUCTURE',
          asset_type: 'RESIDENTIAL',
          quantity: 1,
          unit: 'SQFT',
          plot_no: '',
          schedule_id: null,
          length_ft: null,
          width_ft: null,
          plinth_area_sqft: null,
          lat: null,
          lng: null,
          description: '',
          photo_file_id: null,
        })
      }
    }
  }, [open, asset, form])

  // Calculate plinth area automatically if length and width are updated
  const lengthVal = form.watch('length_ft')
  const widthVal = form.watch('width_ft')
  useEffect(() => {
    if (selectedClass === 'STRUCTURE' && lengthVal && widthVal) {
      const calculated = Number(lengthVal) * Number(widthVal)
      if (!isNaN(calculated) && calculated > 0) {
        form.setValue('plinth_area_sqft', calculated)
      }
    }
  }, [lengthVal, widthVal, selectedClass, form])

  const onSubmit = async (values: AssetFormInput) => {
    if (!pafId) return
    setSubmitting(true)
    try {
      const url = isEdit
        ? `/api/paf/family/${pafId}/assets/${asset.asset_id}`
        : `/api/paf/family/${pafId}/assets`
      const method = isEdit ? 'PATCH' : 'POST'

      const dimensions: Record<string, any> = {}
      if (values.length_ft != null) dimensions.length_ft = values.length_ft
      if (values.width_ft != null) dimensions.width_ft = values.width_ft
      if (values.plinth_area_sqft != null) dimensions.plinth_area_sqft = values.plinth_area_sqft

      const geometry: Record<string, any> = {}
      if (values.lat != null) geometry.lat = values.lat
      if (values.lng != null) geometry.lng = values.lng

      if (values.photo_file_id !== undefined) {
        dimensions.photo_file_id = values.photo_file_id
      }

      const payload: Record<string, any> = {
        asset_class: values.asset_class,
        asset_type: values.asset_type,
        quantity: values.quantity,
        unit: values.unit,
        plot_no: values.plot_no || undefined,
        schedule_id: values.schedule_id || undefined,
        description: values.description || undefined,
        photo_file_id: values.photo_file_id || undefined,
        dimensions: Object.keys(dimensions).length > 0 ? dimensions : undefined,
        geometry: Object.keys(geometry).length > 0 ? geometry : undefined,
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || t('errors.save_asset_failed', { defaultMessage: 'Failed to save asset' }))
      }

      toast.success(
        isEdit
          ? t('messages.asset_updated', { defaultMessage: 'Asset updated successfully.' })
          : t('messages.asset_added', { defaultMessage: 'Asset added successfully.' })
      )

      onOpenChange(false)
      onSuccess()
    } catch (e: any) {
      toast.error(e.message || t('errors.save_asset_failed', { defaultMessage: 'Failed to save asset' }))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isEdit ? <Edit3 className="w-5 h-5 text-primary" /> : <PlusCircle className="w-5 h-5 text-primary" />}
            {isEdit
              ? t('modals.edit_asset_title', { defaultMessage: 'Edit Asset Record' })
              : t('modals.add_asset_title', { defaultMessage: 'Add Affected Asset' })}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? t('modals.edit_asset_desc', { defaultMessage: 'Update asset specifications, dimensions, and plot location.' })
              : t('modals.add_asset_desc', { defaultMessage: 'Record immovable structures, trees, water sources, or crops verified during survey.' })}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="asset_class"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.asset_class', { defaultMessage: 'Asset Class *' })}</FormLabel>
                    <Select
                      onValueChange={(val) => {
                        field.onChange(val)
                        const units = PAF_ASSET_UNITS_BY_CLASS[val as PafAssetClass]
                        if (units && units.length > 0) {
                          form.setValue('unit', units[0])
                        }
                      }}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select class" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {PAF_ASSET_CLASSES.map((cls) => (
                          <SelectItem key={cls} value={cls}>
                            {t(`asset_classes.${cls}`, { defaultMessage: cls })}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="asset_type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.asset_type', { defaultMessage: 'Asset Type / Sub-Class *' })}</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="e.g. Pucca House, Well, Mango Tree" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <FormField
                control={form.control}
                name="quantity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.quantity', { defaultMessage: 'Quantity *' })}</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="any"
                        min={0.01}
                        value={field.value ?? ''}
                        onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                        placeholder="1"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="unit"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.unit', { defaultMessage: 'Unit *' })}</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Unit" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {allowedUnits.map((u) => (
                          <SelectItem key={u} value={u}>
                            {u}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="plot_no"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.plot_no', { defaultMessage: 'Plot No' })}</FormLabel>
                    {proposalPlots.length > 0 ? (
                      <Select
                        onValueChange={(val) => {
                          field.onChange(val)
                          const matched = proposalPlots.find((p) => p.plot_no === val)
                          if (matched) form.setValue('schedule_id', matched.schedule_id)
                        }}
                        value={field.value || ''}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select plot" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {proposalPlots.map((p) => (
                            <SelectItem key={`${p.schedule_id}-${p.plot_no}`} value={p.plot_no}>
                              Plot {p.plot_no} {p.mouza_name ? `(${p.mouza_name})` : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <FormControl>
                        <Input {...field} value={field.value || ''} placeholder="e.g. 104/2" />
                      </FormControl>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {selectedClass === 'STRUCTURE' && (
              <div className="p-3 border rounded-lg bg-muted/20 space-y-3">
                <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  <span>{t('step3.dimensions_title', { defaultMessage: 'Structure Measurements' })}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField
                    control={form.control}
                    name="length_ft"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">{t('fields.length_ft', { defaultMessage: 'Length (ft)' })}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="any"
                            value={field.value ?? ''}
                            onChange={(e) => field.onChange(e.target.value === '' ? null : parseFloat(e.target.value))}
                            placeholder="0.0"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="width_ft"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">{t('fields.width_ft', { defaultMessage: 'Width (ft)' })}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="any"
                            value={field.value ?? ''}
                            onChange={(e) => field.onChange(e.target.value === '' ? null : parseFloat(e.target.value))}
                            placeholder="0.0"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="plinth_area_sqft"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs">{t('fields.plinth_area_sqft', { defaultMessage: 'Plinth Area (sqft)' })}</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="any"
                            value={field.value ?? ''}
                            onChange={(e) => field.onChange(e.target.value === '' ? null : parseFloat(e.target.value))}
                            placeholder="0.0"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="lat"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs">{t('fields.latitude', { defaultMessage: 'GPS Latitude' })}</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="any"
                        value={field.value ?? ''}
                        onChange={(e) => field.onChange(e.target.value === '' ? null : parseFloat(e.target.value))}
                        placeholder="e.g. 23.7845"
                        className="font-mono text-xs"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="lng"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs">{t('fields.longitude', { defaultMessage: 'GPS Longitude' })}</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="any"
                        value={field.value ?? ''}
                        onChange={(e) => field.onChange(e.target.value === '' ? null : parseFloat(e.target.value))}
                        placeholder="e.g. 86.4215"
                        className="font-mono text-xs"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.description', { defaultMessage: 'Description / Remarks' })}</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      value={field.value || ''}
                      placeholder={t('placeholders.asset_description', { defaultMessage: 'Material condition, age of structure, species of tree, or field notes...' })}
                      rows={3}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="p-3 border rounded-lg bg-muted/10 space-y-2">
              <FormField
                control={form.control}
                name="photo_file_id"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <DocumentUploader
                        checklist_item_key={selectedClass === 'STRUCTURE' ? 'paf_structure_photo' : 'paf_asset_photo'}
                        label={
                          selectedClass === 'STRUCTURE'
                            ? t('fields.structure_photos', { defaultMessage: 'Structure Photo' })
                            : t('fields.asset_photos', { defaultMessage: 'Asset Photo / Field Documentation' })
                        }
                        mode="single"
                        fileId={field.value || undefined}
                        entity_type={PAF_FILE_ENTITY_TYPES.ASSET}
                        entity_id={asset?.asset_id || pafId}
                        module="paf"
                        tag={selectedClass === 'STRUCTURE' ? PAF_CENSUS_DOC_TYPES.STRUCTURE_PHOTO : PAF_CENSUS_DOC_TYPES.ASSET_PHOTO}
                        onChange={(doc) => {
                          const d = Array.isArray(doc) ? doc[0] : doc
                          if (d?.id) {
                            field.onChange(d.id)
                          }
                        }}
                        onRemove={() => {
                          field.onChange(null)
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                {t('actions.cancel', { defaultMessage: 'Cancel' })}
              </Button>
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                {isEdit
                  ? t('actions.save_changes', { defaultMessage: 'Save Changes' })
                  : t('actions.add_asset', { defaultMessage: 'Add Asset' })}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
