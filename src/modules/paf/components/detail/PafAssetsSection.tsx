'use client'

import * as React from 'react'
import { useState } from 'react'
import { Layers, Ruler, MapPin, AlertTriangle, Plus, Pencil, Trash2, Loader2, Camera, Eye, RefreshCw } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { CollapsibleSectionCard } from '@/shared/components/coalrr'
import { DocumentUploader } from '@/shared/components/coalrr/DocumentUploader'
import { PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'
import { AssetFormDialog } from '@/modules/paf/components/dialogs/AssetFormDialog'
import { toast } from 'sonner'

export interface PafAssetsSectionProps {
  pafId?: string
  proposalId?: string
  assets: any[]
  censusState?: string
  t: any
  unresolvedFlagged: boolean
  openJustificationModal: (asset: any) => void
  onRefresh?: () => void
}

export function PafAssetsSection({
  pafId,
  proposalId,
  assets,
  censusState,
  t,
  unresolvedFlagged,
  openJustificationModal,
  onRefresh,
}: PafAssetsSectionProps) {
  const isLocked = censusState === 'LOCKED'

  // Modal states
  const [modalOpen, setModalOpen] = useState(false)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [uploadAsset, setUploadAsset] = useState<any | null>(null)
  const [editingAsset, setEditingAsset] = useState<any | null>(null)
  const [deletingAsset, setDeletingAsset] = useState<any | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleOpenAdd = () => {
    setEditingAsset(null)
    setModalOpen(true)
  }

  const handleOpenEdit = (a: any) => {
    setEditingAsset(a)
    setModalOpen(true)
  }

  const handleOpenDelete = (a: any) => {
    setDeletingAsset(a)
    setDeleteModalOpen(true)
  }

  const handleDelete = async () => {
    if (!pafId || !deletingAsset) return

    try {
      setSubmitting(true)
      const res = await fetch(
        `/api/paf/family/${pafId}/assets/${deletingAsset.asset_id}`,
        { method: 'DELETE' }
      )

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to remove asset')
      }

      toast.success(
        t('messages.asset_deleted', { defaultMessage: 'Asset removed from census register.' })
      )
      setDeleteModalOpen(false)
      onRefresh?.()
    } catch (err: any) {
      toast.error(err.message || 'Error deleting asset')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <CollapsibleSectionCard
      title={t('step3.title', { defaultMessage: 'Affected Assets & Property' })}
      subtitle={t('step3.subtitle', {
        defaultMessage: 'Structures, trees, crops, and water sources surveyed within project acquisition boundary',
      })}
      badge={<Badge variant="outline" className="text-xs bg-muted font-mono">{assets.length} {t('common.assets_count', { defaultMessage: 'assets' })}</Badge>}
      icon={Layers}
      defaultOpen={true}
    >
      <div className="space-y-4">
        {/* Unresolved Flagged Warning Banner */}
        {unresolvedFlagged && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-semibold">
                {t('freeze.flagged_action_required_title', {
                  defaultMessage: 'Satellite Freeze Discrepancies Detected',
                })}
              </span>
              <p className="text-muted-foreground text-xs leading-relaxed">
                {t('freeze.flagged_action_required_desc', {
                  defaultMessage: 'One or more assets are flagged as post-freeze construction. An officer justification note is required before the census register can be locked.',
                })}
              </p>
            </div>
          </div>
        )}

        {/* Top Action Bar (Add Asset) */}
        {!isLocked && (
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs h-8 border-primary/30 text-primary hover:bg-primary/10"
              onClick={handleOpenAdd}
            >
              <Plus className="w-3.5 h-3.5" />
              {t('actions.add_asset', { defaultMessage: 'Add Asset' })}
            </Button>
          </div>
        )}

        {assets.length === 0 ? (
          <div className="text-center py-8 text-xs text-muted-foreground border border-dashed rounded-lg">
            {t('step3.empty_state', { defaultMessage: 'No assets recorded for this family record.' })}
          </div>
        ) : (
          <div className="border rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 border-b text-muted-foreground font-medium">
                  <tr>
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">{t('fields.class_type', { defaultMessage: 'Asset Class / Type' })}</th>
                    <th className="py-2.5 px-3">{t('fields.plot', { defaultMessage: 'Plot / Mouza' })}</th>
                    <th className="py-2.5 px-3">{t('fields.quantity', { defaultMessage: 'Quantity / Dimensions' })}</th>
                    <th className="py-2.5 px-3">{t('fields.freeze_status', { defaultMessage: 'Satellite Freeze' })}</th>
                    <th className="py-2.5 px-3">{t('fields.documents', { defaultMessage: 'Photos & Docs' })}</th>
                    {!isLocked && <th className="py-2.5 px-3 text-right">{t('common.actions', { defaultMessage: 'Actions' })}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {assets.map((a: any, idx: number) => {
                    const dims = a.dimensions || {}
                    const geo = a.geometry || {}
                    const isFlagged = a.freeze_status === 'FLAGGED'
                    const hasJustification = Boolean(a.justification && a.justification.trim() !== '')

                    return (
                      <tr key={a.asset_id || idx} className="hover:bg-muted/20 transition-colors">
                        <td className="py-2 px-3 text-muted-foreground font-mono">{idx + 1}</td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-foreground">{a.asset_type || a.asset_class}</div>
                          <span className="text-[11px] text-muted-foreground">{a.asset_class}</span>
                        </td>
                        <td className="py-2 px-3 font-mono text-muted-foreground">
                          {a.plot_no ? `Plot ${a.plot_no}` : '—'}
                          {geo.lat && geo.lng && (
                            <div className="flex items-center gap-1 text-[11px] text-primary/80 pt-0.5">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>{Number(geo.lat).toFixed(4)}, {Number(geo.lng).toFixed(4)}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-semibold text-foreground">{a.quantity}</span> {a.unit}
                          {dims.plinth_area_sqft && (
                            <div className="flex items-center gap-1 text-[11px] text-muted-foreground pt-0.5">
                              <Ruler className="w-3 h-3 shrink-0" />
                              <span>{dims.plinth_area_sqft} sq.ft</span>
                              {dims.length_ft && dims.width_ft && (
                                <span>({dims.length_ft}&prime; &times; {dims.width_ft}&prime;)</span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <div className="space-y-1">
                            {a.freeze_status === 'MATCH' && (
                              <Badge className="bg-success-soft text-success-soft-foreground border-success text-[11px]">
                                {t('freeze.match', { defaultMessage: 'Pre-Freeze Verified' })}
                              </Badge>
                            )}
                            {a.freeze_status === 'FLAGGED' && (
                              <Badge className="bg-destructive-soft text-destructive-soft-foreground border-destructive text-[11px]">
                                {t('freeze.flagged', { defaultMessage: 'Post-Freeze Flagged' })}
                              </Badge>
                            )}
                            {a.freeze_status === 'EXEMPT' && (
                              <Badge variant="outline" className="text-[11px] text-muted-foreground">
                                {t('freeze.exempt', { defaultMessage: 'Exempt Asset' })}
                              </Badge>
                            )}
                            {(!a.freeze_status || a.freeze_status === 'PENDING') && (
                              <Badge variant="outline" className="text-[11px] text-muted-foreground">
                                {t('freeze.pending', { defaultMessage: 'Pending Verification' })}
                              </Badge>
                            )}

                            {isFlagged && (
                              <div className="pt-1">
                                {hasJustification ? (
                                  <div className="text-[11px] text-success flex items-center gap-1">
                                    <span>&check; {t('freeze.justified', { defaultMessage: 'Justified' })}</span>
                                    <button
                                      type="button"
                                      className="text-primary underline ml-1 hover:text-primary/80"
                                      onClick={() => openJustificationModal(a)}
                                    >
                                      {t('actions.view', { defaultMessage: 'View' })}
                                    </button>
                                  </div>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-6 text-[10px] px-2 text-warning border-warning/40 hover:bg-warning-soft/30 gap-1"
                                    onClick={() => openJustificationModal(a)}
                                  >
                                    <AlertTriangle className="w-2.5 h-2.5" />
                                    {t('actions.add_justification', { defaultMessage: 'Add Justification' })}
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          {(() => {
                            const photoId = a.dimensions?.photo_file_id || a.photo_file_id
                            if (photoId) {
                              return (
                                <div className="flex items-center gap-1.5">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-xs px-2 gap-1 text-primary border-primary/30 hover:bg-primary/5"
                                    onClick={() => window.open(`/api/files/${photoId}/download`, '_blank')}
                                    title="View attached photo"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>{t('actions.view', { defaultMessage: 'View' })}</span>
                                  </Button>
                                  {!isLocked && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 text-xs px-2 gap-1 text-muted-foreground hover:text-foreground"
                                      onClick={() => setUploadAsset(a)}
                                      title="Replace / Manage Photos"
                                    >
                                      <RefreshCw className="w-3 h-3" />
                                      <span>{t('actions.replace', { defaultMessage: 'Replace' })}</span>
                                    </Button>
                                  )}
                                </div>
                              )
                            }
                            return (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs px-2.5 gap-1.5 border-border hover:bg-muted"
                                onClick={() => setUploadAsset(a)}
                                title={t('step3.upload_photos', { defaultMessage: 'Upload Asset Photos & Docs' })}
                              >
                                <Camera className="w-3.5 h-3.5 text-primary" />
                                <span>{t('step3.photos', { defaultMessage: 'Photos & GPS' })}</span>
                              </Button>
                            )
                          })()}
                        </td>
                        {!isLocked && (
                          <td className="py-2 px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                onClick={() => handleOpenEdit(a)}
                                title={t('actions.edit', { defaultMessage: 'Edit Asset' })}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:bg-destructive/10"
                                onClick={() => handleOpenDelete(a)}
                                title={t('actions.remove', { defaultMessage: 'Remove Asset' })}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Standalone Asset Form Dialog (Add / Edit) */}
      <AssetFormDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        pafId={pafId || ''}
        proposalId={proposalId}
        asset={editingAsset}
        onSuccess={() => {
          onRefresh?.()
        }}
      />

      {/* Delete Confirmation Modal */}
      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('step3.delete_title', { defaultMessage: 'Remove Asset' })}</DialogTitle>
            <DialogDescription>
              {t('step3.delete_confirm', {
                defaultMessage: 'Are you sure you want to remove this asset from the PAF census record?',
              })}
              {deletingAsset && (
                <span className="block mt-2 font-medium text-foreground">
                  {deletingAsset.asset_type || deletingAsset.asset_class} ({deletingAsset.quantity} {deletingAsset.unit})
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteModalOpen(false)}
              disabled={submitting}
            >
              {t('actions.cancel', { defaultMessage: 'Cancel' })}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleDelete}
              disabled={submitting}
            >
              {submitting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {t('actions.remove', { defaultMessage: 'Remove' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Asset Photos & Documents Dialog */}
      <Dialog open={Boolean(uploadAsset)} onOpenChange={(open) => !open && setUploadAsset(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Camera className="w-4 h-4 text-primary" />
              {t('step3.asset_docs_title', { defaultMessage: 'Asset Photos & Verification Documents' })}
            </DialogTitle>
            <DialogDescription>
              {uploadAsset && (
                <span className="block mt-1 font-medium text-foreground">
                  {uploadAsset.asset_type || uploadAsset.asset_class}
                  {uploadAsset.plot_no ? ` · Plot ${uploadAsset.plot_no}` : ''}
                </span>
              )}
              {t('step3.asset_docs_desc', {
                defaultMessage: 'Attach geo-tagged field photos, measurement sheets, or valuation documents.',
              })}
            </DialogDescription>
          </DialogHeader>

          {uploadAsset && (
            <div className="py-2">
              <DocumentUploader
                checklist_item_key={uploadAsset.asset_class === 'STRUCTURE' ? 'paf_structure_photo' : 'paf_asset_photo'}
                label={
                  uploadAsset.asset_class === 'STRUCTURE'
                    ? t('fields.structure_photos', { defaultMessage: 'Structure Photo' })
                    : t('fields.asset_photos', { defaultMessage: 'Asset Photo / Document' })
                }
                mode="single"
                fileId={uploadAsset.dimensions?.photo_file_id || uploadAsset.photo_file_id || undefined}
                entity_type={PAF_FILE_ENTITY_TYPES.ASSET}
                entity_id={uploadAsset.asset_id}
                module="paf"
                tag={uploadAsset.asset_class === 'STRUCTURE' ? PAF_CENSUS_DOC_TYPES.STRUCTURE_PHOTO : PAF_CENSUS_DOC_TYPES.ASSET_PHOTO}
                disabled={isLocked}
                onChange={async (doc) => {
                  const d = Array.isArray(doc) ? doc[0] : doc
                  if (d?.id && pafId) {
                    try {
                      await fetch(`/api/paf/family/${pafId}/assets/${uploadAsset.asset_id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          dimensions: {
                            ...(uploadAsset.dimensions || {}),
                            photo_file_id: d.id,
                          },
                        }),
                      })
                      toast.success(t('messages.photo_attached', { defaultMessage: 'Photo attached successfully' }))
                      onRefresh?.()
                      setUploadAsset(null)
                    } catch {
                      toast.error('Failed to attach photo')
                    }
                  }
                }}
                onRemove={async () => {
                  if (pafId) {
                    try {
                      await fetch(`/api/paf/family/${pafId}/assets/${uploadAsset.asset_id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          dimensions: {
                            ...(uploadAsset.dimensions || {}),
                            photo_file_id: null,
                          },
                        }),
                      })
                      toast.success(t('messages.photo_removed', { defaultMessage: 'Photo removed' }))
                      onRefresh?.()
                      setUploadAsset(null)
                    } catch {
                      toast.error('Failed to remove photo')
                    }
                  }
                }}
              />
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setUploadAsset(null)}
            >
              {t('actions.close', { defaultMessage: 'Close' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CollapsibleSectionCard>
  )
}
