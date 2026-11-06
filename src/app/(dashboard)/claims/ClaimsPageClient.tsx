// src/app/(dashboard)/claims/ClaimsPageClient.tsx
'use client';

import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView';

type Props = {
  initialMode: string;
};

export default function ClaimsPageClient({ initialMode }: Props) {
  return (
    <FormIWizardView
      initialMode={initialMode as any}
      allowApply={false}
    />
  );
}
