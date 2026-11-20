'use client'

import React from 'react'
import { WizardShell, type WizardStep } from '@/shared/components/coalrr'
import { User, Users, Home, Briefcase, FileCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'

// Steps
import { Step1Identification } from './Step1Identification'
import { Step2Members } from './Step2Members'
import { Step3Assets } from './Step3Assets'
import { Step4SocioEconomic } from './Step4SocioEconomic'
import { Step5Review } from './Step5Review'

export function PafStepperForm({ proposalId, initialPafId }: { proposalId: string, initialPafId?: string }) {
  const t = useTranslations('paf_census')
  const [currentStep, setCurrentStep] = React.useState(0)
  const [maxVisitedStep, setMaxVisitedStep] = React.useState(initialPafId ? 4 : 0)
  const [pafId, setPafId] = React.useState<string | undefined>(initialPafId)

  React.useEffect(() => {
    if (initialPafId) {
      setPafId(initialPafId)
      setMaxVisitedStep(4)
    }
  }, [initialPafId])

  const steps: WizardStep[] = React.useMemo(() => [
    { key: 'identification', title: t('stepper.identification', { defaultMessage: 'Identification' }), icon: User },
    { key: 'members', title: t('stepper.members', { defaultMessage: 'Members' }), icon: Users },
    { key: 'assets', title: t('stepper.assets', { defaultMessage: 'Assets' }), icon: Home },
    { key: 'socioeconomic', title: t('stepper.socioeconomic', { defaultMessage: 'Socio-Economic' }), icon: Briefcase },
    { key: 'review', title: t('stepper.review', { defaultMessage: 'Review & Submit' }), icon: FileCheck },
  ], [t])

  const handleStepChange = (step: number) => {
    setCurrentStep(step)
    if (step > maxVisitedStep) setMaxVisitedStep(step)
  }

  const handleStep1Complete = (newPafId: string) => {
    setPafId(newPafId)
    handleStepChange(1)
  }

  return (
    <WizardShell
      steps={steps}
      currentStep={currentStep}
      onStepChange={handleStepChange}
      maxVisitedStep={maxVisitedStep}
      submitLabel={t('actions.submit_census', { defaultMessage: 'Submit Census' })}
      footer={<React.Fragment />}
    >
      {currentStep === 0 && <Step1Identification proposalId={proposalId} pafId={pafId} onNext={handleStep1Complete} />}
      {currentStep > 0 && !pafId && (
        <div className="flex flex-col items-center justify-center p-12 text-center border border-dashed rounded-lg space-y-4">
          <p className="text-sm text-muted-foreground">{t('stepper.step1_required', { defaultMessage: 'Please complete Step 1 (Family Identification) first to register the family record.' })}</p>
          <button
            type="button"
            onClick={() => handleStepChange(0)}
            className="text-xs font-semibold text-warning-soft-foreground dark:text-warning-soft-foreground hover:underline"
          >
            {t('stepper.return_to_step1', { defaultMessage: '← Return to Step 1' })}
          </button>
        </div>
      )}
      {currentStep === 1 && pafId && <Step2Members pafId={pafId} proposalId={proposalId} onNext={() => handleStepChange(2)} />}
      {currentStep === 2 && pafId && <Step3Assets pafId={pafId} proposalId={proposalId} onNext={() => handleStepChange(3)} />}
      {currentStep === 3 && pafId && <Step4SocioEconomic pafId={pafId} proposalId={proposalId} onNext={() => handleStepChange(4)} />}
      {currentStep === 4 && pafId && <Step5Review pafId={pafId} proposalId={proposalId} />}
    </WizardShell>
  )
}
