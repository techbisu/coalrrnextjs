import { db } from '@/lib/db'
import {
  IGrievanceRepository,
  GrievanceEntity,
  CreateGrievanceData,
} from '@/modules/citizen/interfaces/IGrievanceRepository'

export class PrismaGrievanceRepository implements IGrievanceRepository {
  async findById(id: string): Promise<GrievanceEntity | null> {
    return await db.grievance.findUnique({
      where: { id },
    })
  }

  async findByCode(code: string): Promise<GrievanceEntity | null> {
    return await db.grievance.findFirst({
      where: { grievance_code: code },
    })
  }

  async findByCitizenId(citizenId: string): Promise<GrievanceEntity[]> {
    return await db.grievance.findMany({
      where: {
        OR: [
          { complainant_citizen_id: citizenId },
          { entry_by: citizenId },
        ],
      },
      orderBy: { entry_ts: 'desc' },
    })
  }

  async create(data: CreateGrievanceData): Promise<GrievanceEntity> {
    return await db.grievance.create({
      data: {
        id: data.id,
        grievance_code: data.grievance_code,
        publication_id: data.publication_id,
        claim_id: data.claim_id,
        form_i_claim_plot_id: data.form_i_claim_plot_id,
        complainant_citizen_id: data.complainant_citizen_id,
        complainant_name: data.complainant_name,
        description: data.description,
        sla_due_at: data.sla_due_at,
        capa_status: data.capa_status ?? 'OPEN',
        entry_by: data.entry_by,
        related_type: data.related_type,
        related_id: data.related_id,
        entry_ts: new Date(),
        updt_ts: new Date(),
        updt_by: data.entry_by,
      },
    })
  }

  async updateStatus(
    id: string,
    status: string,
    details?: {
      resolution_type?: string | null
      resolution_note?: string | null
      resolved_at?: Date | null
      resolved_by?: string | null
      updt_by?: string | null
    }
  ): Promise<GrievanceEntity> {
    return await db.grievance.update({
      where: { id },
      data: {
        capa_status: status,
        resolution_type: details?.resolution_type,
        resolution_note: details?.resolution_note,
        resolution: details?.resolution_note,
        resolved_at: details?.resolved_at,
        resolved_by: details?.resolved_by,
        updt_ts: new Date(),
        updt_by: details?.updt_by ?? 'SYSTEM',
      },
    })
  }

  async findOpenOverdue(slaCutoff: Date): Promise<GrievanceEntity[]> {
    return await db.grievance.findMany({
      where: {
        capa_status: 'OPEN',
        sla_due_at: { lte: slaCutoff },
      },
      orderBy: { sla_due_at: 'asc' },
    })
  }

  async allocateCode(): Promise<string> {
    const year = new Date().getFullYear()
    const count = await db.grievance.count()
    const seq = String(count + 1).padStart(5, '0')
    return `GRV-${year}-${seq}`
  }
}
