'use client';

import * as React from 'react';
import { MapPin, Search, Loader2, Eye } from 'lucide-react';
import { SectionCard, DataTable } from '@/shared/components/coalrr';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { StateSelect, DistrictSelect, MouzaSelect } from '@/shared/components/coalrr/selects';
import { useWizard } from './FormContext';
import { formatINR } from '@/lib/utils/formatters';
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages';

export interface Step1PlotsProps {
  onStepChange: (step: number) => void;
  t: (key: string, vars?: any) => string;
}

export function Step1Plots({ onStepChange, t }: Step1PlotsProps) {
  const { form, setForm, plotEntries, setPlotEntries } = useWizard();

  const [plotFilterState, setPlotFilterState] = React.useState('');
  const [plotFilterDistrict, setPlotFilterDistrict] = React.useState('');
  const [plotFilterBlock, setPlotFilterBlock] = React.useState('');
  const [plotFilterMouza, setPlotFilterMouza] = React.useState('');
  const [plotSearchQuery, setPlotSearchQuery] = React.useState('');
  const [plotFilterNotification, setPlotFilterNotification] = React.useState('');
  const [isFetchingPlots, setIsFetchingPlots] = React.useState(false);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold flex items-center gap-2">
          <MapPin className="h-5 w-5 text-success-600" />
          {t('wizard.plot_schedule_title', 'Step 2: Search & Select Approved Plots (Master Location Filter)')}
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t('wizard.plot_schedule_desc', 'Filter by State, District, Block, and Mouza or directly search by Plot Number / Khatian Number. If share registry records are already present, choose your registered share slice from the dropdown.')}
        </p>
      </div>

      <div className="rounded-lg border bg-card p-4 space-y-3 border-success-500/30 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-2">
          <div className="flex items-center gap-2 text-xs font-bold text-success-900 dark:text-success-300 uppercase tracking-wider">
            <Search className="h-4 w-4 text-success-600" />
            {t('wizard.master_location_filter', 'Master Location Hierarchy & Plot Discovery')}
          </div>
          {(plotFilterNotification || plotFilterState || plotFilterDistrict || plotFilterBlock || plotFilterMouza || plotSearchQuery) && (
            <Button type="button" variant="ghost" size="sm" onClick={() => {
              setPlotFilterNotification('');
              setPlotFilterState('');
              setPlotFilterDistrict('');
              setPlotFilterBlock('');
              setPlotFilterMouza('');
              setPlotSearchQuery('');
            }} className="h-6 text-xs text-success-800 hover:bg-success-50">
              {t('wizard.clear_filters', 'Clear Filters')}
            </Button>
          )}
        </div>

        {isFetchingPlots && (
          <div className="flex items-center gap-2 p-2.5 rounded-md bg-info-50 dark:bg-info-950/50 border border-info-200 dark:border-info-800 text-info-900 dark:text-info-200 text-xs animate-pulse">
            <Loader2 className="h-4 w-4 animate-spin text-info-600" />
            <span>{t('wizard.fetching_plots', 'Fetching approved plot & share registry records from database...')}</span>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label={t('wizard.filter_state', '1. State (Master)')} required>
            <StateSelect
              value={plotFilterState}
              onChange={(val) => {
                const v = Array.isArray(val) ? val[0] || '' : val || '';
                setPlotFilterState(v === 'ALL' ? '' : v);
                setPlotFilterDistrict('');
                setPlotFilterBlock('');
                setPlotFilterMouza('');
              }}
              placeholder="— Select State —"
            />
          </Field>
          <Field label={t('wizard.filter_district', '2. District (Master)')} required>
            <DistrictSelect
              stateLgd={plotFilterState}
              value={plotFilterDistrict}
              disabled={!plotFilterState}
              onChange={(val) => {
                const v = Array.isArray(val) ? val[0] || '' : val || '';
                setPlotFilterDistrict(v === 'ALL' ? '' : v);
                setPlotFilterBlock('');
                setPlotFilterMouza('');
              }}
              placeholder="— Select District —"
            />
          </Field>
        </div>
      </div>

      <Button
        onClick={() => onStepChange(2)}
        disabled={!form.bank_account_number || !form.bank_ifsc}
        className="bg-success-600 hover:bg-success-700"
      >
        {t('wizard.btn_next', 'Next: Documents & Declarations →')}
      </Button>
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1 h-5">
        <span>{label}</span>
        {required && <span className="text-destructive font-bold text-xs leading-none">*</span>}
      </Label>
      {children}
    </div>
  );
}

export default Step1Plots;
