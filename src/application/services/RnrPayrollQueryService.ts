import { Result, Ok, Fail } from '@/core/result/Result';
import {
  IRnrPayrollRepository,
  RnrPayrollData,
} from '@/modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import {
  RnrEntitlementCalculationService,
  RnrEntitlementPackage,
} from '@/domain/services/rnr/RnrEntitlementCalculationService';
import { resolveAcqModeAlias } from '@/lib/utils/acq-mode';

export class RnrPayrollQueryService {
  constructor(private readonly rnrPayrollRepo: IRnrPayrollRepository) {}

  async getAll(): Promise<Result<RnrPayrollData[]>> {
    try {
      const payrolls = await this.rnrPayrollRepo.findAll();
      return Ok(payrolls);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }

  async getById(id: string): Promise<Result<RnrPayrollData>> {
    try {
      if (!id || id.trim() === '') {
        return Fail('validation.required: id is required');
      }
      const payroll = await this.rnrPayrollRepo.findById(id);
      if (!payroll) {
        return Fail('R&R payroll not found');
      }
      return Ok(payroll);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }

  async getEligibleFamilies(proposalId: string): Promise<Result<any[]>> {
    if (!proposalId || proposalId.trim() === '') {
      return Fail('validation.required: proposal_id is required');
    }
    try {
      const data = await this.rnrPayrollRepo.findBuilderData(proposalId);
      return Ok(data);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }

  async getSorRates(): Promise<Result<any>> {
    try {
      if (!this.rnrPayrollRepo.getSorRates) {
        return Fail('SOR rates query not supported by repository');
      }
      const rates = await this.rnrPayrollRepo.getSorRates();
      return Ok(rates);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }

  async getFamilyEntitlements(pafId: string): Promise<Result<RnrEntitlementPackage>> {
    if (!pafId || pafId.trim() === '') {
      return Fail('validation.required: paf_id is required');
    }
    try {
      const family = this.rnrPayrollRepo.findPafFamilyById ? await this.rnrPayrollRepo.findPafFamilyById(pafId, { includeActiveAssets: true }) : null;

      if (!family) {
        return Fail(`PAF family '${pafId}' not found`);
      }

      // Statutory framework comes from the proposal — never a hardcoded default.
      const acqModeId = family.acq_proposal?.acq_mode_id;
      if (acqModeId === null || acqModeId === undefined) {
        return Fail(
          `ACQ_MODE_UNRESOLVED: PAF family '${pafId}' has no acquisition mode on its proposal`
        );
      }

      const entitlementPkg = RnrEntitlementCalculationService.calculateEntitlements({
        paf_id: family.paf_id,
        proposal_id: family.proposal_id,
        proj_cd: family.proj_cd,
        family_head_name: family.family_head_name,
        pan_hash: family.pan_hash,
        pan_last4: family.pan_last4,
        category: family.category,
        is_bpl: family.is_bpl,
        is_sc: family.sc_st_obc === 'SC',
        is_st: family.sc_st_obc === 'ST',
        sc_st_obc: family.sc_st_obc,
        is_female_headed: family.is_female_headed,
        has_disabled_member: family.has_disabled_member,
        socioeconomic: family.socioeconomic,
        acq_mode_id: resolveAcqModeAlias(acqModeId),
        paf_assets: family.paf_asset.map((a) => ({
          asset_id: a.asset_id,
          asset_class: a.asset_class,
          asset_type: a.asset_type,
          description: a.description,
          quantity: a.quantity?.toString(),
          unit: a.unit,
        })),
      });

      return Ok(entitlementPkg);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
