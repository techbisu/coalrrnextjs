/**
 * Project Repository Interface - Contract for project persistence.
 * Defined in the domain layer, implemented in infrastructure layer.
 */
import { Project } from './Project'
import { IPaginatedResult, IQueryOptions } from '@/core/interfaces'

export interface GeneratedProjectCodes {
  proj_cd: string
  ecl_proj_cd: string
  state_lgd: number
  serial: string
}

export interface IProjectRepository {
  findById(id: string): Promise<Project | null>
  findByEclProjCd(eclProjCd: string): Promise<Project | null>
  findAll(options?: IQueryOptions): Promise<IPaginatedResult<Project>>
  findByName(name: string): Promise<Project | null>
  findByMineCode(mine_cd: string, options?: IQueryOptions): Promise<IPaginatedResult<Project>>
  previewProjectCodes(areaCd: string, mineCd: string, stateLgd?: number | string): Promise<GeneratedProjectCodes>
  generateProjectCodes(areaCd: string, mineCd: string, stateLgd?: number | string, tx?: unknown): Promise<GeneratedProjectCodes>
  generateEclProjCd(areaCd?: string, mineCd?: string): Promise<string>
  create(project: Project, tx?: unknown): Promise<void>
  save(project: Project): Promise<void>
  updateProjectLocations(projectId: string, mine_cds: string[], mouzaLgds: (bigint | string)[], districtLgd?: string, blockLgds?: string[]): Promise<void>
  syncProjectDocuments(projectId: string, fileIds: string[], userId: string): Promise<void>
  delete(id: string): Promise<void>
  exists(id: string): Promise<boolean>
  lock(id: string, user_id: string): Promise<boolean>
  approveFormXXII(project: Project, approval: any, locations: any[]): Promise<void>
  updateBoundary(id: string, boundary: any): Promise<void>
  saveBaselineLock?(
    project: Project,
    approval: any,
    locations: any[],
    lockDetails: {
      approvedAreaAcres: string | number
      approvedBudgetINR: string | number
      approvedJobs: number
      userId: string
    }
  ): Promise<void>
}

export interface IProjectQueryOptions extends IQueryOptions {
  mine_cd?: string
  isLocked?: boolean
  search?: string
  saveBaselineLock?(
    project: Project,
    approval: any,
    locations: any[],
    lockDetails: {
      approvedAreaAcres: string | number
      approvedBudgetINR: string | number
      approvedJobs: number
      userId: string
    }
  ): Promise<void>
}
