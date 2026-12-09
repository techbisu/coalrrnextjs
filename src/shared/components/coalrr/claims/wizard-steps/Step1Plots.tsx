'use client';

import * as React from 'react';
import { MapPin, Search, Loader2, Eye, Trash2 } from 'lucide-react';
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
  const {
    plotEntries,
    setPlotEntries,
    fetchedPlots,
    filteredPlots,
    isFetchingPlots,
    handleSelectPlotFromSearch,
    removePlotEntry,
    plotFilterNotification,
    setPlotFilterNotification,
    plotFilterState,
    setPlotFilterState,
    plotFilterDistrict,
    setPlotFilterDistrict,
    plotFilterBlock,
    setPlotFilterBlock,
    plotFilterMouza,
    setPlotFilterMouza,
    plotSearchQuery,
    setPlotSearchQuery,
  } = useWizard();

  const [debouncedQuery, setDebouncedQuery] = React.useState('');

  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(plotSearchQuery.trim()), 300);
    return () => clearTimeout(timer);
  }, [plotSearchQuery]);

  const isSearchActive = debouncedQuery.length >= 1 || Boolean(plotFilterState || plotFilterDistrict || plotFilterBlock || plotFilterMouza || plotFilterNotification);
  const canProceed = plotEntries.length > 0;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-semibold flex items-center gap-2">
          <MapPin className="h-5 w-5 text-success-600" />
          {t('wizard.plot_schedule_title', 'Step 2: Search & Select Approved Plots (PAF Register)')}
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          {t('wizard.plot_schedule_desc', 'Search the PAF register by location or plot number. Select registered plots to add to your claim schedule. Plots already in your schedule appear below — remove any you do not wish to claim.')}
        </p>
      </div>

      <div className="rounded-lg border bg-card p-4 space-y-3 border-success-500/30 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-2">
          <div className="flex items-center gap-2 text-xs font-bold text-success-900 dark:text-success-300 uppercase tracking-wider">
            <Search className="h-4 w-4 text-success-600" />
            {t('wizard.master_location_filter', 'PAF Register — Master Location Filter')}
          </div>
          {isSearchActive && (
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
            <span>{t('wizard.fetching_plots', 'Fetching approved plot & share registry records from PAF register...')}</span>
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
          <Field label={t('wizard.filter_block', '3. Block / Mouza (Master)')} required>
            <MouzaSelect
              blockLgd={plotFilterBlock}
              value={plotFilterMouza}
              disabled={!plotFilterBlock}
              onChange={(val) => {
                const v = Array.isArray(val) ? val[0] || '' : val || '';
                setPlotFilterMouza(v === 'ALL' ? '' : v);
              }}
              placeholder="— Select Mouza —"
            />
          </Field>
        </div>

        <div className="space-y-2">
          <Field label={t('wizard.filter_search', 'Plot Number / Khatian Search')}>
            <Input
              value={plotSearchQuery}
              onChange={(e) => setPlotSearchQuery(e.target.value)}
              placeholder="Search plot number, khatian, or owner name…"
            />
          </Field>
        </div>
      </div>

      {filteredPlots.length > 0 && (
        <div className="rounded-lg border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between border-b pb-2 mb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-success-600" />
              {t('wizard.available_plots', 'Available PAF Register Plots')} ({filteredPlots.length})
            </h4>
          </div>

          <div className="overflow-x-auto rounded border border-border">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-muted/60 text-muted-foreground uppercase text-xs font-bold tracking-wider border-b">
                  <th className="p-2">Plot No</th>
                  <th className="p-2">Mouza</th>
                  <th className="p-2">Khatian No</th>
                  <th className="p-2">Area (ac)</th>
                  <th className="p-2">Share (ac)</th>
                  <th className="p-2 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPlots.map((plot: any) => {
                  const alreadyAdded = plotEntries.some(
                    (p: any) => p.plot_id === plot.id || p.plot_no === plot.plot_no
                  );
                  const cleanNo = plot.plot_no || plot.plot_number || '—';
                  const area = plot.area_acres || plot.total_ror_area || 0;
                  const share = plot.share_acres || area;
                  return (
                    <tr key={plot.id} className="hover:bg-muted/20">
                      <td className="p-2 font-medium font-mono">{cleanNo}</td>
                      <td className="p-2">{plot.mouza || '—'}</td>
                      <td className="p-2 font-mono">{plot.khatian_no || '—'}</td>
                      <td className="p-2 font-mono">{area} ac</td>
                      <td className="p-2 font-mono">{share} ac</td>
                      <td className="p-2 text-center">
                        {alreadyAdded ? (
                          <Badge variant="secondary" className="text-xs">
                            Already in Schedule
                          </Badge>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => handleSelectPlotFromSearch(plot)}
                            className="h-8 px-2 text-xs bg-success-600 hover:bg-success-700 text-white"
                          >
                            Add
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {plotEntries.length > 0 && (
        <div className="rounded-lg border bg-card p-4 shadow-2xs border-success-200/50">
          <div className="flex items-center justify-between border-b pb-2 mb-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-success-800 dark:text-success-300 flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-success-600" />
              {t('wizard.claim_schedule', 'Your Claim Schedule — PAF Register Selections')}
            </h4>
            <Badge variant="success" className="text-xs">
              {plotEntries.length} plot(s)
            </Badge>
          </div>

          <div className="overflow-x-auto rounded border border-border">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-success-50/60 text-success-900 uppercase text-xs font-bold tracking-wider border-b">
                  <th className="p-2">Sl</th>
                  <th className="p-2">Plot No</th>
                  <th className="p-2">Mouza</th>
                  <th className="p-2">Khatian No</th>
                  <th className="p-2">Share (ac)</th>
                  <th className="p-2 text-right">Own Share</th>
                  <th className="p-2 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {plotEntries.map((p: any, idx: number) => {
                  const share = Number(p.own_share_acres || p.share_acres || 0);
                  return (
                    <tr key={idx} className="hover:bg-muted/20">
                      <td className="p-2 font-mono text-center">{idx + 1}</td>
                      <td className="p-2 font-medium font-mono">{p.plot_no || '—'}</td>
                      <td className="p-2">{p.mouza_name || p.mouza || '—'}</td>
                      <td className="p-2 font-mono">{p.khatian_no || '—'}</td>
                      <td className="p-2 font-mono">{p.total_ror_area || '—'}</td>
                      <td className="p-2 font-mono font-bold text-success-700 dark:text-success-300 text-right">
                        {share.toFixed(4)} ac
                      </td>
                      <td className="p-2 text-center">
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => removePlotEntry(idx)}
                          className="h-8 px-2 text-xs"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-3 p-3 bg-success-50 rounded border border-success-100">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-success-800">{t('wizard.total_claimed_area', 'Total Claimed Share')}:</span>
              <span className="font-bold text-success-900">
                {plotEntries.reduce((sum: number, p: any) => sum + Number(p.own_share_acres || p.share_acres || 0), 0).toFixed(4)} ac
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-between">
        {canProceed ? (
          <Button
            onClick={() => onStepChange(2)}
            className="bg-success-600 hover:bg-success-700"
          >
            {t('wizard.btn_next', 'Next: Documents & Declarations →')}
          </Button>
        ) : (
          <Button
            disabled
            className="bg-muted hover:bg-muted text-muted-foreground"
          >
            {t('wizard.btn_next_disabled', 'Select at least one plot to continue')}
          </Button>
        )}
      </div>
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
