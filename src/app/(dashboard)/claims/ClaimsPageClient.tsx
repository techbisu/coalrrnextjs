// src/app/(dashboard)/claims/ClaimsPageClient.tsx
'use client'

import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView'

export type ClaimsPageClientProps = {
  initialMode: string
  allowApply?: boolean
}

export default function ClaimsPageClient({ initialMode, allowApply = false }: ClaimsPageClientProps) {
  // In the internal ECL officer dashboard, allowApply is strictly locked to false (DEC-38)
  const isApplyPermitted = false && allowApply

  return (
    <FormIWizardView
      initialMode={initialMode as any}
      allowApply={isApplyPermitted}
    />
  )
}
