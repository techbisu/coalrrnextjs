import { db } from '@/lib/db';
import {
  IPayrollsRepository,
  PayrollHeader,
  PayrollLine,
  EligibleShare,
  DoubleAwardResult,
  CompRateConfigMap,
} from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

export class PrismaPayrollsRepository implements IPayrollsRepository {
  async findAllPayrollsWithDetails(where?: Record<string, unknown>): Promise<PayrollHeader[]> {
    const payrolls = await db.compensation_payroll.findMany({
      where,
      include: { compensation_payroll_line: true },
      orderBy: { entry_ts: 'desc' },
    });

    const projectIds = [...new Set(payrolls.map((p) => p.proj_cd))];
    const projects = await db.project.findMany({
      where: { projCd: { in: projectIds } },
    });
    const projectMap = new Map(projects.map((p) => [p.projCd, p]));

    return payrolls.map((p) => ({
      ...p,
      multiplication_factor: p.multiplication_factor.toString(),
      total_award: p.total_award.toString(),
      is_s14_agreed: (p as any).is_s14_agreed ?? false,
      proposal_id: (p as any).proposal_id,
      acq_mode_id: (p as any).acq_mode_id ? Number((p as any).acq_mode_id) : undefined,
      award_no: (p as any).award_no,
      project_id: p.proj_cd,
      mst_project: projectMap.get(p.proj_cd) || null,
      compensation_payroll_line: p.compensation_payroll_line?.map((l) => ({
        ...l,
        land_value: l.land_value.toString(),
        asset_value: l.asset_value.toString(),
        solatium_amount: l.solatium_amount.toString(),
        escalation_amount: l.escalation_amount.toString(),
        total_award: l.total_award.toString(),
      })),
    }));
  }

  async findProjectById(id: string): Promise<any | null> {
    return db.project.findUnique({ where: { projCd: id } });
  }

  async createPayroll(data: Partial<PayrollHeader>): Promise<PayrollHeader> {
    const created = await db.compensation_payroll.create({
      data: {
        id: data.id!,
        payroll_code: data.payroll_code!,
        proj_cd: (data.proj_cd || data.project_id)!,
        multiplication_factor: data.multiplication_factor?.toString() ?? '1.0000',
        state: data.state || 'DRAFTING',
        landowner_count: data.landowner_count || 0,
        total_award: data.total_award?.toString() || '0.00',
        meta: data.meta,
        entry_by: data.entry_by,
        updt_ts: new Date(),
        proposal_id: data.proposal_id,
        acq_mode_id: data.acq_mode_id ? BigInt(data.acq_mode_id) : undefined,
        is_s14_agreed: data.is_s14_agreed ?? false,
      } as any,
    });

    return {
      ...created,
      multiplication_factor: created.multiplication_factor.toString(),
      total_award: created.total_award.toString(),
      is_s14_agreed: (created as any).is_s14_agreed ?? false,
      proposal_id: (created as any).proposal_id,
      acq_mode_id: (created as any).acq_mode_id ? Number((created as any).acq_mode_id) : undefined,
      award_no: (created as any).award_no,
    };
  }

  async findPayrollByIdWithDetails(id: string): Promise<PayrollHeader | null> {
    const payroll = await db.compensation_payroll.findUnique({
      where: { id },
      include: {
        compensation_payroll_line: { orderBy: { entry_ts: 'asc' } },
      },
    });

    if (!payroll) return null;
    const project = await db.project.findUnique({ where: { projCd: payroll.proj_cd } });

    return {
      ...payroll,
      project_id: payroll.proj_cd,
      multiplication_factor: payroll.multiplication_factor.toString(),
      total_award: payroll.total_award.toString(),
      is_s14_agreed: (payroll as any).is_s14_agreed ?? false,
      proposal_id: (payroll as any).proposal_id,
      acq_mode_id: (payroll as any).acq_mode_id ? Number((payroll as any).acq_mode_id) : undefined,
      award_no: (payroll as any).award_no,
      mst_project: project || null,
      compensation_payroll_line: payroll.compensation_payroll_line?.map((l: any) => ({
        ...l,
        land_value: l.land_value.toString(),
        asset_value: l.asset_value.toString(),
        solatium_amount: l.solatium_amount.toString(),
        escalation_amount: l.escalation_amount.toString(),
        total_award: l.total_award.toString(),
        share_reg_id: l.share_reg_id,
        claim_id: l.claim_id,
        form_i_claim_plot_id: l.form_i_claim_plot_id,
        owner_id: l.owner_id,
        payee_pan_hash: l.payee_pan_hash,
        payee_pan_last4: l.payee_pan_last4,
        payee_type: l.payee_type,
        monetary_in_lieu: l.monetary_in_lieu,
        plot_no: l.plot_no,
        khatian_no: l.khatian_no,
        mouza_lgd: l.mouza_lgd ? Number(l.mouza_lgd) : undefined,
        own_share_acres: l.own_share_acres ? Number(l.own_share_acres) : undefined,
        base_market_value: l.base_market_value ? Number(l.base_market_value) : undefined,
        escalation_from_ts: l.escalation_from_ts ? Number(l.escalation_from_ts) : undefined,
        rate_snapshot: l.rate_snapshot,
        valuation_cert_file_ids: l.valuation_cert_file_ids,
      })),
    };
  }

  async findPayrollById(id: string): Promise<PayrollHeader | null> {
    const payroll = await db.compensation_payroll.findUnique({
      where: { id },
    });

    if (!payroll) return null;
    const project = await db.project.findUnique({ where: { projCd: payroll.proj_cd } });

    return {
      ...payroll,
      project_id: payroll.proj_cd,
      multiplication_factor: payroll.multiplication_factor.toString(),
      total_award: payroll.total_award.toString(),
      is_s14_agreed: (payroll as any).is_s14_agreed ?? false,
      proposal_id: (payroll as any).proposal_id,
      acq_mode_id: (payroll as any).acq_mode_id ? Number((payroll as any).acq_mode_id) : undefined,
      award_no: (payroll as any).award_no,
      mst_project: project || null,
    };
  }

  async findPayrollByProposalId(proposal_id: string): Promise<PayrollHeader | null> {
    const payroll = await db.compensation_payroll.findFirst({
      where: { proposal_id },
      orderBy: { entry_ts: 'desc' },
      include: {
        compensation_payroll_line: { orderBy: { entry_ts: 'asc' } },
      },
    });

    if (!payroll) return null;
    const project = await db.project.findUnique({ where: { projCd: payroll.proj_cd } });

    return {
      ...payroll,
      project_id: payroll.proj_cd,
      multiplication_factor: payroll.multiplication_factor.toString(),
      total_award: payroll.total_award.toString(),
      is_s14_agreed: (payroll as any).is_s14_agreed ?? false,
      proposal_id: (payroll as any).proposal_id,
      acq_mode_id: (payroll as any).acq_mode_id ? Number((payroll as any).acq_mode_id) : undefined,
      award_no: (payroll as any).award_no,
      mst_project: project || null,
      compensation_payroll_line: payroll.compensation_payroll_line?.map((l: any) => ({
        ...l,
        land_value: l.land_value.toString(),
        asset_value: l.asset_value.toString(),
        solatium_amount: l.solatium_amount.toString(),
        escalation_amount: l.escalation_amount.toString(),
        total_award: l.total_award.toString(),
        share_reg_id: l.share_reg_id,
        claim_id: l.claim_id,
        form_i_claim_plot_id: l.form_i_claim_plot_id,
        owner_id: l.owner_id,
        payee_pan_hash: l.payee_pan_hash,
        payee_pan_last4: l.payee_pan_last4,
        payee_type: l.payee_type,
        monetary_in_lieu: l.monetary_in_lieu,
        plot_no: l.plot_no,
        khatian_no: l.khatian_no,
        mouza_lgd: l.mouza_lgd ? Number(l.mouza_lgd) : undefined,
        own_share_acres: l.own_share_acres ? Number(l.own_share_acres) : undefined,
        base_market_value: l.base_market_value ? Number(l.base_market_value) : undefined,
        escalation_from_ts: l.escalation_from_ts ? Number(l.escalation_from_ts) : undefined,
        rate_snapshot: l.rate_snapshot,
        valuation_cert_file_ids: l.valuation_cert_file_ids,
      })),
    };
  }

  async findProposalWithSchedules(proposal_id: string): Promise<any | null> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id },
      include: {
        plot_schedule: true,
      },
    });
    if (!proposal) return null;
    const project = await db.project.findUnique({ where: { projCd: proposal.proj_cd } });
    return {
      ...proposal,
      mst_project: project || null,
    };
  }

  async updatePayrollFactor(id: string, factor: string): Promise<PayrollHeader> {
    const updated = await db.compensation_payroll.update({
      where: { id },
      data: { multiplication_factor: factor },
    });

    return {
      ...updated,
      project_id: updated.proj_cd,
      multiplication_factor: updated.multiplication_factor.toString(),
      total_award: updated.total_award.toString(),
      is_s14_agreed: (updated as any).is_s14_agreed ?? false,
    };
  }

  async createPayrollLine(data: Partial<PayrollLine>): Promise<PayrollLine> {
    const created = await db.compensation_payroll_line.create({
      data: {
        id: data.id!,
        payroll_id: data.payroll_id!,
        landowner_name: data.landowner_name || 'Landowner',
        plot_reference: data.plot_reference || data.plot_no || '',
        land_value: data.land_value?.toString() || '0.00',
        asset_value: data.asset_value?.toString() || '0.00',
        solatium_amount: data.solatium_amount?.toString() || '0.00',
        escalation_amount: data.escalation_amount?.toString() || '0.00',
        total_award: data.total_award?.toString() || '0.00',
        years_since_notification: data.years_since_notification || 0,
        formula_snapshot: data.formula_snapshot || '',
        entry_by: data.entry_by,
        updt_ts: new Date(),
        share_reg_id: data.share_reg_id,
        claim_id: data.claim_id,
        form_i_claim_plot_id: data.form_i_claim_plot_id,
        owner_id: data.owner_id,
        payee_pan_hash: data.payee_pan_hash,
        payee_pan_last4: data.payee_pan_last4,
        payee_type: data.payee_type,
        monetary_in_lieu: data.monetary_in_lieu,
        plot_no: data.plot_no,
        khatian_no: data.khatian_no,
        mouza_lgd: data.mouza_lgd ? BigInt(data.mouza_lgd) : undefined,
        own_share_acres: data.own_share_acres?.toString(),
        base_market_value: data.base_market_value?.toString(),
        escalation_from_ts: data.escalation_from_ts ? BigInt(data.escalation_from_ts) : undefined,
        rate_snapshot: data.rate_snapshot,
        valuation_cert_file_ids: data.valuation_cert_file_ids,
      } as any,
    });

    return {
      ...created,
      land_value: created.land_value.toString(),
      asset_value: created.asset_value.toString(),
      solatium_amount: created.solatium_amount.toString(),
      escalation_amount: created.escalation_amount.toString(),
      total_award: created.total_award.toString(),
      share_reg_id: (created as any).share_reg_id || data.share_reg_id,
      claim_id: (created as any).claim_id || data.claim_id,
      form_i_claim_plot_id: (created as any).form_i_claim_plot_id || data.form_i_claim_plot_id,
      owner_id: (created as any).owner_id || data.owner_id,
      payee_pan_hash: (created as any).payee_pan_hash || data.payee_pan_hash,
      payee_pan_last4: (created as any).payee_pan_last4 || data.payee_pan_last4,
      payee_type: (created as any).payee_type || data.payee_type,
      monetary_in_lieu: (created as any).monetary_in_lieu ?? data.monetary_in_lieu,
      plot_no: (created as any).plot_no || data.plot_no,
      khatian_no: (created as any).khatian_no || data.khatian_no,
      mouza_lgd: (created as any).mouza_lgd ? Number((created as any).mouza_lgd) : (data.mouza_lgd ? Number(data.mouza_lgd) : undefined),
      own_share_acres: (created as any).own_share_acres ? Number((created as any).own_share_acres) : (data.own_share_acres ? Number(data.own_share_acres) : undefined),
      base_market_value: (created as any).base_market_value ? Number((created as any).base_market_value) : (data.base_market_value ? Number(data.base_market_value) : undefined),
      rate_snapshot: (created as any).rate_snapshot || data.rate_snapshot,
      valuation_cert_file_ids: (created as any).valuation_cert_file_ids || data.valuation_cert_file_ids,
    };
  }

  async findPayrollLines(payroll_id: string): Promise<PayrollLine[]> {
    const lines = await db.compensation_payroll_line.findMany({ where: { payroll_id } });
    return lines.map((l: any) => ({
      ...l,
      land_value: l.land_value.toString(),
      asset_value: l.asset_value.toString(),
      solatium_amount: l.solatium_amount.toString(),
      escalation_amount: l.escalation_amount.toString(),
      total_award: l.total_award.toString(),
      share_reg_id: l.share_reg_id,
      claim_id: l.claim_id,
      form_i_claim_plot_id: l.form_i_claim_plot_id,
      owner_id: l.owner_id,
      payee_pan_hash: l.payee_pan_hash,
      payee_pan_last4: l.payee_pan_last4,
      payee_type: l.payee_type,
      monetary_in_lieu: l.monetary_in_lieu,
      plot_no: l.plot_no,
      khatian_no: l.khatian_no,
      mouza_lgd: l.mouza_lgd ? Number(l.mouza_lgd) : undefined,
      own_share_acres: l.own_share_acres ? Number(l.own_share_acres) : undefined,
      base_market_value: l.base_market_value ? Number(l.base_market_value) : undefined,
      escalation_from_ts: l.escalation_from_ts ? Number(l.escalation_from_ts) : undefined,
      rate_snapshot: l.rate_snapshot,
      valuation_cert_file_ids: l.valuation_cert_file_ids,
    }));
  }

  async updatePayrollTotals(id: string, count: number, total: string): Promise<PayrollHeader> {
    const updated = await db.compensation_payroll.update({
      where: { id },
      data: { landowner_count: count, total_award: total },
    });

    return {
      ...updated,
      project_id: updated.proj_cd,
      multiplication_factor: updated.multiplication_factor.toString(),
      total_award: updated.total_award.toString(),
      is_s14_agreed: (updated as any).is_s14_agreed ?? false,
    };
  }

  async updatePayrollState(id: string, state: string, meta?: any, award_no?: string): Promise<PayrollHeader> {
    const updateData: any = { state };
    if (meta !== undefined) {
      updateData.meta = typeof meta === 'string' ? meta : JSON.stringify(meta);
    }
    if (award_no !== undefined) {
      updateData.award_no = award_no;
    }
    const updated = await db.compensation_payroll.update({
      where: { id },
      data: updateData,
    });

    return {
      ...updated,
      project_id: updated.proj_cd,
      multiplication_factor: updated.multiplication_factor.toString(),
      total_award: updated.total_award.toString(),
      is_s14_agreed: (updated as any).is_s14_agreed ?? false,
      award_no: (updated as any).award_no,
      proposal_id: (updated as any).proposal_id,
      acq_mode_id: (updated as any).acq_mode_id ? Number((updated as any).acq_mode_id) : undefined,
    };
  }

  async deletePayrollLine(lineId: string): Promise<void> {
    await db.compensation_payroll_line.delete({ where: { id: lineId } });
  }

  async findEligibleShares(proposal_id: string): Promise<EligibleShare[]> {
    // Fail-closed: a missing/broken payroll schema function is an infrastructure
    // failure, not an empty result. Silently returning [] masked broken migrations
    // and made the wizard show "no eligible shares" for a healthy proposal.
    const rows = await db.$queryRaw<any[]>`
        SELECT * FROM payroll.get_eligible_shares(${proposal_id}::uuid)
      `;
      return rows.map((r) => ({
        share_reg_id: String(r.share_reg_id),
        owner_id: String(r.owner_id),
        owner_name: String(r.owner_name),
        pan_last4: r.pan_last4 ? String(r.pan_last4) : undefined,
        owner_type: String(r.owner_type),
        payee_type: String(r.payee_type),
        plot_no: String(r.plot_no),
        mouza_lgd: r.mouza_lgd ? Number(r.mouza_lgd) : undefined,
        khatian_no: r.khatian_no ? String(r.khatian_no) : undefined,
        share_acres: Number(r.share_acres),
        share_status: String(r.share_status),
        claim_id: r.claim_id ? String(r.claim_id) : undefined,
        monetary_in_lieu: Boolean(r.monetary_in_lieu),
        already_in_payroll: Boolean(r.already_in_payroll),
        escalation_from: r.escalation_from,
      }));
  }

  async checkDoubleAward(share_reg_id: string): Promise<DoubleAwardResult | null> {
    // Fail-closed: `null` here means "no duplicate found" and would silently DISABLE
    // the statutory anti-double-award protection if the SQL function errored.
    // Surface the failure instead so AddPayrollLineUseCase refuses the write.
    const rows = await db.$queryRaw<any[]>`
        SELECT * FROM payroll.check_double_award(${share_reg_id})
      `;
    if (!rows || rows.length === 0) return null;
    const r = rows[0];
    return {
      is_duplicated: Boolean(r.is_duplicated),
      prior_payroll_id: String(r.prior_payroll_id),
      prior_payroll_state: String(r.prior_payroll_state),
      prior_award_no: r.prior_award_no ? String(r.prior_award_no) : undefined,
    };
  }

  async allocateAwardNo(project_id: string): Promise<string> {
    // Fail-closed: award numbers are permanent statutory identifiers allocated by a
    // DB sequence. A client-side timestamp fallback would bypass uniqueness and
    // could collide with sequence-allocated numbers — surface the failure instead.
    const rows = await db.$queryRaw<{ award_no: string }[]>`
        SELECT payroll.allocate_award_no(${project_id}) as award_no
      `;
    const awardNo = rows[0]?.award_no;
    if (!awardNo) {
      throw new Error(`payroll.allocate_award_no returned no award number for project ${project_id}`);
    }
    return awardNo;
  }

  async findRateConfig(acqModeId: number, asOfDate: Date = new Date()): Promise<CompRateConfigMap> {
    const rows = await db.$queryRaw<any[]>`
      SELECT
        rate_id::text,
        rate_code,
        acq_mode_id::int,
        statute_ref,
        rate_type,
        rate_value::numeric,
        applies_to,
        effective_from,
        effective_to
      FROM master.comp_rate_config
      WHERE acq_mode_id = ${acqModeId}
        AND effective_from <= ${asOfDate}
        AND (effective_to IS NULL OR effective_to >= ${asOfDate})
    `;

    const solatium = rows.find((r) => r.rate_code === 'SOLATIUM_PCT');
    const escalation = rows.find((r) => r.rate_code === 'ESCALATION_PCT');

    if (!solatium || !escalation) {
      throw new Error(`Statutory comp_rate_config missing for acq_mode_id ${acqModeId} as of ${asOfDate.toISOString()}`);
    }

    return {
      solatium: {
        rate_id: String(solatium.rate_id),
        rate_code: String(solatium.rate_code),
        acq_mode_id: Number(solatium.acq_mode_id),
        statute_ref: String(solatium.statute_ref),
        rate_type: String(solatium.rate_type),
        rate_value: Number(solatium.rate_value),
        applies_to: String(solatium.applies_to),
        effective_from: solatium.effective_from,
        effective_to: solatium.effective_to,
      },
      escalation: {
        rate_id: String(escalation.rate_id),
        rate_code: String(escalation.rate_code),
        acq_mode_id: Number(escalation.acq_mode_id),
        statute_ref: String(escalation.statute_ref),
        rate_type: String(escalation.rate_type),
        rate_value: Number(escalation.rate_value),
        applies_to: String(escalation.applies_to),
        effective_from: escalation.effective_from,
        effective_to: escalation.effective_to,
      },
    };
  }

  async createClaimWindowDeadline(payrollId: string, dueDate: Date, entryBy: string): Promise<void> {
    await db.$executeRaw`
      INSERT INTO public.deadline_tracker (
        id,
        entity_type,
        entity_id,
        deadline_type,
        due_date,
        reminder_sent,
        entry_by,
        entry_ts,
        updt_ts,
        updt_by
      ) VALUES (
        gen_random_uuid(),
        ${CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL},
        ${payrollId},
        'CLAIM_WINDOW_60_DAYS',
        ${dueDate},
        false,
        ${entryBy},
        NOW(),
        NOW(),
        ${entryBy}
      )
    `;
  }

  async findPlotSchedule(plotNo: string, proposalId?: string): Promise<{
    annexure_state?: string;
    acq_status?: string;
    previously_purchased_area?: number;
    total_ror_area?: number;
    available_area?: number;
  } | null> {
    const rawPlot = plotNo.trim();
    const cleanPlot = rawPlot.replace(/^(LR|RS|CS)\s+/i, '');

    const plot = await db.plot_schedule.findFirst({
      where: {
        del_ts: null,
        ...(proposalId ? { proposal_id: proposalId } : {}),
        OR: [
          { plot_no: rawPlot },
          { plot_number: rawPlot },
          { plot_no: cleanPlot },
          { plot_number: cleanPlot },
        ],
      },
      select: {
        annexure_state: true,
        acq_status: true,
        previously_purchased_area: true,
        total_ror_area: true,
        available_area: true,
      },
    });

    if (!plot) return null;

    return {
      annexure_state: (plot as any).annexure_state ?? undefined,
      acq_status: plot.acq_status ?? undefined,
      previously_purchased_area: Number(plot.previously_purchased_area || 0),
      total_ror_area: Number(plot.total_ror_area || 0),
      available_area: Number((plot as any).available_area || 0),
    };
  }

  async findClaimStateForCompensation(params: { claimId?: string | null; shareRegId?: string | null }): Promise<{
    id: string;
    state: string;
    claim_code: string;
    match_status?: string | null;
    share_reg_id?: string | null;
    opted_monetary_in_lieu_of_employment?: boolean | null;
  } | null> {
    let targetClaimId = params.claimId;
    let resolvedShareRegId = params.shareRegId;
    if (!targetClaimId && params.shareRegId) {
      const share = await db.share_register.findUnique({
        where: { share_reg_id: params.shareRegId },
        select: { claim_id: true },
      });
      targetClaimId = share?.claim_id ?? null;
    }
    if (!targetClaimId) return null;

    const res = await db.form_i_claim.findFirst({
      where: {
        OR: [
          { id: targetClaimId },
          { claim_code: targetClaimId },
        ],
      },
      select: {
        id: true,
        state: true,
        claim_code: true,
        match_status: true,
        share_reg_id: true,
        opted_monetary_in_lieu_of_employment: true,
      },
    });
    return res
      ? {
          id: res.id,
          claim_code: res.claim_code,
          state: res.state || 'DRAFTING',
          match_status: res.match_status ?? null,
          share_reg_id: res.share_reg_id ?? resolvedShareRegId ?? null,
          opted_monetary_in_lieu_of_employment: res.opted_monetary_in_lieu_of_employment ?? false,
        }
      : null;
  }

  async isShareRegisterLocked(proposalId: string): Promise<boolean> {
    const lockedShare = await db.share_register.findFirst({
      where: {
        proposal_id: proposalId,
        register_locked_ts: { not: null },
      },
      select: { share_reg_id: true },
    });
    return !!lockedShare;
  }
}
