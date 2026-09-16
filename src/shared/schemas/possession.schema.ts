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
  accuracy_m: z.number().nonnegative().optional(),
  ts: z.number().int().positive().optional(),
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
}).strict();

export type CheckUnlockGateInput = z.infer<typeof CheckUnlockGateSchema>;

export const DispatchPossessionSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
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
  seller_acknowledged: z.boolean().optional().default(false),
  seller_signed_name: z.string().optional().nullable(),
  seller_signed_date: z.string().optional().nullable(),
  seller_proof_file_id: z.string().optional().nullable(),
}).strict();

export type LockPossessionInput = z.input<typeof LockPossessionSchema>;
