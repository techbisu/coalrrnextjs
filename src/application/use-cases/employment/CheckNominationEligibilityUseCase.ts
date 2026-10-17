import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { db } from '@/lib/db';
import { employmentConfig } from '@/core/config/employment.config';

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
          // Canonical employment machine terminal state only (employmentConfig.appStates).
          // APPROVED/COMPLETED never occur in this machine — dead-vocabulary check aligned.
          state: { in: [employmentConfig.appStates.APPOINTED] }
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
      // Field 15 (opted_monetary_in_lieu) lives only on claims.form_i_claim_plot pre-payment;
      // this is the BR-2 XOR pre-check. Typed delegate — model is present in schema.prisma.
      const monetaryPlot = await db.form_i_claim_plot.findFirst({
        where: { form_i_claim_id: request.claim_id, opted_monetary_in_lieu: true }
      });

      if (monetaryPlot) {
        return Result.ok({ eligible: false, reason: 'nomination.monetary_in_lieu_opted' });
      }
    }

    if (request.share_reg_id) {
      const share = await db.share_register.findUnique({
        where: { share_reg_id: request.share_reg_id }
      });
      if (share) {
        if (!['CONFIRMED', 'PAID'].includes(share.share_status)) {
          return Result.ok({ eligible: false, reason: 'nomination.share_not_confirmed' });
        }
        if (share.schedule_id) {
          const plot = await db.plot_schedule.findUnique({
            where: { schedule_id: typeof share.schedule_id === 'bigint' ? share.schedule_id : BigInt(share.schedule_id) }
          });
          if (plot && plot.poss_status !== 'TAKEN') {
            return Result.ok({ eligible: false, reason: 'nomination.possession_not_taken' });
          }
        }
      }
    }

    return Result.ok({ eligible: true });
  }
}
