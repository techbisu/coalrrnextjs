import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '../../../core/result/Result';
import { IRnrPayrollRepository, RnrPayrollData } from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { UpdateRnrPayrollStateSchema } from '@/shared/schemas/rnr-payroll.schema';

const VALID_TRANSITIONS: Record<string, string[]> = {
  // M37 workflow states
  Drafting: ['UnitSubmitted', 'Submitted', 'Cancelled'],
  UnitSubmitted: ['AreaVetting', 'UnderReview', 'Returned', 'Cancelled'],
  AreaVetting: ['HqVetting', 'Returned', 'Cancelled'],
  HqVetting: ['DirectorConsent', 'Returned', 'Cancelled'],
  DirectorConsent: ['CmdSanction', 'Returned', 'Cancelled'],
  CmdSanction: ['RnRAwardApproved', 'Approved', 'Returned', 'Cancelled'],
  RnRAwardApproved: ['Published', 'Returned'],

  // Backward compatibility states
  Submitted: ['UnderReview', 'AreaVetting', 'Returned', 'Cancelled'],
  UnderReview: ['Approved', 'HqVetting', 'Rejected', 'Returned', 'Cancelled'],
  Approved: ['Published', 'RnRAwardApproved', 'Returned'],
  Returned: ['UnitSubmitted', 'Submitted', 'Drafting', 'Cancelled'],
  Rejected: [],
  Cancelled: [],
  Published: [],
};

export interface UpdateRnrPayrollStateDto {
  id: string;
  state?: string;
  reason?: string | null;
  rr_award_no?: string | null;
}

export class UpdateRnrPayrollStateUseCase implements IUseCase<UpdateRnrPayrollStateDto, RnrPayrollData> {
  constructor(private rnrPayrollRepo: IRnrPayrollRepository) {}

  async execute(request: UpdateRnrPayrollStateDto): Promise<Result<RnrPayrollData>> {
    const existing = await this.rnrPayrollRepo.findById(request.id);
    if (!existing) {
      return Fail('R&R payroll not found');
    }

    if (!request.state) {
      return Ok(existing);
    }

    const parsed = UpdateRnrPayrollStateSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }
    const input = parsed.data;

    if (input.state && input.state !== existing.state) {
      const allowed = VALID_TRANSITIONS[existing.state] ?? [];
      if (!allowed.includes(input.state)) {
        return Fail(`Cannot transition from ${existing.state} to ${input.state}`);
      }

      let metaObj: any = null;
      if (input.reason) {
        try {
          metaObj = existing.meta ? JSON.parse(existing.meta) : {};
        } catch {
          metaObj = {};
        }
        if (typeof metaObj !== 'object' || metaObj === null || Array.isArray(metaObj)) {
          metaObj = {};
        }
        metaObj.last_state_change = {
          from: existing.state,
          to: input.state,
          reason: input.reason,
          timestamp: new Date().toISOString(),
        };
      }

      const updated = await this.rnrPayrollRepo.updateState(
        request.id,
        input.state,
        input.rr_award_no ?? undefined,
        metaObj
      );
      return Ok(updated);
    }

    return Ok(existing);
  }
}
