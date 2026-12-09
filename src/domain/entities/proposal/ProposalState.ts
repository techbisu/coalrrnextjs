import { WORKFLOW_STAGE, type WorkflowStage } from '@/core/config/workflow-stages'

export type ProposalStateType = WorkflowStage;

export class ProposalState {
  static readonly DRAFTING = new ProposalState(WORKFLOW_STAGE.DRAFTING)
  static readonly UNIT_SUBMITTED = new ProposalState(WORKFLOW_STAGE.UNIT_SUBMITTED)
  static readonly AREA_VETTING = new ProposalState(WORKFLOW_STAGE.AREA_VETTING)
  static readonly CROSS_COLLIERY_VERIFICATION = new ProposalState(WORKFLOW_STAGE.CROSS_COLLIERY_VERIFICATION)
  static readonly LIMIT_BREACHED = new ProposalState(WORKFLOW_STAGE.LIMIT_BREACHED)
  static readonly BOARD_APPROVED = new ProposalState(WORKFLOW_STAGE.APPROVED)
  static readonly HQ_PARALLEL_VETTING = new ProposalState(WORKFLOW_STAGE.HQ_VETTING)
  static readonly APPROVED = new ProposalState(WORKFLOW_STAGE.APPROVED)
  static readonly REJECTED = new ProposalState(WORKFLOW_STAGE.REJECTED)
  static readonly CANCELLED = new ProposalState(WORKFLOW_STAGE.CANCELLED)

  constructor(public readonly value: WorkflowStage) {}

  static fromString(val: string): ProposalState {
    return new ProposalState(val as WorkflowStage)
  }

  /** Editable only while drafting (or awaiting board decision after a limit breach) */
  canBeEdited(): boolean {
    return this.value === WORKFLOW_STAGE.DRAFTING || this.value === WORKFLOW_STAGE.LIMIT_BREACHED
  }

  /**
   * Adjacent collieries can be tagged/updated during drafting and pre-dispatch
   * unit/area vetting stages before cross-colliery verification or HQ/terminal lock.
   */
  canUpdateAdjacentMines(): boolean {
    return (
      this.value === WORKFLOW_STAGE.DRAFTING ||
      this.value === WORKFLOW_STAGE.LIMIT_BREACHED ||
      this.value === WORKFLOW_STAGE.UNIT_SUBMITTED ||
      this.value === WORKFLOW_STAGE.AREA_VETTING
    )
  }

  /** Submission is allowed from Drafting or LimitBreached (resubmission after adjustment) */
  canBeSubmitted(): boolean {
    return this.value === WORKFLOW_STAGE.DRAFTING || this.value === WORKFLOW_STAGE.LIMIT_BREACHED
  }

  canBeApproved(): boolean {
    return this.value === WORKFLOW_STAGE.AREA_VETTING || this.value === WORKFLOW_STAGE.HQ_VETTING || this.value === WORKFLOW_STAGE.APPROVED
  }

  canBeRejected(): boolean {
    return this.value === WORKFLOW_STAGE.AREA_VETTING || this.value === WORKFLOW_STAGE.HQ_VETTING || this.value === WORKFLOW_STAGE.CROSS_COLLIERY_VERIFICATION
  }

  canBeCancelled(): boolean {
    return this.value === WORKFLOW_STAGE.DRAFTING || this.value === WORKFLOW_STAGE.UNIT_SUBMITTED || this.value === WORKFLOW_STAGE.AREA_VETTING
  }

  /** Checklist and plot mutations freeze once the proposal leaves Drafting */
  canUpdateChecklist(): boolean {
    return this.value === WORKFLOW_STAGE.DRAFTING || this.value === WORKFLOW_STAGE.LIMIT_BREACHED
  }

  canAddPlots(): boolean {
    return this.value === WORKFLOW_STAGE.DRAFTING || this.value === WORKFLOW_STAGE.LIMIT_BREACHED
  }

  canRemovePlots(): boolean {
    return this.value === WORKFLOW_STAGE.DRAFTING || this.value === WORKFLOW_STAGE.LIMIT_BREACHED
  }
  isApproved(): boolean { return this.value === WORKFLOW_STAGE.APPROVED }
  isLimitBreached(): boolean { return this.value === WORKFLOW_STAGE.LIMIT_BREACHED }
  isDrafting(): boolean { return this.value === WORKFLOW_STAGE.DRAFTING }
}
