/**
 * src/infrastructure/persistence/repositories/PrismaLandPurchaseTallyRepository.ts
 *
 * Implements ILandPurchaseTallyRepository by querying the canonical SSoT view
 * acquisition.v_land_purchase_tally_report created under M91 / DEC-41.
 */

import { db } from '@/lib/db';
import { Prisma } from '@/lib/generated/prisma/client';
import {
  ILandPurchaseTallyRepository,
  LandPurchaseTallyFilter,
  LandPurchaseTallyReportResult,
  LandPurchaseTallyRow,
  LandPurchaseTallyKPI,
} from '@/modules/land-acquisition/interfaces/ILandPurchaseTallyRepository';

export class PrismaLandPurchaseTallyRepository implements ILandPurchaseTallyRepository {
  async getTallyReport(filter: LandPurchaseTallyFilter): Promise<LandPurchaseTallyReportResult> {
    const conditions: Prisma.Sql[] = [];

    if (filter.proposalId) {
      conditions.push(Prisma.sql`proposal_id = ${filter.proposalId}::uuid`);
    }

    if (filter.projCd) {
      conditions.push(Prisma.sql`proj_cd = ${filter.projCd}`);
    }

    if (filter.mouzaLgd) {
      conditions.push(Prisma.sql`mouza_lgd = ${filter.mouzaLgd}`);
    }

    if (filter.financialStatus) {
      conditions.push(Prisma.sql`financial_tally_status = ${filter.financialStatus}`);
    }

    if (filter.employmentStatus) {
      conditions.push(Prisma.sql`employment_tally_status = ${filter.employmentStatus}`);
    }

    if (filter.search) {
      const searchTerm = `%${filter.search.trim()}%`;
      conditions.push(Prisma.sql`(
        plot_no ILIKE ${searchTerm} OR
        proposal_no ILIKE ${searchTerm} OR
        landowner_name ILIKE ${searchTerm} OR
        khatian_no ILIKE ${searchTerm} OR
        emp_nominee_name ILIKE ${searchTerm}
      )`);
    }

    const whereClause = conditions.length > 0
      ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
      : Prisma.empty;

    const limit = filter.limit ?? 100;
    const offset = filter.offset ?? 0;

    // 1. Fetch Paginated Detail Rows
    const rowsRaw = await db.$queryRaw<any[]>`
      SELECT 
        proposal_id,
        proposal_no,
        proj_cd,
        project_name,
        schedule_id::text,
        mouza_lgd::text,
        mouza_name,
        jl_no,
        plot_no,
        plot_ty,
        bata_no,
        plot_gross_ror_acres::numeric AS plot_gross_ror_acres,
        plot_acquired_acres::numeric AS plot_acquired_acres,
        annexure_state,
        plot_acq_status,
        share_reg_id,
        khatian_no,
        khatian_type,
        legal_share_acres::numeric AS legal_share_acres,
        share_status,
        owner_id,
        landowner_name,
        owner_type,
        pan_last4,
        pan_hash,
        award_land_value::numeric AS award_land_value,
        award_asset_value::numeric AS award_asset_value,
        award_solatium::numeric AS award_solatium,
        award_escalation::numeric AS award_escalation,
        total_award_determined::numeric AS total_award_determined,
        monetary_in_lieu_flag,
        total_disbursed_amount::numeric AS total_disbursed_amount,
        undisbursed_balance::numeric AS undisbursed_balance,
        disbursement_order_nos,
        latest_disbursement_ts,
        emp_application_code,
        emp_job_serial_code,
        emp_nominee_name,
        employment_state,
        rnr_cash_awarded::numeric AS rnr_cash_awarded,
        rnr_colony_plot_ref,
        rnr_colony_name,
        financial_tally_status,
        employment_tally_status
      FROM acquisition.v_land_purchase_tally_report
      ${whereClause}
      ORDER BY mouza_lgd ASC, plot_no ASC, share_reg_id ASC NULLS FIRST
      LIMIT ${limit}
      OFFSET ${offset}
    `;

    // 2. Compute Aggregated KPIs and Total Count
    const kpiRaw = await db.$queryRaw<any[]>`
      WITH scoped AS (
        SELECT *
        FROM acquisition.v_land_purchase_tally_report
        ${whereClause}
      ),
      plot_summary AS (
        SELECT schedule_id, MAX(plot_acquired_acres) AS acquired_acres
        FROM scoped
        GROUP BY schedule_id
      )
      SELECT 
        COUNT(*)::int AS total_count,
        COALESCE((SELECT COUNT(DISTINCT schedule_id) FROM scoped), 0)::int AS total_plots,
        COALESCE((SELECT SUM(acquired_acres) FROM plot_summary), 0.00)::numeric AS total_acquired_acres,
        COALESCE(SUM(total_award_determined), 0.00)::numeric AS total_award_determined,
        COALESCE(SUM(total_disbursed_amount), 0.00)::numeric AS total_disbursed_amount,
        COALESCE(SUM(undisbursed_balance), 0.00)::numeric AS total_undisbursed_balance,
        COUNT(CASE WHEN employment_tally_status = 'JOB_APPOINTED' THEN 1 END)::int AS employment_appointed_count,
        COUNT(CASE WHEN employment_tally_status = 'MONEY_IN_LIEU_EXHAUSTED' THEN 1 END)::int AS money_in_lieu_count,
        COALESCE(SUM(rnr_cash_awarded), 0.00)::numeric AS rnr_total_cash_awarded
      FROM scoped
    `;

    const summary = kpiRaw[0] ?? {};

    const rows: LandPurchaseTallyRow[] = rowsRaw.map((r) => ({
      proposal_id: r.proposal_id,
      proposal_no: r.proposal_no,
      proj_cd: r.proj_cd,
      project_name: r.project_name,
      schedule_id: r.schedule_id,
      mouza_lgd: r.mouza_lgd,
      mouza_name: r.mouza_name,
      jl_no: r.jl_no,
      plot_no: r.plot_no,
      plot_ty: r.plot_ty,
      bata_no: r.bata_no,
      plot_gross_ror_acres: Number(r.plot_gross_ror_acres ?? 0),
      plot_acquired_acres: Number(r.plot_acquired_acres ?? 0),
      annexure_state: r.annexure_state,
      plot_acq_status: r.plot_acq_status,

      share_reg_id: r.share_reg_id,
      khatian_no: r.khatian_no,
      khatian_type: r.khatian_type,
      legal_share_acres: r.legal_share_acres !== null ? Number(r.legal_share_acres) : null,
      share_status: r.share_status,
      owner_id: r.owner_id,
      landowner_name: r.landowner_name,
      owner_type: r.owner_type,
      pan_last4: r.pan_last4,
      pan_hash: r.pan_hash,

      award_land_value: Number(r.award_land_value ?? 0),
      award_asset_value: Number(r.award_asset_value ?? 0),
      award_solatium: Number(r.award_solatium ?? 0),
      award_escalation: Number(r.award_escalation ?? 0),
      total_award_determined: Number(r.total_award_determined ?? 0),
      monetary_in_lieu_flag: Boolean(r.monetary_in_lieu_flag),

      total_disbursed_amount: Number(r.total_disbursed_amount ?? 0),
      undisbursed_balance: Number(r.undisbursed_balance ?? 0),
      disbursement_order_nos: r.disbursement_order_nos,
      latest_disbursement_ts: r.latest_disbursement_ts ? Number(r.latest_disbursement_ts) : null,

      emp_application_code: r.emp_application_code,
      emp_job_serial_code: r.emp_job_serial_code,
      emp_nominee_name: r.emp_nominee_name,
      employment_state: r.employment_state,

      rnr_cash_awarded: Number(r.rnr_cash_awarded ?? 0),
      rnr_colony_plot_ref: rnr_colony_plot_ref(r),
      rnr_colony_name: r.rnr_colony_name,

      financial_tally_status: r.financial_tally_status,
      employment_tally_status: r.employment_tally_status,
    }));

    const kpi: LandPurchaseTallyKPI = {
      totalPlots: Number(summary.total_plots ?? 0),
      totalAcquiredAcres: Number(summary.total_acquired_acres ?? 0),
      totalAwardDetermined: Number(summary.total_award_determined ?? 0),
      totalDisbursedAmount: Number(summary.total_disbursed_amount ?? 0),
      undisbursedBalance: Number(summary.total_undisbursed_balance ?? 0),
      employmentAppointedCount: Number(summary.employment_appointed_count ?? 0),
      moneyInLieuCount: Number(summary.money_in_lieu_count ?? 0),
      rnrTotalCashAwarded: Number(summary.rnr_total_cash_awarded ?? 0),
    };

    return {
      rows,
      kpi,
      totalCount: Number(summary.total_count ?? 0),
    };
  }
}

function rnr_colony_plot_ref(row: any): string | null {
  return row.rnr_colony_plot_ref ?? null;
}
