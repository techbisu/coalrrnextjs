import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { nowEpoch } from '@/shared/utils/epoch'
import {
  IEncroachmentRepository,
  EncroachmentRecord,
  CreateEncroachmentInput,
} from '@/modules/possession/interfaces/IEncroachmentRepository'
import {
  EncroachmentType,
  EvictionStatus,
  isActiveEncroachmentStatus,
  RESOLVED_EVICTION_STATUSES,
} from '@/shared/schemas/encroachment.schema'

export class PrismaEncroachmentRepository implements IEncroachmentRepository {
  private store: Map<string, EncroachmentRecord> | null

  constructor(customStore?: Map<string, EncroachmentRecord>) {
    this.store = customStore ?? null
  }

  /**
   * Helper for tests to reset in-memory state when constructed with customStore
   */
  clear(): void {
    this.store?.clear()
  }

  private mapRow(row: any): EncroachmentRecord {
    return {
      encroachment_id: row.encroachment_id,
      proposal_id: row.proposal_id,
      plot_id: row.plot_id,
      schedule_id: row.schedule_id != null ? row.schedule_id.toString() : null,
      encroacher_name: row.encroacher_name,
      encroached_area_acres: Number(row.encroached_area_acres),
      encroachment_type: row.encroachment_type as EncroachmentType,
      eviction_status: row.eviction_status as EvictionStatus,
      latitude: row.latitude ?? null,
      longitude: row.longitude ?? null,
      photo_file_ids: Array.isArray(row.photo_file_ids) ? [...row.photo_file_ids] : [],
      detection_date: row.detection_date,
      description: row.description ?? null,
      notice_reference_no: row.notice_reference_no ?? null,
      notice_stage: row.notice_stage ?? null,
      hearing_date: row.hearing_date ?? null,
      notice_remarks: row.notice_remarks ?? null,
      notice_issued_ts: row.notice_issued_ts ?? null,
      resolution_type: row.resolution_type ?? null,
      vacated_date: row.vacated_date ?? null,
      certificate_file_id: row.certificate_file_id ?? null,
      resolution_remarks: row.resolution_remarks ?? null,
      resolved_ts: row.resolved_ts ?? null,
      entry_by: row.entry_by ?? null,
      entry_ts: row.entry_ts ?? null,
      updt_ts: row.updt_ts ?? null,
    }
  }

  async create(input: CreateEncroachmentInput): Promise<EncroachmentRecord> {
    const id = input.encroachment_id || randomUUID()
    const nowTs = nowEpoch()

    if (this.store) {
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

    const scheduleBigInt =
      input.schedule_id !== undefined && input.schedule_id !== null && input.schedule_id !== ''
        ? BigInt(input.schedule_id)
        : null

    const created = await db.encroachment.create({
      data: {
        encroachment_id: id,
        proposal_id: input.proposal_id,
        plot_id: input.plot_id,
        schedule_id: scheduleBigInt,
        encroacher_name: input.encroacher_name,
        encroached_area_acres: input.encroached_area_acres,
        encroachment_type: input.encroachment_type,
        eviction_status: input.eviction_status || 'DETECTED',
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        photo_file_ids: [...input.photo_file_ids],
        detection_date: input.detection_date,
        description: input.description ?? null,
        entry_by: input.entry_by || 'system_officer',
        entry_ts: nowTs,
      },
    })

    return this.mapRow(created)
  }

  async findById(id: string): Promise<EncroachmentRecord | null> {
    if (this.store) {
      const record = this.store.get(id)
      return record ? { ...record } : null
    }

    const row = await db.encroachment.findUnique({
      where: { encroachment_id: id },
    })

    return row ? this.mapRow(row) : null
  }

  async findByProposalId(proposalId: string): Promise<EncroachmentRecord[]> {
    if (this.store) {
      const records: EncroachmentRecord[] = []
      for (const record of this.store.values()) {
        if (record.proposal_id === proposalId) {
          records.push({ ...record })
        }
      }
      return records
    }

    const rows = await db.encroachment.findMany({
      where: { proposal_id: proposalId },
      orderBy: { entry_ts: 'desc' },
    })

    return rows.map((r) => this.mapRow(r))
  }

  async findByPlotId(plotId: string): Promise<EncroachmentRecord[]> {
    if (this.store) {
      const records: EncroachmentRecord[] = []
      for (const record of this.store.values()) {
        if (record.plot_id === plotId) {
          records.push({ ...record })
        }
      }
      return records
    }

    const rows = await db.encroachment.findMany({
      where: { plot_id: plotId },
      orderBy: { entry_ts: 'desc' },
    })

    return rows.map((r) => this.mapRow(r))
  }

  async findActiveByPlotIds(plotIds: string[]): Promise<EncroachmentRecord[]> {
    if (!plotIds || plotIds.length === 0) {
      return []
    }

    if (this.store) {
      const plotSet = new Set(plotIds)
      const activeRecords: EncroachmentRecord[] = []

      for (const record of this.store.values()) {
        if (
          plotSet.has(record.plot_id) &&
          !RESOLVED_EVICTION_STATUSES.includes(record.eviction_status) &&
          isActiveEncroachmentStatus(record.eviction_status)
        ) {
          activeRecords.push({ ...record })
        }
      }

      return activeRecords
    }

    const rows = await db.encroachment.findMany({
      where: {
        plot_id: { in: plotIds },
        eviction_status: { notIn: [...RESOLVED_EVICTION_STATUSES] },
      },
      orderBy: { entry_ts: 'desc' },
    })

    return rows
      .map((r) => this.mapRow(r))
      .filter((r) => isActiveEncroachmentStatus(r.eviction_status))
  }

  async update(id: string, data: Partial<EncroachmentRecord>): Promise<EncroachmentRecord> {
    const nowTs = nowEpoch()

    if (this.store) {
      const existing = this.store.get(id)
      if (!existing) {
        throw new Error(`Encroachment record with ID ${id} not found`)
      }

      const updated: EncroachmentRecord = {
        ...existing,
        ...data,
        encroachment_id: id,
        updt_ts: nowTs,
      }

      this.store.set(id, updated)
      return { ...updated }
    }

    const existing = await db.encroachment.findUnique({
      where: { encroachment_id: id },
    })

    if (!existing) {
      throw new Error(`Encroachment record with ID ${id} not found`)
    }

    const scheduleBigInt =
      data.schedule_id !== undefined
        ? data.schedule_id !== null && data.schedule_id !== ''
          ? BigInt(data.schedule_id)
          : null
        : undefined

    const updated = await db.encroachment.update({
      where: { encroachment_id: id },
      data: {
        ...(data.eviction_status !== undefined ? { eviction_status: data.eviction_status } : {}),
        ...(data.encroacher_name !== undefined ? { encroacher_name: data.encroacher_name } : {}),
        ...(data.encroached_area_acres !== undefined ? { encroached_area_acres: data.encroached_area_acres } : {}),
        ...(data.encroachment_type !== undefined ? { encroachment_type: data.encroachment_type } : {}),
        ...(scheduleBigInt !== undefined ? { schedule_id: scheduleBigInt } : {}),
        ...(data.latitude !== undefined ? { latitude: data.latitude } : {}),
        ...(data.longitude !== undefined ? { longitude: data.longitude } : {}),
        ...(data.photo_file_ids !== undefined ? { photo_file_ids: data.photo_file_ids } : {}),
        ...(data.detection_date !== undefined ? { detection_date: data.detection_date } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.notice_reference_no !== undefined ? { notice_reference_no: data.notice_reference_no } : {}),
        ...(data.notice_stage !== undefined ? { notice_stage: data.notice_stage } : {}),
        ...(data.hearing_date !== undefined ? { hearing_date: data.hearing_date } : {}),
        ...(data.notice_remarks !== undefined ? { notice_remarks: data.notice_remarks } : {}),
        ...(data.notice_issued_ts !== undefined ? { notice_issued_ts: data.notice_issued_ts } : {}),
        ...(data.resolution_type !== undefined ? { resolution_type: data.resolution_type } : {}),
        ...(data.vacated_date !== undefined ? { vacated_date: data.vacated_date } : {}),
        ...(data.certificate_file_id !== undefined ? { certificate_file_id: data.certificate_file_id } : {}),
        ...(data.resolution_remarks !== undefined ? { resolution_remarks: data.resolution_remarks } : {}),
        ...(data.resolved_ts !== undefined ? { resolved_ts: data.resolved_ts } : {}),
        updt_ts: nowTs,
      },
    })

    return this.mapRow(updated)
  }
}
