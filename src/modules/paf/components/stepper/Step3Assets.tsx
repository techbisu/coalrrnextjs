'use client'

import React, { useEffect, useState } from 'react'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { Step3Schema, type Step3Input } from '@/shared/schemas/paf.schema'
import { Button } from '@/shared/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import { Input } from '@/shared/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { Textarea } from '@/shared/components/ui/textarea'
import { MasterLookup } from '@/shared/components/coalrr/MasterLookup'
import { Plus, Trash2, Home, TreePine, Wheat, Droplets, Box, MapPin, Ruler } from 'lucide-react'
import { toast } from 'sonner'
import { PAF_ASSET_CLASSES, PAF_ASSET_UNITS_BY_CLASS, PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'
import { DocumentUploader } from '@/shared/components/coalrr/DocumentUploader'
import {
  formatPlotHumanReadable,
  formatMouzaWithJl,
} from '@/shared/utils/plot.utils'

interface RegisteredPlotOption {
  schedule_id: number
  plot_no: string
  mouza_lgd?: number
  mouza_name?: string
  jl_no?: string | number
  area_acres?: number
  acq_status?: string
}

export function Step3Assets({
  pafId,
  proposalId,
  onNext,
}: {
  pafId: string
  proposalId?: string
  onNext: () => void
}) {
  const t = useTranslations('paf_census')
  const [isSaving, setIsSaving] = useState(false)
  const [activeTab, setActiveTab] = useState<string>('STRUCTURE')
  const [registeredPlots, setRegisteredPlots] = useState<RegisteredPlotOption[]>([])
  const [resolvedProposalId, setResolvedProposalId] = useState<string | undefined>(proposalId)

  const form = useForm<Step3Input>({
    resolver: zodResolver(Step3Schema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      assets: [],
    },
  })

  const { fields, append, remove } = useFieldArray({
    name: 'assets',
    control: form.control,
  })

  // Fetch registered plots for proposal
  useEffect(() => {
    const effectiveProposal = resolvedProposalId || proposalId
    if (effectiveProposal) {
      fetch(`/api/proposals/${encodeURIComponent(effectiveProposal)}/plots`)
        .then((res) => (res.ok ? res.json() : null))
        .then((resData) => {
          if (resData?.data && Array.isArray(resData.data)) {
            setRegisteredPlots(resData.data)
          }
        })
        .catch(() => {})
    }
  }, [resolvedProposalId, proposalId])

  useEffect(() => {
    if (pafId) {
      fetch(`/api/paf/family/${pafId}`)
        .then((res) => {
          if (!res.ok) return null
          return res.json()
        })
        .then((data) => {
          if (!data) return
          const payload = data?.data || data
          if (payload) {
            if (payload.proposal_id && !resolvedProposalId) {
              setResolvedProposalId(payload.proposal_id)
            }
            if (payload.assets) {
              form.reset({
                assets: payload.assets.map((a: any) => ({
                  ...a,
                  schedule_id: a.schedule_id ? Number(a.schedule_id) : undefined,
                  quantity: a.quantity ? Number(a.quantity) : 0,
                  photo_file_id: a.photo_file_id || a.dimensions?.photo_file_id || null,
                  dimensions: {
                    ...(a.dimensions || {}),
                    photo_file_id: a.dimensions?.photo_file_id || a.photo_file_id || null,
                  },
                })),
              })
            }
          }
        })
        .catch(() => {})
    }
  }, [pafId, resolvedProposalId, form])

  const onSubmit = async (data: Step3Input) => {
    setIsSaving(true)
    try {
      const res = await fetch(`/api/paf/family/${pafId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step3: data }),
      })
      if (!res.ok) throw new Error('Failed to save assets')
      onNext()
    } catch (error) {
      toast.error('Failed to save assets')
    } finally {
      setIsSaving(false)
    }
  }

  const addAsset = (assetClass: string) => {
    const allowedUnits = PAF_ASSET_UNITS_BY_CLASS[assetClass as keyof typeof PAF_ASSET_UNITS_BY_CLASS] || ['EACH']
    const defaultUnit = allowedUnits[0] || 'EACH'
    const defaultPlot = registeredPlots[0]
    append({
      asset_id: crypto.randomUUID(),
      asset_class: assetClass as any,
      asset_type: '',
      quantity: 1,
      unit: defaultUnit,
      description: '',
      photo_file_id: null,
      schedule_id: defaultPlot ? defaultPlot.schedule_id : undefined,
      mouza_lgd: defaultPlot ? defaultPlot.mouza_lgd : null,
      plot_no: defaultPlot ? defaultPlot.plot_no : '',
      ...(assetClass === 'STRUCTURE' ? {
        dimensions: { length_ft: undefined, width_ft: undefined, photo_file_id: null },
        geometry: { lat: undefined, lng: undefined },
      } : {}),
    } as any)
  }

  const renderAssetFields = (assetClass: string) => {
    const filteredAssets = fields.map((f, i) => ({ ...f, originalIndex: i })).filter((f) => f.asset_class === assetClass)
    const allowedUnits = PAF_ASSET_UNITS_BY_CLASS[assetClass as keyof typeof PAF_ASSET_UNITS_BY_CLASS] || ['EACH']

    return (
      <div className="space-y-4">
        <div className="flex justify-end">
          <Button onClick={() => addAsset(assetClass)} variant="outline" type="button" size="sm" className="gap-2">
            <Plus className="w-4 h-4" /> {t('actions.add_asset', { defaultMessage: 'Add Asset' })}
          </Button>
        </div>
        {filteredAssets.length === 0 ? (
          <div className="text-center p-8 border border-dashed rounded-lg text-muted-foreground">
            {t('step3.no_assets', { defaultMessage: 'No assets added for this category.' })}
          </div>
        ) : (
          filteredAssets.map((field) => {
            const index = field.originalIndex
            return (
              <div key={field.id} className="p-4 border rounded-lg bg-card shadow-sm space-y-4 relative">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute top-2 right-2 text-destructive"
                  onClick={() => remove(index)}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name={`assets.${index}.asset_type`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('fields.asset_type', { defaultMessage: 'Asset Type' })}</FormLabel>
                        <FormControl>
                          <MasterLookup
                            masterName="asset_type"
                            dependencies={{ asset_class: assetClass }}
                            value={field.value}
                            onChange={(val) => field.onChange(val)}
                            placeholder={t('placeholders.select_type', { defaultMessage: 'Select Type' })}
                          />
                        </FormControl>
                        <FormMessage className="min-h-[1.25rem] text-xs" />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name={`assets.${index}.quantity`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('fields.quantity', { defaultMessage: 'Quantity' })}</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              step="0.01"
                              {...field}
                              onChange={(e) => field.onChange(e.target.value ? parseFloat(e.target.value) : 0)}
                              aria-invalid={!!form.formState.errors.assets?.[index]?.quantity}
                            />
                          </FormControl>
                          <FormMessage className="min-h-[1.25rem] text-xs" />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name={`assets.${index}.unit`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>{t('fields.unit', { defaultMessage: 'Unit' })}</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value || allowedUnits[0]}>
                            <FormControl>
                              <SelectTrigger aria-invalid={!!form.formState.errors.assets?.[index]?.unit}>
                                <SelectValue placeholder={t('placeholders.select_unit', { defaultMessage: 'Select Unit' })} />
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
                          <FormMessage className="min-h-[1.25rem] text-xs" />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name={`assets.${index}.plot_no`}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('fields.registered_plot', { defaultMessage: 'Registered Plot *' })}</FormLabel>
                        {registeredPlots.length > 0 ? (
                          <Select
                            value={field.value || ''}
                            onValueChange={(selectedPlotNo) => {
                              const match = registeredPlots.find((p) => p.plot_no === selectedPlotNo)
                              if (match) {
                                field.onChange(match.plot_no)
                                form.setValue(`assets.${index}.schedule_id` as any, match.schedule_id, { shouldValidate: true })
                                if (match.mouza_lgd) {
                                  form.setValue(`assets.${index}.mouza_lgd` as any, match.mouza_lgd)
                                }
                              } else {
                                field.onChange(selectedPlotNo)
                              }
                            }}
                          >
                            <FormControl>
                              <SelectTrigger aria-invalid={!!form.formState.errors.assets?.[index]?.plot_no || !!form.formState.errors.assets?.[index]?.schedule_id}>
                                <SelectValue placeholder={t('placeholders.select_plot', { defaultMessage: 'Select Registered Plot' })} />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {registeredPlots.map((plot) => (
                                <SelectItem key={`${plot.schedule_id}-${plot.plot_no}`} value={plot.plot_no}>
                                  {formatPlotHumanReadable({ plotNumber: plot.plot_no })}{' '}
                                  {plot.mouza_name ? `— ${formatMouzaWithJl(plot.mouza_name, plot.jl_no)}` : ''} ({plot.area_acres ?? 0} Ac)
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <FormControl>
                            <Input
                              {...field}
                              placeholder={t('placeholders.enter_plot_no', { defaultMessage: 'Enter Plot No' })}
                              aria-invalid={!!form.formState.errors.assets?.[index]?.plot_no}
                            />
                          </FormControl>
                        )}
                        <FormMessage className="min-h-[1.25rem] text-xs" />
                      </FormItem>
                    )}
                  />

                  {/* STRUCTURE: Dimensions (length_ft, width_ft) & GPS Coordinates (lat, lng) */}
                  {assetClass === 'STRUCTURE' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField
                          control={form.control}
                          name={`assets.${index}.dimensions.length_ft`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="flex items-center gap-1">
                                <Ruler className="w-3.5 h-3.5 text-primary" />
                                {t('fields.length_ft', { defaultMessage: 'Length (ft)' })}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  step="0.1"
                                  placeholder="e.g. 25"
                                  value={field.value ?? ''}
                                  onChange={(e) => {
                                    const len = e.target.value ? parseFloat(e.target.value) : null
                                    field.onChange(len)
                                    const width = form.getValues(`assets.${index}.dimensions.width_ft` as any)
                                    if (len && width) {
                                      form.setValue(`assets.${index}.dimensions.plinth_area_sqft` as any, Math.round(len * width * 100) / 100)
                                    }
                                  }}
                                />
                              </FormControl>
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name={`assets.${index}.dimensions.width_ft`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="flex items-center gap-1">
                                <Ruler className="w-3.5 h-3.5 text-primary" />
                                {t('fields.width_ft', { defaultMessage: 'Width (ft)' })}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  step="0.1"
                                  placeholder="e.g. 20"
                                  value={field.value ?? ''}
                                  onChange={(e) => {
                                    const width = e.target.value ? parseFloat(e.target.value) : null
                                    field.onChange(width)
                                    const len = form.getValues(`assets.${index}.dimensions.length_ft` as any)
                                    if (len && width) {
                                      form.setValue(`assets.${index}.dimensions.plinth_area_sqft` as any, Math.round(len * width * 100) / 100)
                                    }
                                  }}
                                />
                              </FormControl>
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField
                          control={form.control}
                          name={`assets.${index}.geometry.lat`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-primary" />
                                {t('fields.latitude', { defaultMessage: 'Latitude (°N)' })}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  step="0.000001"
                                  placeholder="e.g. 23.7957"
                                  value={field.value ?? ''}
                                  onChange={(e) => field.onChange(e.target.value ? parseFloat(e.target.value) : null)}
                                />
                              </FormControl>
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name={`assets.${index}.geometry.lng`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel className="flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-primary" />
                                {t('fields.longitude', { defaultMessage: 'Longitude (°E)' })}
                              </FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  step="0.000001"
                                  placeholder="e.g. 86.4304"
                                  value={field.value ?? ''}
                                  onChange={(e) => field.onChange(e.target.value ? parseFloat(e.target.value) : null)}
                                />
                              </FormControl>
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />
                      </div>

                      <div className="md:col-span-2 pt-2 border-t space-y-2">
                        <FormField
                          control={form.control}
                          name={`assets.${index}.photo_file_id`}
                          render={({ field: photoField }) => (
                            <FormItem>
                              <FormControl>
                                <DocumentUploader
                                  checklist_item_key={`paf_structure_photo_${index + 1}`}
                                  label={t('fields.structure_photos', { defaultMessage: 'Structure Photo' })}
                                  mode="single"
                                  fileId={photoField.value || form.watch(`assets.${index}.dimensions.photo_file_id`) || undefined}
                                  entity_type={PAF_FILE_ENTITY_TYPES.ASSET}
                                  entity_id={field.asset_id || pafId}
                                  module="paf"
                                  tag={PAF_CENSUS_DOC_TYPES.STRUCTURE_PHOTO}
                                  onChange={(doc) => {
                                    const d = Array.isArray(doc) ? doc[0] : doc
                                    if (d?.id) {
                                      photoField.onChange(d.id)
                                      form.setValue(`assets.${index}.dimensions.photo_file_id` as any, d.id, {
                                        shouldValidate: true,
                                        shouldDirty: true,
                                      })
                                    }
                                  }}
                                  onRemove={() => {
                                    photoField.onChange(null)
                                    form.setValue(`assets.${index}.dimensions.photo_file_id` as any, null, {
                                      shouldValidate: true,
                                      shouldDirty: true,
                                    })
                                  }}
                                />
                              </FormControl>
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />
                      </div>
                    </>
                  )}

                  <FormField
                    control={form.control}
                    name={`assets.${index}.description`}
                    render={({ field }) => (
                      <FormItem className="md:col-span-2">
                        <FormLabel>{t('fields.description', { defaultMessage: 'Description' })}</FormLabel>
                        <FormControl>
                          <Textarea {...field} value={field.value || ''} placeholder={t('placeholders.desc_required_other', { defaultMessage: 'Required if type is OTHER' })} />
                        </FormControl>
                        <FormMessage className="min-h-[1.25rem] text-xs" />
                      </FormItem>
                    )}
                  />
                </div>
              </div>
            )
          })
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t('step3.title', { defaultMessage: 'Family Assets' })}</h2>
        <p className="text-sm text-muted-foreground">
          {t('step3.description', { defaultMessage: 'Add structures, trees, crops, and other assets.' })}
        </p>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-5">
              <TabsTrigger value="STRUCTURE" className="flex items-center gap-2"><Home className="w-4 h-4 hidden sm:block" /> {t('asset_classes.STRUCTURE', { defaultMessage: 'Structure' })}</TabsTrigger>
              <TabsTrigger value="TREE" className="flex items-center gap-2"><TreePine className="w-4 h-4 hidden sm:block" /> {t('asset_classes.TREE', { defaultMessage: 'Tree' })}</TabsTrigger>
              <TabsTrigger value="CROP" className="flex items-center gap-2"><Wheat className="w-4 h-4 hidden sm:block" /> {t('asset_classes.CROP', { defaultMessage: 'Crop' })}</TabsTrigger>
              <TabsTrigger value="WATER_SOURCE" className="flex items-center gap-2"><Droplets className="w-4 h-4 hidden sm:block" /> {t('asset_classes.WATER_SOURCE', { defaultMessage: 'Water' })}</TabsTrigger>
              <TabsTrigger value="OTHER" className="flex items-center gap-2"><Box className="w-4 h-4 hidden sm:block" /> {t('asset_classes.OTHER', { defaultMessage: 'Other' })}</TabsTrigger>
            </TabsList>
            
            {PAF_ASSET_CLASSES.map((cls) => (
              <TabsContent key={cls} value={cls} className="mt-4">
                {renderAssetFields(cls)}
              </TabsContent>
            ))}
          </Tabs>

          <div className="flex justify-end pt-4 border-t">
            <Button type="submit" disabled={isSaving}>
              {t('actions.next_socioeconomic', { defaultMessage: 'Next: Socio-Economic →' })}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}
