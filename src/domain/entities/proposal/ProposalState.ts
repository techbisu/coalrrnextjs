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

  /** Editable only while drafting (or awaiting board decision after a limit breach) */
  canBeEdited(): boolean {
    return this.value === 'Drafting' || this.value === 'LimitBreached';
  }

  /** Submission is allowed from Drafting or LimitBreached (resubmission after adjustment) */
  canBeSubmitted(): boolean {
    return this.value === 'Drafting' || this.value === 'LimitBreached';
  }

  canBeApproved(): boolean {
    return this.value === 'AreaVetting' || this.value === 'HqParallelVetting' || this.value === 'BoardApproved';
  }

  canBeRejected(): boolean {
    return this.value === 'AreaVetting' || this.value === 'HqParallelVetting' || this.value === 'CrossCollieryVerification';
  }

  canBeCancelled(): boolean {
    return this.value === 'Drafting' || this.value === 'UnitSubmitted' || this.value === 'AreaVetting';
  }

  /** Checklist and plot mutations freeze once the proposal leaves Drafting */
  canUpdateChecklist(): boolean {
    return this.value === 'Drafting' || this.value === 'LimitBreached';
  }

  canAddPlots(): boolean {
    return this.value === 'Drafting' || this.value === 'LimitBreached';
  }

  canRemovePlots(): boolean {
    return this.value === 'Drafting' || this.value === 'LimitBreached';
  }
  isApproved(): boolean { return this.value === 'Approved'; }
  isLimitBreached(): boolean { return this.value === 'LimitBreached'; }
  isDrafting(): boolean { return this.value === 'Drafting'; }
}
