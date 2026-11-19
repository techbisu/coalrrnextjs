import * as React from 'react'
import { Layers, Ruler, MapPin, AlertTriangle } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { CollapsibleSectionCard } from '@/shared/components/coalrr'
import { EntityFileManagerTrigger } from '@/shared/components/coalrr/file-manager/EntityFileManagerTrigger'
import { PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'

interface PafAssetsSectionProps {
  assets: any[]
  t: any
  unresolvedFlagged: boolean
  openJustificationModal: (asset: any) => void
}

export function PafAssetsSection({ assets, t, unresolvedFlagged, openJustificationModal }: PafAssetsSectionProps) {
  return (
    <CollapsibleSectionCard
      title={t('step3.title', { defaultMessage: 'Registered Assets & Structures' })}
      subtitle={t('step3.desc_detail', { defaultMessage: 'Physical structures, trees, crops, and water sources subject to satellite freeze verification' })}
      badge={<Badge variant="secondary" className="text-xs">{assets.length} {t('registry.assets', { defaultMessage: 'Assets' })}</Badge>}
      icon={Layers}
      defaultOpen={true}
    >
      {assets.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-6">{t('step3.no_assets', { defaultMessage: 'No assets registered for this family.' })}</p>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/40 border-b text-muted-foreground font-semibold">
                <tr>
                  <th className="py-2.5 px-3">{t('fields.asset_class', { defaultMessage: 'Class' })}</th>
                  <th className="py-2.5 px-3">{t('fields.asset_type', { defaultMessage: 'Type & Description' })}</th>
                  <th className="py-2.5 px-3">{t('fields.quantity', { defaultMessage: 'Quantity' })}</th>
                  <th className="py-2.5 px-3">{t('fields.location', { defaultMessage: 'Plot / Location' })}</th>
                  <th className="py-2.5 px-3">{t('fields.structure_dims', { defaultMessage: 'Dimensions & GPS' })}</th>
                  <th className="py-2.5 px-3">{t('fields.freeze_status', { defaultMessage: 'Freeze Status' })}</th>
                  <th className="py-2.5 px-3 text-right">{t('fields.actions', { defaultMessage: 'Officer Action' })}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {assets.map((a: any) => {
                  const isFlagged = a.freeze_status === 'FLAGGED'
                  const hasJustification = Boolean(a.justification && a.justification.trim() !== '')
                  const geo = a.geometry || {}
                  const dims = a.dimensions || {}

                  return (
                    <tr key={a.asset_id} className={`hover:bg-muted/20 transition-colors ${isFlagged && !hasJustification ? 'bg-destructive/5' : ''}`}>
                      <td className="py-2.5 px-3 font-semibold text-foreground">
                        <Badge variant="outline" className="text-xs">
                          {a.asset_class}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium">{a.asset_type}</div>
                        {a.description && <div className="text-xs text-muted-foreground truncate max-w-xs">{a.description}</div>}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        {a.quantity} {a.unit}
                      </td>
                      <td className="py-2.5 px-3">
                        {a.plot_no ? `${t('fields.plot', { defaultMessage: 'Plot' })} ${a.plot_no}` : '—'}
                        {a.mouza_lgd ? ` (LGD: ${a.mouza_lgd})` : ''}
                      </td>
                      <td className="py-2.5 px-3">
                        {a.asset_class === 'STRUCTURE' ? (
                          <div className="space-y-1">
                            {(dims.length_ft || dims.width_ft) && (
                              <div className="flex items-center gap-1 font-mono text-xs ">
                                <Ruler className="w-3 h-3 text-primary" />
                                <span>{dims.length_ft || '—'} × {dims.width_ft || '—'} ft</span>
                                {dims.plinth_area_sqft && <span className="text-muted-foreground">({dims.plinth_area_sqft} {t('fields.sqft', { defaultMessage: 'sqft' })})</span>}
                              </div>
                            )}
                            {(geo.lat != null && geo.lng != null) ? (
                              <div className="flex items-center gap-1 font-mono text-xs text-primary">
                                <MapPin className="w-3 h-3 text-destructive" />
                                <span>{Number(geo.lat).toFixed(4)}°N, {Number(geo.lng).toFixed(4)}°E</span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground italic text-xs ">{t('fields.no_gps_recorded', { defaultMessage: 'No GPS recorded' })}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="space-y-1">
                          {a.freeze_status === 'MATCH' && (
                            <Badge className="bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground border-success text-xs ">
                              {t('freeze.match', { defaultMessage: 'MATCH' })}
                            </Badge>
                          )}
                          {a.freeze_status === 'FLAGGED' && (
                            <Badge className="bg-destructive/10 text-destructive border-destructive/30 text-xs gap-1">
                              <AlertTriangle className="w-3 h-3" /> {t('freeze.flagged', { defaultMessage: 'FLAGGED' })}
                            </Badge>
                          )}
                          {a.freeze_status === 'EXEMPT' && (
                            <Badge className="bg-info-soft text-info dark:bg-info-soft dark:text-info-soft-foreground border-info text-xs ">
                              {t('freeze.exempt', { defaultMessage: 'EXEMPT' })}
                            </Badge>
                          )}
                          {(!a.freeze_status || a.freeze_status === 'PENDING') && (
                            <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft dark:text-brand-soft-foreground border-warning text-xs ">
                              {t('freeze.pending', { defaultMessage: 'PENDING' })}
                            </Badge>
                          )}

                          {/* Show justification snippet if exists */}
                          {a.justification && (
                            <p className="text-xs text-muted-foreground italic truncate max-w-xs" title={a.justification}>
                              &ldquo;{a.justification}&rdquo;
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {a.asset_class === 'STRUCTURE' && (
                            <EntityFileManagerTrigger
                              entityType={PAF_FILE_ENTITY_TYPES.ASSET}
                              entityId={a.asset_id}
                              label={t('fields.photos', { defaultMessage: 'Photos' })}
                              size="sm"
                              className="h-7 text-xs px-2"
                            />
                          )}
                          {isFlagged && (
                            <Button
                              variant={hasJustification ? 'outline' : 'destructive'}
                              size="sm"
                              className="h-7 text-xs px-2.5"
                              onClick={() => openJustificationModal(a)}
                            >
                              {hasJustification ? t('actions.edit_justification', { defaultMessage: 'Edit Note' }) : t('actions.add_justification', { defaultMessage: 'Justify' })}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {unresolvedFlagged && (
            <div className="flex items-center gap-2 p-3 rounded-lg border border-warning bg-warning-soft dark:bg-warning-soft/40 text-warning-soft-foreground dark:text-warning-soft-foreground text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {t('warnings.flagged_assets_block_lock', {
                  defaultMessage: 'One or more assets are FLAGGED in satellite freeze diff. An Area Officer must record formal justification notes before this census record can be locked.',
                })}
              </span>
            </div>
          )}
        </div>
      )}
    </CollapsibleSectionCard>
  )
}
