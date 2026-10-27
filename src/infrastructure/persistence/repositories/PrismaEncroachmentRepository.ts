import { randomUUID } from 'crypto'
import {
  IEncroachmentRepository,
  EncroachmentRecord,
  CreateEncroachmentInput,
} from '@/modules/possession/interfaces/IEncroachmentRepository'
import {
  isActiveEncroachmentStatus,
  RESOLVED_EVICTION_STATUSES,
} from '@/shared/schemas/encroachment.schema'

// Global in-memory storage for test/runtime decoupling and fallback
const globalMemoryStore = new Map<string, EncroachmentRecord>()

export class PrismaEncroachmentRepository implements IEncroachmentRepository {
  private store: Map<string, EncroachmentRecord>

  constructor(customStore?: Map<string, EncroachmentRecord>) {
    this.store = customStore ?? globalMemoryStore
  }

  /**
   * Helper for tests to reset in-memory state
   */
  clear(): void {
    this.store.clear()
  }

  async create(input: CreateEncroachmentInput): Promise<EncroachmentRecord> {
    const id = input.encroachment_id || randomUUID()
    const nowTs = BigInt(Date.now())

    const record: EncroachmentRecord = {
      encroachment_id: id,
      proposal_id: input.proposal_id,
      plot_id: input.plot_id,
      schedule_id: input.schedule_id ?? null,
      encroacher_name: input.encroacher_name,
      encroached_area_acres: input.encroached_area_acres,
      encroachment_type: input.encroachment_type,
      eviction_status: input.eviction_status || 'DETECTED',
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      photo_file_ids: [...input.photo_file_ids],
      detection_date: input.detection_date,
      description: input.description ?? null,
      notice_reference_no: null,
      notice_stage: null,
      hearing_date: null,
      notice_remarks: null,
      notice_issued_ts: null,
      resolution_type: null,
      vacated_date: null,
      certificate_file_id: null,
      resolution_remarks: null,
      resolved_ts: null,
      entry_by: input.entry_by || 'system_officer',
      entry_ts: nowTs,
      updt_ts: null,
    }

    this.store.set(id, record)
    return { ...record }
  }

  async findById(id: string): Promise<EncroachmentRecord | null> {
    const record = this.store.get(id)
    return record ? { ...record } : null
  }

  async findByProposalId(proposalId: string): Promise<EncroachmentRecord[]> {
    const records: EncroachmentRecord[] = []
    for (const record of this.store.values()) {
      if (record.proposal_id === proposalId) {
        records.push({ ...record })
      }
    }
    return records
  }

  async findByPlotId(plotId: string): Promise<EncroachmentRecord[]> {
    const records: EncroachmentRecord[] = []
    for (const record of this.store.values()) {
      if (record.plot_id === plotId) {
        records.push({ ...record })
      }
    }
    return records
  }

  async findActiveByPlotIds(plotIds: string[]): Promise<EncroachmentRecord[]> {
    const plotSet = new Set(plotIds)
    const activeRecords: EncroachmentRecord[] = []

    for (const record of this.store.values()) {
      if (
        plotSet.has(record.plot_id) &&
        !RESOLVED_EVICTION_STATUSES.includes(record.eviction_status as any) &&
        isActiveEncroachmentStatus(record.eviction_status)
      ) {
        activeRecords.push({ ...record })
      }
    }

    return activeRecords
  }

  async update(id: string, data: Partial<EncroachmentRecord>): Promise<EncroachmentRecord> {
    const existing = this.store.get(id)
    if (!existing) {
      throw new Error(`Encroachment record with ID ${id} not found`)
    }

    const updated: EncroachmentRecord = {
      ...existing,
      ...data,
      encroachment_id: id,
      updt_ts: BigInt(Date.now()),
    }

    this.store.set(id, updated)
    return { ...updated }
  }
}
