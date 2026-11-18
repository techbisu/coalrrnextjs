import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { withRequestContext } from '@/app/api/_server';
import { getLandPurchaseTallyReportUseCase } from '@/infrastructure/di/modules/land.di';
import { LandPurchaseTallyFilter } from '@/modules/land-acquisition/interfaces/ILandPurchaseTallyRepository';
import { 
  formatPlotHumanReadable, 
  getPlotTypeLabel, 
  formatKhatianHumanReadable, 
  formatMouzaWithJl 
} from '@/shared/utils/plot.utils';

export async function GET(request: NextRequest) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi('proposal.view');
    if (!auth.success) return auth.response;

    try {
      const url = new URL(request.url);
      const proposalId = url.searchParams.get('proposalId') || undefined;
      const projCd = url.searchParams.get('projCd') || undefined;
      const mouzaLgdParam = url.searchParams.get('mouzaLgd');
      const mouzaLgd = mouzaLgdParam ? Number(mouzaLgdParam) : undefined;
      const financialStatus = url.searchParams.get('financialStatus') || undefined;
      const employmentStatus = url.searchParams.get('employmentStatus') || undefined;
      const search = url.searchParams.get('search') || undefined;
      const format = url.searchParams.get('format') || 'json';
      const limit = url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : (format === 'csv' ? 1000 : 100);
      const offset = url.searchParams.get('offset') ? Number(url.searchParams.get('offset')) : 0;

      const filter: LandPurchaseTallyFilter = {
        proposalId,
        projCd,
        mouzaLgd,
        financialStatus,
        employmentStatus,
        search,
        limit,
        offset,
      };

      const result = await getLandPurchaseTallyReportUseCase.execute(filter);
      if (result.isFailure) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }

      const report = result.value;

      if (format === 'csv') {
        const headers = [
          'Proposal No',
          'Project Code',
          'Mouza',
          'JL No',
          'Mouza with JL',
          'Formatted Plot No',
          'Plot Type',
          'Raw Plot No',
          'Bata No',
          'Gross RoR (Ac)',
          'Acquired Area (Ac)',
          'Annexure State',
          'Plot Status',
          'Formatted Khatian No',
          'Khatian Type',
          'Raw Khatian No',
          'Share (Ac)',
          'Owner Name',
          'Owner Type',
          'PAN (Last 4)',
          'Land Value (INR)',
          'Asset Value (INR)',
          'Solatium (INR)',
          'Escalation (INR)',
          'Total Award (INR)',
          'Monetary in Lieu',
          'Disbursed Amount (INR)',
          'Undisbursed Balance (INR)',
          'Disbursement Orders',
          'Employment Code',
          'Job Serial',
          'Nominee Name',
          'Employment State',
          'R&R Cash (INR)',
          'Colony Plot Ref',
          'Colony Name',
          'Financial Status',
          'Employment Status',
        ];

        const csvLines = [headers.join(',')];

        for (const r of report.rows) {
          const formattedPlot = formatPlotHumanReadable({
            plotTy: r.plot_ty,
            fallbackPlotNo: r.plot_no,
            bataNo: r.bata_no,
            mouzaLgd: r.mouza_lgd,
          });
          const plotTypeLabel = getPlotTypeLabel(r.plot_ty);
          const mouzaWithJl = formatMouzaWithJl(r.mouza_name, r.jl_no);
          const formattedKhatian = r.khatian_no
            ? formatKhatianHumanReadable({
                khatianNo: r.khatian_no,
                khatianType: r.khatian_type,
                mouzaLgd: r.mouza_lgd,
              })
            : '';
          const khatianTypeLabel = r.khatian_type ? getPlotTypeLabel(r.khatian_type) : '';

          const row = [
            `"${r.proposal_no || ''}"`,
            `"${r.proj_cd || ''}"`,
            `"${r.mouza_name || ''}"`,
            `"${r.jl_no || ''}"`,
            `"${mouzaWithJl}"`,
            `"${formattedPlot}"`,
            `"${plotTypeLabel}"`,
            `"${r.plot_no || ''}"`,
            `"${r.bata_no || ''}"`,
            r.plot_gross_ror_acres,
            r.plot_acquired_acres,
            `"${r.annexure_state || ''}"`,
            `"${r.plot_acq_status || ''}"`,
            `"${formattedKhatian}"`,
            `"${khatianTypeLabel}"`,
            `"${r.khatian_no || ''}"`,
            r.legal_share_acres ?? '',
            `"${r.landowner_name || ''}"`,
            `"${r.owner_type || ''}"`,
            `"${r.pan_last4 || ''}"`,
            r.award_land_value,
            r.award_asset_value,
            r.award_solatium,
            r.award_escalation,
            r.total_award_determined,
            r.monetary_in_lieu_flag ? 'YES' : 'NO',
            r.total_disbursed_amount,
            r.undisbursed_balance,
            `"${r.disbursement_order_nos || ''}"`,
            `"${r.emp_application_code || ''}"`,
            `"${r.emp_job_serial_code || ''}"`,
            `"${r.emp_nominee_name || ''}"`,
            `"${r.employment_state || ''}"`,
            r.rnr_cash_awarded,
            `"${r.rnr_colony_plot_ref || ''}"`,
            `"${r.rnr_colony_name || ''}"`,
            `"${r.financial_tally_status || ''}"`,
            `"${r.employment_tally_status || ''}"`,
          ];
          csvLines.push(row.join(','));
        }

        return new NextResponse(csvLines.join('\n'), {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="land-purchase-tally-report-${new Date().toISOString().slice(0, 10)}.csv"`,
          },
        });
      }

      return NextResponse.json({
        success: true,
        data: report.rows,
        kpi: report.kpi,
        total: report.totalCount,
        limit,
        offset,
      }, { status: 200 });
    } catch (error: any) {
      console.error('[Land Purchase Tally API] Error:', error);
      return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
    }
  });
}
