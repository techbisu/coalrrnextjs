'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { SectionCard, DataTable, StateBadge, StatTile } from '@/shared/components/coalrr';
import type { Column } from '@/shared/components/coalrr';
import { formatINR } from '@/lib/utils/formatters';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Badge } from '@/shared/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Download, RefreshCw, Search, ShieldCheck, MapPin, Users, Briefcase, Home, ChevronRight, FileSpreadsheet, Coins, CheckCircle2, LandPlot } from 'lucide-react';
import { useAppTranslation } from '@/localization/hooks/useAppTranslation';
import { LandPurchaseTallyRow, LandPurchaseTallyKPI } from '@/modules/land-acquisition/interfaces/ILandPurchaseTallyRepository';
import { 
  formatPlotHumanReadable, 
  getPlotTypeLabel, 
  formatKhatianHumanReadable, 
  formatMouzaWithJl 
} from '@/shared/utils/plot.utils';

interface ApiResponse {
  success: boolean;
  data: LandPurchaseTallyRow[];
  kpi: LandPurchaseTallyKPI;
  total: number;
  limit: number;
  offset: number;
}

export function LandPurchaseTallyView() {
  const t = useAppTranslation('land_purchase_tally');

  const [search, setSearch] = React.useState('');
  const [financialStatus, setFinancialStatus] = React.useState<string>('ALL');
  const [employmentStatus, setEmploymentStatus] = React.useState<string>('ALL');
  const [selectedProposalId, setSelectedProposalId] = React.useState<string>('');
  const [page, setPage] = React.useState(0);
  const pageSize = 50;

  // Fetch proposals for filtering
  const { data: proposalsData } = useQuery({
    queryKey: ['proposals-list'],
    queryFn: async () => {
      const res = await fetch('/api/proposals');
      if (!res.ok) return [];
      const json = await res.json();
      return json?.data || json || [];
    },
  });

  // Fetch tally report
  const { data: reportData, isLoading, refetch, isFetching } = useQuery<ApiResponse>({
    queryKey: ['land-purchase-tally', selectedProposalId, financialStatus, employmentStatus, search, page],
    queryFn: async () => {
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(page * pageSize),
      });

      if (selectedProposalId && selectedProposalId !== 'ALL') {
        params.append('proposalId', selectedProposalId);
      }
      if (financialStatus && financialStatus !== 'ALL') {
        params.append('financialStatus', financialStatus);
      }
      if (employmentStatus && employmentStatus !== 'ALL') {
        params.append('employmentStatus', employmentStatus);
      }
      if (search.trim()) {
        params.append('search', search.trim());
      }

      const res = await fetch(`/api/land-acquisition/tally-report?${params.toString()}`);
      if (!res.ok) {
        throw new Error('Failed to fetch land purchase tally report');
      }
      return res.json();
    },
  });

  const rows = reportData?.data || [];
  const kpi = reportData?.kpi || {
    totalPlots: 0,
    totalAcquiredAcres: 0,
    totalAwardDetermined: 0,
    totalDisbursedAmount: 0,
    undisbursedBalance: 0,
    employmentAppointedCount: 0,
    moneyInLieuCount: 0,
    rnrTotalCashAwarded: 0,
  };

  const handleExportCsv = () => {
    const params = new URLSearchParams({ format: 'csv' });
    if (selectedProposalId && selectedProposalId !== 'ALL') params.append('proposalId', selectedProposalId);
    if (financialStatus && financialStatus !== 'ALL') params.append('financialStatus', financialStatus);
    if (employmentStatus && employmentStatus !== 'ALL') params.append('employmentStatus', employmentStatus);
    if (search.trim()) params.append('search', search.trim());

    window.open(`/api/land-acquisition/tally-report?${params.toString()}`, '_blank');
  };

  const columns: Column<LandPurchaseTallyRow>[] = [
    {
      key: 'cadastre',
      header: t('columns.cadastre', 'Cadastral Parcel'),
      sortable: true,
      render: (r) => {
        const formattedPlot = formatPlotHumanReadable({
          plotTy: r.plot_ty,
          fallbackPlotNo: r.plot_no,
          bataNo: r.bata_no,
          mouzaLgd: r.mouza_lgd,
        });
        const plotTypeLabel = getPlotTypeLabel(r.plot_ty);
        const mouzaWithJl = formatMouzaWithJl(r.mouza_name, r.jl_no);

        return (
          <div className="flex flex-col gap-1 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
              <span className="font-mono text-sm tracking-tight text-blue-900 dark:text-blue-200">
                Plot {formattedPlot}
              </span>
              <Badge variant="outline" className="text-[10px] font-semibold px-1.5 py-0 bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300">
                {plotTypeLabel}
              </Badge>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {mouzaWithJl}
              </span>
            </div>
            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
              <span>Acquired: </span>
              <strong className="text-slate-900 dark:text-slate-100">
                {Number(r.plot_acquired_acres).toFixed(4)} Ac
              </strong>
              <span className="text-slate-400 ml-1">
                (RoR: {Number(r.plot_gross_ror_acres).toFixed(4)} Ac)
              </span>
            </div>
          </div>
        );
      },
    },
    {
      key: 'ownership',
      header: t('columns.ownership', 'Ownership & Khatian'),
      render: (r) => {
        const formattedKhatian = r.khatian_no 
          ? formatKhatianHumanReadable({
              khatianNo: r.khatian_no,
              khatianType: r.khatian_type,
              mouzaLgd: r.mouza_lgd,
            })
          : 'Kh: Unrecorded';

        return (
          <div className="flex flex-col gap-1 text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{r.landowner_name || 'Unclaimed / Govt Land'}</span>
              {r.owner_type && (
                <Badge variant="secondary" className="text-[9px] px-1 py-0 uppercase">
                  {r.owner_type}
                </Badge>
              )}
            </div>
            <div className="text-[11px] flex items-center gap-1.5 flex-wrap">
              <span className="font-mono font-medium text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 px-1.5 py-0.5 rounded border border-indigo-200/50">
                {formattedKhatian}
              </span>
              {r.legal_share_acres !== null && (
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  • Legal Share: <strong>{Number(r.legal_share_acres).toFixed(4)} Ac</strong>
                </span>
              )}
            </div>
            {r.pan_last4 && (
              <div className="text-[10px] font-mono text-slate-500">
                PAN: ••••••{r.pan_last4}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: 'compensation',
      header: t('columns.compensation', 'Compensation Award (M4)'),
      render: (r) => (
        <div className="flex flex-col gap-0.5 text-xs">
          <div className="font-semibold text-emerald-700 dark:text-emerald-400">
            {formatINR(r.total_award_determined)}
          </div>
          <div className="text-[11px] text-slate-500">
            Land: {formatINR(r.award_land_value)} | Solatium: {formatINR(r.award_solatium)}
          </div>
          {r.monetary_in_lieu_flag && (
            <Badge variant="secondary" className="text-[10px] w-fit px-1 py-0 bg-amber-50 text-amber-800 border-amber-200">
              Monetary in Lieu
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'disbursement',
      header: t('columns.disbursement', 'Cash Disbursed (M8)'),
      render: (r) => {
        let badgeColor = 'bg-slate-100 text-slate-700';
        if (r.financial_tally_status === 'FULLY_DISBURSED') badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-300';
        else if (r.financial_tally_status === 'PARTIALLY_DISBURSED') badgeColor = 'bg-amber-100 text-amber-800 border-amber-300';
        else if (r.financial_tally_status === 'AWARDED_PENDING_PAYMENT') badgeColor = 'bg-blue-100 text-blue-800 border-blue-300';

        return (
          <div className="flex flex-col gap-0.5 text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              {formatINR(r.total_disbursed_amount)}
            </div>
            {r.undisbursed_balance > 0 && (
              <div className="text-[11px] text-red-600 font-mono">
                Bal: {formatINR(r.undisbursed_balance)}
              </div>
            )}
            <Badge variant="outline" className={`text-[10px] w-fit px-1.5 py-0 ${badgeColor}`}>
              {r.financial_tally_status.replace(/_/g, ' ')}
            </Badge>
          </div>
        );
      },
    },
    {
      key: 'employment',
      header: t('columns.employment', 'Colliery Employment (M10)'),
      render: (r) => {
        if (r.employment_tally_status === 'JOB_APPOINTED') {
          return (
            <div className="flex flex-col gap-0.5 text-xs">
              <Badge variant="outline" className="w-fit text-[10px] bg-emerald-50 text-emerald-800 border-emerald-300">
                <Briefcase className="w-3 h-3 mr-1 inline" />
                APPOINTED
              </Badge>
              <div className="font-medium text-slate-800 dark:text-slate-200">
                {r.emp_nominee_name}
              </div>
              <div className="text-[10px] font-mono text-slate-500">
                {r.emp_job_serial_code}
              </div>
            </div>
          );
        }

        if (r.employment_tally_status === 'MONEY_IN_LIEU_EXHAUSTED') {
          return (
            <Badge variant="secondary" className="text-[10px] bg-slate-100 text-slate-600">
              XOR Burned (Cash Chosen)
            </Badge>
          );
        }

        if (r.employment_tally_status === 'EMPLOYMENT_IN_PROCESS') {
          return (
            <div className="flex flex-col gap-0.5 text-xs text-amber-700">
              <Badge variant="outline" className="text-[10px] bg-amber-50 border-amber-300">
                In Review
              </Badge>
              <span>{r.emp_nominee_name}</span>
            </div>
          );
        }

        return <span className="text-slate-400 text-xs">None</span>;
      },
    },
    {
      key: 'rnr',
      header: t('columns.rnr', 'R&R Resettlement (M7)'),
      render: (r) => (
        <div className="flex flex-col gap-0.5 text-xs">
          {r.rnr_cash_awarded > 0 && (
            <div className="font-medium text-slate-800 dark:text-slate-200">
              Grants: {formatINR(r.rnr_cash_awarded)}
            </div>
          )}
          {r.rnr_colony_plot_ref ? (
            <div className="flex items-center gap-1 text-[11px] text-indigo-700 dark:text-indigo-400">
              <Home className="w-3 h-3" />
              <span>Plot: {r.rnr_colony_plot_ref}</span>
              {r.rnr_colony_name && <span>({r.rnr_colony_name})</span>}
            </div>
          ) : (
            <span className="text-slate-400 text-[11px]">No colony plot</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6 p-6">
      {/* ─── Header Section ────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {t('title', 'Land Purchase Tally & Benefit Reconciliation')}
            </h1>
            <Badge variant="outline" className="bg-emerald-50 text-emerald-800 border-emerald-300 text-xs flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              BR-53 SSoT Verified
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {t('description', 'Statutory land parcel purchase tally matching acquired acreage, monetary awards, released disbursements, colliery employment, and R&R grants without duplication.')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{t('actions.refresh', 'Refresh')}</span>
          </Button>

          <Button
            variant="default"
            size="sm"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{t('actions.export_csv', 'Export CSV')}</span>
          </Button>
        </div>
      </div>

      {/* ─── KPI Stat Tiles (Pre-Aggregated Zero Cartesian Multiplier) ───── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatTile
          label={t('kpi.total_plots', 'Survey Plots Acquired')}
          value={kpi.totalPlots}
          sublabel={`${Number(kpi.totalAcquiredAcres).toFixed(4)} Acres Total`}
          icon={LandPlot}
          accent="violet"
        />
        <StatTile
          label={t('kpi.total_award', 'Total Statutory Award')}
          value={formatINR(kpi.totalAwardDetermined)}
          sublabel="Determined under M4"
          icon={Coins}
          accent="amber"
        />
        <StatTile
          label={t('kpi.total_disbursed', 'Cash Disbursed')}
          value={formatINR(kpi.totalDisbursedAmount)}
          sublabel={`Bal: ${formatINR(kpi.undisbursedBalance)}`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatTile
          label={t('kpi.employment_rnr', 'Jobs & Resettlement')}
          value={`${kpi.employmentAppointedCount} Jobs`}
          sublabel={`Grants: ${formatINR(kpi.rnrTotalCashAwarded)}`}
          icon={Briefcase}
          accent="teal"
        />
      </div>

      {/* ─── Filter Bar & Controls ─────────────────────────────────────── */}
      <SectionCard title={t('filters.title', 'Cadastral & Reconciliation Filters')}>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2">
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              {t('filters.proposal', 'Proposal')}
            </label>
            <Select value={selectedProposalId || 'ALL'} onValueChange={setSelectedProposalId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="All Proposals" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Proposals</SelectItem>
                {(proposalsData || []).map((p: any, idx: number) => {
                  const pid = String(p.id || p.proposal_id || `prop-${idx}`);
                  const plabel = p.schedule_code || p.proposal_no || p.projectName || pid;
                  return (
                    <SelectItem key={pid} value={pid}>
                      {plabel}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              {t('filters.financial_status', 'Financial Status')}
            </label>
            <Select value={financialStatus} onValueChange={setFinancialStatus}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Financial Statuses</SelectItem>
                <SelectItem value="FULLY_DISBURSED">Fully Disbursed</SelectItem>
                <SelectItem value="PARTIALLY_DISBURSED">Partially Disbursed</SelectItem>
                <SelectItem value="AWARDED_PENDING_PAYMENT">Awarded (Pending Payment)</SelectItem>
                <SelectItem value="UNCLAIMED_OR_PRE_AWARD">Unclaimed / Pre-Award</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              {t('filters.employment_status', 'Employment Benefit')}
            </label>
            <Select value={employmentStatus} onValueChange={setEmploymentStatus}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="All Employment Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Employment Statuses</SelectItem>
                <SelectItem value="JOB_APPOINTED">Job Appointed</SelectItem>
                <SelectItem value="MONEY_IN_LIEU_EXHAUSTED">Money in Lieu (Burned)</SelectItem>
                <SelectItem value="EMPLOYMENT_IN_PROCESS">In Process</SelectItem>
                <SelectItem value="NO_EMPLOYMENT_CLAIM">No Claim</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              {t('filters.search', 'Search Plot / Owner / Nominee')}
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Plot, Khatian, Owner name..."
                className="h-9 text-xs pl-8"
              />
            </div>
          </div>
        </div>
      </SectionCard>

      {/* ─── Deduplicated Master Tally Table ───────────────────────────── */}
      <SectionCard
        title={t('table.title', 'Deduplicated Land Purchase & Benefit Register')}
        action={
          <Badge variant="secondary" className="font-mono text-xs">
            {reportData?.total || 0} Records
          </Badge>
        }
      >
        <div className="mt-2">
          <DataTable<LandPurchaseTallyRow>
            columns={columns}
            data={rows}
            getRowId={(r) => `${r.schedule_id}_${r.plot_no}_${r.share_reg_id || 'unclaimed'}`}
            loading={isLoading}
            emptyMessage={t('table.empty', 'No matching land purchase tally records found.')}
          />
        </div>

        {/* Pagination controls */}
        {reportData && reportData.total > pageSize && (
          <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
            <div>
              Showing {page * pageSize + 1} to {Math.min((page + 1) * pageSize, reportData.total)} of {reportData.total} entries
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                className="h-8 text-xs"
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => p + 1)}
                disabled={(page + 1) * pageSize >= reportData.total}
                className="h-8 text-xs"
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
