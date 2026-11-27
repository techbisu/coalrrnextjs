import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, UnlockGateStatus } from '@/modules/possession/interfaces/IPossessionRepository';
import { CheckUnlockGateSchema, CheckUnlockGateInput } from '@/shared/schemas/possession.schema';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';

export const ERR_RFCTLARR_PAYMENT_PREREQUISITE = 'ERR_RFCTLARR_PAYMENT_PREREQUISITE' as const;

export type CheckUnlockGateRequest =
  | CheckUnlockGateInput
  | {
      proposalId: string;
      enforceRfctlarrPayment?: boolean;
    };

/**
 * Evaluates RFCTLARR 2013 §38 payment prerequisite on an UnlockGateStatus.
 * Fails closed with ERR_RFCTLARR_PAYMENT_PREREQUISITE when compensation or R&R settlement is incomplete.
 */
export function assertRfctlarrPaymentPrerequisite(status: UnlockGateStatus): Result<UnlockGateStatus> {
  if (
    status.acq_mode_id === ACQ_MODE_ID.RFCTLARR &&
    (status.blockers.includes('SECTION_38_DEPOSIT_PENDING') ||
      !status.payment_recorded ||
      !status.rr_payment_cleared)
  ) {
    return Fail(
      `${ERR_RFCTLARR_PAYMENT_PREREQUISITE}: RFCTLARR 2013 §38 compensation and R&R settlement must complete prior to physical possession dispatch`
    );
  }
  return Ok(status);
}

export class CheckUnlockGateUseCase implements IUseCase<CheckUnlockGateRequest, UnlockGateStatus> {
  constructor(private repo: IPossessionRepository) {}

  async execute(request: CheckUnlockGateRequest): Promise<Result<UnlockGateStatus>> {
    try {
      const normalizedRequest =
        request && typeof request === 'object' && 'proposalId' in request && !('proposal_id' in request)
          ? {
              proposal_id: request.proposalId,
              ...(request.enforceRfctlarrPayment !== undefined
                ? { enforce_rfctlarr_payment: request.enforceRfctlarrPayment }
                : {}),
            }
          : request;

      const parsed = CheckUnlockGateSchema.safeParse(normalizedRequest);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const status = await this.repo.checkUnlockGate(parsed.data.proposal_id);

      if (parsed.data.enforce_rfctlarr_payment) {
        const prereqResult = assertRfctlarrPaymentPrerequisite(status);
        if (prereqResult.isFailure) {
          return prereqResult;
        }
      }

      return Ok(status);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
