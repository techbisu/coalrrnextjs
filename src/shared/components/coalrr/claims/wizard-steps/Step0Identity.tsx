'use client';

import * as React from 'react';
import { ShieldCheck, CheckCircle2, Eye } from 'lucide-react';
import { SectionCard } from '@/shared/components/coalrr';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { CasteSelect } from '@/shared/components/coalrr/selects/CasteSelect';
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
        {/* PAN — Mandatory (always shown, required) */}
        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800 flex items-center gap-1">
            {t('wizard.pan_number', 'PAN Number')} <span className="text-destructive font-bold text-xs">*</span>
          </Label>
          <Input
            value={form.panNumber || ''}
            onChange={(e) => setForm({ ...form, panNumber: e.target.value.toUpperCase() })}
            placeholder="ABCDE1234F"
            maxLength={10}
          />
          {form.panNumber && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.panNumber.replace(/\s/g, '')) && (
            <span className="text-xs text-destructive">{t('wizard.pan_invalid', 'Invalid PAN format')}</span>
          )}
        </div>

        {/* Aadhaar — Optional */}
        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.aadhaar_number', 'Aadhaar Number')}</Label>
          <Input
            value={form.aadhaarNumber || ''}
            onChange={(e) => setForm({ ...form, aadhaarNumber: e.target.value })}
            placeholder="1234 5678 9012"
            maxLength={12}
          />
        </div>

        {/* Voter Card (EPIC) — Optional */}
        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.voter_card', 'Voter Card (EPIC) Number')}</Label>
          <Input
            value={form.epicNo || ''}
            onChange={(e) => setForm({ ...form, epicNo: e.target.value.toUpperCase() })}
            placeholder="ABC1234567"
            maxLength={20}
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
          <CasteSelect
            value={form.caste_category || ''}
            onChange={(val) => setForm({ ...form, caste_category: typeof val === 'string' ? val : '' })}
            placeholder="Select Caste Category…"
          />
        </div>

        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.pincode', 'PIN Code')}</Label>
          <Input
            value={form.pincode || ''}
            onChange={(e) => setForm({ ...form, pincode: e.target.value })}
            placeholder="713363"
            maxLength={6}
          />
        </div>

        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.present_address', 'Present Address')}</Label>
          <Input
            value={form.present_address || ''}
            onChange={(e) => setForm({ ...form, present_address: e.target.value })}
            placeholder="Present residential address"
          />
        </div>

        <div className="space-y-3">
          <Label className="text-xs font-bold text-muted-800">{t('wizard.permanent_address', 'Permanent Address')}</Label>
          <Input
            value={form.permanent_address || ''}
            onChange={(e) => setForm({ ...form, permanent_address: e.target.value })}
            placeholder="Permanent residential address (if different from present)"
          />
        </div>

        <Button
          onClick={() => onStepChange(1)}
          disabled={
            !form.panNumber || !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.panNumber.replace(/\s/g, '')) ||
            !form.claimant_name || !form.father_husband_name || !form.gender || !form.date_of_birth
          }
          className="bg-success-600 hover:bg-success-700"
        >
          {t('wizard.btn_next', 'Next: Search & Select Plots →')}
        </Button>
      </div>
    </div>
  );
}

export default Step0Identity;
