export interface GrievanceEntity {
  id: string
  grievance_code: string
  publication_id?: string | null
  claim_id?: string | null
  form_i_claim_plot_id?: string | null
  complainant_citizen_id?: string | null
  complainant_name: string
  description: string
  sla_due_at: Date
  capa_status: string
  resolution_type?: string | null
  resolution_note?: string | null
  resolved_at?: Date | null
  resolved_by?: string | null
  entry_by: string
  entry_ts?: Date | null
  related_type?: string | null
  related_id?: string | null
  resolution?: string | null
  updt_ts?: Date | null
  updt_by?: string | null
}

export interface CreateGrievanceData {
  id: string
  grievance_code: string
  publication_id?: string | null
  claim_id?: string | null
  form_i_claim_plot_id?: string | null
  complainant_citizen_id?: string | null
  complainant_name: string
  description: string
  sla_due_at: Date
  capa_status?: string
  entry_by: string
  related_type?: string | null
  related_id?: string | null
}

export interface IGrievanceRepository {
  findById(id: string): Promise<GrievanceEntity | null>
  findByCode(code: string): Promise<GrievanceEntity | null>
  findByCitizenId(citizenId: string): Promise<GrievanceEntity[]>
  create(data: CreateGrievanceData): Promise<GrievanceEntity>
  updateStatus(
    id: string,
    status: string,
    details?: {
      resolution_type?: string | null
      resolution_note?: string | null
      resolved_at?: Date | null
      resolved_by?: string | null
      updt_by?: string | null
    }
  ): Promise<GrievanceEntity>
  findOpenOverdue(slaCutoff: Date): Promise<GrievanceEntity[]>
  allocateCode(): Promise<string>
}
