import { IUseCase } from '../../../core/interfaces/UseCase.interface'
import { Ok, Fail, Result } from '../../../core/result/Result'
import {
  IRnrPayrollRepository,
  RnrPayrollLineData,
} from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository'
import {
  RnrEntitlementCalculationService,
  PafFamilyCensusInput,
} from '../../../domain/services/rnr/RnrEntitlementCalculationService'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { rnrConfig } from '@/core/config/rnr.config'
import {
  assertPayrollAcqModeConsistent,
  resolveAcqModeAlias,
  type AcqModeAlias,
} from '@/lib/utils/acq-mode'
import {
  PopulateRnrPayrollLinesSchema,
  PopulateRnrPayrollLinesInput,
} from '@/shared/schemas/rnr-payroll.schema'
import Decimal from 'decimal.js'
import { db } from '@/lib/db'
import { v4 as randomUUID } from 'uuid'

export interface PopulateRnrPayrollLinesDto extends PopulateRnrPayrollLinesInput {
  families?: PafFamilyCensusInput[];
}

export interface PopulateRnrPayrollLinesResult {
  payroll_id: string;
  families_processed: number;
  /** Families already materialized on this payroll and therefore skipped. */
  families_skipped?: number;
  lines_created: number;
  total_materialized: string;
  lines: RnrPayrollLineData[];
}

export class PopulateRnrPayrollLinesUseCase
  implements IUseCase<PopulateRnrPayrollLinesDto, PopulateRnrPayrollLinesResult>
{
  constructor(private readonly rnrPayrollRepo: IRnrPayrollRepository) {}

  async execute(
    request: PopulateRnrPayrollLinesDto
  ): Promise<Result<PopulateRnrPayrollLinesResult>> {
    const parsed = PopulateRnrPayrollLinesSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      );
    }
    const input = parsed.data;

    // 1. Fetch & Validate Payroll State
    const payroll = await this.rnrPayrollRepo.findById(input.payroll_id);
    if (!payroll) {
      return Fail(`R&R payroll '${input.payroll_id}' not found`);
    }

    if (payroll.state !== rnrConfig.payrollStates.DRAFTING) {
      return Fail(
        `PAYROLL_NOT_IN_DRAFTING: Cannot populate lines on payroll in state '${payroll.state}'. Payroll must be in Drafting state.`
      );
    }

    const proposalId = payroll.proposal_id ?? null;

    // 2. Resolve the ONE statutory acquisition mode before touching any family (BR-65).
    // The payroll read already joins its proposal's mode (proposal_acq_mode_id), so
    // there is no second lookup and no caller-supplied proposal id to trust. The
    // payroll's own evidence must agree with it; otherwise entitlements diverge.
    let acqModeCode: AcqModeAlias;
    try {
      const proposalModeId = assertPayrollAcqModeConsistent({
        proposal_mode_id: payroll.proposal_acq_mode_id,
        payroll_mode_id: payroll.acq_mode_id,
        is_rfctlarr_mode: payroll.is_rfctlarr_mode,
        subject: `R&R payroll '${payroll.payroll_code}'`,
      });
      acqModeCode = resolveAcqModeAlias(proposalModeId);
    } catch (modeErr: any) {
      return Fail(modeErr instanceof Error ? modeErr.message : String(modeErr));
    }

    // 3. BR-18: Query Verified PAF Census Families (must be LOCKED per BR-18)
    let families: PafFamilyCensusInput[] = request.families || [];

    // Caller-supplied families must use the payroll's framework, otherwise the
    // lines would be computed under a mode this payroll is not anchored to.
    const divergentFamily = families.find((f) => f.acq_mode_id !== acqModeCode);
    if (divergentFamily) {
      return Fail(
        `ACQ_MODE_CONFLICT: PAF '${divergentFamily.paf_id}' carries acquisition mode '${divergentFamily.acq_mode_id}' but payroll '${payroll.payroll_code}' resolves to '${acqModeCode}'.`
      );
    }

    if (families.length === 0 && proposalId) {
      try {
        const dbFamilies = this.rnrPayrollRepo.findLockedFamiliesForProposal ? await this.rnrPayrollRepo.findLockedFamiliesForProposal(proposalId) : [];

        if (dbFamilies.length === 0) {
          return Fail(
            `ERR_NO_LOCKED_PAFS_FOUND: No LOCKED PAF families found for proposal '${proposalId}'. Only census_state='LOCKED' families may be materialized.`
          );
        }

        families = dbFamilies.map((f) => {
          // BR-18: Verify bank mandate — reject families without verified PAN/bank
          if (!f.pan_verified) {
            throw new Error(`ERR_INVALID_BANK_MANDATE: PAF '${f.paf_id}' has no verified bank/PAN mandate`);
          }
          return ({
            paf_id: f.paf_id,
            supersedes_id: f.supersedes_id ?? null,
            proposal_id: f.proposal_id,
            proj_cd: f.proj_cd,
            family_head_name: f.family_head_name,
            pan_hash: f.pan_hash,
            pan_last4: f.pan_last4,
            category: f.category,
            is_bpl: f.is_bpl,
            is_sc: f.sc_st_obc === 'SC',
            is_st: f.sc_st_obc === 'ST',
            sc_st_obc: f.sc_st_obc,
            is_female_headed: f.is_female_headed,
            has_disabled_member: f.has_disabled_member,
            socioeconomic: f.socioeconomic,
            acq_mode_id: acqModeCode,
            housing_option: RnrEntitlementCalculationService.resolveHousingOption(
              (f as any).resettlement_option,
              f.housing_option,
              f.socioeconomic
            ),
            paf_assets: f.paf_asset.map((a) => ({
              asset_id: a.asset_id,
              asset_class: a.asset_class,
              asset_type: a.asset_type,
              description: a.description,
              quantity: a.quantity?.toString(),
              unit: a.unit,
              freeze_status: a.freeze_status,
              asset_state: a.asset_state,
            })),
          });
        });
      } catch (err: any) {
        // If the error is our ERR_INVALID_BANK_MANDATE, re-throw as Fail
        if (err.message?.includes('ERR_INVALID_BANK_MANDATE') || err.message?.includes('ERR_NO_LOCKED_PAFS_FOUND')) {
          return Fail(err.message);
        }
        // DB fallback / mock handling
      }
    }

    if (families.length === 0) {
      return Fail('No verified PAF families found for proposal to populate');
    }

    // 3. Calculate and Materialize Entitlement Lines
        const materializedLines: RnrPayrollLineData[] = [];
        let totalMaterialized = new Decimal(0);
        let familiesSkipped = 0;

        for (const family of families) {
          // Idempotency (Contract C10b): CENSUS_LOCKED fires once per family, so this
          // use case may run repeatedly for the same proposal. Never duplicate a
          // family's entitlement lines on replay.
          // Use the materialization marker table for database-level atomic idempotency.
          try {
            const markerInserted = await db.$transaction(async (tx: any) => {
              // Try to insert the materialization marker
              // If it succeeds, we own the materialization for this family on this payroll
              const result = await tx.$executeRaw`
                INSERT INTO rnr.payroll_family_materialization (payroll_id, paf_id, materialized_by)
                VALUES (${input.payroll_id}, ${family.paf_id}, 'system')
                ON CONFLICT (payroll_id, paf_id) DO NOTHING
              `;
              // result is number of rows affected; 1 = we inserted, 0 = already existed
              return result === 1;
            });

            if (!markerInserted) {
              familiesSkipped += 1;
              continue;
            }
          } catch (err: any) {
            // If the marker table doesn't exist (migration not applied), fall back to the old check
            if (this.rnrPayrollRepo.countLinesForPaf) {
              const existing = await this.rnrPayrollRepo.countLinesForPaf(
                input.payroll_id,
                family.paf_id
              );
              if (existing > 0) {
                familiesSkipped += 1;
                continue;
              }
            }
          }

          // Supersession & Downstream Referential Integrity (Area 1)
          let predecessorLines: RnrPayrollLineData[] = [];
      let predecessorSnapshot: Record<string, unknown> | null = null;

      if (family.supersedes_id && this.rnrPayrollRepo.findLinesByPafId) {
        predecessorLines = await this.rnrPayrollRepo.findLinesByPafId(
          input.payroll_id,
          family.supersedes_id
        );

        if (predecessorLines.length > 0) {
          const predecessorTotalValuation = predecessorLines.reduce(
            (sum, l) => sum.plus(new Decimal(String(l.amount || '0'))),
            new Decimal(0)
          ).toFixed(2);

          predecessorSnapshot = {
            paf_id: family.supersedes_id,
            head_name: predecessorLines[0]?.payee_name || 'N/A',
            pan_last4: predecessorLines[0]?.payee_pan_last4 || null,
            line_ids: predecessorLines.map((l) => l.id),
            total_valuation: predecessorTotalValuation,
            asset_count: predecessorLines.filter((l) => l.paf_asset_id).length,
            superseded_at: new Date().toISOString(),
          };

          // Retire predecessor lines from this draft payroll
          for (const oldLine of predecessorLines) {
            await this.rnrPayrollRepo.deleteLine(oldLine.id, input.payroll_id);
          }
        }
      }

      const pafSnapshot = {
        paf_id: family.paf_id,
        family_head_name: family.family_head_name,
        pan_last4: family.pan_last4 || null,
        category: family.category,
        census_state: 'LOCKED',
        asset_count: family.paf_assets?.length ?? 0,
        timestamp: new Date().toISOString(),
        ...(predecessorSnapshot ? { predecessor: predecessorSnapshot } : {}),
      };

      const entitlementPkg = RnrEntitlementCalculationService.calculateEntitlements(family);

      // Compute or resolve PAN hash
      let payeePanHash = family.pan_hash || null;
      if (!payeePanHash && family.pan_no) {
        payeePanHash = IdentityCryptoService.hashPAN(family.pan_no);
      }

      for (const [idx, item] of entitlementPkg.items.entries()) {
        // Map item code to line_kind
        let lineKind: string = item.code;
        if (item.code === 'HOUSE_PLOT') {
          // Plots do not have a cash line in payroll
          continue;
        }

        const itemAmountStr = item.amount.toFixed(2);
        totalMaterialized = totalMaterialized.plus(item.amount);

        const supersedesLineId = predecessorLines[idx]?.id || predecessorLines[0]?.id || null;

        const line = await this.rnrPayrollRepo.addLine({
          payroll_id: input.payroll_id,
          line_kind: lineKind,
          paf_id: family.paf_id,
          paf_asset_id: null,
          payee_name: family.family_head_name || 'N/A',
          beneficiary_name: family.family_head_name || 'N/A',
          payee_pan_hash: payeePanHash,
          payee_pan_last4: family.pan_last4 || null,
          payee_type: 'INDIVIDUAL',
          asset_description: item.description,
          entitlement_type: item.name,
          quantity: '1',
          unit: 'grant',
          amount: itemAmountStr,
          valuation_amount: itemAmountStr,
          pwd_rate_reference: item.statutory_ref,
          formula_snapshot: JSON.stringify({
            statutory_ref: item.statutory_ref,
            entitlement_code: item.code,
            amount: itemAmountStr,
          }),
          rate_snapshot: {
            statutory_ref: item.statutory_ref,
            entitlement_code: item.code,
            amount: itemAmountStr,
          },
          vulnerability_flag: null,
          supersedes_id: supersedesLineId,
          paf_snapshot: pafSnapshot,
        });

        materializedLines.push(line);
      }
    }

    // 4. Recompute Payroll Totals
    await this.rnrPayrollRepo.recomputeTotal(input.payroll_id);

    return Ok({
      payroll_id: input.payroll_id,
      families_processed: families.length - familiesSkipped,
      families_skipped: familiesSkipped,
      lines_created: materializedLines.length,
      total_materialized: totalMaterialized.toFixed(2),
      lines: materializedLines,
    });
  }
}
