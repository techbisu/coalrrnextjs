export interface ApplicationDTO {
  application_id: string
  application_code: string
  pool_id: string
  proj_cd: string
  nominee_pool_id?: string
  project_id?: string
  nominee_pan_hash: string
  nominee_name: string
  state: string
  entry_by: string
  entry_ts?: number | bigint
  updt_ts?: number | bigint
  [key: string]: any
}

export interface IEmploymentRepository {
  findById(id: string): Promise<ApplicationDTO | null>
  findByPoolId(poolId: string): Promise<ApplicationDTO | null>
  createApplicationForPool(poolId: string, actorId: string): Promise<ApplicationDTO>
}
