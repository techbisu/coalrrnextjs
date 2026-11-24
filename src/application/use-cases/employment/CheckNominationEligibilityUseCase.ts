import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';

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
      if (!pool || !pool.nominee_pan_hash) {
        return Result.ok({ eligible: false, reason: 'nomination.no_pan_on_pool' });
      }
      nomineePan = pool.nominee_pan_hash;
    }

    if (nomineePan) {
      const hasAppointed = await this.poolRepository.hasAppointedApplication(nomineePan);
      if (hasAppointed) {
        return Result.ok({ eligible: false, reason: 'nomination.already_employed' });
      }

      const hasJob = await this.poolRepository.hasJobConsumed(nomineePan);
      if (hasJob) {
        return Result.ok({ eligible: false, reason: 'nomination.already_employed' });
      }
    }

    if (nomineePan || request.share_reg_id) {
      const monetaryExhausted = await this.poolRepository.isMonetaryExhausted({
        nomineePanHash: nomineePan,
        shareRegId: request.share_reg_id,
      });
      if (monetaryExhausted) {
        return Result.ok({ eligible: false, reason: 'nomination.share_monetary_exhausted' });
      }
    }

    if (request.claim_id) {
      const monetaryInLieu = await this.poolRepository.hasMonetaryInLieuOpted(request.claim_id);
      if (monetaryInLieu) {
        return Result.ok({ eligible: false, reason: 'nomination.monetary_in_lieu_opted' });
      }
    }

    if (request.share_reg_id) {
      const shareInfo = await this.poolRepository.getShareAndPlotStatus(request.share_reg_id);
      if (shareInfo) {
        if (!['CONFIRMED', 'PAID'].includes(shareInfo.shareStatus)) {
          return Result.ok({ eligible: false, reason: 'nomination.share_not_confirmed' });
        }
        if (shareInfo.possStatus && shareInfo.possStatus !== 'TAKEN') {
          return Result.ok({ eligible: false, reason: 'nomination.possession_not_taken' });
        }
      }
    }

    return Result.ok({ eligible: true });
  }
}
