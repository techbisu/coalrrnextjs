'use client';

import * as React from 'react';
import { SectionCard } from '@/shared/components/coalrr';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { FileCheck, Eye, ShieldCheck } from 'lucide-react';
import { useWizard } from './FormContext';
import { cn } from '@/lib/utils';

export interface Step3DocumentsProps {
  onStepChange: (step: number) => void;
  t: (key: string, vars?: any) => string;
}

export function Step3Documents({ onStepChange, t }: Step3DocumentsProps) {
  const { form, uploadedDocs, setUploadedDocs } = useWizard();

  const DOC_TYPES = React.useMemo(() => {
    const base = [
      { key: 'LAND_LOSER_PHOTO', label: t('wizard.doc_photo', 'Passport Size Photograph *'), isMandatory: true },
      { key: 'MAG_AFFIDAVIT', label: t('wizard.doc_affidavit', 'First-Class Magistrate Affidavit *'), isMandatory: true },
      { key: 'BANK_PASSBOOK', label: t('wizard.doc_passbook', 'Bank Passbook / Cheque *'), isMandatory: true },
      { key: 'LINK_DEED', label: t('wizard.doc_title_deed', 'Parcha / Title Deed Proof *'), isMandatory: true },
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
      <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-success-600" />
            4. {t('wizard.statutory_declarations', 'Statutory Declarations & Answers (Questions 9 - 15)')}
          </h4>
          <Button variant="ghost" size="sm" onClick={() => onStepChange(2)} className="h-6 text-xs text-success-700 hover:bg-success-50">
            Back to Bank →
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

      {/* Document Upload Section */}
      <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs border-success-200/50">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-success-800 dark:text-success-300 flex items-center gap-1.5">
            <FileCheck className="h-4 w-4 text-success-600" />
            5. {t('wizard.documents_title', 'Attached Self-Attested Mandatory Documents')}
          </h4>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {DOC_TYPES.map((type) => {
            const docs = uploadedDocs[type.key] || [];
            const doc = docs[0];
            const isMandatory = type.isMandatory !== false;
            return (
              <div key={type.key} className="p-2.5 rounded border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <FileCheck className={cn('h-4 w-4 shrink-0', doc ? 'text-success-600' : 'text-muted-foreground')} />
                  <span className="font-medium truncate">{type.label}{isMandatory && ' *'}</span>
                </div>
                <div className="flex items-center gap-1 w-full sm:w-auto">
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    className="sr-only block w-full text-sm text-muted-foreground cursor-pointer"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadedDocs((prev) => ({
                        ...prev,
                        [type.key]: [{ id: file.name, file_name: file.name, file }],
                      }));
                    }}
                  />
                  <Button
                    variant={doc ? 'outline' : 'default'}
                    size="sm"
                    onClick={() => (document.getElementById(`file-upload-${type.key}`) as HTMLInputElement)?.click()}
                    className={`w-full sm:w-auto text-xs ${doc ? 'border-success-600 text-success-700 hover:bg-success-50' : 'bg-success-600 hover:bg-success-700 text-white'}`}
                  >
                    {doc ? 'Change' : 'Upload'}
                  </Button>
                </div>
                {doc && (
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <span className="font-mono text-xs text-muted-foreground truncate">{doc.file_name}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => window.open(`/api/files/${doc.id}/download`, '_blank')}
                      className="h-6 px-2 text-xs gap-1 border-success-600 text-success-700 hover:bg-success-50 font-semibold cursor-pointer shrink-0"
                    >
                      <Eye className="h-3 w-3" /> View
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default Step3Documents;
