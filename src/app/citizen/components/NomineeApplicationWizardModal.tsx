'use client'

import React from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'

export interface NomineeApplicationWizardModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  poolId?: string | null
  citizen?: {
    id: string
    full_name: string
    pan_last4?: string | null
    pan_number?: string | null
    pan_hash?: string | null
    kyc_status?: string | null
  }
  onSuccess?: () => void
}

export function NomineeApplicationWizardModal({
  open,
  onOpenChange,
  poolId,
  citizen,
  onSuccess,
}: NomineeApplicationWizardModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Candidate Employment Application Wizard</DialogTitle>
          <DialogDescription>
            Form-V &amp; Form-VI Statutory Application Intake
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <p className="text-sm text-muted-foreground">Initializing candidate application wizard...</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
