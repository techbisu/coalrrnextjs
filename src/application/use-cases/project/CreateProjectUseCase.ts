/**
 * Create Project Use Case - Application service for creating new projects.
 * Orchestrates validation, persistence, and event publishing.
 */
import { IUseCase, Result, Fail, DomainException } from '@/core'
import { Project, IProjectRepository, DuplicateProjectException } from '@/domain/entities/project'
import { EventBus } from '@/core/notifications/EventBus'
import { Audit } from '@/core/audit/services/AuditService'
import { MAX_EMPLOYMENT_QUOTA } from '@/shared/schemas/project.schema'
import { PROJECT_CONFIG } from '@/core/config/project.config'
import { MODULE_CODES } from '@/core/config/module-codes.config'

export interface CreateProjectRequest {
  proj_cd?: string
  ecl_proj_cd?: string
  name?: string
  proj_nm?: string
  mine_cd?: string
  mine_cds?: string[]
  area_cd?: string
  state_lgd?: bigint | string | number
  pr_doc_id?: string | null
  district_lgd?: bigint | string | number
  block_lgds?: string[]
  mouza_lgds?: (bigint | string | number)[]
  total_land_limit_acres?: number | string
  approved_tenancy_area?: number
  approved_govt_area?: number
  approved_patta_area?: number
  approved_forest_area?: number
  approved_excavation_area?: number
  approved_safety_zone_area?: number
  approved_ob_dump_area?: number
  approved_infra_area?: number
  approved_diversion_area?: number
  approved_rehab_area?: number
  is_combo_project?: boolean
  linked_mine_codes?: string[]
  land_budget?: number | string
  rr_budget?: number | string
  total_employment_quota?: number
  sanctioned_employment_count?: number
  boundary?: string
  user_id: string
}

export interface CreateProjectResponse {
  id: string
  ecl_proj_cd?: string
  name: string
  mine_cds?: string[]
  message: string
}

export class CreateProjectUseCase implements IUseCase<CreateProjectRequest, CreateProjectResponse, string | DomainException> {
  constructor(
    private readonly projectRepository: IProjectRepository
  ) {}

  async execute(request: CreateProjectRequest): Promise<Result<CreateProjectResponse, string | DomainException>> {
    try {
      const areaCd = request.area_cd || 'DEFAULT'
      const projName = request.proj_nm || request.name || 'Unnamed Project'
      const mineCdsList = request.mine_cds || (request.mine_cd ? [request.mine_cd] : ['MINE'])
      const primaryMineCd = mineCdsList[0] || 'MINE'

      // Calculate total_land_limit_acres if not provided directly
      const computedTotalLand = request.total_land_limit_acres
        ? Number(request.total_land_limit_acres)
        : (request.approved_tenancy_area || 0) + (request.approved_govt_area || 0) + (request.approved_forest_area || 0) + (request.approved_patta_area || 0)

      const empQuota = Number(request.total_employment_quota || request.sanctioned_employment_count || 0)

      // Guard: employment quota is stored in a 32-bit signed integer (int4) column
      if (!Number.isInteger(empQuota) || empQuota < 0) {
        return Fail('Sanctioned employment quota must be a non-negative whole number of jobs.')
      }
      if (empQuota > MAX_EMPLOYMENT_QUOTA) {
        return Fail('Sanctioned employment quota exceeds maximum allowable integer limit (2,147,483,647 jobs). Please ensure you are entering employment headcount (number of jobs), not financial budget.')
      }

      // Pre-validate domain invariants before allocating sequence numbers so invalid inputs do not burn sequences
      const preflightResult = Project.create({
        projCd: request.proj_cd?.trim() || 'PREFLIGHT',
        projNm: projName,
        eclProjCd: request.ecl_proj_cd?.trim() || '',
        mine_cds: mineCdsList,
        area_cd: request.area_cd,
        totalApprovedArea: computedTotalLand.toString(),
        landBudget: request.land_budget?.toString() || '0',
        rrBudget: request.rr_budget?.toString() || '0',
        totalEmpSanctioned: empQuota,
        total_land_limit_acres: computedTotalLand,
        total_employment_quota: empQuota,
      })

      if (preflightResult.isFailure) {
        return Fail(String(preflightResult.error!))
      }

      const rawProjCd = request.proj_cd?.trim() ?? ''
      const rawEclProjCd = request.ecl_proj_cd?.trim() ?? ''
      const hasExplicitProjCd = rawProjCd !== ''
      const hasExplicitEclProjCd = rawEclProjCd !== ''

      // Guard against duplicate explicit codes before creating (never silently overwrite)
      if (hasExplicitProjCd) {
        const existsByProjCd = await this.projectRepository.exists(rawProjCd)
        if (existsByProjCd) {
          return Fail(
            new DuplicateProjectException(
              `Project with code '${rawProjCd}' already exists`,
              'DUPLICATE_PROJECT_CODE'
            )
          )
        }
      }

      if (hasExplicitEclProjCd && typeof this.projectRepository.findByEclProjCd === 'function') {
        const existingByEcl = await this.projectRepository.findByEclProjCd(rawEclProjCd)
        if (existingByEcl) {
          return Fail(
            new DuplicateProjectException(
              `Project with ECL reference code '${rawEclProjCd}' already exists`,
              'DUPLICATE_ECL_PROJECT_CODE'
            )
          )
        }
      }

      // Auto-generate project codes atomically if omitted/empty
      let generatedCodes: { proj_cd: string; ecl_proj_cd: string; state_lgd?: number } = {
        proj_cd: rawProjCd,
        ecl_proj_cd: rawEclProjCd,
      }
      if (!hasExplicitProjCd || !hasExplicitEclProjCd) {
        if (typeof (this.projectRepository as any).generateProjectCodes === 'function') {
          generatedCodes = await (this.projectRepository as any).generateProjectCodes(
            areaCd,
            primaryMineCd,
            request.state_lgd
          )
        } else if (typeof this.projectRepository.generateEclProjCd === 'function') {
          const ecl = await this.projectRepository.generateEclProjCd(areaCd, primaryMineCd)
          generatedCodes = { proj_cd: rawProjCd, ecl_proj_cd: ecl }
        }
      }

      const finalProjCd = hasExplicitProjCd ? rawProjCd : generatedCodes.proj_cd
      const finalEclProjCd = hasExplicitEclProjCd ? rawEclProjCd : generatedCodes.ecl_proj_cd
      const finalStateLgd = request.state_lgd
        ? BigInt(request.state_lgd.toString())
        : (generatedCodes.state_lgd ? BigInt(generatedCodes.state_lgd) : BigInt(PROJECT_CONFIG.defaultStateLgd))

      // Double-check uniqueness on generated codes to guarantee no silent overwrite
      if (!hasExplicitProjCd && finalProjCd) {
        const existsGeneratedProj = await this.projectRepository.exists(finalProjCd)
        if (existsGeneratedProj) {
          return Fail(
            new DuplicateProjectException(
              `Project with code '${finalProjCd}' already exists`,
              'DUPLICATE_PROJECT_CODE'
            )
          )
        }
      }
      if (!hasExplicitEclProjCd && finalEclProjCd && typeof this.projectRepository.findByEclProjCd === 'function') {
        const existsGeneratedEcl = await this.projectRepository.findByEclProjCd(finalEclProjCd)
        if (existsGeneratedEcl) {
          return Fail(
            new DuplicateProjectException(
              `Project with ECL reference code '${finalEclProjCd}' already exists`,
              'DUPLICATE_ECL_PROJECT_CODE'
            )
          )
        }
      }

      // Validate and create domain entity
      const projectResult = Project.create({
        projCd: finalProjCd,
        projNm: projName,
        eclProjCd: finalEclProjCd,
        mine_cds: mineCdsList,
        area_cd: request.area_cd,
        totalApprovedArea: computedTotalLand.toString(),
        approved_tenancy_area: request.approved_tenancy_area,
        approved_govt_area: request.approved_govt_area,
        approved_patta_area: request.approved_patta_area,
        approved_forest_area: request.approved_forest_area,
        approved_excavation_area: request.approved_excavation_area,
        approved_safety_zone_area: request.approved_safety_zone_area,
        approved_ob_dump_area: request.approved_ob_dump_area,
        approved_infra_area: request.approved_infra_area,
        approved_diversion_area: request.approved_diversion_area,
        approved_rehab_area: request.approved_rehab_area,
        is_combo_project: request.is_combo_project,
        linked_mine_codes: request.linked_mine_codes,
        landBudget: request.land_budget?.toString() || '0',
        rrBudget: request.rr_budget?.toString() || '0',
        totalEmpSanctioned: empQuota,
        tenantId: 'ecl',
        state_lgd: finalStateLgd,
        district_lgd: request.district_lgd !== undefined ? Number(request.district_lgd) : undefined,
        block_lgds: request.block_lgds ? request.block_lgds.map(String) : [],
        mouza_lgds: request.mouza_lgds ? request.mouza_lgds.map(String) : [],
        pr_doc_id: request.pr_doc_id ?? undefined,
        total_land_limit_acres: computedTotalLand,
        total_employment_quota: empQuota,
        boundary: request.boundary,
      })

      if (projectResult.isFailure) {
        return Fail(String(projectResult.error!))
      }

      const project = projectResult.value

      // 2. Persist strictly via create (never silently overwrite via save/update)
      if (typeof this.projectRepository.create === 'function') {
        await this.projectRepository.create(project)
      } else {
        await this.projectRepository.save(project)
      }
      // Always sync project locations (this also creates the baseline ProjAprv if missing)
      await this.projectRepository.updateProjectLocations(
        project.id.toString(), 
        project.mineCds,
        request.mouza_lgds ? request.mouza_lgds.map(String) : [],
        request.district_lgd ? String(request.district_lgd) : undefined,
        request.block_lgds ? request.block_lgds.map(String) : []
      )
      
      // Link the PR document in file_attachment if provided
      if (request.pr_doc_id) {
        await (this.projectRepository as any).syncProjectDocuments(project.id.toString(), [request.pr_doc_id], request.user_id)
      }


      // 3. Publish events
      const domainEvents = project.clearDomainEvents()
      for (const event of domainEvents) {
        await EventBus.publish({
          event_name: event.event_type,
          module: MODULE_CODES.PROJECT,
          user_id: request.user_id,
          entity_id: event.aggregateId,
          data: event.payload,
        })
      }

      // 4. Audit logging
      Audit.logCustomAction({
        activity: `[CREATE_PROJECT] on mst_project (${project.id.toString()}) | Created Project: ${project.projNm}`,
        userId: request.user_id || 'system'
      }).catch(console.error)

      // 5. Return response
      return {
        isSuccess: true,
        isFailure: false,
        value: {
          id: project.id.toString(),
          ecl_proj_cd: project.eclProjCd ?? undefined,
          name: project.projNm,
          mine_cds: project.mineCds,
          message: `Project "${project.projNm}" created successfully.`,
        },
        error: null,
      }
    } catch (error: any) {
      console.error('[CreateProjectUseCase] Execution error:', error)
      if (error?.code === 'P2002') {
        return Fail(
          new DuplicateProjectException(
            'A project with this Project Code or ECL Reference Code already exists.',
            'DUPLICATE_PROJECT_CODE'
          )
        )
      }
      return Fail(error.message || 'Failed to create project')
    }
  }
}
