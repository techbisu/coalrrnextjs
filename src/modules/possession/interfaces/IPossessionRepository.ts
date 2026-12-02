import {
  GpsPoint,
  StructureCheckItem,
  PillarCoordinate,
  PossessionHandoverType,
  DirectPossessionInput,
  CreateCbaPossessionProposalInput,
  VerifyCbaChecklistItemInput,
} from '@/shared/schemas/possession.schema';
import type { TxClient } from '@/core/database/ITransactionManager';

export interface UnlockGateStatus {
  can_dispatch: boolean;
  acq_mode_id: number;
  mode_name: string;
  award_published: boolean;
  window_cleared: boolean;
  active_grievance_count: number;
  deed_executed: boolean;
  payment_recorded: boolean;
  s11_notified: boolean;
  active_encroachment_count: number;
  freeze_baseline_captured: boolean;
  form_ii_verified: boolean;
  rr_payment_cleared: boolean;
  blockers: string[];
}

export interface RegisteredMobileDevice {
  device_id: string;
  user_id: string;
  device_name: string | null;
  platform: string | null;
  app_version: string | null;
  status: string;
  registered_ts: bigint;
  last_sync_ts: bigint | null;
}

export interface CbaPossessionProposalResult {
  poss_proposal_id: string;
  poss_proposal_ref: string;
  proposal_id: string;
  proposal_no: string;
  possession_id: string;
  status: string;
  total_area: number;
  schedule_ids: bigint[];
  record: PossessionRecordEntity;
}

export interface PossessionStatusSummary {
  total_plots: number;
  plots_possessed: number;
  plots_pending: number;
  possession_records: number;
  latest_record_id: string | null;
  latest_status: string | null;
  latest_taken_ts: number | null;
  all_locked: boolean;
}

export interface PossessionRecordEntity {
  possession_id: string;
  proposal_id: string;
  schedule_ids: bigint[];
  claim_id?: string | null;
  gps_trace: GpsPoint[];
  geofence_valid: boolean;
  photo_file_ids: string[];
  structure_check: StructureCheckItem[];
  freeze_diff?: Record<string, any>;
  form_ii_instance_id?: string | null;
  form_iii_publication_id?: string | null;
  form_iv_instance_id?: string | null;
  poss_proposal_id?: string | null;
  handover_type?: PossessionHandoverType | 'PHYSICAL' | 'SYMBOLIC' | string | null;
  pillars?: PillarCoordinate[] | any[] | null;
  demarcation_verified?: boolean;
  closure_perimeter_meters?: number | null;
  closure_error_meters?: number | null;
  surveyor_name?: string | null;
  surveyor_signature?: string | null;
  ror_schedule_verified?: boolean;
  deed_reference?: string | null;
  collector_memo_no?: string | null;
  notification_ref?: string | null;
  gazette_ref?: string | null;
  manager_signed: boolean;
  manager_signed_by?: string | null;
  manager_signed_ts?: bigint | null;
  collector_signed: boolean;
  collector_signed_by?: string | null;
  collector_signed_name?: string | null;
  collector_signed_designation?: string | null;
  collector_signed_date?: Date | null;
  collector_proof_file_id?: string | null;
  seller_acknowledged?: boolean;
  seller_signed_name?: string | null;
  seller_signed_date?: Date | string | null;
  seller_proof_file_id?: string | null;
  status: string;
  device_id?: string | null;
  client_ts: bigint;
  sync_id?: string | null;
  taken_by: string;
  taken_ts: bigint;
  locked_ts?: bigint | null;
  superseded_by?: string | null;
  rejection_reason?: string | null;
  incomplete_reason?: string | null;
  follow_up_date?: Date | null;
  entry_by: string;
  entry_ts: bigint;
  updt_by?: string | null;
  updt_ts?: bigint | null;
}

export interface ProposalSummaryForPossession {
  proposal_id: string;
  proposal_no?: string | null;
  proj_cd?: string | null;
  mine_cd?: string | null;
  area_cd?: string | null;
  acq_mode_id: number | null;
  deed_reg_no?: string | null;
  deed_reg_dt?: Date | null;
  gazette_s9_ref?: string | null;
  gazette_s11_ref?: string | null;
}

export interface IPossessionRepository {
  checkUnlockGate(proposalId: string): Promise<UnlockGateStatus>;
  getStatus(proposalId: string): Promise<PossessionStatusSummary>;
  findById(possessionId: string, tx?: TxClient): Promise<PossessionRecordEntity | null>;
    findByProposalId(proposalId: string, tx?: TxClient): Promise<PossessionRecordEntity[]>;
    createRecord(record: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity>;
    updateRecord(possessionId: string, data: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity>;
    lockRecord?(possessionId: string, data: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity>;
    findPlotSchedulesByIds(scheduleIds: bigint[], tx?: TxClient): Promise<any[]>;
    findProjectBoundaryByProposalId(proposalId: string, tx?: TxClient): Promise<string | null>;
    validateGeofence(gpsTrace: GpsPoint[], projectBoundaryGeoJson: string, tx?: TxClient): Promise<boolean>;
    findMobileDevice(deviceId: string, tx?: TxClient): Promise<{ device_id: string; public_key: string | null; status: string } | null>;
    findRegisteredMobileDevices(tx?: TxClient): Promise<RegisteredMobileDevice[]>;
    appendSyncOutbox(data: {
      device_id: string;
      payload_type: string;
      payload: any;
      client_ts: bigint;
      signature?: string;
    }, tx?: TxClient): Promise<{ sync_id: string }>;
    updateSyncOutbox(syncId: string, status: string, rejectReason?: string, resultRef?: string, tx?: TxClient): Promise<void>;
    checkFreezeDiff(proposalId: string, structures: any[], tx?: TxClient): Promise<{ total: number; matched: number; flagged: number; details: any }>;
    findM3FormIiInstance(proposalId: string, tx?: TxClient): Promise<{ id: string; status: string; form_data?: any } | null>;
    findM3FormIiiPublication(proposalId: string, tx?: TxClient): Promise<{ id: string; is_window_clear: boolean; publication_date?: Date | null; expiry_date?: Date | null } | null>;
    findProposalAcqMode(proposalId: string, tx?: TxClient): Promise<number | null>;
    findProposalById?(proposalId: string, tx?: TxClient): Promise<ProposalSummaryForPossession | null>;
    hasPattaClaims(proposalId: string, tx?: TxClient): Promise<boolean>;
  /** @deprecated To be retired in Plan 14.04 once Form-IV generation migrates to DocumentInstanceRepository. */
  createFormIvDocumentInstance(params: {
    id: string;
    proposal_id: string;
    possession_id: string;
    template_code?: string;
    form_data: Record<string, any>;
  }, tx?: TxClient): Promise<void>;
  findProposalsForPossession(): Promise<any[]>;
  findProposalsWithMetrics(): Promise<any[]>;
  findPlotsForProposal(proposalId: string): Promise<any[]>;
  findPlotsByProposalId(proposalId: string): Promise<any[]>;
  findPafStructuresForProposal(proposalId: string): Promise<any[]>;
  findPlotsWithAcquisitionDetails(proposalId: string): Promise<any[]>;
  findCbaParentProposals(): Promise<any[]>;
  executeDirectPossession(input: DirectPossessionInput, tx?: TxClient): Promise<PossessionRecordEntity>;
  createCbaPossessionProposal(input: CreateCbaPossessionProposalInput, tx?: TxClient): Promise<CbaPossessionProposalResult>;
  getCbaChecklist(proposalId: string): Promise<any[]>;
  /** Count of active CBA possession checklist rules bound to module POSSESSION (distinguishes "not configured" from "not completed"). */
  countCbaChecklistRules(): Promise<number>;
  updateCbaChecklistItem(input: VerifyCbaChecklistItemInput, tx?: TxClient): Promise<any>;
  supersedeRecord(
    possessionId: string,
    newRecord: Partial<PossessionRecordEntity>,
    reason?: string,
    tx?: TxClient
  ): Promise<PossessionRecordEntity>;
}

