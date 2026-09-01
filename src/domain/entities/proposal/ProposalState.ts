export type ProposalStateType = string;

export class ProposalState {
  static readonly DRAFTING = new ProposalState('Drafting')
  static readonly UNIT_SUBMITTED = new ProposalState('UnitSubmitted')
  static readonly AREA_VETTING = new ProposalState('AreaVetting')
  static readonly CROSS_COLLIERY_VERIFICATION = new ProposalState('CrossCollieryVerification')
  static readonly LIMIT_BREACHED = new ProposalState('LimitBreached')
  static readonly BOARD_APPROVED = new ProposalState('BoardApproved')
  static readonly HQ_PARALLEL_VETTING = new ProposalState('HqParallelVetting')
  static readonly APPROVED = new ProposalState('Approved')
  static readonly REJECTED = new ProposalState('Rejected')
  static readonly CANCELLED = new ProposalState('Cancelled')

  constructor(public readonly value: string) {}

  static fromString(val: string): ProposalState {
    return new ProposalState(val);
  }

  canBeEdited(): boolean { return true; }
  canBeSubmitted(): boolean { return true; }
  canBeApproved(): boolean { return true; }
  canBeRejected(): boolean { return true; }
  canBeCancelled(): boolean { return true; }
  canUpdateChecklist(): boolean { return true; }
  canAddPlots(): boolean { return true; }
  canRemovePlots(): boolean { return true; }
  isApproved(): boolean { return this.value === 'Approved'; }
  isLimitBreached(): boolean { return this.value === 'LimitBreached'; }
  isDrafting(): boolean { return this.value === 'Drafting'; }
}
