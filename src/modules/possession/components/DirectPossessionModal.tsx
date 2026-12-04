'use client'

import * as React from 'react'
import { SimplifiedPossessionFlow } from './SimplifiedPossessionFlow'

export interface DirectPossessionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposalId: string
  proposalCode?: string
  acqModeId?: number
  onSuccess?: () => void
}

export function DirectPossessionModal({
  open,
  onOpenChange,
  proposalId,
  proposalCode,
  acqModeId,
  onSuccess,
}: DirectPossessionModalProps) {
  return (
    <SimplifiedPossessionFlow
      open={open}
      onOpenChange={onOpenChange}
      proposalId={proposalId}
      proposalCode={proposalCode}
      acqModeId={acqModeId}
      onSuccess={onSuccess}
    />
  )
}