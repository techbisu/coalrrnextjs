'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView'

export interface OfflineIntakeClientProps {
  officerName: string
  officerRole: string
}

export default function OfflineIntakeClient({
  officerName,
  officerRole,
}: OfflineIntakeClientProps) {
  const router = useRouter()

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center justify-between">
        <Link href="/claims">
          <Button variant="outline" size="sm" className="gap-2">
            <ArrowLeft className="h-4 w-4" />
            Back to Claims Registry
          </Button>
        </Link>
      </div>

      {/* Statutory Attestation Banner: COUNTER_ASSISTED */}
      <div
        data-testid="counter-assisted-banner"
        className="rounded-xl border border-warning-300/80 bg-warning-50/80 p-4 text-xs text-warning-950 dark:border-warning-900/60 dark:bg-warning-950/40 dark:text-warning-200 flex items-start gap-3 shadow-xs"
      >
        <ShieldCheck className="h-5 w-5 text-warning-600 dark:text-warning-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold text-sm text-warning-900 dark:text-warning-100 flex items-center gap-2">
            <span>Statutory Counter-Assisted Intake Desk (Form-I Offline Submission)</span>
            <span className="text-xs bg-warning-200/80 text-warning-900 dark:bg-warning-800 dark:text-warning-100 px-2 py-0.5 rounded-full font-mono font-semibold">
              COUNTER_ASSISTED
            </span>
          </div>
          <p className="text-warning-800/90 dark:text-warning-300 leading-relaxed">
            This counter-assisted intake desk is authorized for certified revenue surveyors and intake clerks to transcribe physical, thumb-printed Form-I applications for illiterate or non-digital land losers. All claims initiated from this workstation are counter-signed and recorded under the official attestation of{' '}
            <strong>{officerName}</strong> (Designation: <span className="font-mono font-semibold">{officerRole}</span>).
          </p>
        </div>
      </div>

      <FormIWizardView
        initialMode="wizard"
        allowApply={true}
        onBack={() => router.push('/claims')}
      />
    </div>
  )
}
