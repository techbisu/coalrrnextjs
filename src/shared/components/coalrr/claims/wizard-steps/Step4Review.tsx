'use client';

import * as React from 'react';
import { Alert, AlertDescription } from '@/shared/components/ui/alert';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Label } from '@/shared/components/ui/label';
import { FileCheck, FileText, IndianRupee, MapPin, ShieldCheck, Eye, Loader2, CheckCircle2 } from 'lucide-react';
import { useWizard } from './FormContext';
import { formatINR } from '@/lib/utils/formatters';
import { getDisplayPlotNo } from '@/shared/utils/plot.utils';
import { cn } from '@/lib/utils';

export interface Step4ReviewProps {
  onStepChange: (step: number) => void;
  t: (key: string, vars?: any) => string;
}

export function Step4Review({ onStepChange, t }: Step4ReviewProps) {
  const { form, plotEntries, uploadedDocs, submitting, identifier } = useWizard();

  const DOC_TYPES = React.useMemo(() => {
  const base = [
    {
      key: 'LAND_LOSER_PHOTO',
      label: t('wizard.doc_photo', 'Passport Size Photograph *'),
      isMandatory: true,
    },
    {
      key: 'MAG_AFFIDAVIT',
      label: t('wizard.doc_affidavit', 'First-Class Magistrate Affidavit *'),
      isMandatory: true,
    },
    {
      key: 'BANK_PASSBOOK',
      label: t('wizard.doc_passbook', 'Bank Passbook / Cheque *'),
      isMandatory: true,
    },
    {
      key: 'LINK_DEED',
      label: t('wizard.doc_title_deed', 'Parcha / Title Deed Proof *'),
      isMandatory: true,
    },
  ];

  if (form.caste_category && form.caste_category !== 'General') {
    base.push({
      key: 'CASTE_CERTIFICATE',
      label: t('wizard.doc_caste_cert', `Caste Certificate (${form.caste_category}) *`),
      isMandatory: true,
    });
  }

  return base;
}, [t, form.caste_category]);

  return (
    <div className="space-y-3">
      <Alert className="border-success-200 bg-success-50 dark:bg-success-950/30 py-2">
        <ShieldCheck className="h-4 w-4 text-success-600" />
        <AlertDescription className="text-success-900 dark:text-success-200 text-xs">
          <strong>{t('wizard.review_title', 'Final Review Before Submission')}:</strong>{' '}
          {t('wizard.review_desc', 'Please carefully review all entered particulars below from Step 1 through Step 4 before certifying & locking your digital Form-I claim.')}
        </AlertDescription>
      </Alert>

      <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-success-600" />
            1. {t('wizard.personal_info', 'Land Loser Personal & Identity Profile')}
          </h4>
          <Button variant="ghost" size="sm" onClick={() => onStepChange(0)} className="h-6 text-xs text-success-700 hover:bg-success-50">
            Edit Profile →
          </Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
          <div>
            <span className="text-muted-foreground block text-xs">Full Name</span>
            <span className="font-semibold text-muted-900 dark:text-muted-100">{form.claimant_name || 'N/A'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Father / Husband Name</span>
            <span className="font-medium text-muted-800 dark:text-muted-200">{form.father_husband_name || 'N/A'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">PAN</span>
            <span className="font-mono font-bold text-success-800 dark:text-success-300">{form.panNumber || identifier || 'N/A'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Voter Card (EPIC)</span>
            <span className="font-mono font-bold text-muted-800 dark:text-muted-200">{form.epicNo || form.epic_no || 'N/A'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Occupation</span>
            <span className="font-medium">{form.occupation || 'N/A'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Gender / Caste Category</span>
            <span className="font-medium">{form.gender || 'N/A'} ({form.caste_category || 'General'})</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Nationality / Religion</span>
            <span className="font-medium">{form.nationality || 'Indian'} / {form.religion || 'N/A'}</span>
          </div>
          <div className="sm:col-span-2 md:col-span-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-dashed bg-muted-50/80 dark:bg-muted-900/60 p-2.5 rounded-md border text-xs">
            <div>
              <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">State</span>
              <span className="font-semibold text-muted-800 dark:text-muted-200">{form.state_name || (form.state_lgd === '19' ? 'West Bengal' : form.state_lgd) || 'N/A'}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">District</span>
              <span className="font-semibold text-muted-800 dark:text-muted-200">{form.district_name || (form.district_lgd === '704' ? 'Paschim Bardhaman' : form.district_lgd) || 'N/A'}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">Block</span>
              <span className="font-semibold text-muted-800 dark:text-muted-200">{form.block_name || (form.block_lgd === '2802' ? 'Jamuria' : form.block_lgd) || 'N/A'}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">Police Station (PS)</span>
              <span className="font-semibold text-muted-800 dark:text-muted-200">{form.ps_name || (form.ps_lgd ? `PS LGD: ${form.ps_lgd}` : 'N/A')}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">Village / Ward</span>
              <span className="font-semibold text-muted-800 dark:text-muted-200">{form.village_name || form.village_lgd || 'N/A'}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">PIN Code</span>
              <span className="font-mono font-semibold text-muted-800 dark:text-muted-200">{form.pincode || 'N/A'}</span>
            </div>
          </div>
          <div className="sm:col-span-2 md:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="bg-muted/20 p-2.5 rounded border">
              <span className="text-muted-foreground block text-xs font-semibold uppercase tracking-wider text-xs">Present Residential Address</span>
              <span className="font-medium text-muted-800 dark:text-muted-200 mt-0.5 block">{form.present_address || 'N/A'}</span>
            </div>
            <div className="bg-muted/20 p-2.5 rounded border">
              <span className="text-muted-foreground block text-xs font-semibold uppercase tracking-wider text-xs">Permanent Residential Address</span>
              <span className="font-medium text-muted-800 dark:text-muted-200 mt-0.5 block">{form.permanent_address || 'N/A'}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-success-600" />
            2. {t('wizard.plot_schedule_title', 'Land Acquisition Plot Schedule')} ({plotEntries.length}{' '}
            {t('wizard.total_plots', 'plot(s)')})
          </h4>
          <Button variant="ghost" size="sm" onClick={() => onStepChange(1)} className="h-6 text-xs text-success-700 hover:bg-success-50">
            Edit Plots →
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-success-50/60 dark:bg-success-950/40 rounded border border-success-200 text-xs">
          <div>
            <span className="text-muted-foreground">{t('wizard.total_claim_area', 'Total Claimed Land Share')}:</span>
            <strong className="font-mono text-success-800 dark:text-success-300 font-bold text-sm">
              {plotEntries.reduce((sum, p) => sum + (Number(p.own_share_acres) || 0), 0).toFixed(4)} acres
            </strong>
          </div>
          <div>
            <Badge
              variant="outline"
              className={cn(
                'text-xs font-bold font-mono ml-1',
                plotEntries.reduce((sum, p) => sum + (Number(p.own_share_acres) || 0), 0) >= 2.0
                  ? 'border-success-600 bg-success-100 text-success-800'
                  : 'border-warning-600 bg-warning-50 text-warning-900'
              )}
            >
              {plotEntries.reduce((sum, p) => sum + (Number(p.own_share_acres) || 0), 0) >= 2.0
                ? 'Form-V Employment Eligible (2.0+ acres)'
                : 'One-Time Cash Compensation (Under 2.0 acres)'}
            </Badge>
          </div>
        </div>
        <div className="overflow-x-auto rounded border border-border">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-muted/60 text-muted-foreground uppercase text-xs font-bold tracking-wider border-b">
                <th className="p-2">Sl</th>
                <th className="p-2">Mouza / LGD</th>
                <th className="p-2">Plot No</th>
                <th className="p-2">Khatian No</th>
                <th className="p-2">Total ROR Area</th>
                <th className="p-2">Own Share (Acres)</th>
                <th className="p-2">Compensation Preference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {plotEntries.map((p, idx) => (
                <tr key={idx} className="hover:bg-muted/20">
                  <td className="p-2 font-mono text-center">{idx + 1}</td>
                  <td className="p-2 font-medium">{p.mouza_name || 'Mouza'}</td>
                  <td className="p-2 font-bold font-mono text-muted-900 dark:text-muted-100">{getDisplayPlotNo(p.plot_no)}</td>
                  <td className="p-2 font-mono">{p.khatian_no || 'Kh-102'}</td>
                  <td className="p-2 font-mono">{p.total_ror_area || p.own_share_acres} ac</td>
                  <td className="p-2 font-mono font-bold text-success-700 dark:text-success-300">{p.own_share_acres} ac</td>
                  <td className="p-2">
                    {p.opted_monetary_in_lieu_of_employment ? (
                      <span className="text-xs text-warning-800 font-medium">One-Time Cash Preferred</span>
                    ) : (
                      <span className="text-xs text-success-800 font-medium">Employment Nomination</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <IndianRupee className="h-4 w-4 text-success-600" />
            3. {t('wizard.bank_details_title', 'Bank Account for Cash Compensation & Direct Payments')}
          </h4>
          <Button variant="ghost" size="sm" onClick={() => onStepChange(2)} className="h-6 text-xs text-success-700 hover:bg-success-50">
            Edit Bank →
          </Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-muted-foreground block text-xs">Bank Name</span>
            <span className="font-semibold">{form.bank_name || 'N/A'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Branch Name</span>
            <span className="font-medium">{form.bank_branch || 'N/A'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Account Number</span>
            <span className="font-mono font-bold text-muted-900 dark:text-muted-100">{form.bank_account_number || 'N/A'}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">IFSC Code</span>
            <span className="font-mono font-bold text-success-700 dark:text-success-300">{form.bank_ifsc || 'N/A'}</span>
          </div>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-success-600" />
            4. {t('wizard.statutory_declarations', 'Statutory Declarations & Answers (Questions 9 - 15)')}
          </h4>
          <Button variant="ghost" size="sm" onClick={() => onStepChange(3)} className="h-6 text-xs text-success-700 hover:bg-success-50">
            Edit Declarations →
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-2 text-xs">
          <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-medium">9. Prior compensation received from ECL or other Authority?</span>
              <div className="shrink-0 font-bold font-mono">
                {form.prior_compensation_received ? (
                  <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">{t('wizard.yes', 'YES')}</span>
                ) : (
                  <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">{t('wizard.no', 'NO')}</span>
                )}
              </div>
            </div>
            {form.prior_compensation_details && (
              <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                <span className="font-semibold text-muted-foreground block text-xs">Compensation Details:</span>
                <span className="mt-0.5 block">{form.prior_compensation_details}</span>
              </div>
            )}
          </div>

          <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-medium">11. Any part of plots included in another employment in ECL?</span>
              <div className="shrink-0 font-bold font-mono">
                {form.prior_employment_linked ? (
                  <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">{t('wizard.yes', 'YES')}</span>
                ) : (
                  <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">{t('wizard.no', 'NO')}</span>
                )}
              </div>
            </div>
            {form.prior_employment_details && (
              <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                <span className="font-semibold text-muted-foreground block text-xs">Employment Details:</span>
                <span className="mt-0.5 block">{form.prior_employment_details}</span>
              </div>
            )}
          </div>

          <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-medium">12. Plots free from any disputes / court cases with co-sharers or bargadars?</span>
              <div className="shrink-0 font-bold font-mono">
                {form.is_free_from_disputes !== false ? (
                  <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">{t('wizard.yes', 'YES')}</span>
                ) : (
                  <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">{t('wizard.no', 'NO')}</span>
                )}
              </div>
            </div>
            {form.dispute_details && (
              <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                <span className="font-semibold text-muted-foreground block text-xs">Case / Dispute Details:</span>
                <span className="mt-0.5 block">{form.dispute_details}</span>
              </div>
            )}
            {(uploadedDocs.DISPUTE_LEGAL_DOC?.[0] || form.dispute_doc_id) && (
              <div className="flex items-center justify-between gap-2 p-1.5 bg-success-50/60 dark:bg-success-950/20 border border-success-200 dark:border-success-800/60 rounded text-xs">
                <div className="flex items-center gap-1.5 truncate">
                  <FileCheck className="h-3.5 w-3.5 text-success-600 shrink-0" />
                  <span className="font-medium text-success-950 dark:text-success-200 truncate">
                    {form.dispute_doc_type || 'Clearance'}: {uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.file_name || `Doc ID: ${form.dispute_doc_id}`}
                  </span>
                </div>
                {(uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.id || form.dispute_doc_id) && (
                  <Button variant="outline" size="sm" type="button" onClick={() => window.open(`/api/files/${uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.id || form.dispute_doc_id}/download`, '_blank')} className="h-6 px-2 text-xs gap-1 border-success-600 text-success-700 hover:bg-success-50 font-semibold cursor-pointer shrink-0">
                    <Eye className="h-3 w-3" /> View
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-medium">13. Plots free from any encumbrances?</span>
              <div className="shrink-0 font-bold font-mono">
                {form.is_free_from_encumbrances !== false ? (
                  <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">{t('wizard.yes', 'YES')}</span>
                ) : (
                  <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">{t('wizard.no', 'NO')}</span>
                )}
              </div>
            </div>
            {form.encumbrance_details && (
              <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                <span className="font-semibold text-muted-foreground block text-xs">Encumbrance Details:</span>
                <span className="mt-0.5 block">{form.encumbrance_details}</span>
              </div>
            )}
          </div>

          <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-medium">14. Able to handover peaceful & encumbrance-free possession to ECL?</span>
              <div className="shrink-0 font-bold font-mono">
                {form.can_handover_possession !== false ? (
                  <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">{t('wizard.yes', 'YES')}</span>
                ) : (
                  <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">{t('wizard.no', 'NO')}</span>
                )}
              </div>
            </div>
            {form.possession_handover_reasons && (
              <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                <span className="font-semibold text-muted-foreground block text-xs">Possession Reasons:</span>
                <span className="mt-0.5 block">{form.possession_handover_reasons}</span>
              </div>
            )}
          </div>

          <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-medium">15. Agreed to accept One-Time Cash Compensation in lieu of employment?</span>
              <div className="shrink-0 font-bold font-mono">
                {form.opted_monetary_in_lieu_of_employment ? (
                  <span className="text-warning-800 bg-warning-50 px-2 py-0.5 rounded border border-warning-200">{t('wizard.yes', 'YES')} (Accept One-Time Cash)</span>
                ) : (
                  <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">{t('wizard.no', 'NO')} (Prefer Employment Nomination via Form-V)</span>
                )}
              </div>
            </div>
            {form.monetary_opt_reason && (
              <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                <span className="font-semibold text-muted-foreground block text-xs">Preference Reason:</span>
                <span className="mt-0.5 block">{form.monetary_opt_reason}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <FileCheck className="h-4 w-4 text-success-600" />
            5. {t('wizard.documents_title', 'Attached Self-Attested Mandatory Documents')} (
            {DOC_TYPES.reduce((sum, type) => sum + (uploadedDocs[type.key]?.length || 0), 0)}{' '}
            file(s))
          </h4>
          <Button variant="ghost" size="sm" onClick={() => onStepChange(3)} className="h-6 text-xs text-success-700 hover:bg-success-50">
            Manage Files →
          </Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {DOC_TYPES.map((type) => {
            const docs = uploadedDocs[type.key] || [];
            const doc = docs[0];
            return (
              <div key={type.key} className="p-2 rounded border bg-muted/20 flex items-center justify-between">
                <div className="flex items-center gap-2 truncate pr-2">
                  <CheckCircle2 className={cn('h-4 w-4 shrink-0', doc ? 'text-success-600' : 'text-muted-foreground')} />
                  <span className="font-medium truncate">{type.label}</span>
                </div>
                {doc ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => { if (doc.id) { window.open(`/api/files/${doc.id}/download`, '_blank'); } else { window.open(`/api/files/download/${doc.file_name}`, '_blank'); } }} className="h-6 text-xs font-mono border-success-600 text-success-700 hover:bg-success-50 gap-1 px-2 shrink-0"><Eye className="h-3 w-3" /> View</Button>
                ) : (
                  <span className="text-xs text-destructive-600 font-mono italic shrink-0">Not Attached</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-lg border-2 border-success-600/40 bg-success-50/40 p-4 space-y-2">
        <Label className="flex items-start gap-2.5 cursor-pointer">
          <input type="checkbox" checked={form.certified_accurate} onChange={(e) => { const { setForm } = useWizard(); setForm({ ...form, certified_accurate: e.target.checked }); }} className="mt-1 h-4 w-4 rounded border-border text-success-600 accent-emerald-600" />
          <span className="text-xs text-muted-800 leading-relaxed font-medium">
            <strong>{t('wizard.cert_title')}:</strong> {t('wizard.cert_text')}
          </span>
        </Label>
      </div>

      {submitting && (
        <div className="flex items-center justify-center gap-2 rounded-lg bg-warning-50 px-3 py-6 text-warning-800 dark:bg-warning-950/30">
          <Loader2 className="h-5 w-5 animate-spin" />
          {t('wizard.submitting', 'Submitting Form-I Claim — please do not refresh…')}
        </div>
      )}
    </div>
  );
}

export default Step4Review;
