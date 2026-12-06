'use client';

import * as React from 'react';
import { SectionCard } from '@/shared/components/coalrr';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { IndianRupee } from 'lucide-react';
import { useWizard } from './FormContext';
import { formatINR } from '@/lib/utils/formatters';

export interface Step2BankDetailsProps {
  onStepChange: (step: number) => void;
  t: (key: string, vars?: any) => string;
}

export function Step2BankDetails({ onStepChange, t }: Step2BankDetailsProps) {
  const { form, setForm } = useWizard();

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold flex items-center gap-2">
          <IndianRupee className="h-5 w-5 text-success-600" />
          {t('wizard.bank_details_title', 'Step 3: Financial & Bank Account Details')}
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t('wizard.bank_details_desc', 'Details of Bank Account for Direct RTGS Compensation Payout.')}
        </p>
      </div>

      <div className="space-y-4 rounded-lg border p-4 bg-card shadow-2xs">
        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">
            {t('wizard.bank_details_title', '10. Details of Bank Account for Direct RTGS Compensation Payout')}
          </Label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('wizard.bank_name', 'Bank Name')}>
              <Input
                value={form.bank_name}
                onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
                placeholder={t('wizard.bank_name_ph', 'e.g. State Bank of India')}
              />
            </Field>
            <Field label={t('wizard.bank_branch', 'Bank Branch Name')}>
              <Input
                value={form.bank_branch}
                onChange={(e) => setForm({ ...form, bank_branch: e.target.value })}
                placeholder={t('wizard.bank_branch_ph', 'e.g. ECL Area Branch')}
              />
            </Field>
            <Field label={t('wizard.bank_account_no', 'Account Number')}>
              <Input
                value={form.bank_account_number}
                onChange={(e) =>
                  setForm({
                    ...form,
                    bank_account_number: e.target.value,
                  })
                }
                placeholder={t('wizard.bank_account_no_ph', 'Enter Bank Account number')}
              />
            </Field>
            <Field label={t('wizard.bank_ifsc', 'IFSC Code (11 characters)')}>
              <Input
                value={form.bank_ifsc}
                onChange={(e) =>
                  setForm({
                    ...form,
                    bank_ifsc: e.target.value.toUpperCase(),
                  })
                }
                placeholder={t('wizard.bank_ifsc_ph', 'e.g. SBIN0001234')}
                maxLength={11}
              />
            </Field>
          </div>
        </div>
      </div>

      <Button
        onClick={() => onStepChange(3)}
        disabled={!form.bank_account_number || !form.bank_ifsc}
        className="bg-success-600 hover:bg-success-700"
      >
        {t('wizard.btn_next', 'Next: Documents & Declarations →')}
      </Button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1 h-5">
        <span>{label}</span>
      </Label>
      {children}
    </div>
  );
}

export default Step2BankDetails;
