import {
  EncroachmentType,
  EvictionStatus,
  RecordEncroachmentInput,
} from '@/shared/schemas/encroachment.schema'

export interface EncroachmentRecord {
  encroachment_id: string
  proposal_id: string
  plot_id: string
  schedule_id?: string | number | null
  encroacher_name: string
  encroached_area_acres: number
  encroachment_type: EncroachmentType
  eviction_status: EvictionStatus
  latitude?: number | null
  longitude?: number | null
  photo_file_ids: string[]
  detection_date: string
  description?: string | null
  notice_reference_no?: string | null
  notice_stage?: string | null
  hearing_date?: string | null
  notice_remarks?: string | null
  notice_issued_ts?: bigint | null
  resolution_type?: string | null
  vacated_date?: string | null
  certificate_file_id?: string | null
  resolution_remarks?: string | null
  resolved_ts?: bigint | null
  entry_by?: string | null
  entry_ts?: bigint | null
  updt_ts?: bigint | null
}

export type CreateEncroachmentInput = RecordEncroachmentInput & {
  encroachment_id?: string
  entry_by?: string
  eviction_status?: EvictionStatus
}

export interface IEncroachmentRepository {
  create(encroachment: CreateEncroachmentInput): Promise<EncroachmentRecord>
  findById(id: string): Promise<EncroachmentRecord | null>
  findByProposalId(proposalId: string): Promise<EncroachmentRecord[]>
  findByPlotId(plotId: string): Promise<EncroachmentRecord[]>
  findActiveByPlotIds(plotIds: string[]): Promise<EncroachmentRecord[]>
  update(id: string, data: Partial<EncroachmentRecord>): Promise<EncroachmentRecord>
}
