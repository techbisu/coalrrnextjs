import { GpsPoint, StructureCheckItem, PillarCoordinate, PossessionHandoverType } from '@/shared/schemas/possession.schema';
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
  blockers: string[];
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
  handover_type?: PossessionHandoverType | string | null;
  pillars?: PillarCoordinate[] | null;
  demarcation_verified?: boolean;
  closure_perimeter_meters?: number | null;
  closure_error_meters?: number | null;
  surveyor_name?: string | null;
  surveyor_signature?: string | null;
  ror_schedule_verified?: boolean;
  deed_reference?: string | null;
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

export interface IPossessionRepository {
  checkUnlockGate(proposalId: string): Promise<UnlockGateStatus>;
  getStatus(proposalId: string): Promise<PossessionStatusSummary>;
  findById(possessionId: string): Promise<PossessionRecordEntity | null>;
  findByProposalId(proposalId: string): Promise<PossessionRecordEntity[]>;
  createRecord(record: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity>;
  updateRecord(possessionId: string, data: Partial<PossessionRecordEntity>, tx?: TxClient): Promise<PossessionRecordEntity>;
  findPlotSchedulesByIds(scheduleIds: bigint[]): Promise<any[]>;
  findProjectBoundaryByProposalId(proposalId: string): Promise<string | null>;
  validateGeofence(gpsTrace: GpsPoint[], projectBoundaryGeoJson: string): Promise<boolean>;
  findMobileDevice(deviceId: string): Promise<{ device_id: string; public_key: string | null; status: string } | null>;
  appendSyncOutbox(data: {
    device_id: string;
    payload_type: string;
    payload: any;
    client_ts: bigint;
    signature?: string;
  }, tx?: TxClient): Promise<{ sync_id: string }>;
  updateSyncOutbox(syncId: string, status: string, rejectReason?: string, resultRef?: string, tx?: TxClient): Promise<void>;
  checkFreezeDiff(proposalId: string, structures: any[]): Promise<{ total: number; matched: number; flagged: number; details: any }>;
  findM3FormIiInstance(proposalId: string): Promise<{ id: string; status: string; form_data?: any } | null>;
  findM3FormIiiPublication(proposalId: string): Promise<{ id: string; is_window_clear: boolean; publication_date?: Date | null; expiry_date?: Date | null } | null>;
  findProposalAcqMode(proposalId: string): Promise<number | null>;
  hasPattaClaims(proposalId: string): Promise<boolean>;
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
  supersedeRecord(
    possessionId: string,
    newRecord: Partial<PossessionRecordEntity>,
    reason?: string,
    tx?: TxClient
  ): Promise<PossessionRecordEntity>;
}

