/**
 * Physical Possession Validation Schemas — Shared Client & Server
 * Per AGENTS.md validation.md: Single source of truth using Zod.
 */
import { z } from 'zod';

export const PossessionStatusEnum = z.enum([
  'AWAITING_DISPATCH',
  'DISPATCHED',
  'CAPTURED',
  'GEOTAG_VERIFIED',
  'SIGNED_LOCKED',
  'INCOMPLETE',
  'REJECTED',
]);

export type PossessionStatus = z.infer<typeof PossessionStatusEnum>;

export const GpsPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  accuracy_m: z.number().nonnegative().optional().nullable(),
  ts: z.number().int().positive().optional().nullable(),
  pillar_name: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
}).strict();

export type GpsPoint = z.infer<typeof GpsPointSchema>;

export const StructureCheckStatusEnum = z.enum([
  'DEMOLISHED',
  'VACATED',
  'STANDING',
  'NOT_FOUND',
]);

export const StructureCheckItemSchema = z.object({
  id: z.string().optional().nullable(),
  structure_type: z.string().optional().nullable(),
  paf_family_name: z.string().optional().nullable(),
  paf_code: z.string().optional().nullable(),
  paf_asset_id: z.string().optional().nullable(),
  structure: z.string().optional().nullable(),
  status: StructureCheckStatusEnum,
  remarks: z.string().optional().nullable(),
}).strict();

export type StructureCheckItem = z.infer<typeof StructureCheckItemSchema>;

export const CheckUnlockGateSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  enforce_rfctlarr_payment: z.boolean().optional(),
}).strict();

export type CheckUnlockGateInput = z.infer<typeof CheckUnlockGateSchema>;

export const DispatchPossessionSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  possession_id: z.string().min(1).optional().nullable(),
  poss_proposal_id: z.string().uuid('validation.invalid_uuid').optional().nullable(),
  schedule_ids: z.array(z.coerce.bigint().or(z.number())).min(1, 'validation.at_least_one_plot_required'),
  dispatched_to: z.string().min(1, 'validation.required'),
  target_date: z.string().optional(),
  purpose_of_possession: z.string().optional(),
  land_clerk_name: z.string().optional(),
  surveyor_name: z.string().optional(),
  mine_manager_name: z.string().optional(),
  project_officer_name: z.string().optional(),
}).strict();

export type DispatchPossessionInput = z.infer<typeof DispatchPossessionSchema>;

export const SyncPossessionOfflineCaptureSchema = z.object({
  device_id: z.string().uuid('validation.invalid_uuid'),
  client_ts: z.number().int().positive(),
  signature: z.string().min(1, 'validation.required'),
  payload: z.object({
    possession_id: z.string().optional().nullable(),
    proposal_id: z.string().uuid('validation.invalid_uuid'),
    schedule_ids: z.array(z.coerce.bigint().or(z.number())),
    claim_id: z.string().optional().nullable(),
    gps_trace: z.array(GpsPointSchema).min(1, 'validation.gps_points_required'),
    photo_file_ids: z.array(z.string()).default([]),
    structure_check: z.array(StructureCheckItemSchema).default([]),
    incomplete_reason: z.string().optional().nullable(),
    follow_up_date: z.string().optional().nullable(),
  }).strict(),
}).strict();

export type SyncPossessionOfflineCaptureInput = z.input<typeof SyncPossessionOfflineCaptureSchema>;

export const LockPossessionSchema = z.object({
  possession_id: z.string().min(1, 'validation.required'),
  manager_signature_text: z.string().min(1, 'validation.required'),
  collector_signed: z.boolean().optional().default(false),
  collector_signed_name: z.string().optional().nullable(),
  collector_signed_designation: z.string().optional().nullable(),
  collector_signed_date: z.string().optional().nullable(),
  collector_proof_file_id: z.string().optional().nullable(),
  collector_memo_no: z.string().optional().nullable(),
  seller_acknowledged: z.boolean().optional().default(false),
  seller_signed_name: z.string().optional().nullable(),
  seller_signed_date: z.string().optional().nullable(),
  seller_proof_file_id: z.string().optional().nullable(),
  deed_reference: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  justification: z.string().optional().nullable(),
  witness_note: z.string().optional().nullable(),
  surveyor_name: z.string().optional().nullable(),
  actor_id: z.string().optional().nullable(),
  /** M5 Fix 14: Absentee landlord plots present in this possession record */
  absentee_landlord_plots: z.boolean().optional().default(false),
  /** M5 Fix 14: Escrow verified for absentee landlord compensation */
  absentee_escrow_verified: z.boolean().optional().default(false),
  /** M5 Fix 14: Escrow setup complete flag */
  escrow_setup_complete: z.boolean().optional().default(false),
  /** M5 Fix 2: CBA Section 11 gazette notification */
  s11_notified: z.boolean().optional().default(false),
  /** M5 Fix 1: RFCTLARR Section 38 payment prerequisite */
  payment_recorded: z.boolean().optional().default(false),
}).strict();

export type LockPossessionInput = z.input<typeof LockPossessionSchema>;

export const CapturePossessionSchema = z.object({
  possession_id: z.string().optional().nullable(),
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  schedule_ids: z.array(z.coerce.bigint().or(z.number())).min(1, 'validation.at_least_one_plot_required'),
  claim_id: z.string().optional().nullable(),
  gps_trace: z.array(GpsPointSchema).default([]),
  photo_file_ids: z.array(z.string()).default([]),
  structure_check: z.array(StructureCheckItemSchema).default([]),
  incomplete_reason: z.string().optional().nullable(),
  follow_up_date: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  captured_by: z.string().optional(),
}).strict();

export type CapturePossessionInput = z.input<typeof CapturePossessionSchema>;

export const RecordWebFieldInspectionSchema = z.object({
  possession_id: z.string().optional().nullable(),
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  schedule_ids: z.array(z.coerce.bigint().or(z.number())).min(1, 'validation.at_least_one_plot_required'),
  claim_id: z.string().optional().nullable(),
  gps_trace: z.array(GpsPointSchema).default([]),
  photo_file_ids: z.array(z.string()).default([]),
  structure_check: z.array(StructureCheckItemSchema).default([]),
  incomplete_reason: z.string().optional().nullable(),
  follow_up_date: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  officer_user_id: z.string().optional().nullable(),
  taken_by: z.string().optional().nullable(),
}).strict();

export type RecordWebFieldInspectionInput = z.input<typeof RecordWebFieldInspectionSchema>;

export const RecordCollectorPaperSignSchema = z.object({
  possession_id: z.string().min(1, 'validation.required'),
  collector_memo_no: z.string().optional().nullable(),
  collector_memo_date: z.string().optional().nullable(),
  collector_name: z.string().optional().nullable(),
  collector_designation: z.string().optional().nullable(),
  collector_signed_name: z.string().optional().nullable(),
  collector_signed_designation: z.string().optional().nullable(),
  collector_signed_date: z.string().optional().nullable(),
  collector_proof_file_id: z.string().min(1, 'validation.required'),
  remarks: z.string().optional().nullable(),
  signed_by_user_id: z.string().optional().nullable(),
  recorded_by: z.string().optional().nullable(),
}).strict();

export type RecordCollectorPaperSignInput = z.input<typeof RecordCollectorPaperSignSchema>;

export const VerifyGeotagSchema = z.object({
  possession_id: z.string().min(1, 'validation.required'),
  remarks: z.string().optional().nullable(),
  verified_by: z.string().optional().nullable(),
  force_override: z.boolean().optional().default(false),
}).strict();

export type VerifyGeotagInput = z.input<typeof VerifyGeotagSchema>;

export const SupersedePossessionRecordSchema = z.object({
  possession_id: z.string().optional().nullable(),
  old_possession_id: z.string().optional().nullable(),
  new_record_data: z.record(z.string(), z.any()).optional().nullable(),
  reason: z.string().optional().nullable(),
  superseded_reason: z.string().optional().nullable(),
  schedule_ids: z.array(z.coerce.bigint().or(z.number())).optional(),
  gps_trace: z.array(GpsPointSchema).optional(),
  photo_file_ids: z.array(z.string()).optional(),
  structure_check: z.array(StructureCheckItemSchema).optional(),
  superseded_by_user_id: z.string().optional().nullable(),
  superseded_by_user: z.string().optional().nullable(),
}).strict();

export type SupersedePossessionRecordInput = z.input<typeof SupersedePossessionRecordSchema>;

// ==========================================
// Statutory Demarcation & Handover Schemas
// ==========================================

export const PossessionHandoverTypeEnum = z.enum(['PHYSICAL', 'SYMBOLIC']);
export type PossessionHandoverType = z.infer<typeof PossessionHandoverTypeEnum>;

export const DemarcationPillarStatusEnum = z.enum([
  'INSTALLED_INTACT',
  'DAMAGED',
  'DISPLACED',
  'MISSING',
]);
export type DemarcationPillarStatus = z.infer<typeof DemarcationPillarStatusEnum>;

export const PillarCoordinateSchema = z.object({
  pillar_id: z.string().min(1, 'validation.required'),
  sequence_no: z.number().int().nonnegative('validation.invalid_sequence'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy_meters: z.number().nonnegative(),
  elevation_meters: z.number().optional().nullable(),
  status: DemarcationPillarStatusEnum,
  photo_file_id: z.string().optional().nullable(),
  timestamp: z.union([z.number(), z.bigint(), z.string()]).optional().nullable(),
}).strict();

export type PillarCoordinate = z.infer<typeof PillarCoordinateSchema>;

export const DemarcationSurveyInputSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  possession_id: z.string().optional().nullable(),
  survey_date: z.string().optional().nullable(),
  surveyor_name: z.string().optional().nullable(),
  surveyor_license_no: z.string().optional().nullable(),
  pillars: z.array(PillarCoordinateSchema).min(3, 'validation.at_least_three_pillars_required'),
  total_area_acres: z.number().nonnegative().optional().nullable(),
  total_perimeter_meters: z.number().nonnegative().optional().nullable(),
  closure_error_meters: z.number().nonnegative().optional().nullable(),
  remarks: z.string().optional().nullable(),
  created_by: z.string().optional().nullable(),
}).strict();

export type DemarcationSurveyInput = z.infer<typeof DemarcationSurveyInputSchema>;

export const PossessionHandoverInputSchema = z.object({
  possession_id: z.string().min(1, 'validation.required'),
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  handover_type: PossessionHandoverTypeEnum,
  handover_date: z.string().optional().nullable(),
  mine_manager_name: z.string().optional().nullable(),
  collector_name: z.string().optional().nullable(),
  surveyor_name: z.string().optional().nullable(),
  surveyor_signature: z.string().optional().nullable(),
  pillars: z.array(PillarCoordinateSchema).optional().nullable(),
  ror_schedule_verified: z.boolean().optional().default(false),
  deed_reference: z.string().optional().nullable(),
  notification_ref: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  recorded_by: z.string().optional().nullable(),
}).strict();

export type PossessionHandoverInput = z.infer<typeof PossessionHandoverInputSchema>;

// ==========================================
// Direct Physical Possession Schema (DP & RFCTLARR)
// ==========================================

export const DirectPossessionInputSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  schedule_ids: z.array(z.coerce.bigint().or(z.number())).min(1, 'validation.at_least_one_plot_required'),
  acq_mode_id: z.number().int().positive(),
  // Title / Statutory Verification
  deed_reference: z.string().optional().nullable(),
  deed_reg_date: z.string().optional().nullable(),
  disbursement_reference: z.string().optional().nullable(),
  award_reference: z.string().optional().nullable(),
  award_date: z.string().optional().nullable(),
  // Boundary & Demarcation
  boundary_demarcation: z.object({
    north: z.string().optional().nullable(),
    south: z.string().optional().nullable(),
    east: z.string().optional().nullable(),
    west: z.string().optional().nullable(),
    gps_trace: z.array(GpsPointSchema).default([]),
  }).optional().nullable(),
  // Encroachment & Structure Check
  encroachment_free: z.boolean().default(true),
  encroachment_details: z.object({
    encroacher_name: z.string().optional().nullable(),
    encroached_area_acres: z.number().optional().nullable(),
    encroachment_type: z.string().optional().nullable(),
    action_taken: z.string().optional().nullable(),
  }).optional().nullable(),
  structure_check: z.array(StructureCheckItemSchema).default([]),
  // Signatures
  // Direct Purchase: Seller Handover
  seller_acknowledged: z.boolean().optional().default(false),
  seller_signed_name: z.string().optional().nullable(),
  seller_signed_date: z.string().optional().nullable(),
  seller_proof_file_id: z.string().optional().nullable(),
  // RFCTLARR: Collector Handover
  collector_signed: z.boolean().optional().default(false),
  collector_signed_name: z.string().optional().nullable(),
  collector_signed_designation: z.string().optional().nullable(),
  collector_signed_date: z.string().optional().nullable(),
  collector_proof_file_id: z.string().optional().nullable(),
  // Mine Manager Sign-off
  manager_signature_text: z.string().min(1, 'validation.required'),
  remarks: z.string().optional().nullable(),
  officer_user_id: z.string().optional().nullable(),
}).strict();

export type DirectPossessionInput = z.input<typeof DirectPossessionInputSchema>;

// ==========================================
// CBA Possession Proposal & Checklist Schemas
// ==========================================

export const CreateCbaPossessionProposalSchema = z.object({
  parent_proposal_id: z.string().uuid('validation.invalid_uuid'),
  proposal_no: z.string().min(3, 'validation.required').max(50).optional().nullable(),
  purpose_justification: z.string().min(5, 'validation.required'),
  schedule_ids: z.array(z.coerce.bigint().or(z.number())).min(1, 'validation.at_least_one_plot_required'),
  target_possession_date: z.string().optional().nullable(),
  mine_cd: z.string().optional().nullable(),
  area_cd: z.string().optional().nullable(),
  proj_cd: z.string().optional().nullable(),
  officer_name: z.string().optional().nullable(),
}).strict();

export type CreateCbaPossessionProposalInput = z.input<typeof CreateCbaPossessionProposalSchema>;

export const VerifyCbaChecklistItemSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  chk_code: z.string().min(1, 'validation.required'),
  status: z.enum(['VERIFIED', 'NOT_APPLICABLE', 'REJECTED']),
  document_reference: z.string().optional().nullable(),
  document_date: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  verified_by: z.string().optional().nullable(),
}).strict();

export type VerifyCbaChecklistItemInput = z.input<typeof VerifyCbaChecklistItemSchema>;

