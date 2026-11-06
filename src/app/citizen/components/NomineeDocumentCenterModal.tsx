'use client'

import React from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'

export interface NomineeDocumentCenterModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  poolId?: string | null
  applicationId?: string | null
  applicationCode?: string | null
  onUploadSuccess?: () => void
}

export function NomineeDocumentCenterModal({
  open,
  onOpenChange,
  poolId,
  applicationId,
  applicationCode,
  onUploadSuccess,
}: NomineeDocumentCenterModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Statutory Document Center</DialogTitle>
          <DialogDescription>
            Download and upload statutory employment documents (Form-V &amp; Form-VI)
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <p className="text-sm text-muted-foreground">Initializing statutory document center...</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
