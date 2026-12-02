import { Result, Ok, Fail } from '@/core'
import { Project } from '@/domain/entities/project/Project'
import { Proposal } from '@/domain/entities/proposal'
import { db } from '@/lib/db'
import { buildLandCategoryMap } from '@/core/compliance/utils/landCategoryMap'
import { proposalConfig } from '@/core/config/proposal.config'

export interface LimitCheckResult {
  isLimitBreached: boolean
  breachReasons: string[]
  details: {
    areaLimitAcres: number
    currentAreaAcres: number
    proposalAreaAcres: number
    budgetCeiling: number
    currentBudgetUsed: number
    proposalBudgetEst: number
    employmentQuota: number
    currentJobs: number
    proposalJobsEst: number
  }
}

export class ProjectLimitService {
  /**
   * Checks if a proposal breaches the project's approved baseline limits.
   * If it does, the proposal must be routed for Form-XXII board escalation.
   */
  async checkProposalLimits(project: Project, proposal: Proposal): Promise<Result<LimitCheckResult>> {
    try {
      const isLocked = project.isLocked()
      
      const projectAcreLimit = parseFloat(project.totalApprovedArea.toDecimal().toString())
      const projectBudgetCeiling = parseFloat(project.landBudget.add(project.rrBudget).toDecimal().toString())
      const projectEmploymentQuota = project.totalEmpSanctioned || 0

      // Query database for running totals of other proposals in this project
      // For a real implementation, we should sum up area, estimated budget, and estimated jobs
      // of all proposals in the project EXCEPT the one being checked, OR if it's new, all of them.
      
      // To get accurate area, we sum plot_schedule to_be_acquired_area for all active proposals in this project
      const plotsSum = await db.plot_schedule.aggregate({
        where: {
          acq_proposal: {
            proj_cd: project.id,
            proposal_id: { not: proposal.id },
            overall_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
          },
          acq_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
        },
        _sum: {
          to_be_acquired_area: true
        }
      });

      const currentAreaAcres = Number(plotsSum._sum.to_be_acquired_area || 0);
      const proposalAreaAcres = parseFloat(proposal.totalArea.toDecimal().toString());

      // Fetch proposal record with plot schedule breakdown and rate fields
      const [propDb, landCategoryMap] = await Promise.all([
        db.acq_proposal.findUnique({
          where: { proposal_id: proposal.id },
          include: {
            plot_schedule: {
              include: {
                plot_schedule_land_type: true
              }
            }
          }
        }),
        buildLandCategoryMap()
      ]);

      let tenancyLand = 0, govtLand = 0, pattaLand = 0, forestLand = 0;
      (propDb?.plot_schedule || []).forEach(plot => {
        // Exclude fully purchased (Annexure B) or dropped plots
        if (plot.acq_status === 'DROPPED' || (plot as any).annexure_state === 'B') {
          return;
        }

        const T = Number(plot.total_ror_area || 0);
        const P = Number((plot as any).previously_purchased_area || 0);
        const netArea = (plot.to_be_acquired_area !== null && plot.to_be_acquired_area !== undefined)
          ? Number(plot.to_be_acquired_area)
          : Math.max(0, T - P);

        if (netArea <= 0) return;

        const ltList = plot.plot_schedule_land_type || [];
        if (ltList.length > 0) {
          const totalLtArea = ltList.reduce((acc, lt) => acc + Number(lt.area_to_acquire || lt.area || 0), 0);
          const ratio = (totalLtArea > 0 && totalLtArea !== netArea) ? (netArea / totalLtArea) : 1;

          ltList.forEach(lt => {
            const rawArea = Number(lt.area_to_acquire || lt.area || 0);
            const areaToAcq = rawArea * ratio;
            const category = landCategoryMap.get(Number(lt.landt_id)) || 'TENANCY';

            if (category === 'GOVT') govtLand += areaToAcq;
            else if (category === 'FOREST') forestLand += areaToAcq;
            else if (category === 'PATTA') pattaLand += areaToAcq;
            else tenancyLand += areaToAcq;
          });
        } else {
          tenancyLand += netArea;
        }
      });

      if ((tenancyLand + govtLand + pattaLand + forestLand) === 0 && proposalAreaAcres > 0) {
        tenancyLand = proposalAreaAcres;
      }

      // 1. Budget estimation based on land type rates
      const rTenancyWithEmp = Number(propDb?.rate_tenancy_land_with_emp || 0);
      const rTenancyNoEmp = Number(propDb?.rate_tenancy_land_no_emp || 0);
      const rGovt = Number(propDb?.rate_govt_land || 0);
      const rForest = Number(propDb?.rate_forest_land || 0);

      const tenancyRateToUse = rTenancyWithEmp || rTenancyNoEmp || (rGovt || rForest || 0);

      const calculatedLandCost = (tenancyLand * tenancyRateToUse) + 
                                (pattaLand * tenancyRateToUse) + 
                                (govtLand * (rGovt || tenancyRateToUse)) + 
                                (forestLand * (rForest || tenancyRateToUse));

      const storedEstBudget = Number(propDb?.total_land_cost_est || 0) + Number(propDb?.total_rehab_cost_est || 0) + Number(propDb?.total_employment_cost_est || 0);

      const currentBudgetUsed = currentAreaAcres * 1000000;
      const proposalBudgetEst = calculatedLandCost > 0 
        ? calculatedLandCost 
        : (storedEstBudget > 0 ? storedEstBudget : (tenancyRateToUse > 0 ? proposalAreaAcres * tenancyRateToUse : proposalAreaAcres * 1000000));

      // 2. Jobs estimation based on employment proposed count or tenancy acreage
      const currentJobs = Math.floor(currentAreaAcres / 2);
      const proposalJobsEst = (propDb?.employment_proposed_count && propDb.employment_proposed_count > 0)
        ? propDb.employment_proposed_count
        : Math.floor((tenancyLand + pattaLand) / 2);

      let isLimitBreached = false;
      const breachReasons: string[] = [];

      if (isLocked) {
        if (currentAreaAcres + proposalAreaAcres > projectAcreLimit) {
          isLimitBreached = true;
          breachReasons.push('Land Area Limit');
        }

        if (currentBudgetUsed + proposalBudgetEst > projectBudgetCeiling) {
          isLimitBreached = true;
          breachReasons.push('Budget Ceiling');
        }

        if (currentJobs + proposalJobsEst > projectEmploymentQuota) {
          isLimitBreached = true;
          breachReasons.push('Employment Quota');
        }
      }

      return Ok({
        isLimitBreached,
        breachReasons,
        details: {
          areaLimitAcres: projectAcreLimit,
          currentAreaAcres,
          proposalAreaAcres,
          budgetCeiling: projectBudgetCeiling,
          currentBudgetUsed,
          proposalBudgetEst,
          employmentQuota: projectEmploymentQuota,
          currentJobs,
          proposalJobsEst
        }
      });
    } catch (error: any) {
      return Fail(`Failed to check proposal limits: ${error.message}`)
    }
  }

  /**
   * Canonical query: Computes full proposal limit details & metrics.
   * Single Source of Truth reused by GET /api/proposals/[id]/limits and GetProposalDetailsUseCase.
   */
  async getProposalLimitDetails(proposalIdOrNo: string): Promise<Result<ProposalLimitDetailsResult>> {
    try {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(proposalIdOrNo);
      const orConditions: any[] = [{ proposal_no: proposalIdOrNo }];
      if (isUuid) orConditions.push({ proposal_id: proposalIdOrNo });

      const [prop, landCategoryMap] = await Promise.all([
        db.acq_proposal.findFirst({
          where: { OR: orConditions },
          include: {
            plot_schedule: {
              include: {
                plot_schedule_land_type: true
              }
            }
          }
        }),
        buildLandCategoryMap()
      ]);

      if (!prop) {
        return Fail(`Proposal not found for ID/Number: ${proposalIdOrNo}`);
      }

      const project = await db.project.findUnique({
        where: { projCd: prop.proj_cd },
        select: {
          projCd: true,
          projNm: true,
          totalApprovedArea: true,
          landBudget: true,
          rrBudget: true,
          totalEmpSanctioned: true,
          lockedAt: true,
        }
      });

      if (!project) {
        return Fail(`Project not found for proposal: ${prop.proj_cd}`);
      }

      // Sum area of other active proposals in this project
      const otherProposalsArea = await db.plot_schedule.aggregate({
        where: {
          acq_proposal: {
            proj_cd: prop.proj_cd,
            proposal_id: { not: prop.proposal_id },
            overall_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
          },
          acq_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
        },
        _sum: { to_be_acquired_area: true }
      });

      // Sum proposed jobs of other active proposals in this project
      const otherProposalsJobs = await db.acq_proposal.aggregate({
        where: {
          proj_cd: prop.proj_cd,
          proposal_id: { not: prop.proposal_id },
          overall_status: { notIn: ['CANCELLED', 'REJECTED'] }
        },
        _sum: { employment_proposed_count: true }
      });

      const parsePositiveArea = (...vals: any[]): number => {
        for (const v of vals) {
          if (v !== null && v !== undefined) {
            const n = parseFloat(v.toString());
            if (!isNaN(n) && n > 0) return n;
          }
        }
        return 0;
      };

      // Area of this proposal's plots & land type breakup
      let tenancyLand = 0, govtLand = 0, pattaLand = 0, forestLand = 0;
      let thisAcres = 0;

      (prop.plot_schedule || []).forEach(plot => {
        if (plot.acq_status === 'DROPPED') return;
        const pArea = parsePositiveArea(plot.to_be_acquired_area, plot.total_ror_area);
        thisAcres += pArea;

        const ltList = plot.plot_schedule_land_type || [];
        if (ltList.length > 0) {
          ltList.forEach(lt => {
            const areaToAcq = parsePositiveArea(lt.area_to_acquire, lt.area, pArea);
            const category = landCategoryMap.get(Number(lt.landt_id)) || 'TENANCY';

            if (category === 'GOVT') govtLand += areaToAcq;
            else if (category === 'FOREST') forestLand += areaToAcq;
            else if (category === 'PATTA') pattaLand += areaToAcq;
            else tenancyLand += areaToAcq;
          });
        } else {
          tenancyLand += pArea;
        }
      });

      if (thisAcres === 0 && prop.tot_acq_area) {
        thisAcres = parseFloat(prop.tot_acq_area.toString());
      }
      if ((tenancyLand + govtLand + pattaLand + forestLand) === 0 && thisAcres > 0) {
        tenancyLand = thisAcres;
      }

      const projectAreaLimit = Number(project.totalApprovedArea || 0);
      const projectBudget = Number(project.landBudget || 0) + Number(project.rrBudget || 0);
      const projectJobQuota = project.totalEmpSanctioned || 0;

      const otherAcres = Number(otherProposalsArea._sum.to_be_acquired_area || 0);
      const totalAcres = otherAcres + thisAcres;

      // Rate per acre parameters
      const rTenancyWithEmp = Number(prop.rate_tenancy_land_with_emp || 0);
      const rTenancyNoEmp = Number(prop.rate_tenancy_land_no_emp || 0);
      const rGovt = Number(prop.rate_govt_land || 0);
      const rForest = Number(prop.rate_forest_land || 0);
      const tenancyRateToUse = rTenancyWithEmp || rTenancyNoEmp || (rGovt || rForest || 0);

      const calculatedLandCost = (tenancyLand * tenancyRateToUse) +
                                (pattaLand * tenancyRateToUse) +
                                (govtLand * (rGovt || tenancyRateToUse)) +
                                (forestLand * (rForest || tenancyRateToUse));

      const storedEstBudget = Number(prop.total_land_cost_est || 0) + Number(prop.total_rehab_cost_est || 0) + Number(prop.total_employment_cost_est || 0);

      const thisBudgetEst = calculatedLandCost > 0
        ? calculatedLandCost
        : (storedEstBudget > 0 ? storedEstBudget : (tenancyRateToUse > 0 ? thisAcres * tenancyRateToUse : thisAcres * 1000000));

      const otherBudgetEst = otherAcres * 1000000;
      const totalBudgetEst = otherBudgetEst + thisBudgetEst;

      // Jobs calculation: proposal proposed jobs (or acreage-derived) + other proposals
      const propEmpCount = prop.employment_proposed_count || 0;
      const thisJobsEst = propEmpCount > 0
        ? propEmpCount
        : Math.floor((tenancyLand + pattaLand) / 2);

      const otherJobsExplicit = Number(otherProposalsJobs._sum.employment_proposed_count || 0);
      const otherJobsEst = otherJobsExplicit > 0 ? otherJobsExplicit : Math.floor(otherAcres / 2);
      const totalJobsEst = otherJobsEst + thisJobsEst;

      const breaches: string[] = [];
      if (totalAcres > projectAreaLimit) breaches.push('Land Area');
      if (totalBudgetEst > projectBudget) breaches.push('Budget Ceiling');
      if (totalJobsEst > projectJobQuota) breaches.push('Employment Quota');

      return Ok({
        proposal_id: prop.proposal_id,
        project_id: prop.proj_cd,
        project_name: project.projNm,
        is_limit_breached: breaches.length > 0,
        breach_reasons: breaches,
        details: {
          area: {
            project_limit_acres: projectAreaLimit,
            other_proposals_acres: otherAcres,
            this_proposal_acres: thisAcres,
            total_acres: totalAcres,
            is_breached: totalAcres > projectAreaLimit,
          },
          budget: {
            project_ceiling_inr: projectBudget,
            estimated_total_inr: totalBudgetEst,
            this_proposal_est_inr: thisBudgetEst,
            is_breached: totalBudgetEst > projectBudget,
          },
          employment: {
            project_quota: projectJobQuota,
            estimated_total_jobs: totalJobsEst,
            this_proposal_est_jobs: thisJobsEst,
            is_breached: totalJobsEst > projectJobQuota,
          }
        }
      });
    } catch (e: any) {
      return Fail(`Failed to get proposal limit details: ${e.message}`);
    }
  }

  /**
   * Canonical query: Computes project-level limits & aggregate usage across proposals.
   * Single Source of Truth reused by GET /api/projects/[id]/limits and ProjectMasterView.
   */
  async getProjectLimitSummary(projectId: string): Promise<Result<ProjectLimitSummaryResult>> {
    try {
      const project = await db.project.findUnique({
        where: { projCd: projectId },
        select: {
          projCd: true,
          projNm: true,
          totalApprovedArea: true,
          landBudget: true,
          rrBudget: true,
          totalEmpSanctioned: true,
          lockedAt: true,
        }
      });

      if (!project) return Fail(`Project not found: ${projectId}`);

      // 1. Sum up area from all active proposals under this project
      const areaAgg = await db.plot_schedule.aggregate({
        where: {
          acq_proposal: {
            proj_cd: projectId,
            overall_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
          },
          acq_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
        },
        _sum: { to_be_acquired_area: true }
      });

      // 2. Sum up proposed jobs from all active proposals under this project
      const propJobsAgg = await db.acq_proposal.aggregate({
        where: {
          proj_cd: projectId,
          overall_status: { notIn: ['CANCELLED', 'REJECTED'] }
        },
        _sum: { employment_proposed_count: true }
      });

      // 3. Appointed HR applications count
      const appointedAppsCount = await db.application.count({
        where: {
          proj_cd: projectId,
          state: 'APPOINTED'
        }
      }).catch(() => 0);

      const currentAreaAcres = Number(areaAgg._sum.to_be_acquired_area || 0);
      const approvedAreaAcres = Number(project.totalApprovedArea || 0);
      const budgetCeiling = Number(project.landBudget || 0) + Number(project.rrBudget || 0);
      const employmentQuota = project.totalEmpSanctioned || 0;

      const currentBudgetEst = currentAreaAcres * 1000000;
      
      const explicitProposedJobs = Number(propJobsAgg._sum.employment_proposed_count || 0);
      const currentJobsEst = explicitProposedJobs > 0 ? explicitProposedJobs : Math.floor(currentAreaAcres / 2);

      const areaRemaining = approvedAreaAcres - currentAreaAcres;
      const budgetRemaining = budgetCeiling - currentBudgetEst;
      const jobsRemaining = employmentQuota - currentJobsEst;

      return Ok({
        project_id: projectId,
        project_name: project.projNm,
        is_locked: !!project.lockedAt,
        limits: {
          area: {
            approved_acres: approvedAreaAcres,
            used_acres: currentAreaAcres,
            remaining_acres: areaRemaining,
            utilization_pct: approvedAreaAcres > 0 ? ((currentAreaAcres / approvedAreaAcres) * 100).toFixed(1) : '0.0',
            is_breached: currentAreaAcres > approvedAreaAcres
          },
          budget: {
            ceiling_inr: budgetCeiling,
            used_est_inr: currentBudgetEst,
            remaining_est_inr: budgetRemaining,
            utilization_pct: budgetCeiling > 0 ? ((currentBudgetEst / budgetCeiling) * 100).toFixed(1) : '0.0',
            is_breached: currentBudgetEst > budgetCeiling
          },
          employment: {
            quota: employmentQuota,
            used_est: currentJobsEst,
            proposed_jobs: explicitProposedJobs,
            appointed_jobs: appointedAppsCount,
            remaining_est: jobsRemaining,
            utilization_pct: employmentQuota > 0 ? ((currentJobsEst / employmentQuota) * 100).toFixed(1) : '0.0',
            is_breached: currentJobsEst > employmentQuota
          }
        }
      });
    } catch (e: any) {
      return Fail(`Failed to get project limit summary: ${e.message}`);
    }
  }
}

export interface ProposalLimitDetailsResult {
  proposal_id: string
  project_id: string
  project_name: string
  is_limit_breached: boolean
  breach_reasons: string[]
  details: {
    area: {
      project_limit_acres: number
      other_proposals_acres: number
      this_proposal_acres: number
      total_acres: number
      is_breached: boolean
    }
    budget: {
      project_ceiling_inr: number
      estimated_total_inr: number
      this_proposal_est_inr: number
      is_breached: boolean
    }
    employment: {
      project_quota: number
      estimated_total_jobs: number
      this_proposal_est_jobs: number
      is_breached: boolean
    }
  }
}

export interface ProjectLimitSummaryResult {
  project_id: string
  project_name: string
  is_locked: boolean
  limits: {
    area: {
      approved_acres: number
      used_acres: number
      remaining_acres: number
      utilization_pct: string
      is_breached: boolean
    }
    budget: {
      ceiling_inr: number
      used_est_inr: number
      remaining_est_inr: number
      utilization_pct: string
      is_breached: boolean
    }
    employment: {
      quota: number
      used_est: number
      proposed_jobs?: number
      appointed_jobs?: number
      remaining_est: number
      utilization_pct: string
      is_breached: boolean
    }
  }
}
