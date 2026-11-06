import { z } from 'zod'
import Decimal from 'decimal.js'

export const EncroachmentTypeEnum = z.enum([
  'COMMERCIAL',
  'RESIDENTIAL',
  'AGRICULTURAL',
  'INDUSTRIAL',
  'OTHER',
])

export type EncroachmentType = z.infer<typeof EncroachmentTypeEnum>

export const EvictionStatusEnum = z.enum([
  'DETECTED',
  'PP_ACT_NOTICE_1_SERVED',
  'EVICTION_ORDERED',
  'POLICE_REQUISITIONED',
  'DEMOLISHED_VACATED',
  'CLOSED',
])

export type EvictionStatus = z.infer<typeof EvictionStatusEnum>

export const ACTIVE_EVICTION_STATUSES: EvictionStatus[] = [
  'DETECTED',
  'PP_ACT_NOTICE_1_SERVED',
  'EVICTION_ORDERED',
  'POLICE_REQUISITIONED',
]

export const RESOLVED_EVICTION_STATUSES: EvictionStatus[] = [
  'DEMOLISHED_VACATED',
  'CLOSED',
]

export function isActiveEncroachmentStatus(status?: string | null): boolean {
  if (!status) return false
  return ACTIVE_EVICTION_STATUSES.includes(status as EvictionStatus)
}

export const RecordEncroachmentSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  plot_id: z.string().min(1, 'validation.required'),
  schedule_id: z.union([z.string(), z.number()]).optional().nullable(),
  encroacher_name: z.string().trim().min(1, 'validation.required'),
  encroached_area_acres: z
    .number({ message: 'validation.required' })
    .positive('validation.positive_number')
    .refine(
      (val) => {
        try {
          const d = new Decimal(val)
          return d.isPositive() && d.decimalPlaces() <= 4
        } catch {
          return false
        }
      },
      { message: 'validation.max_four_decimal_places' }
    ),
  encroachment_type: EncroachmentTypeEnum,
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  photo_file_ids: z
    .array(z.string().min(1, 'validation.required'))
    .min(1, 'validation.photo_required'),
  detection_date: z
    .string()
    .min(1, 'validation.required')
    .refine((val) => !isNaN(Date.parse(val)), { message: 'validation.invalid_date' }),
  description: z.string().optional().nullable(),
})

export type RecordEncroachmentInput = z.infer<typeof RecordEncroachmentSchema>

export const IssueEvictionNoticeSchema = z.object({
  notice_reference_no: z.string().trim().min(1, 'validation.required'),
  notice_stage: z.enum(['PP_ACT_NOTICE_1_SERVED', 'EVICTION_ORDERED']),
  hearing_date: z
    .string()
    .optional()
    .nullable()
    .refine((val) => !val || !isNaN(Date.parse(val)), { message: 'validation.invalid_date' }),
  remarks: z.string().optional().nullable(),
})

export type IssueEvictionNoticeInput = z.infer<typeof IssueEvictionNoticeSchema>

export const ResolveEncroachmentSchema = z.object({
  resolution_type: z.enum(['DEMOLISHED', 'VOLUNTARILY_VACATED']),
  vacated_date: z
    .string()
    .min(1, 'validation.required')
    .refine((val) => !isNaN(Date.parse(val)), { message: 'validation.invalid_date' }),
  certificate_file_id: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
})

export type ResolveEncroachmentInput = z.infer<typeof ResolveEncroachmentSchema>
