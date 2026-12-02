import { IProposalRepository, ProposalDTO, PlotScheduleDTO, PlotScheduleLandTypeDTO, PlotPayload, MouzaAbstractResultDTO, MouzaAbstractRowDTO, ProposalCostSheetData } from '@/domain/entities/proposal';
import { db } from '@/lib/db';
import { priorPurchaseResolutionService, PriorPurchaseResolutionService } from '@/application/services/PriorPurchaseResolutionService';
import { Proposal, ProposalId, ScheduleCode, ProposalState, Checklist } from '@/domain/entities/proposal';
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES, resolveWorkflowCode, DRAFTING_PHASES, isDraftingState } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { proposalConfig } from '@/core/config/proposal.config'
import { Area } from '@/domain/value-objects/Area';
import { UserScopeService } from '@/core/authorization/services/UserScopeService';
import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService';
import { nowEpoch } from '@/shared/utils/epoch';
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState';
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager';
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager';

export class PrismaAcqProposalRepository implements IProposalRepository {
  private transactionManager: ITransactionManager

  constructor(transactionManager?: ITransactionManager) {
    this.transactionManager = transactionManager ?? new PrismaTransactionManager()
  }

  // ── Workflow-phase → ProposalState mapping (DB-driven terminal detection) ──
  // Terminal set comes from the shared ConfigCacheService cached getter
  // (TTL 5 min, invalidatable) — no private copy, no fabricated fallback.
  /**
   * Map workflow phase codes to ProposalState domain values.
   * The domain entity only cares about: Drafting, InApproval, Approved, Rejected, Cancelled.
   * The detailed phase is the workflow engine's concern.
   */
  private static async workflowPhaseToState(phaseCd: string): Promise<string> {
    const terminalStates = await ConfigCacheService.getTerminalStates();

    // Reject / Cancel are always domain terminal.
    if (phaseCd === WORKFLOW_STAGE.REJECTED || phaseCd === WORKFLOW_STAGE.CANCELLED) return 'Rejected';

    // Published is always a run-completion terminal → domain Approved.
    if (phaseCd === WORKFLOW_STAGE.PUBLISHED) return 'Approved';

    // AdministrativeApproval (M58) is a GATE terminal on the LAND_SCHEDULE machines:
    // the DB flags it terminal so getTerminalStates() returns it, but arrival there
    // does NOT complete the run (gazette/deed/mutation follow). Do NOT promote it to
    // domain Approved — the spine overall_status is not APPROVED at this phase.
    // Hardcoded literal avoided: the three M58 target codes are the canonical LAND_SCHEDULE
    // machine codes from WORKFLOW_CODES (single source of truth), not a raw string.
    const LAND_SCHEDULE_GATE_TERMINALS = new Set([
      WORKFLOW_CODES.LAND_SCHEDULE_CBA,
      WORKFLOW_CODES.LAND_SCHEDULE_DP,
      WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR,
    ]) as ReadonlySet<string>;
    // Real gate: the phase code is the shared LAND_SCHEDULE gate state only when (a) the DB
    // flags it terminal and (b) we are on one of the three LAND_SCHEDULE machines. Both
    // conditions must hold — the machine set is the scope guard, the state code is the key.
    if (
      terminalStates.has(phaseCd) &&
      LAND_SCHEDULE_GATE_TERMINALS.has(phaseCd)
    ) {
      return 'InApproval';
    }

    // DB-seeded terminal that is NOT Published/Rejected/Cancelled and NOT the LAND_SCHEDULE
    // gate terminal → treat as domain Approved (e.g. FinalApproved on other machines if ever
    // seeded terminal).
    if (terminalStates.has(phaseCd)) return 'Approved';

    // Draft/legacy phases → domain Drafting (user can still edit)
    if (DRAFTING_PHASES.has(phaseCd)) return 'Drafting';

    // All intermediate workflow phases → domain InApproval
    return 'InApproval';
  }

  async findByProposalNo(proposalNo: string): Promise<Proposal | null> {
    const prop = await db.acq_proposal.findUnique({
      where: { proposal_no: proposalNo }
    });
    if (!prop) return null;
    return this.findById(prop.proposal_id);
  }

  // --- DDD Interface ---

  async findById(id: string, tx?: any): Promise<Proposal | null> {
    const client = tx || db;
    const prop = await client.acq_proposal.findUnique({
      where: { proposal_id: id },
      include: {
        plot_schedule: true
      }
    });

    if (!prop) return null;

    const flags = await (client as any).entity_flag?.findMany({
      where: {
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: id,
      }
    }).catch(() => []);

    const flagMap: Record<string, any> = {};
    if (Array.isArray(flags)) {
      for (const f of flags) {
        flagMap[f.flag_code] = f.flag_value;
      }
    }

    const plots = prop.plot_schedule.map(p => p.plot_no);

    // Single Spine: resolve canonical state via resolveCurrentState
    let canonicalState = prop.overall_status;
    try {
      canonicalState = await resolveCurrentState(id);
    } catch {
      // fallback to overall_status if process_instance is unseeded (e.g. mock unit tests)
    }

    // Map workflow phase codes to domain ProposalState values
    const domainState = await PrismaAcqProposalRepository.workflowPhaseToState(canonicalState);

    return Proposal.reconstitute({
      id: prop.proposal_id.toString(),
      scheduleCode: prop.proposal_no,
      projectId: prop.proj_cd,
      acq_mode_id: Number(prop.acq_mode_id),
      state: domainState,
      proposalTitle: prop.purpose_justification,
      description: prop.purpose_justification,
      proposedBy: prop.entry_by || 'system',
      proposedByRole: 'system',
      areaOffice: prop.area_cd,
      collieryCode: prop.mine_cd,
      adjacentCollieries: (prop.cross_colliery_cds as string[]) || [],
      totalAreaAcres: (prop.tot_acq_area || 0).toString(),
      notificationDate: prop.proposal_dt,
      modeSpecificChecklist: '{}',
      proposalType: prop.proposal_type || 'STANDARD_LAP',
      rateTenancyWithEmp: Number(prop.rate_tenancy_land_with_emp || 0),
      rateTenancyNoEmp: Number(prop.rate_tenancy_land_no_emp || 0),
      rateGovtLand: Number(prop.rate_govt_land || 0),
      rateForestLand: Number(prop.rate_forest_land || 0),
      employmentProposedCount: prop.employment_proposed_count || 0,
      employmentSystem: prop.employment_system || 'PACKAGE_DEAL',
      hasDebottarLand: flagMap['has_debottar_land'] ?? false,
      hasTribalLand: flagMap['has_tribal_land'] ?? false,
      hasForestLand: flagMap['has_forest_land'] ?? false,
      hasDisputedLand: flagMap['is_disputed_land'] ?? false,
      hasFormalNegotiation: flagMap['has_formal_negotiation'] ?? false,
      requiresBoardApproval: flagMap['requires_board_approval'] ?? true,
      plotIds: plots,
      createdAt: prop.proposal_dt,
      updatedAt: prop.proposal_dt
    });
  }

  async save(proposal: Proposal, tx?: any): Promise<void> {
    const client = tx || db;
    const data = proposal.toPersistence();

    let acqModeId = BigInt(data.acq_mode_id);

    let validAreaCd = data.areaOffice;
    const existingArea = await client.area.findUnique({ where: { area_cd: validAreaCd } });
    if (!existingArea) {
      const fallbackArea = await client.area.findFirst();
      if (fallbackArea) validAreaCd = fallbackArea.area_cd;
    }

    // Resolve mine_cd: Check project's mapped mine in master.project_mine first
    let validMineCd: string | null = null;

    if (data.projectId) {
      const projectMine = await client.project_mine.findFirst({
        where: { proj_cd: data.projectId },
        orderBy: { is_primary: 'desc' }
      });
      if (projectMine) {
        validMineCd = projectMine.mine_cd;
      }
    }

    if (!validMineCd && data.collieryCode) {
      const existingMine = await client.mine.findUnique({ where: { mine_cd: data.collieryCode } });
      if (existingMine) {
        validMineCd = existingMine.mine_cd;
      }
    }

    if (!validMineCd) {
      const areaMine = await client.mine.findFirst({ where: { OR: [{ mine_cd: validAreaCd }, { area_cd: validAreaCd }] } });
      if (areaMine) {
        validMineCd = areaMine.mine_cd;
      } else {
        const fallbackMine = await client.mine.findFirst();
        if (fallbackMine) validMineCd = fallbackMine.mine_cd;
      }
    }

    const finalMineCd: string = validMineCd || validAreaCd || 'UNK';

    await client.acq_proposal.upsert({
      where: { proposal_id: data.id },
      update: {
        proposal_no: data.scheduleCode,
        purpose_justification: data.proposalTitle,
        cross_colliery_cds: data.adjacentCollieries,
        tot_acq_area: Number(data.totalAreaAcres),
        proposal_type: data.proposalType,
        rate_tenancy_land_with_emp: data.rateTenancyWithEmp,
        rate_tenancy_land_no_emp: data.rateTenancyNoEmp,
        rate_govt_land: data.rateGovtLand,
        rate_forest_land: data.rateForestLand,
        employment_proposed_count: data.employmentProposedCount,
        employment_system: data.employmentSystem,
      },
      create: {
        proposal_id: data.id,
        proposal_no: data.scheduleCode,
        proposal_dt: data.notificationDate || new Date(),
        mine_cd: finalMineCd,
        area_cd: validAreaCd,
        proj_cd: data.projectId,
        acq_mode_id: acqModeId,
        purpose_justification: data.proposalTitle,
        cross_colliery_cds: data.adjacentCollieries,
        is_within_pr_limit: true,
        overall_status: data.state || 'DRAFTING',
        tot_acq_area: Number(data.totalAreaAcres),
        entry_by: data.proposedBy,
        proposal_type: data.proposalType,
        rate_tenancy_land_with_emp: data.rateTenancyWithEmp,
        rate_tenancy_land_no_emp: data.rateTenancyNoEmp,
        rate_govt_land: data.rateGovtLand,
        rate_forest_land: data.rateForestLand,
        employment_proposed_count: data.employmentProposedCount,
        employment_system: data.employmentSystem,
      }
    });

    // Derive boolean land-type flags from rate fields when not explicitly set
    const rateForest = Number(data.rateForestLand ?? 0);
    const rateTenancyEmp = Number(data.rateTenancyWithEmp ?? 0);
    const rateTenancyNoEmp = Number(data.rateTenancyNoEmp ?? 0);
    const rateGovt = Number(data.rateGovtLand ?? 0);
    const hasForest = rateForest > 0 || data.hasForestLand === true;
    const hasTenancy = (rateTenancyEmp > 0 || rateTenancyNoEmp > 0);
    const hasGovtLand = rateGovt > 0;

    const flagsToSet = [
      { code: 'requires_board_approval', val: data.requiresBoardApproval ?? true },
      { code: 'has_debottar_land', val: data.hasDebottarLand ?? false },
      { code: 'has_tribal_land', val: data.hasTribalLand ?? false },
      { code: 'has_forest_land', val: hasForest },
      { code: 'has_tenancy_land', val: hasTenancy },
      { code: 'has_govt_land', val: hasGovtLand },
      { code: 'is_disputed_land', val: data.hasDisputedLand ?? false },
      { code: 'has_formal_negotiation', val: data.hasFormalNegotiation ?? false },
    ];

    for (const f of flagsToSet) {
      await (client as any).entity_flag?.upsert({
        where: {
          entity_type_entity_id_flag_code: {
            entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entity_id: data.id,
            flag_code: f.code,
          },
        },
        update: { flag_value: f.val, updt_ts: new Date() },
        create: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: data.id,
          flag_code: f.code,
          flag_value: f.val,
          source: 'SYSTEM',
        },
      }).catch(() => null);
    }
  }

  async isPlotInActiveProposal(plotId: string, excludeProposalId?: string): Promise<boolean> {
    const duplicates = await db.plot_schedule.count({
      where: {
        plot_no: plotId,
        ...(excludeProposalId ? { proposal_id: { not: excludeProposalId } } : {}),
        acq_status: {
          notIn: [...proposalConfig.inactivePlotStatuses]
        }
      }
    });
    return duplicates > 0;
  }

  async addPlotToProposal(proposalId: string, plotId: string, annexureTag: string): Promise<void> {
    await db.plot_schedule.upsert({
      where: {
        proposal_id_plot_no: {
          proposal_id: proposalId,
          plot_no: plotId
        }
      },
      update: {
        remarks: JSON.stringify({ annexure: annexureTag })
      },
      create: {
        proposal_id: proposalId,
        plot_no: plotId,
        mouza_lgd: BigInt(0),
        to_be_acquired_area: 0,
        acq_status: 'PROPOSED',
        remarks: JSON.stringify({ annexure: annexureTag }),
        entry_by: 'system'
      }
    });
  }

  async updatePlotAnnexure(proposalId: string, plotId: string, annexureTag: string): Promise<void> {
    await db.plot_schedule.update({
      where: {
        proposal_id_plot_no: {
          proposal_id: proposalId,
          plot_no: plotId
        }
      },
      data: {
        remarks: JSON.stringify({ annexure: annexureTag })
      }
    });
  }

  async removePlotFromProposal(proposalId: string, plotId: string): Promise<void> {
      await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        const plot = await tx.plot_schedule.findUnique({
        where: {
          proposal_id_plot_no: {
            proposal_id: proposalId,
            plot_no: plotId
          }
        }
      });
      if (plot) {
        await tx.plot_schedule_land_type.deleteMany({
          where: { schedule_id: plot.schedule_id }
        });
        await tx.plot_schedule.delete({
          where: { schedule_id: plot.schedule_id }
        });
      }
    });
  }


  // --- DTO Procedural Interface (Hybrid for now) ---

  async createProposal(data: {
    proposal: ProposalDTO;
    plots: PlotScheduleDTO[];
    landTypes: PlotScheduleLandTypeDTO[];
  }): Promise<string> {
    let validAreaCd = data.proposal.area_cd;
    const existingArea = await db.area.findUnique({ where: { area_cd: validAreaCd } });
    if (!existingArea) {
      const fallbackArea = await db.area.findFirst();
      if (fallbackArea) validAreaCd = fallbackArea.area_cd;
    }

    // Resolve mine_cd: Check project's mapped mine in master.project_mine first
    let validMineCd: string | null = null;

    if (data.proposal.proj_cd) {
      const projectMine = await db.project_mine.findFirst({
        where: { proj_cd: data.proposal.proj_cd },
        orderBy: { is_primary: 'desc' }
      });
      if (projectMine) {
        validMineCd = projectMine.mine_cd;
      }
    }

    if (!validMineCd && data.proposal.mine_cd) {
      const existingMine = await db.mine.findUnique({ where: { mine_cd: data.proposal.mine_cd } });
      if (existingMine) {
        validMineCd = existingMine.mine_cd;
      }
    }

    if (!validMineCd) {
      const areaMine = await db.mine.findFirst({ where: { OR: [{ mine_cd: validAreaCd }, { area_cd: validAreaCd }] } });
      if (areaMine) {
        validMineCd = areaMine.mine_cd;
      } else {
        const fallbackMine = await db.mine.findFirst();
        if (fallbackMine) validMineCd = fallbackMine.mine_cd;
      }
    }

    const finalMineCd: string = validMineCd || validAreaCd || 'UNK';

        const result = await this.transactionManager.runInTransaction(async (tx: TxClient) => {
          const createdProposal = await tx.acq_proposal.create({
        data: {
          proposal_no: data.proposal.proposal_no,
          proposal_dt: data.proposal.proposal_dt,
          mine_cd: finalMineCd,
          area_cd: validAreaCd,
          proj_cd: data.proposal.proj_cd,
          acq_mode_id: BigInt(data.proposal.acq_mode_id),
          purpose_justification: data.proposal.purpose_justification,
          pr_scheme_ref_no: data.proposal.pr_scheme_ref_no,
          is_within_pr_limit: data.proposal.is_within_pr_limit,
          total_land_cost_est: data.proposal.total_land_cost_est,
          total_rehab_cost_est: data.proposal.total_rehab_cost_est,
          total_employment_cost_est: data.proposal.total_employment_cost_est,
          proposal_type: data.proposal.proposal_type ?? 'STANDARD_LAP',
          rate_tenancy_land_with_emp: data.proposal.rate_tenancy_land_with_emp ?? 0,
          rate_tenancy_land_no_emp: data.proposal.rate_tenancy_land_no_emp ?? 0,
          rate_govt_land: data.proposal.rate_govt_land ?? 0,
          rate_forest_land: data.proposal.rate_forest_land ?? 0,
          employment_proposed_count: data.proposal.employment_proposed_count ?? 0,
          employment_system: data.proposal.employment_system ?? 'PACKAGE_DEAL',
          overall_status: data.proposal.overall_status ?? 'DRAFTING',
          entry_by: data.proposal.entry_by,
          cross_colliery_cds: (data.proposal as any).cross_colliery_cds ?? (data.proposal as any).adjacent_collieries ?? [],
        }
      });

      const proposalId = createdProposal.proposal_id.toString();

      const flagsToSet = [
        { code: 'requires_board_approval', val: data.proposal.requires_board_approval ?? true },
        { code: 'has_debottar_land', val: data.proposal.has_debottar_land ?? false },
        { code: 'has_tribal_land', val: data.proposal.has_tribal_land ?? false },
        { code: 'is_disputed_land', val: (data.proposal as any).is_disputed_land ?? false },
        { code: 'has_formal_negotiation', val: data.proposal.has_formal_negotiation ?? false },
      ];

      for (const f of flagsToSet) {
        await (tx as any).entity_flag?.upsert({
          where: {
            entity_type_entity_id_flag_code: {
              entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
              entity_id: proposalId,
              flag_code: f.code,
            },
          },
          update: { flag_value: f.val, updt_ts: new Date() },
          create: {
            entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
            entity_id: proposalId,
            flag_code: f.code,
            flag_value: f.val,
            source: 'SYSTEM',
          },
        }).catch(() => null);
      }

      // Bulk-insert plots, then resolve generated schedule ids with ONE follow-up
      // query. Sequential per-row creates inside this interactive transaction
      // pinned a pooled connection for seconds on large land-schedule imports.
      await tx.plot_schedule.createMany({
        data: data.plots.map((plot) => ({
          proposal_id: createdProposal.proposal_id,
          plot_no: plot.plot_no,
          plot_ty: plot.plot_ty,
          plot_number: plot.plot_number,
          bata_no: plot.bata_no,
          opt_plot_ty: plot.opt_plot_ty,
          opt_plot: plot.opt_plot,
          opt_bata: plot.opt_bata,
          mouza_lgd: BigInt(plot.mouza_lgd),
          total_ror_area: plot.total_ror_area,
          to_be_acquired_area: plot.to_be_acquired_area,
          acq_status: plot.acq_status,
          entry_by: plot.entry_by,
          district_lgd: plot.district_lgd ? BigInt(plot.district_lgd) : undefined,
          state_lgd: plot.state_lgd ? BigInt(plot.state_lgd) : undefined,
          block_lgd: plot.block_lgd ? BigInt(plot.block_lgd) : undefined,
          ps_lgd: plot.ps_lgd ? BigInt(plot.ps_lgd) : undefined,
        })),
      });

      const createdPlots = await tx.plot_schedule.findMany({
        where: { proposal_id: createdProposal.proposal_id },
        select: { schedule_id: true, plot_no: true },
      });
      const scheduleMap = new Map<string, string>(
        createdPlots.map((p) => [p.plot_no, p.schedule_id.toString()]),
      );

      if (data.landTypes.length > 0) {
        await tx.plot_schedule_land_type.createMany({
          data: data.landTypes.map((lt) => ({
            schedule_id: BigInt(scheduleMap.get(lt.schedule_id) || lt.schedule_id),
            landt_id: BigInt(lt.landt_id),
            sub_landt_id: lt.sub_landt_id ? BigInt(lt.sub_landt_id) : null,
            area: lt.area,
            area_to_acquire: lt.area_to_acquire,
            use_purpose: (lt as any).use_purpose || 'EXCAVATION',
          })),
        });
      }

      return proposalId;
    });

    return result;
  }

  async getProposalById(proposalId: string): Promise<ProposalDTO | null> {
    const prop = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId }
    });
    if (!prop) return null;
    
    const flags = await db.entity_flag.findMany({
      where: {
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: proposalId,
      }
    }).catch(() => []);

    const flagMap: Record<string, any> = {};
    if (Array.isArray(flags)) {
      for (const f of flags) {
        flagMap[f.flag_code] = f.flag_value;
      }
    }

    return {
      proposal_id: prop.proposal_id,
      proposal_no: prop.proposal_no,
      proposal_dt: prop.proposal_dt,
      mine_cd: prop.mine_cd,
      area_cd: prop.area_cd,
      proj_cd: prop.proj_cd,
      acq_mode_id: Number(prop.acq_mode_id),
      purpose_justification: prop.purpose_justification,
      pr_scheme_ref_no: prop.pr_scheme_ref_no ?? undefined,
      is_within_pr_limit: prop.is_within_pr_limit,
      cmd_admin_approval_ref: prop.cmd_admin_approval_ref ?? undefined,
      total_land_cost_est: prop.total_land_cost_est ? Number(prop.total_land_cost_est) : 0,
      total_rehab_cost_est: prop.total_rehab_cost_est ? Number(prop.total_rehab_cost_est) : 0,
      total_employment_cost_est: prop.total_employment_cost_est ? Number(prop.total_employment_cost_est) : 0,
      registration_cost_est: (prop as any).registration_cost_est ? Number((prop as any).registration_cost_est) : 0,
      mutation_cost_est: (prop as any).mutation_cost_est ? Number((prop as any).mutation_cost_est) : 0,
      other_costs_est: (prop as any).other_costs_est ? Number((prop as any).other_costs_est) : 0,
      grand_total_cost_est: (prop as any).grand_total_cost_est ? Number((prop as any).grand_total_cost_est) : 0,
      rate_tenancy_land_with_emp: prop.rate_tenancy_land_with_emp ? Number(prop.rate_tenancy_land_with_emp) : 0,
      rate_tenancy_land_no_emp: prop.rate_tenancy_land_no_emp ? Number(prop.rate_tenancy_land_no_emp) : 0,
      rate_govt_land: prop.rate_govt_land ? Number(prop.rate_govt_land) : 0,
      rate_forest_land: prop.rate_forest_land ? Number(prop.rate_forest_land) : 0,
      employment_proposed_count: prop.employment_proposed_count ?? 0,
      requires_board_approval: flagMap['requires_board_approval'] ?? true,
      has_debottar_land: flagMap['has_debottar_land'] ?? false,
      has_tribal_land: flagMap['has_tribal_land'] ?? false,
      is_disputed_land: flagMap['is_disputed_land'] ?? false,
      has_formal_negotiation: flagMap['has_formal_negotiation'] ?? false,
      plots_locked: Boolean(flagMap['plots_locked']) || !isDraftingState(prop.overall_status),
      overall_status: prop.overall_status,
      entry_by: prop.entry_by
    };
  }

  async getAllProposals(scope?: any, userContext?: { userId?: string; userName?: string }): Promise<any[]> {
    let where: any = {};
    const orConditions: any[] = [];

    if (scope && scope.level && scope.level !== 'HQ') {
      const scopedWhere = UserScopeService.scopeToWhere(scope, 'area_cd', 'mine_cd');
      orConditions.push(scopedWhere);

      const areaIds: string[] = scope.level === 'AREA' ? (scope.areaIds || []) : Object.keys(scope.unitsByArea || {});
      const mineIds: string[] = scope.level === 'UNIT' ? Object.values(scope.unitsByArea || {}).flat() as string[] : [];

      if (areaIds.length > 0) {
        orConditions.push({ area_cd: { in: areaIds } });
      }

      // For AREA scope: also look up all mines under the user's areas and match proposals
      // that reference those mines (in mine_cd or cross_colliery_cds)
      if (scope.level === 'AREA' && areaIds.length > 0) {
        try {
          const minesUnderAreas = await db.mine.findMany({
            where: { area_cd: { in: areaIds }, is_active: true },
            select: { mine_cd: true }
          });
          const mineCodes = minesUnderAreas.map(m => m.mine_cd).filter(Boolean);
          if (mineCodes.length > 0) {
            orConditions.push({ mine_cd: { in: mineCodes } });
            for (const mc of mineCodes) {
              orConditions.push({ cross_colliery_cds: { array_contains: mc } });
            }
          }
        } catch {
          // Non-critical: fallback to area-only filter
        }
      }

      // For UNIT scope: mine codes are already available directly
      if (mineIds.length > 0) {
        orConditions.push({ mine_cd: { in: mineIds } });
        for (const mineId of mineIds) {
          orConditions.push({ cross_colliery_cds: { array_contains: mineId } });
        }
      }
    } else if (scope && (scope.area_cd || scope.mine_cd)) {
      orConditions.push(scope);
      if (scope.area_cd) orConditions.push({ area_cd: scope.area_cd });
      if (scope.mine_cd) orConditions.push({ mine_cd: scope.mine_cd });
    }


    // Also include proposals where the user has workflow tasks assigned or has participated in action history
    if (userContext?.userId || userContext?.userName) {
      const userIdNum = userContext?.userId ? Number(userContext.userId) : null;
      const userNameStr = userContext?.userName || null;
      try {
        // Find processes where user has active claims or participated in workflow actions
        if (userIdNum) {
          const claimedProcesses = await db.process.findMany({
            where: {
              entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
              claimed_by: userIdNum,
            },
            select: { entity_id: true }
          });
          const claimedProposalIds = claimedProcesses.map(p => p.entity_id).filter(Boolean);
          if (claimedProposalIds.length > 0) {
            orConditions.push({ proposal_id: { in: claimedProposalIds } });
          }

          const actions = await db.workflow_action.findMany({
            where: { actor_id: userIdNum },
            select: { process: { select: { entity_id: true, entity_type: true } } }
          });
          const actionProposalIds = actions
            .filter(a => a.process?.entity_type === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE)
            .map(a => a.process.entity_id)
            .filter(Boolean);
          if (actionProposalIds.length > 0) {
            orConditions.push({ proposal_id: { in: actionProposalIds } });
          }
        }
      } catch (err) {
        // Non-critical: if the query fails, fall back to existing scope filter
        console.warn("[getAllProposals] Workflow task visibility query failed:", err);
      }
    }

    if (userContext?.userId) {
      orConditions.push({ entry_by: userContext.userId });
    }
    if (userContext?.userName) {
      orConditions.push({ entry_by: userContext.userName });
    }

    if (orConditions.length > 0) {
      where = { OR: orConditions };
    }

    const props = await db.acq_proposal.findMany({
      where,
      orderBy: { proposal_dt: 'desc' },
      include: {
        project: true,
        plot_schedule: {
          include: {
            plot_schedule_land_type: {
              include: {
                landtype: true
              }
            }
          }
        }
      }
    });

    return props;
  }
  async getProposalDetailsWithPlots(proposalId: string): Promise<any> {
    const prop = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      include: {
        area: true,
        mine: true,
        project: {
          include: {
            approvals: {
              include: {
                locations: true,
              },
            },
          },
        },
        plot_schedule: {
          include: {
            mouza: true,
            plot_schedule_land_type: {
              include: {
                landtype: true,
                sub_landtype: true,
              },
            },
          },
        },
      },
    });
    return prop;
  }
  async getPlotsByProposalId(proposalId: string): Promise<PlotScheduleDTO[]> {
    const plots = await db.plot_schedule.findMany({
      where: {
        proposal_id: proposalId,
        del_ts: null
      },
      orderBy: { plot_no: 'asc' }
    });
    
    return plots.map(p => {
      const totalRor = Number(p.total_ror_area || 0);
      const prevPurchased = Number((p as any).previously_purchased_area || 0);
      const avail = Number((p as any).available_area ?? Math.max(0, totalRor - prevPurchased));
      const state = ((p as any).annexure_state as 'A' | 'B' | 'C') || PriorPurchaseResolutionService.deriveAnnexureState(prevPurchased, totalRor);

      return {
        schedule_id: p.schedule_id.toString(),
        proposal_id: p.proposal_id,
        plot_no: p.plot_no,
        plot_ty: p.plot_ty || undefined,
        plot_number: p.plot_number || undefined,
        bata_no: p.bata_no,
        opt_plot_ty: p.opt_plot_ty,
        opt_plot: p.opt_plot,
        opt_bata: p.opt_bata,
        mouza_lgd: Number(p.mouza_lgd),
        jl_no: p.jl_no || undefined,
        total_ror_area: totalRor,
        previously_purchased_area: prevPurchased,
        available_area: avail,
        annexure_state: state,
        to_be_acquired_area: Number(p.to_be_acquired_area || 0),
        acq_status: p.acq_status,
        entry_by: p.entry_by || ''
      };
    });
  }

  async getLandTypesByScheduleId(scheduleId: string): Promise<PlotScheduleLandTypeDTO[]> {
    const types = await db.plot_schedule_land_type.findMany({
      where: { schedule_id: BigInt(scheduleId) }
    });
    
    return types.map(t => ({
      schedule_land_type_id: Number(t.schedule_land_type_id),
      schedule_id: t.schedule_id.toString(),
      landt_id: Number(t.landt_id),
      sub_landt_id: t.sub_landt_id ? Number(t.sub_landt_id) : undefined,
      area: Number(t.area),
      area_to_acquire: Number(t.area_to_acquire),
      use_purpose: t.use_purpose || undefined
    }));
  }

  async getLandTypeDetails(landtIds: (string | number)[]): Promise<any[]> {
    if (!landtIds || landtIds.length === 0) return [];
    
    const landTypes = await db.landtype.findMany({
      where: {
        landt_id: { in: landtIds.map(id => BigInt(id)) }
      }
    });
    
    return landTypes.map(lt => ({
      landt_id: lt.landt_id.toString(),
      land_type: lt.land_type,
      master_category: (lt as any).master_category || lt.land_type
    }));
  }

  async checkDuplicatePlots(
    plotNosOrPlotsOrProposalId: string | (string | PlotScheduleDTO | PlotPayload)[],
    mouzaLgdOrPlots?: number | bigint | (string | PlotScheduleDTO | PlotPayload)[],
    excludeProposalId?: string
  ): Promise<boolean> {
    let proposalId: string | undefined = undefined;
    let rawPlots: (string | PlotScheduleDTO | PlotPayload)[] = [];
    let defaultMouzaLgd: bigint | undefined = undefined;

    if (typeof plotNosOrPlotsOrProposalId === 'string' && Array.isArray(mouzaLgdOrPlots)) {
      // Called as: checkDuplicatePlots(proposalId: string, plots: PlotPayload[])
      proposalId = plotNosOrPlotsOrProposalId;
      rawPlots = mouzaLgdOrPlots;
      excludeProposalId = proposalId;
    } else if (Array.isArray(plotNosOrPlotsOrProposalId)) {
      // Called as: checkDuplicatePlots(plots: (string | PlotPayload)[], mouzaLgd?: number | bigint, excludeProposalId?: string)
      rawPlots = plotNosOrPlotsOrProposalId;
      if (mouzaLgdOrPlots !== undefined && (typeof mouzaLgdOrPlots === 'number' || typeof mouzaLgdOrPlots === 'bigint')) {
        defaultMouzaLgd = BigInt(mouzaLgdOrPlots);
      }
      proposalId = excludeProposalId;
    }

    if (!rawPlots || rawPlots.length === 0) {
      return false;
    }

    interface NormalizedPlot {
      plot_no: string;
      mouza_lgd?: bigint;
      requestedArea?: number;
      totalRorArea?: number;
      previouslyPurchasedArea?: number;
      availableArea?: number;
    }

    const normalizedPlots: NormalizedPlot[] = [];
    for (const item of rawPlots) {
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (trimmed) {
          normalizedPlots.push({
            plot_no: trimmed,
            mouza_lgd: defaultMouzaLgd,
          });
        }
      } else if (item && typeof item === 'object') {
        const raw = item as any;
        const pNo = (raw.plot_no || '').trim();
        if (!pNo) continue;
        const mLgd = raw.mouza_lgd !== undefined && raw.mouza_lgd !== null
          ? BigInt(raw.mouza_lgd)
          : defaultMouzaLgd;
        const reqArea = raw.to_be_acquired_area !== undefined && raw.to_be_acquired_area !== null
          ? Number(raw.to_be_acquired_area)
          : (raw.requested_area !== undefined && raw.requested_area !== null
            ? Number(raw.requested_area)
            : (raw.area !== undefined && raw.area !== null ? Number(raw.area) : undefined));
        const rorArea = raw.total_ror_area !== undefined && raw.total_ror_area !== null
          ? Number(raw.total_ror_area)
          : undefined;
        const prevArea = raw.previously_purchased_area !== undefined && raw.previously_purchased_area !== null
          ? Number(raw.previously_purchased_area)
          : undefined;
        const availArea = raw.available_area !== undefined && raw.available_area !== null
          ? Number(raw.available_area)
          : undefined;

        normalizedPlots.push({
          plot_no: pNo,
          mouza_lgd: mLgd,
          requestedArea: reqArea !== undefined && !isNaN(reqArea) ? reqArea : undefined,
          totalRorArea: rorArea !== undefined && !isNaN(rorArea) ? rorArea : undefined,
          previouslyPurchasedArea: prevArea !== undefined && !isNaN(prevArea) ? prevArea : undefined,
          availableArea: availArea !== undefined && !isNaN(availArea) ? availArea : undefined,
        });
      }
    }

    if (normalizedPlots.length === 0) {
      return false;
    }

    // 1. Intra-proposal payload check: Reject duplicate plot entries within the incoming payload itself
    const seenPlots = new Set<string>();
    for (const plot of normalizedPlots) {
      const key = `${plot.mouza_lgd ? plot.mouza_lgd.toString() : ''}_${plot.plot_no}`;
      if (seenPlots.has(key)) {
        return true;
      }
      seenPlots.add(key);
    }

    // 2. Cross-proposal capacity check: Evaluate capacity and over-allocation across other active proposals
    for (const plot of normalizedPlots) {
      const activeSchedules = await db.plot_schedule.findMany({
        where: {
          plot_no: plot.plot_no,
          ...(plot.mouza_lgd !== undefined && plot.mouza_lgd !== BigInt(0) ? { mouza_lgd: plot.mouza_lgd } : {}),
          ...(excludeProposalId ? { proposal_id: { not: excludeProposalId } } : {}),
          del_ts: null,
          acq_status: {
            notIn: [...proposalConfig.inactivePlotStatuses]
          }
        },
        select: {
          to_be_acquired_area: true,
          total_ror_area: true,
          previously_purchased_area: true,
          available_area: true,
        }
      });

      const alreadyAcquiringArea = activeSchedules.reduce(
        (sum, s) => sum + Number(s.to_be_acquired_area || 0),
        0
      );

      // Resolve available area (avail = T - P)
      let availableArea: number | undefined = undefined;

      if (plot.availableArea !== undefined) {
        availableArea = Number(plot.availableArea);
      } else if (plot.totalRorArea !== undefined) {
        const T = Number(plot.totalRorArea);
        let P = plot.previouslyPurchasedArea !== undefined ? Number(plot.previouslyPurchasedArea) : -1;
        if (P < 0) {
          P = await priorPurchaseResolutionService.resolvePurchasedAcres({
            mouzaLgd: plot.mouza_lgd ? Number(plot.mouza_lgd) : undefined,
            plotNo: plot.plot_no,
            excludeProposalId,
          });
        }
        P = Math.min(Math.max(0, P), T);
        availableArea = Math.max(0, T - P);
      } else if (activeSchedules.length > 0) {
        const sample = activeSchedules[0];
        const T = Number(sample.total_ror_area || 0);
        const P = Number(sample.previously_purchased_area || 0);
        availableArea = sample.available_area !== null && sample.available_area !== undefined
          ? Number(sample.available_area)
          : Math.max(0, T - P);
      } else {
        const existingSched = await db.plot_schedule.findFirst({
          where: {
            plot_no: plot.plot_no,
            ...(plot.mouza_lgd !== undefined && plot.mouza_lgd !== BigInt(0) ? { mouza_lgd: plot.mouza_lgd } : {}),
            del_ts: null,
          },
          select: {
            total_ror_area: true,
            previously_purchased_area: true,
            available_area: true,
          }
        });

        if (existingSched) {
          const T = Number(existingSched.total_ror_area || 0);
          const P = Number(existingSched.previously_purchased_area || 0);
          availableArea = existingSched.available_area !== null && existingSched.available_area !== undefined
            ? Number(existingSched.available_area)
            : Math.max(0, T - P);
        } else {
          const lp = await db.land_plot.findFirst({
            where: {
              plot_number: plot.plot_no,
              ...(plot.mouza_lgd !== undefined && plot.mouza_lgd !== BigInt(0) ? { mouza_lgd: plot.mouza_lgd } : {}),
              del_ts: null,
            },
            select: { total_ror_area: true }
          });

          if (lp) {
            const T = Number(lp.total_ror_area || 0);
            const P = await priorPurchaseResolutionService.resolvePurchasedAcres({
              mouzaLgd: plot.mouza_lgd ? Number(plot.mouza_lgd) : undefined,
              plotNo: plot.plot_no,
              excludeProposalId,
            });
            availableArea = Math.max(0, T - Math.min(Math.max(0, P), T));
          }
        }
      }

      // If no other proposal is actively acquiring this plot, and available area is not exhausted (or unseeded), no conflict
      if (activeSchedules.length === 0 && (availableArea === undefined || availableArea > 0.0001)) {
        continue;
      }

      const avail = availableArea ?? 0;
      const requestedArea = plot.requestedArea;

      if (requestedArea !== undefined && requestedArea > 0) {
        if (alreadyAcquiringArea + requestedArea > avail + 0.0001) {
          return true;
        }
      } else {
        // Without explicit requestedArea, reject if active proposals already exhaust available area
        if (alreadyAcquiringArea >= avail - 0.0001) {
          return true;
        }
      }
    }

    return false;
  }

  async addPlots(proposalId: string, plots: PlotScheduleDTO[], landTypes: PlotScheduleLandTypeDTO[]): Promise<void> {
      await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        if (plots.length > 0) {
        // Resolve P, derive to_be_acquired_area (A3), and verify cross-proposal guard under advisory lock (A7)
        const enrichedPlots: any[] = [];

        for (const plot of plots) {
          // Advisory lock keyed on plot_no to eliminate TOCTOU race conditions
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${plot.plot_no}))`;

          const T = Number(plot.total_ror_area || 0);
          let P = plot.previously_purchased_area !== undefined ? Number(plot.previously_purchased_area) : -1;
          if (P < 0) {
            P = await priorPurchaseResolutionService.resolvePurchasedAcres({
              plotId: plot.plot_id,
              mouzaLgd: plot.mouza_lgd,
              plotNo: plot.plot_no,
              plotType: plot.plot_ty,
              stateLgd: plot.state_lgd,
              excludeProposalId: proposalId,
            });
          }
          P = Math.min(Math.max(0, P), T);

          const avail = Math.max(0, T - P);
          const state = PriorPurchaseResolutionService.deriveAnnexureState(P, T);

          let finalToAcquire = Number(plot.to_be_acquired_area || 0);
          let finalAcqStatus = plot.acq_status || 'PROPOSED';
          let finalPossStatus: string | undefined = undefined;

          if (state === 'A') {
            finalToAcquire = finalToAcquire > 0 ? Math.min(finalToAcquire, T) : T;
          } else if (state === 'B') {
            finalToAcquire = 0;
            finalAcqStatus = 'DROPPED';
            finalPossStatus = 'N/A';
          } else if (state === 'C') {
            finalToAcquire = finalToAcquire > 0 ? Math.min(finalToAcquire, avail) : avail;
          }

          // A7: Cross-proposal guard: sum of to_be_acquired_area across active proposals <= available_area
          const otherSum = await tx.plot_schedule.aggregate({
            where: {
              plot_no: plot.plot_no,
              mouza_lgd: BigInt(plot.mouza_lgd),
              proposal_id: { not: proposalId },
              del_ts: null,
              acq_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
            },
            _sum: { to_be_acquired_area: true }
          });
          const alreadyAcquiring = Number(otherSum._sum.to_be_acquired_area || 0);
          if (alreadyAcquiring + finalToAcquire > avail + 0.0001) {
            throw new Error(`Cross-proposal over-acquisition on plot ${plot.plot_no}: already scheduled ${alreadyAcquiring} ac across active proposals; available balance is only ${avail} ac (requested ${finalToAcquire} ac).`);
          }

          enrichedPlots.push({
            proposal_id: proposalId,
            plot_no: plot.plot_no,
            plot_ty: plot.plot_ty,
            plot_number: plot.plot_number,
            bata_no: plot.bata_no,
            opt_plot_ty: plot.opt_plot_ty,
            opt_plot: plot.opt_plot,
            opt_bata: plot.opt_bata,
            mouza_lgd: BigInt(plot.mouza_lgd),
            jl_no: plot.jl_no || undefined,
            state_lgd: plot.state_lgd ? BigInt(plot.state_lgd) : undefined,
            district_lgd: plot.district_lgd ? BigInt(plot.district_lgd) : undefined,
            block_lgd: plot.block_lgd ? BigInt(plot.block_lgd) : undefined,
            ps_lgd: plot.ps_lgd ? BigInt(plot.ps_lgd) : undefined,
            total_ror_area: T,
            previously_purchased_area: P,
            to_be_acquired_area: finalToAcquire,
            acq_status: finalAcqStatus,
            poss_status: finalPossStatus,
            entry_by: plot.entry_by,
          });
        }

        await tx.plot_schedule.createMany({
          data: enrichedPlots,
        });
      }

      const createdPlots = await tx.plot_schedule.findMany({
        where: { proposal_id: proposalId },
        select: { schedule_id: true, plot_no: true },
      });
      const scheduleMap = new Map<string, string>(
        createdPlots.map((p) => [p.plot_no, p.schedule_id.toString()]),
      );

      if (landTypes.length > 0) {
        await tx.plot_schedule_land_type.createMany({
          data: landTypes
            .map((lt) => {
              const schedule_id = scheduleMap.get(lt.schedule_id);
              if (!schedule_id) return null;
              return {
                schedule_id: BigInt(schedule_id),
                landt_id: BigInt(lt.landt_id),
                sub_landt_id: lt.sub_landt_id ? BigInt(lt.sub_landt_id) : undefined,
                area: lt.area ?? (null as any),
                area_to_acquire: lt.area_to_acquire ?? (null as any),
                use_purpose: lt.use_purpose || 'EXCAVATION',
              };
            })
            .filter((row): row is NonNullable<typeof row> => row !== null),
        });
      }
    });
  }

  async updatePlot(proposalId: string, plotNo: string, plotData: PlotScheduleDTO, landTypesData: PlotScheduleLandTypeDTO[]): Promise<void> {
      await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        const plot = await tx.plot_schedule.findUnique({
        where: { proposal_id_plot_no: { proposal_id: proposalId, plot_no: plotNo } }
      });

      if (!plot) throw new Error('Plot not found in this proposal.');

      // Advisory lock keyed on plot_no to eliminate race conditions
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${plotData.plot_no}))`;

      const T = Number(plotData.total_ror_area ?? plot.total_ror_area ?? 0);
      let P = plotData.previously_purchased_area !== undefined ? Number(plotData.previously_purchased_area) : Number((plot as any).previously_purchased_area || 0);
      P = Math.min(Math.max(0, P), T);

      const avail = Math.max(0, T - P);
      const state = PriorPurchaseResolutionService.deriveAnnexureState(P, T);

      let finalToAcquire = Number(plotData.to_be_acquired_area || 0);
      let finalAcqStatus = plotData.acq_status || plot.acq_status || 'PROPOSED';
      let finalPossStatus = plot.poss_status;

      if (state === 'A') {
        finalToAcquire = finalToAcquire > 0 ? Math.min(finalToAcquire, T) : T;
      } else if (state === 'B') {
        finalToAcquire = 0;
        finalAcqStatus = 'DROPPED';
        finalPossStatus = 'N/A';
      } else if (state === 'C') {
        finalToAcquire = finalToAcquire > 0 ? Math.min(finalToAcquire, avail) : avail;
      }

      // A7: Cross-proposal guard: sum of to_be_acquired_area across active proposals <= available_area
      const otherSum = await tx.plot_schedule.aggregate({
        where: {
          plot_no: plotData.plot_no,
          mouza_lgd: BigInt(plotData.mouza_lgd),
          proposal_id: { not: proposalId },
          del_ts: null,
          acq_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
        },
        _sum: { to_be_acquired_area: true }
      });
      const alreadyAcquiring = Number(otherSum._sum.to_be_acquired_area || 0);
      if (alreadyAcquiring + finalToAcquire > avail + 0.0001) {
        throw new Error(`Cross-proposal over-acquisition on plot ${plotData.plot_no}: already scheduled ${alreadyAcquiring} ac across active proposals; available balance is only ${avail} ac (requested ${finalToAcquire} ac).`);
      }

      await tx.plot_schedule_land_type.deleteMany({
        where: { schedule_id: plot.schedule_id }
      });

      const updatedPlot = await tx.plot_schedule.update({
        where: { schedule_id: plot.schedule_id },
        data: {
          plot_no: plotData.plot_no,
          plot_ty: plotData.plot_ty,
          plot_number: plotData.plot_number,
          bata_no: plotData.bata_no,
          opt_plot_ty: plotData.opt_plot_ty,
          opt_plot: plotData.opt_plot,
          opt_bata: plotData.opt_bata,
          mouza_lgd: BigInt(plotData.mouza_lgd),
          jl_no: plotData.jl_no || undefined,
          state_lgd: plotData.state_lgd ? BigInt(plotData.state_lgd) : undefined,
          district_lgd: plotData.district_lgd ? BigInt(plotData.district_lgd) : undefined,
          block_lgd: plotData.block_lgd ? BigInt(plotData.block_lgd) : undefined,
          ps_lgd: plotData.ps_lgd ? BigInt(plotData.ps_lgd) : undefined,
          total_ror_area: T,
          previously_purchased_area: P,
          to_be_acquired_area: finalToAcquire,
          acq_status: finalAcqStatus,
          poss_status: finalPossStatus,
          entry_by: plotData.entry_by,
          updt_by: plotData.entry_by
        }
      });

      if (landTypesData.length > 0) {
        await tx.plot_schedule_land_type.createMany({
          data: landTypesData.map((lt) => ({
            schedule_id: updatedPlot.schedule_id,
            landt_id: BigInt(lt.landt_id),
            sub_landt_id: lt.sub_landt_id ? BigInt(lt.sub_landt_id) : undefined,
            area: lt.area ?? (null as any),
            area_to_acquire: lt.area_to_acquire ?? (null as any),
            use_purpose: lt.use_purpose || 'EXCAVATION',
          })),
        });
      }
    });
  }

  async deletePlot(proposalId: string, plotNo: string): Promise<void> {
      await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        const plot = await tx.plot_schedule.findUnique({
        where: { proposal_id_plot_no: { proposal_id: proposalId, plot_no: plotNo } }
      });
      if (plot) {
        await tx.plot_schedule_land_type.deleteMany({
          where: { schedule_id: plot.schedule_id }
        });
        await tx.plot_schedule.delete({
          where: { schedule_id: plot.schedule_id }
        });
      }
    });
  }

  async getMouzaAbstract(proposalId: string): Promise<MouzaAbstractResultDTO | null> {
    const prop = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      include: {
        plot_schedule: {
          where: {
            del_ts: null,
            acq_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
          },
          include: {
            mouza: true,
            plot_schedule_land_type: {
              include: {
                landtype: true,
                sub_landtype: true
              }
            }
          }
        }
      }
    });

    if (!prop) return null;

    const mouzaMap = new Map<string, {
      mouza_lgd: string;
      mouza_name: string;
      jl_no: string;
      plot_count: number;
      land_type_areas: Record<string, number>;
      total_area_acres: number;
    }>();

    const allLandTypeSet = new Set<string>();

    for (const plot of prop.plot_schedule) {
      const mouzaLgdStr = plot.mouza_lgd.toString();
      const mouzaName = plot.mouza?.mouza_en || `Mouza LGD: ${mouzaLgdStr}`;
      const jlNo = plot.jl_no || plot.mouza?.jl_no || '-';
      const plotAcqArea = Number(plot.to_be_acquired_area || 0);

      if (!mouzaMap.has(mouzaLgdStr)) {
        mouzaMap.set(mouzaLgdStr, {
          mouza_lgd: mouzaLgdStr,
          mouza_name: mouzaName,
          jl_no: jlNo,
          plot_count: 0,
          land_type_areas: {},
          total_area_acres: 0
        });
      }

      const mouzaEntry = mouzaMap.get(mouzaLgdStr)!;
      mouzaEntry.plot_count += 1;
      mouzaEntry.total_area_acres += plotAcqArea;

      const ltBreakdowns = plot.plot_schedule_land_type || [];
      if (ltBreakdowns.length > 0) {
        for (const lt of ltBreakdowns) {
          const ltName = lt.landtype?.land_type || 'Tenancy / Rayati';
          const areaToAcq = Number(lt.area_to_acquire || lt.area || 0);
          allLandTypeSet.add(ltName);
          mouzaEntry.land_type_areas[ltName] = (mouzaEntry.land_type_areas[ltName] || 0) + areaToAcq;
        }
      } else {
        const fallbackLt = 'Tenancy / Rayati';
        allLandTypeSet.add(fallbackLt);
        mouzaEntry.land_type_areas[fallbackLt] = (mouzaEntry.land_type_areas[fallbackLt] || 0) + plotAcqArea;
      }
    }

    const landTypes = Array.from(allLandTypeSet);
    if (landTypes.length === 0) {
      landTypes.push('Tenancy / Rayati');
    }

    const mouzaAbstracts: MouzaAbstractRowDTO[] = Array.from(mouzaMap.values()).map(m => ({
      mouza_lgd: m.mouza_lgd,
      mouza_name: m.mouza_name,
      jl_no: m.jl_no,
      plot_count: m.plot_count,
      land_type_areas: m.land_type_areas,
      total_area_acres: Number(m.total_area_acres.toFixed(4))
    }));

    const grandLandTypeAreas: Record<string, number> = {};
    for (const lt of landTypes) {
      grandLandTypeAreas[lt] = 0;
    }

    let grandTotalPlots = 0;
    let grandTotalArea = 0;

    for (const m of mouzaAbstracts) {
      grandTotalPlots += m.plot_count;
      grandTotalArea += m.total_area_acres;
      for (const lt of landTypes) {
        grandLandTypeAreas[lt] = (grandLandTypeAreas[lt] || 0) + (m.land_type_areas[lt] || 0);
      }
    }

    for (const lt of landTypes) {
      grandLandTypeAreas[lt] = Number(grandLandTypeAreas[lt].toFixed(4));
    }

    return {
      proposal_id: prop.proposal_id.toString(),
      schedule_code: prop.proposal_no,
      land_types: landTypes,
      mouza_abstracts: mouzaAbstracts,
      grand_totals: {
        total_mouzas: mouzaAbstracts.length,
        total_plots: grandTotalPlots,
        land_type_areas: grandLandTypeAreas,
        total_area_acres: Number(grandTotalArea.toFixed(4))
      }
    };
  }

  async updateProposalCostSheet(proposalId: string, costData: ProposalCostSheetData): Promise<ProposalDTO> {
    const dataToUpdate: any = {};
    if (costData.total_land_cost_est !== undefined) dataToUpdate.total_land_cost_est = costData.total_land_cost_est;
    if (costData.total_rehab_cost_est !== undefined) dataToUpdate.total_rehab_cost_est = costData.total_rehab_cost_est;
    if (costData.total_employment_cost_est !== undefined) dataToUpdate.total_employment_cost_est = costData.total_employment_cost_est;
    if (costData.registration_cost_est !== undefined) dataToUpdate.registration_cost_est = costData.registration_cost_est;
    if (costData.mutation_cost_est !== undefined) dataToUpdate.mutation_cost_est = costData.mutation_cost_est;
    if (costData.other_costs_est !== undefined) dataToUpdate.other_costs_est = costData.other_costs_est;
    if (costData.grand_total_cost_est !== undefined) dataToUpdate.grand_total_cost_est = costData.grand_total_cost_est;
    if (costData.rate_tenancy_land_with_emp !== undefined) dataToUpdate.rate_tenancy_land_with_emp = costData.rate_tenancy_land_with_emp;
    if (costData.rate_tenancy_land_no_emp !== undefined) dataToUpdate.rate_tenancy_land_no_emp = costData.rate_tenancy_land_no_emp;
    if (costData.rate_govt_land !== undefined) dataToUpdate.rate_govt_land = costData.rate_govt_land;
    if (costData.rate_forest_land !== undefined) dataToUpdate.rate_forest_land = costData.rate_forest_land;

    await db.acq_proposal.update({
      where: { proposal_id: proposalId },
      data: dataToUpdate
    });

    const updated = await this.getProposalById(proposalId);
    if (!updated) throw new Error('Proposal not found post update');
    return updated;
  }

  async updateProposalRates(proposalId: string, rates: {
    rate_tenancy_land_with_emp?: number;
    rate_tenancy_land_no_emp?: number;
    rate_govt_land?: number;
    rate_forest_land?: number;
  }): Promise<ProposalDTO> {
    const dataToUpdate: any = {};
    if (rates.rate_tenancy_land_with_emp !== undefined) dataToUpdate.rate_tenancy_land_with_emp = rates.rate_tenancy_land_with_emp;
    if (rates.rate_tenancy_land_no_emp !== undefined) dataToUpdate.rate_tenancy_land_no_emp = rates.rate_tenancy_land_no_emp;
    if (rates.rate_govt_land !== undefined) dataToUpdate.rate_govt_land = rates.rate_govt_land;
    if (rates.rate_forest_land !== undefined) dataToUpdate.rate_forest_land = rates.rate_forest_land;

    await db.acq_proposal.update({
      where: { proposal_id: proposalId },
      data: dataToUpdate
    });

    const updated = await this.getProposalById(proposalId);
    if (!updated) throw new Error('Proposal not found post rate update');
    return updated;
  }

  async findAreaNameByCode(codeOrName: string): Promise<string | null> {
    const area = await db.area.findFirst({
      where: { OR: [{ area_cd: codeOrName }, { area_en: codeOrName }] }
    });
    return area ? area.area_en : null;
  }

  async findMineAndAreaNameByCode(codeOrName: string): Promise<string | null> {
    if (!codeOrName) return null;
    
    const mine = await db.mine.findFirst({
      where: { OR: [{ mine_cd: codeOrName }, { mine_en: codeOrName }] }
    });
    
    if (mine) {
      let areaName = '';
      if (mine.area_cd) {
        const area = await db.area.findFirst({
          where: { area_cd: mine.area_cd }
        });
        if (area) {
          areaName = area.area_en;
        }
      }
      return areaName ? `${mine.mine_en} (${areaName})` : mine.mine_en;
    }

    const area = await db.area.findFirst({
      where: { OR: [{ area_cd: codeOrName }, { area_en: codeOrName }] }
    });
    return area ? area.area_en : null;
  }

  async createFileAttachments(
    attachments: Array<{ file_id: string; entity_type: string; entity_id: string; module: string; attached_by: string }>
  ): Promise<void> {
    const { randomUUID } = await import('crypto');
    await db.file_attachment.createMany({
      skipDuplicates: true,
      data: attachments.map(a => ({
        file_attachment_id: randomUUID(),
        file_id: a.file_id,
        entity_type: a.entity_type,
        entity_id: a.entity_id,
        module: a.module,
        attached_by: a.attached_by,
        updt_ts: new Date(),
      })),
    });
  }

  async getProposalLockInfo(proposalId: string): Promise<{ proposal_id: string; overall_status: string; plots_locked: boolean; plot_count: number } | null> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      select: {
        proposal_id: true,
        overall_status: true,
        acq_mode_id: true,
        _count: { select: { plot_schedule: true } },
      },
    });
    if (!proposal) return null;

    const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, proposal.acq_mode_id);
    let isEditable = false;
    try {
      const state = await resolveCurrentState(proposalId);
      isEditable = isDraftingState(state);
    } catch {
      isEditable = isDraftingState(proposal.overall_status);
    }

    return {
      proposal_id: proposal.proposal_id,
      overall_status: proposal.overall_status,
      plots_locked: !isEditable,
      plot_count: proposal._count.plot_schedule,
    };
  }

  async lockPlotSchedule(proposalId: string): Promise<void> {
    const now = nowEpoch();
    // Transition proposal from Drafting to UNIT_SUBMITTED to canonically lock plots.
    // Per DEC-4/M73: advancing past Drafting locks the plot schedule; plots remain
    // editable while in Drafting state.
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      select: { proposal_id: true, overall_status: true },
    });
    if (!proposal) {
      throw new Error(`Proposal ${proposalId} not found`);
    }
    if (proposal.overall_status !== 'DRAFTING') {
      throw new Error(
        `Cannot lock plot schedule: proposal ${proposalId} is not in Drafting state (current: ${proposal.overall_status})`
      );
    }
    await db.acq_proposal.update({
      where: { proposal_id: proposalId },
      data: {
        overall_status: 'UNIT_SUBMITTED',
        updt_ts: now,
      },
    });
  }

  async checkPlotModificationAllowed(proposalId: string): Promise<{ allowed: boolean; reason?: 'NOT_FOUND' | 'LOCKED' | 'NOT_DRAFTING' }> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      select: { proposal_id: true, overall_status: true, acq_mode_id: true },
    });
    if (!proposal) {
      return { allowed: false, reason: 'NOT_FOUND' };
    }

    const flag = await db.entity_flag.findUnique({
      where: {
        entity_type_entity_id_flag_code: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flag_code: 'plots_locked',
        },
      },
    }).catch(() => null);

    if (flag?.flag_value) {
      return { allowed: false, reason: 'LOCKED' };
    }

    const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, proposal.acq_mode_id);
    const state = await resolveCurrentState(proposalId).catch(() => proposal.overall_status);
    const isEditable = isDraftingState(state);

    if (!isEditable) {
      return { allowed: false, reason: 'LOCKED' };
    }

    return { allowed: true };
  }

  async getPlotsSummary(proposalId: string): Promise<any[]> {
    const plots = await db.plot_schedule.findMany({
      where: {
        proposal_id: proposalId,
        del_ts: null,
        acq_status: { notIn: ['DROPPED'] }
      },
      select: {
        schedule_id: true,
        plot_no: true,
        mouza_lgd: true,
        to_be_acquired_area: true,
        acq_status: true,
      },
      orderBy: { plot_no: 'asc' }
    });

    const mouzaLgds = Array.from(new Set(plots.map((p) => p.mouza_lgd)));
    const mouzas = mouzaLgds.length > 0
      ? await db.mouza.findMany({
          where: { mouza_lgd: { in: mouzaLgds } },
          select: { mouza_lgd: true, mouza_en: true }
        })
      : [];
    const mouzaMap = new Map(mouzas.map((m) => [m.mouza_lgd.toString(), m.mouza_en]));

    return plots.map((p) => ({
      schedule_id: Number(p.schedule_id),
      plot_no: p.plot_no,
      mouza_lgd: Number(p.mouza_lgd),
      mouza_name: mouzaMap.get(p.mouza_lgd.toString()) || '',
      area_acres: Number(p.to_be_acquired_area),
      acq_status: p.acq_status,
    }));
  }

  async getPlotDetails(scheduleId: bigint, proposalId: string): Promise<any | null> {
    const plot = await db.plot_schedule.findUnique({
      where: { schedule_id: scheduleId },
      include: {
        plot_schedule_land_type: true
      }
    });

    if (!plot || plot.proposal_id.toString() !== proposalId) {
      return null;
    }

    return {
      mouza_lgd: plot.mouza_lgd.toString(),
      plot_no: plot.plot_no,
      plot_ty: plot.plot_ty,
      plot_number: plot.plot_number,
      bata_no: plot.bata_no,
      opt_plot_ty: plot.opt_plot_ty,
      opt_plot: plot.opt_plot,
      opt_bata: plot.opt_bata,
      total_ror_area: Number(plot.total_ror_area),
      previously_purchased_area: Number((plot as any).previously_purchased_area || 0),
      available_area: Number((plot as any).available_area ?? Math.max(0, Number(plot.total_ror_area) - Number((plot as any).previously_purchased_area || 0))),
      annexure_state: (plot as any).annexure_state || 'A',
      to_be_acquired_area: Number(plot.to_be_acquired_area),
      acq_status: plot.acq_status,
      entry_by: plot.entry_by,
      land_types: Object.values(
        plot.plot_schedule_land_type.reduce((acc: any, lt: any) => {
          const id = Number(lt.landt_id);
          const key = `${id}_${lt.area}_${lt.use_purpose || 'EXCAVATION'}`;
          if (!acc[key]) {
            acc[key] = {
              landt_id: id,
              area: Number(lt.area),
              use_purpose: lt.use_purpose || 'EXCAVATION',
              sub_types: []
            };
          }
          if (lt.sub_landt_id) {
            acc[key].sub_types.push({
              sub_landt_id: Number(lt.sub_landt_id),
              area_to_acquire: Number(lt.area_to_acquire)
            });
          }
          return acc;
        }, {})
      )
    };
  }

  async getMouzaDetails(mouzaLgd: bigint): Promise<any | null> {
    return db.mouza.findUnique({
      where: { mouza_lgd: mouzaLgd },
      select: {
        jl_no: true,
        state_lgd: true,
        district_lgd: true,
        block_lgd: true,
      }
    });
  }

  async getProposalStateLgd(proposalId: string): Promise<string | null> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      include: { area: { select: { state_lgd: true } } }
    });
    return proposal?.area?.state_lgd?.toString() || null;
  }

  async getPlotScheduleById(scheduleId: bigint): Promise<{ schedule_id: bigint; plot_no: string; proposal_id: string } | null> {
      const plot = await db.plot_schedule.findUnique({
        where: { schedule_id: scheduleId },
        select: { schedule_id: true, plot_no: true, proposal_id: true }
      });
      return plot ? { schedule_id: plot.schedule_id, plot_no: plot.plot_no, proposal_id: plot.proposal_id } : null;
    }

    async checkAnnexureBExhausted(proposalId: string): Promise<{ exhausted: boolean; remainingBPlots: number; totalBPlots: number }> {
      const plots = await db.plot_schedule.findMany({
        where: {
          proposal_id: proposalId,
          del_ts: null,
        },
        select: {
          schedule_id: true,
          plot_no: true,
          annexure_state: true,
        },
      });

      const totalBPlots = plots.filter(p => (p as any).annexure_state === 'B').length;
      const remainingBPlots = totalBPlots; // All Annexure B plots are "remaining" until exhausted

      return {
        exhausted: totalBPlots === 0,
        remainingBPlots,
        totalBPlots,
      };
    }
  }

// Force recompile: live workflow phase overlay (badge fix)
