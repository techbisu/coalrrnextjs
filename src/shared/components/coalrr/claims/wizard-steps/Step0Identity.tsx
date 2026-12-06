'use client';

import * as React from 'react';
import { ShieldCheck, CheckCircle2, Eye } from 'lucide-react';
import { SectionCard } from '@/shared/components/coalrr';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages';
import { useWizard } from './FormContext';
import { formatINR } from '@/lib/utils/formatters';

export interface Step0IdentityProps {
  onStepChange: (step: number) => void;
  t: (key: string, vars?: any) => string;
}

export function Step0Identity({ onStepChange, t }: Step0IdentityProps) {
  const { form, setForm, authType, setAuthType, identifier, setIdentifier, otpVerified, setOtpVerified, citizenProfile } = useWizard();

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-success-600" />
          {t('wizard.step1_title', 'Step 1: Identity & KYC Verification')}
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t('wizard.step1_desc', 'Verify your identity using PAN/Aadhaar/EPIC before proceeding with the claim.')}
        </p>
      </div>

      <div className="rounded-lg border bg-card p-4 space-y-4 shadow-2xs">
        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.auth_type', 'Identity Verification Type')}</Label>
          <div className="flex gap-2">
            <Button variant={authType === 'pan' ? 'outline' : 'ghost'} size="sm" onClick={() => setAuthType('pan')}>
              PAN Card
            </Button>
            <Button variant={authType === 'aadhaar' ? 'outline' : 'ghost'} size="sm" onClick={() => setAuthType('aadhaar')}>
              Aadhaar
            </Button>
            <Button variant={authType === 'epic' ? 'outline' : 'ghost'} size="sm" onClick={() => setAuthType('epic')}>
              Voter Card (EPIC)
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.identifier', 'Identifier Number')}</Label>
          <Input
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={authType === 'pan' ? 'ABCDE1234F' : authType === 'aadhaar' ? '1234 5678 9012' : 'Enter EPIC Number'}
          />
        </div>

        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.claimant_name', 'Claimant Name')}</Label>
          <Input
            value={form.claimant_name}
            onChange={(e) => setForm({ ...form, claimant_name: e.target.value })}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-3">
            <Label className="text-xs font-bold text-muted-800">{t('wizard.father_husband_name', 'Father / Husband Name')}</Label>
            <Input
              value={form.father_husband_name}
              onChange={(e) => setForm({ ...form, father_husband_name: e.target.value })}
            />
          </div>
          <div className="space-y-3">
            <Label className="text-xs font-bold text-muted-800">{t('wizard.gender', 'Gender')}</Label>
            <Input
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              placeholder="Male / Female / Other"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-3">
            <Label className="text-xs font-bold text-muted-800">{t('wizard.date_of_birth', 'Date of Birth')}</Label>
            <Input type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} />
          </div>
          <div className="space-y-3">
            <Label className="text-xs font-bold text-muted-800">{t('wizard.occupation', 'Occupation')}</Label>
            <Input value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-3">
            <Label className="text-xs font-bold text-muted-800">{t('wizard.nationality', 'Nationality')}</Label>
            <Input value={form.nationality} onChange={(e) => setForm({ ...form, nationality: e.target.value })} />
          </div>
          <div className="space-y-3">
            <Label className="text-xs font-bold text-muted-800">{t('wizard.religion', 'Religion')}</Label>
            <Input value={form.religion} onChange={(e) => setForm({ ...form, religion: e.target.value })} />
          </div>
        </div>

        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.caste_category', 'Caste / Category')}</Label>
          <Input value={form.caste_category} onChange={(e) => setForm({ ...form, caste_category: e.target.value })} />
        </div>

        <Button
          onClick={() => onStepChange(1)}
          disabled={!form.claimant_name || !form.father_husband_name || !form.gender || !form.date_of_birth || !identifier}
          className="bg-success-600 hover:bg-success-700"
        >
          {t('wizard.btn_next', 'Next: Search & Select Plots →')}
        </Button>
      </div>
    </div>
  );
}

export default Step0Identity;
