'use client'

import * as React from 'react'
import {
  AddPlotDialog as CanonicalAddPlotDialog,
  type AddPlotDialogProps as CanonicalAddPlotDialogProps,
} from '@/modules/proposal/components/AddPlotDialog'

export interface AddPlotDialogProps extends Partial<CanonicalAddPlotDialogProps> {
  open: boolean
  onOpenChange: (open: boolean) => void
  schedule_id?: string
  proposalId?: string
  projectStateLgd?: string
  projectMouzas?: string[]
  existingPlotIds?: string[]
  onAdded?: () => void
  onSuccess?: () => void
  editPlotId?: string | null
}

/**
 * Land Acquisition AddPlotDialog adapter.
 * Unifies with canonical Proposal AddPlotDialog to prevent architectural drift (DEC-2).
 */
export function AddPlotDialog({
  open,
  onOpenChange,
  schedule_id,
  proposalId,
  projectStateLgd = '',
  projectMouzas = [],
  existingPlotIds,
  onAdded,
  onSuccess,
  editPlotId,
}: AddPlotDialogProps) {
  const effectiveProposalId = proposalId || schedule_id || ''

  const handleSuccess = () => {
    if (onAdded) onAdded()
    if (onSuccess) onSuccess()
  }

  return (
    <CanonicalAddPlotDialog
      open={open}
      onOpenChange={onOpenChange}
      proposalId={effectiveProposalId}
      projectStateLgd={projectStateLgd}
      projectMouzas={projectMouzas}
      editPlotId={editPlotId}
      onSuccess={handleSuccess}
    />
  )
}

export default AddPlotDialog
