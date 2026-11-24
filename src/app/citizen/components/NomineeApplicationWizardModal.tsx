'use client'

import React from 'react'
import {
  Dialog,
  DialogContent,
} from '@/shared/components/ui/dialog'
import {
  NomineeApplicationWizardView,
  type NomineeApplicationWizardViewProps,
  type ContributingPlotItem,
  type PrefillMeta,
} from './NomineeApplicationWizardView'

export interface NomineeApplicationWizardModalProps extends Omit<NomineeApplicationWizardViewProps, 'onBack'> {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function NomineeApplicationWizardModal({
  open,
  onOpenChange,
  ...props
}: NomineeApplicationWizardModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto sm:max-w-6xl p-6">
        <NomineeApplicationWizardView
          {...props}
          onBack={() => onOpenChange(false)}
          onSuccess={(app) => {
            onOpenChange(false)
            props.onSuccess?.(app)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

export { NomineeApplicationWizardView, type ContributingPlotItem, type PrefillMeta }
