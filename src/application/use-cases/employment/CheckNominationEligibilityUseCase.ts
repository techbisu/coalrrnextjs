import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { db } from '@/lib/db';

export interface EligibilityRequest {
  pool_id?: string;
  claim_id?: string;
  nominee_pan_hash?: string;
  share_reg_id?: string;
}

export interface EligibilityResponse {
  eligible: boolean;
  reason?: string;
}

export class CheckNominationEligibilityUseCase implements IUseCase<EligibilityRequest, EligibilityResponse> {
  constructor(private readonly poolRepository: INomineePoolRepository) {}

  async execute(request: EligibilityRequest): Promise<Result<EligibilityResponse>> {
    let nomineePan = request.nominee_pan_hash;

    if (!nomineePan && request.pool_id) {
      const pool = await this.poolRepository.findPoolById(request.pool_id);
      if (pool) {
        nomineePan = pool.nominee_pan_hash || pool.nominee_aadhaar_hash;
      }
    }

    if (nomineePan) {
      const application = await db.application.findFirst({
        where: {
          nominee_pan_hash: nomineePan,
          state: { in: ['APPROVED', 'COMPLETED', 'APPOINTED'] }
        }
      });
      if (application) {
        return Result.ok({ eligible: false, reason: 'nomination.already_employed' });
      }

      const ledger = await db.entitlement_ledger.findFirst({
        where: {
          payee_pan_hash: nomineePan,
          delta_type: 'JOB_CONSUMED'
        }
      });
      if (ledger) {
        return Result.ok({ eligible: false, reason: 'nomination.already_employed' });
      }
    }

    const ledgerOr: any[] = [];
    if (nomineePan) ledgerOr.push({ payee_pan_hash: nomineePan });
    if (request.share_reg_id) ledgerOr.push({ share_reg_id: request.share_reg_id });

    if (ledgerOr.length > 0) {
      const monetaryExhausted = await db.entitlement_ledger.findFirst({
        where: {
          OR: ledgerOr,
          delta_type: 'AREA_EXHAUSTED_MONETARY'
        }
      });
      if (monetaryExhausted) {
        return Result.ok({ eligible: false, reason: 'nomination.share_monetary_exhausted' });
      }
    }

    if (request.claim_id) {
      // form_i_claim_plot is @@ignore in schema.prisma (raw-SQL-only during PR-5 cut-over), so no typed delegate exists.
      // The `?.` keeps this a graceful no-op until the model is un-ignored and typed.
      // eslint-disable-next-line no-restricted-syntax -- raw-SQL-only model (see M51/audit report)
      const monetaryPlot = await (db as any).form_i_claim_plot?.findFirst({
        where: { form_i_claim_id: request.claim_id, opted_monetary_in_lieu: true }
      }) ?? null;

      if (monetaryPlot) {
        return Result.ok({ eligible: false, reason: 'nomination.monetary_in_lieu_opted' });
      }
    }

    return Result.ok({ eligible: true });
  }
}
