import { db } from '@/lib/db'
import { Prisma } from '@/lib/generated/prisma/client'
import { randomBytes, randomUUID } from 'crypto'
import { Project, IProjectRepository, IProjectQueryOptions, GeneratedProjectCodes } from '@/domain'
import { IPaginatedResult, IQueryOptions } from '@/core/interfaces'
import { proposalConfig } from '@/core/config/proposal.config'
import Decimal from 'decimal.js'
import { PROJECT_CONFIG } from '@/core/config/project.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { nowEpoch } from '@/shared/utils/epoch'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

/**
 * Extracts the highest numeric trailing serial from existing project rows
 * matching either the canonical `proj_cd` prefix or `ecl_proj_cd` prefix(es).
 */
export function extractMaxProjectSerial(
  projects: Array<{ projCd?: string | null; eclProjCd?: string | null }>,
  projCdPrefix: string,
  eclPrefixes: string[]
): number {
  let maxSerial = 0
  for (const row of projects) {
    if (row.projCd && row.projCd.startsWith(projCdPrefix)) {
      const suffix = row.projCd.slice(projCdPrefix.length)
      if (/^\d+$/.test(suffix)) {
        const parsed = Number.parseInt(suffix, 10)
        if (Number.isFinite(parsed) && parsed > maxSerial) {
          maxSerial = parsed
        }
      }
    }
    if (row.eclProjCd) {
      for (const prefix of eclPrefixes) {
        if (row.eclProjCd.startsWith(prefix)) {
          const suffix = row.eclProjCd.slice(prefix.length)
          if (/^\d+$/.test(suffix)) {
            const parsed = Number.parseInt(suffix, 10)
            if (Number.isFinite(parsed) && parsed > maxSerial) {
              maxSerial = parsed
            }
          }
        }
      }
    }
  }
  return maxSerial
}

export class PrismaProjectRepository implements IProjectRepository {
  private transactionManager: ITransactionManager

  constructor(transactionManager?: ITransactionManager) {
    this.transactionManager = transactionManager ?? new PrismaTransactionManager()
  }

  async findByName(name: string): Promise<Project | null> {
    const project = await db.project.findFirst({ where: { projNm: name } });
    if (!project) return null;
    return this.findById(project.projCd);
  }

  async findByMineCode(mine_cd: string, options?: IQueryOptions): Promise<IPaginatedResult<Project>> {
    // Basic implementation since we just need to satisfy the interface for now
    const limit = options?.pageSize || 10;
    const page = options?.page || 1;
    const offset = (page - 1) * limit;

    const projects = await db.project.findMany({
      take: limit,
      skip: offset,
      where: {
        project_mines: {
          some: {
            mine_cd: mine_cd
          }
        }
      }
    });
    
    const count = await db.project.count({
      where: {
        project_mines: {
          some: {
            mine_cd: mine_cd
          }
        }
      }
    });

    const projectEntities = await Promise.all(projects.map(p => this.findById(p.projCd)));
    
    return {
      data: projectEntities.filter((p): p is Project => p !== null),
      total: count,
      page: page,
      pageSize: limit,
      totalPages: Math.ceil(count / limit)
    };
  }
  
  private formatProjectCodes(
    derivedStateLgd: number,
    areaCd: string,
    areaShortNm: string,
    mineCd: string,
    seqNumber: number
  ): GeneratedProjectCodes {
    const serial = seqNumber.toString().padStart(PROJECT_CONFIG.codeSerialDigits, '0')
    const proj_cd = `${derivedStateLgd}${areaCd}${mineCd}${serial}`
    const ecl_proj_cd = `${PROJECT_CONFIG.eclCodePrefix}/${areaShortNm}/${mineCd}/${serial}`
    return { proj_cd, ecl_proj_cd, state_lgd: derivedStateLgd, serial }
  }

  private async resolveCodeContext(
    client: any,
    areaCd: string,
    mineCd: string,
    stateLgd?: number | string
  ) {
    const area = await client.area.findUnique({
      where: { area_cd: areaCd },
      select: { area_cd: true, short_nm: true, state_lgd: true },
    })

    const hasExplicitState =
      stateLgd !== undefined && stateLgd !== null && String(stateLgd).trim() !== ''
    const derivedStateLgd = hasExplicitState
      ? Number(stateLgd)
      : area?.state_lgd
        ? Number(area.state_lgd)
        : PROJECT_CONFIG.defaultStateLgd

    const areaShortNm =
      area?.short_nm && area.short_nm.trim() !== '' ? area.short_nm.trim() : areaCd

    const scopeId = `${areaCd}_${mineCd}`
    const projCdPrefix = `${derivedStateLgd}${areaCd}${mineCd}`
    const eclPrefixes = Array.from(
      new Set([
        `${PROJECT_CONFIG.eclCodePrefix}/${areaShortNm}/${mineCd}/`,
        `${PROJECT_CONFIG.eclCodePrefix}/${areaCd}/${mineCd}/`,
      ])
    )

    const existingProjects = await client.project.findMany({
      where: {
        OR: [
          { projCd: { startsWith: projCdPrefix } },
          ...eclPrefixes.map((prefix) => ({ eclProjCd: { startsWith: prefix } })),
        ],
      },
      select: {
        projCd: true,
        eclProjCd: true,
      },
    })

    const maxExistingSerial = extractMaxProjectSerial(
      existingProjects,
      projCdPrefix,
      eclPrefixes
    )

    return {
      derivedStateLgd,
      areaShortNm,
      scopeId,
      maxExistingSerial,
    }
  }

  async previewProjectCodes(
    areaCd: string,
    mineCd: string,
    stateLgd?: number | string
  ): Promise<GeneratedProjectCodes> {
    const { derivedStateLgd, areaShortNm, scopeId, maxExistingSerial } =
      await this.resolveCodeContext(db, areaCd, mineCd, stateLgd)

    const seqRecord = await db.entity_sequence.findUnique({
      where: {
        entity_type_scope_id: {
          entity_type: PROJECT_CONFIG.sequenceEntityType,
          scope_id: scopeId,
        },
      },
      select: { last_seq: true },
    })

    const lastSeq = seqRecord?.last_seq ? Number(seqRecord.last_seq) : 0
    const nextSeq = Math.max(lastSeq, maxExistingSerial) + 1

    return this.formatProjectCodes(derivedStateLgd, areaCd, areaShortNm, mineCd, nextSeq)
  }

  async generateProjectCodes(
    areaCd: string,
    mineCd: string,
    stateLgd?: number | string,
    tx?: unknown
  ): Promise<GeneratedProjectCodes> {
    const executeAllocation = async (client: any): Promise<GeneratedProjectCodes> => {
      const scopeId = `${areaCd}_${mineCd}`
      const lockKey = `${PROJECT_CONFIG.sequenceEntityType}:${scopeId}`

      if (typeof client.$executeRaw === 'function') {
        await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`
      }

      const { derivedStateLgd, areaShortNm, maxExistingSerial } =
        await this.resolveCodeContext(client, areaCd, mineCd, stateLgd)

      const epochSec = nowEpoch()
      const maxExistingBig = BigInt(maxExistingSerial)
      const initialNextBig = BigInt(maxExistingSerial + 1)

      let nextSeqNum: number
      if (typeof client.$queryRaw === 'function') {
        const rows = await client.$queryRaw<Array<{ last_seq: bigint | number | string }>>`
          INSERT INTO master.entity_sequence (entity_type, scope_id, last_seq, updt_ts)
          VALUES (${PROJECT_CONFIG.sequenceEntityType}, ${scopeId}, ${initialNextBig}, ${epochSec})
          ON CONFLICT (entity_type, scope_id)
          DO UPDATE SET
            last_seq = GREATEST(master.entity_sequence.last_seq, ${maxExistingBig}) + 1,
            updt_ts = ${epochSec}
          RETURNING last_seq;
        `
        if (!Array.isArray(rows) || rows.length === 0 || rows[0].last_seq === undefined) {
          throw new Error(`Failed to allocate project sequence for ${scopeId}`)
        }
        nextSeqNum = Number(rows[0].last_seq)
      } else {
        const existingSeq = await client.entity_sequence.findUnique({
          where: {
            entity_type_scope_id: {
              entity_type: PROJECT_CONFIG.sequenceEntityType,
              scope_id: scopeId,
            },
          },
          select: { last_seq: true },
        })
        const lastSeq = existingSeq?.last_seq ? Number(existingSeq.last_seq) : 0
        nextSeqNum = Math.max(lastSeq, maxExistingSerial) + 1
        await client.entity_sequence.upsert({
          where: {
            entity_type_scope_id: {
              entity_type: PROJECT_CONFIG.sequenceEntityType,
              scope_id: scopeId,
            },
          },
          create: {
            entity_type: PROJECT_CONFIG.sequenceEntityType,
            scope_id: scopeId,
            last_seq: BigInt(nextSeqNum),
            updt_ts: epochSec,
          },
          update: {
            last_seq: BigInt(nextSeqNum),
            updt_ts: epochSec,
          },
        })
      }

      return this.formatProjectCodes(derivedStateLgd, areaCd, areaShortNm, mineCd, nextSeqNum)
    }

    if (tx) {
      return executeAllocation(tx as TxClient)
    }

    return this.transactionManager.runInTransaction(async (txClient: TxClient) =>
      executeAllocation(txClient)
    )
  }

  async generateEclProjCd(areaCd?: string, mineCd?: string): Promise<string> {
    const codes = await this.generateProjectCodes(areaCd || 'UNK', mineCd || 'UNK')
    return codes.ecl_proj_cd
  }

  private mapRecordToProject(data: any): Project {
    const linkedMines = data.project_mines ? data.project_mines.map((pm: any) => pm.mine_cd) : []

    return Project.reconstitute({
      projCd: data.projCd,
      projNm: data.projNm,
      eclProjCd: data.eclProjCd || '',
      mineCds: linkedMines,
      projectDesc: data.projectDesc,
      totalApprovedArea: data.totalApprovedArea?.toString() || '0',
      totalAcquiredArea: data.totalAcquiredArea?.toString() || '0',
      approvedTenancyArea: data.approved_tenancy_area ? Number(data.approved_tenancy_area) : 0,
      approvedGovtArea: data.approved_govt_area ? Number(data.approved_govt_area) : 0,
      approvedPattaArea: data.approved_patta_area ? Number(data.approved_patta_area) : 0,
      approvedForestArea: data.approved_forest_area ? Number(data.approved_forest_area) : 0,
      approvedExcavationArea: data.approved_excavation_area ? Number(data.approved_excavation_area) : 0,
      approvedSafetyZoneArea: data.approved_safety_zone_area ? Number(data.approved_safety_zone_area) : 0,
      approvedObDumpArea: data.approved_ob_dump_area ? Number(data.approved_ob_dump_area) : 0,
      approvedInfraArea: data.approved_infra_area ? Number(data.approved_infra_area) : 0,
      approvedDiversionArea: data.approved_diversion_area ? Number(data.approved_diversion_area) : 0,
      approvedRehabArea: data.approved_rehab_area ? Number(data.approved_rehab_area) : 0,
      isComboProject: data.is_combo_project ?? false,
      linkedMineCodes: linkedMines,
      totalEmpSanctioned: data.totalEmpSanctioned || 0,
      totalEmpCompleted: data.totalEmpCompleted || 0,
      landBudget: data.landBudget?.toString() || '0',
      rrBudget: data.rrBudget?.toString() || '0',
      status: data.status || 0,
      remarks: data.remarks || null,
      tenantId: data.tenantId || 'default-tenant',
      isActive: data.isActive ?? true,
      lockedAt: data.lockedAt ?? null,
      entryTs: data.entryTs ? new Date(Number(data.entryTs) * 1000) : new Date(),
      updtTs: data.updtTs ? new Date(Number(data.updtTs) * 1000) : new Date(),
    })
  }

  async findByEclProjCd(eclProjCd: string): Promise<Project | null> {
    if (!eclProjCd || eclProjCd.trim() === '') return null
    const data = await db.project.findFirst({
      where: { eclProjCd: eclProjCd.trim() },
      include: {
        project_mines: true,
        approvals: {
          include: {
            locations: true
          }
        }
      }
    })
    if (!data) return null
    return this.mapRecordToProject(data)
  }

  async findById(id: string): Promise<Project | null> {
    const data = await db.project.findUnique({
      where: { projCd: id },
      include: {
        project_mines: true,
        approvals: {
          include: {
            locations: true
          }
        }
      }
    })

    if (!data) return null
    return this.mapRecordToProject(data)
  }

  async findAll(options?: IProjectQueryOptions): Promise<IPaginatedResult<Project>> {
    const page = options?.page ?? 1
    const pageSize = options?.pageSize ?? 20
    const skip = (page - 1) * pageSize

    const where: any = {}
    
    if (options?.mine_cd) {
      where.eclProjCd = options.mine_cd
    }
    
    if (options?.search) {
      where.OR = [
        { projNm: { contains: options.search, mode: 'insensitive' } },
        { eclProjCd: { contains: options.search, mode: 'insensitive' } },
      ]
    }

    const [data, total] = await Promise.all([
      db.project.findMany({
        where,
        include: { project_mines: true },
        skip,
        take: pageSize,
        orderBy: options?.orderBy ?? { entryTs: 'desc' },
      }),
      db.project.count({ where }),
    ])

    const projects = data.map((p: any) => Project.reconstitute({
      projCd: p.projCd,
      projNm: p.projNm,
      eclProjCd: p.eclProjCd || '',
      projectDesc: p.projectDesc,
      totalApprovedArea: p.totalApprovedArea?.toString() || '0',
      totalAcquiredArea: p.totalAcquiredArea?.toString() || '0',
      approvedTenancyArea: p.approved_tenancy_area ? Number(p.approved_tenancy_area) : 0,
      approvedGovtArea: p.approved_govt_area ? Number(p.approved_govt_area) : 0,
      approvedPattaArea: p.approved_patta_area ? Number(p.approved_patta_area) : 0,
      approvedForestArea: p.approved_forest_area ? Number(p.approved_forest_area) : 0,
      approvedExcavationArea: p.approved_excavation_area ? Number(p.approved_excavation_area) : 0,
      approvedSafetyZoneArea: p.approved_safety_zone_area ? Number(p.approved_safety_zone_area) : 0,
      approvedObDumpArea: p.approved_ob_dump_area ? Number(p.approved_ob_dump_area) : 0,
      approvedInfraArea: p.approved_infra_area ? Number(p.approved_infra_area) : 0,
      approvedDiversionArea: p.approved_diversion_area ? Number(p.approved_diversion_area) : 0,
      approvedRehabArea: p.approved_rehab_area ? Number(p.approved_rehab_area) : 0,
      isComboProject: p.is_combo_project ?? false,
      linkedMineCodes: p.project_mines ? p.project_mines.map((pm: any) => pm.mine_cd) : [],
      totalEmpSanctioned: p.totalEmpSanctioned || 0,
      totalEmpCompleted: p.totalEmpCompleted || 0,
      landBudget: p.landBudget?.toString() || '0',
      rrBudget: p.rrBudget?.toString() || '0',
      status: p.status || 0,
      remarks: p.remarks || null,
      tenantId: p.tenantId || 'default-tenant',
      isActive: p.isActive ?? true,
      entryTs: p.entryTs ? new Date(Number(p.entryTs) * 1000) : new Date(),
      updtTs: p.updtTs ? new Date(Number(p.updtTs) * 1000) : new Date(),
    }))

    return {
      data: projects,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    }
  }

  async findByMineCd(mine_cd: string): Promise<Project | null> {
    const data = await db.project.findFirst({
      where: { eclProjCd: mine_cd },
      include: {
        project_mines: true,
        approvals: {
          include: { locations: true }
        }
      }
    })

    if (!data) return null

    const linkedMines = data.project_mines ? data.project_mines.map(pm => pm.mine_cd) : []

    return Project.reconstitute({
      projCd: data.projCd,
      projNm: data.projNm,
      eclProjCd: data.eclProjCd || '',
      mineCds: linkedMines,
      projectDesc: data.projectDesc,
      totalApprovedArea: data.totalApprovedArea?.toString() || '0',
      totalAcquiredArea: data.totalAcquiredArea?.toString() || '0',
      approvedTenancyArea: data.approved_tenancy_area ? Number(data.approved_tenancy_area) : 0,
      approvedGovtArea: data.approved_govt_area ? Number(data.approved_govt_area) : 0,
      approvedPattaArea: data.approved_patta_area ? Number(data.approved_patta_area) : 0,
      approvedForestArea: data.approved_forest_area ? Number(data.approved_forest_area) : 0,
      approvedExcavationArea: data.approved_excavation_area ? Number(data.approved_excavation_area) : 0,
      approvedSafetyZoneArea: data.approved_safety_zone_area ? Number(data.approved_safety_zone_area) : 0,
      approvedObDumpArea: data.approved_ob_dump_area ? Number(data.approved_ob_dump_area) : 0,
      approvedInfraArea: data.approved_infra_area ? Number(data.approved_infra_area) : 0,
      approvedDiversionArea: data.approved_diversion_area ? Number(data.approved_diversion_area) : 0,
      approvedRehabArea: data.approved_rehab_area ? Number(data.approved_rehab_area) : 0,
      isComboProject: data.is_combo_project ?? false,
      linkedMineCodes: linkedMines,
      totalEmpSanctioned: data.totalEmpSanctioned || 0,
      totalEmpCompleted: data.totalEmpCompleted || 0,
      landBudget: data.landBudget?.toString() || '0',
      rrBudget: data.rrBudget?.toString() || '0',
      status: data.status || 0,
      remarks: data.remarks || null,
      tenantId: data.tenantId || 'default-tenant',
      isActive: data.isActive ?? true,
      entryTs: data.entryTs ? new Date(Number(data.entryTs) * 1000) : new Date(),
      updtTs: data.updtTs ? new Date(Number(data.updtTs) * 1000) : new Date(),
    })
  }

  async create(project: Project, tx?: unknown): Promise<void> {
    const client = (tx as any) ?? db
    const data = project.toPersistence()
    
    await client.project.create({
      data: {
        projCd: data.projCd,
        projNm: data.projNm,
        eclProjCd: data.eclProjCd,
        projectDesc: data.projectDesc,
        totalApprovedArea: data.totalApprovedArea ? new Decimal(data.totalApprovedArea) : null,
        totalAcquiredArea: data.totalAcquiredArea ? new Decimal(data.totalAcquiredArea) : null,
        approved_tenancy_area: new Decimal(data.approvedTenancyArea ?? 0),
        approved_govt_area: new Decimal(data.approvedGovtArea ?? 0),
        approved_patta_area: new Decimal(data.approvedPattaArea ?? 0),
        approved_forest_area: new Decimal(data.approvedForestArea ?? 0),
        approved_excavation_area: new Decimal(data.approvedExcavationArea ?? 0),
        approved_safety_zone_area: new Decimal(data.approvedSafetyZoneArea ?? 0),
        approved_ob_dump_area: new Decimal(data.approvedObDumpArea ?? 0),
        approved_infra_area: new Decimal(data.approvedInfraArea ?? 0),
        approved_diversion_area: new Decimal(data.approvedDiversionArea ?? 0),
        approved_rehab_area: new Decimal(data.approvedRehabArea ?? 0),
        is_combo_project: data.isComboProject ?? false,
        project_mines: data.linkedMineCodes && data.linkedMineCodes.length > 0 ? {
          create: data.linkedMineCodes.map((mCd, idx) => ({
            mine_cd: mCd,
            is_primary: idx === 0,
          }))
        } : undefined,
        totalEmpSanctioned: data.totalEmpSanctioned,
        totalEmpCompleted: data.totalEmpCompleted,
        landBudget: data.landBudget ? new Decimal(data.landBudget) : null,
        rrBudget: data.rrBudget ? new Decimal(data.rrBudget) : null,
        status: data.status,
        remarks: data.remarks,
        tenant: data.tenantId ? { connect: { tenantId: data.tenantId } } : undefined,
        isActive: data.isActive,
      }
    })
  }

  async update(project: Project): Promise<void> {
    const data = project.toPersistence()
    
    await db.project.update({
      where: { projCd: data.projCd },
      data: {
        projNm: data.projNm,
        eclProjCd: data.eclProjCd,
        projectDesc: data.projectDesc,
        totalApprovedArea: data.totalApprovedArea ? new Decimal(data.totalApprovedArea) : null,
        totalAcquiredArea: data.totalAcquiredArea ? new Decimal(data.totalAcquiredArea) : null,
        approved_tenancy_area: new Decimal(data.approvedTenancyArea ?? 0),
        approved_govt_area: new Decimal(data.approvedGovtArea ?? 0),
        approved_patta_area: new Decimal(data.approvedPattaArea ?? 0),
        approved_forest_area: new Decimal(data.approvedForestArea ?? 0),
        approved_excavation_area: new Decimal(data.approvedExcavationArea ?? 0),
        approved_safety_zone_area: new Decimal(data.approvedSafetyZoneArea ?? 0),
        approved_ob_dump_area: new Decimal(data.approvedObDumpArea ?? 0),
        approved_infra_area: new Decimal(data.approvedInfraArea ?? 0),
        approved_diversion_area: new Decimal(data.approvedDiversionArea ?? 0),
        approved_rehab_area: new Decimal(data.approvedRehabArea ?? 0),
        is_combo_project: data.isComboProject ?? false,
        totalEmpSanctioned: data.totalEmpSanctioned,
        totalEmpCompleted: data.totalEmpCompleted,
        landBudget: data.landBudget ? new Decimal(data.landBudget) : null,
        rrBudget: data.rrBudget ? new Decimal(data.rrBudget) : null,
        status: data.status,
        remarks: data.remarks,
        tenant: data.tenantId ? { connect: { tenantId: data.tenantId } } : undefined,
        isActive: data.isActive,
        updtTs: BigInt(Math.floor(Date.now() / 1000))
      }
    })
  }

  async updateProjectLocations(
    projectId: string, 
    mineCds: string[], 
    mouzaLgds: (bigint | string)[],
    districtLgd?: string,
    blockLgds?: string[]
  ): Promise<void> {
    const project = await db.project.findUnique({ where: { projCd: projectId } });
    if (!project) return;
    
    // Check if a baseline approval exists
    const existingAprv = await db.projAprv.findFirst({ where: { projCd: projectId }, orderBy: { entryTs: 'asc' } });
    
    let aprvCd = existingAprv?.aprvCd;
    if (!existingAprv) {
      // NOT a timestamp: aprvCd is a business surrogate key where millisecond
      // precision maximises uniqueness/ordering. nowEpoch() deliberately NOT used.
      // eslint-disable-next-line no-restricted-syntax -- business key generator, see docs/justified-complexity-register.md
      aprvCd = BigInt(Date.now());
      await db.projAprv.create({
        data: {
          aprvCd,
          projCd: projectId,
          aprvArea: project.totalApprovedArea,
          approved_tenancy_area: project.approved_tenancy_area,
          approved_govt_area: project.approved_govt_area,
          approved_patta_area: project.approved_patta_area,
          approved_forest_area: project.approved_forest_area,
          approved_excavation_area: project.approved_excavation_area,
          approved_safety_zone_area: project.approved_safety_zone_area,
          approved_ob_dump_area: project.approved_ob_dump_area,
          approved_infra_area: project.approved_infra_area,
          approved_diversion_area: project.approved_diversion_area,
          approved_rehab_area: project.approved_rehab_area,
          empSanc: project.totalEmpSanctioned,
          landCap: project.landBudget,
          rrCap: project.rrBudget,
          land_budget: project.landBudget,
          rr_budget: project.rrBudget,
          districtLgd: districtLgd || undefined,
          blockLgd: blockLgds && blockLgds.length > 0 ? blockLgds.join(',') : undefined,
          mouzaLgd: mouzaLgds && mouzaLgds.length > 0 ? mouzaLgds.map(String).join(',') : undefined,
          aprvDt: new Date(),
          isActive: true,
          remark: 'Baseline Approval',
        }
      });
    } else {
      await db.projAprv.update({
        where: { aprvCd: existingAprv.aprvCd },
        data: {
          aprvArea: project.totalApprovedArea,
          approved_tenancy_area: project.approved_tenancy_area,
          approved_govt_area: project.approved_govt_area,
          approved_patta_area: project.approved_patta_area,
          approved_forest_area: project.approved_forest_area,
          approved_excavation_area: project.approved_excavation_area,
          approved_safety_zone_area: project.approved_safety_zone_area,
          approved_ob_dump_area: project.approved_ob_dump_area,
          approved_infra_area: project.approved_infra_area,
          approved_diversion_area: project.approved_diversion_area,
          approved_rehab_area: project.approved_rehab_area,
          empSanc: project.totalEmpSanctioned,
          landCap: project.landBudget,
          rrCap: project.rrBudget,
          land_budget: project.landBudget,
          rr_budget: project.rrBudget,
          districtLgd: districtLgd || existingAprv.districtLgd,
          blockLgd: blockLgds && blockLgds.length > 0 ? blockLgds.join(',') : existingAprv.blockLgd,
          mouzaLgd: mouzaLgds && mouzaLgds.length > 0 ? mouzaLgds.map(String).join(',') : existingAprv.mouzaLgd,
        }
      });
    }

    if (mineCds && mineCds.length > 0) {
      for (let i = 0; i < mineCds.length; i++) {
        const mine = mineCds[i]
        await db.project_mine.upsert({
          where: { proj_cd_mine_cd: { proj_cd: projectId, mine_cd: mine } },
          create: { proj_cd: projectId, mine_cd: mine, is_primary: i === 0 },
          update: { is_primary: i === 0 }
        })
      }
    }

    if (mouzaLgds && mouzaLgds.length > 0 && aprvCd) {
       for (const lgd of mouzaLgds) {
          const existingLoc = await db.projAprvLocation.findFirst({ where: { aprvCd, mouzaLgd: BigInt(lgd) } });
          if (!existingLoc) {
            const locCode = randomBytes(5).toString('hex').toLowerCase();
            await db.projAprvLocation.create({
              data: {
                aprvLocationCode: locCode,
                aprvCd: aprvCd,
                mouzaLgd: BigInt(lgd),
                approvedArea: project.totalApprovedArea ?? undefined,
              }
            });
          }
       }
    }
  }

  async save(project: Project): Promise<void> {
    const exists = await this.exists(project.id.toString());
    if (exists) {
      await this.update(project);
    } else {
      await this.create(project);
    }
  }


  async syncProjectDocuments(projectId: string, fileIds: string[], userId: string): Promise<void> {
    if (!fileIds || fileIds.length === 0) return;
    await db.file_attachment.createMany({
      skipDuplicates: true,
      data: fileIds.map(fileId => ({
        file_attachment_id: randomUUID(),
        file_id: fileId,
        entity_type: CHECKABLE_ENTITY_TYPES.PROJECT,
        entity_id: projectId,
        module: 'PR_DOC', // distinguishing from CLEARANCE_DGMS etc.
        attached_by: userId,
        updt_ts: new Date()
      }))
    });
  }

  // Deletes the project and its related records in a transaction
    async delete(id: string): Promise<void> {
      await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        // 1. Get all approvals for this project to delete their locations
        const approvals = await tx.projAprv.findMany({
        where: { projCd: id },
        select: { aprvCd: true }
      })

      const aprvCds = approvals.map(a => a.aprvCd)

      // 2. Delete locations associated with those approvals
      if (aprvCds.length > 0) {
        await tx.projAprvLocation.deleteMany({
          where: { aprvCd: { in: aprvCds } }
        })
      }

      // 3. Delete approvals
      await tx.projAprv.deleteMany({
        where: { projCd: id }
      })

      // 4. Delete file attachments associated with the project
      await tx.file_attachment.deleteMany({
        where: { entity_id: id }
      })

      // 5. Delete the project itself
      await tx.project.delete({
        where: { projCd: id }
      })
    })
  }

  async exists(id: string): Promise<boolean> {
    const count = await db.project.count({ where: { projCd: id } })
    return count > 0
  }

  async approveFormXXII(project: Project, approval: any, locations: any[]): Promise<void> {
      await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        const aprvData = approval.toPersistence()
      
      // Insert approval
      await tx.projAprv.create({
        data: {
          aprvCd: aprvData.aprvCd,
          projCd: aprvData.projCd,
          aprvArea: aprvData.aprvArea,
          areaAcq: aprvData.areaAcq,
          empSanc: aprvData.empSanc,
          aprvDt: aprvData.aprvDt,
          aprvRefNo: aprvData.aprvRefNo,
          isActive: aprvData.isActive,
          aprvDocId: aprvData.aprvDocId,
          aprvType: aprvData.aprvType,
          aprvLevel: aprvData.aprvLevel,
          entryTs: aprvData.entryTs,
          updtTs: aprvData.updtTs
        }
      })

      // Insert locations
      if (locations.length > 0) {
        await tx.projAprvLocation.createMany({
          data: locations.map(loc => {
            const locData = loc.toPersistence()
            return {
              aprvLocationCode: locData.aprvLocationCode,
              aprvCd: locData.aprvCd,
              mouzaLgd: locData.mouzaLgd as bigint,
              approvedArea: locData.approvedArea,
              landClassBreakup: locData.landClassBreakup ?? undefined,
              entryTs: locData.entryTs,
              updtTs: locData.updtTs
            }
          })
        })
      }

      // Update project running totals
      const projectData = project.toPersistence()
      await tx.project.update({
        where: { projCd: projectData.projCd },
        data: {
          totalApprovedArea: projectData.totalApprovedArea,
          totalEmpSanctioned: projectData.totalEmpSanctioned,
          updtTs: BigInt(Math.floor(Date.now() / 1000))
        }
      })
    })
  }

  async lock(id: string, user_id: string): Promise<boolean> {
    const result = await db.project.updateMany({
      where: { projCd: id, status: 0 },
      data: { status: 1 },
    })
    return result.count > 0
  }

  // Dashboard-specific query - page-scoped + aggregated. Never loads all
  // plots/payrolls: projects are paginated in SQL and every follow-up query is
  // bounded to the current page's project codes. (The previous version fetched
  // every plot_schedule row and every payroll line in the database.)
  async getDashboardData(options?: {
    scope?: any
    page?: number
    pageSize?: number
    search?: string
  }): Promise<{
    rows: Array<{
      project: Project
      payrollCount: number
      totalDisbursed: Decimal
      budgetUtilization: number
      total_emp_completed: number
      employmentUtilization: number
      activeApplicationsCount: number
      plots: Array<any>
      breachedProposals: Array<{ id: string; schedule_code: string }>
      boardApprovals: Array<{ id: string; date: string; remarks: string; file_id?: string; file_name?: string }>
      district_lgd: string | null
      block_lgd: string | null
      state_lgd: string | null
      area_cd: string | null
      mine_cds: string[]
      mouza_lgds: string[]
      pr_docs: Array<any>
      locked_at: Date | null
      statutory_clearances: string | null
      boundary: string | null
      total_acquired_area: number
      areaUtilization: number
      approved_tenancy_area: string
      approved_govt_area: string
      approved_patta_area: string
      approved_forest_area: string
      approved_excavation_area: string
      approved_safety_zone_area: string
      approved_ob_dump_area: string
      approved_infra_area: string
      approved_diversion_area: string
      approved_rehab_area: string
      is_combo_project: boolean
      linked_mine_codes: string[]
    }>
    total: number
  }> {
    const page = Math.max(1, options?.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, options?.pageSize ?? 20))

    // 1. Scope -> visible mine codes (same rules as before, resolved first so
    //    the count and the page query share one WHERE clause)
    let scopeMineCds: string[] | null = null
    if (options?.scope) {
      if (options.scope.level === 'AREA') {
        const areaMines = await db.mine.findMany({
          where: { area_cd: { in: options.scope.areaIds } },
          select: { mine_cd: true },
        })
        scopeMineCds = areaMines.map((m: any) => m.mine_cd)
      } else if (options.scope.level === 'UNIT') {
        scopeMineCds = Object.values(options.scope.unitsByArea).flat() as string[]
      }
    }

    const projectWhere: any = {}
    if (scopeMineCds) {
      projectWhere.project_mines = { some: { mine_cd: { in: scopeMineCds } } }
    }
    if (options?.search?.trim()) {
      const q = options.search.trim()
      projectWhere.OR = [
        { projNm: { contains: q, mode: 'insensitive' } },
        { eclProjCd: { contains: q, mode: 'insensitive' } },
      ]
    }

    // 2. Count + page of projects (search + scope applied in SQL)
    const [total, projects] = await Promise.all([
      db.project.count({ where: projectWhere }),
      db.project.findMany({
        where: projectWhere,
        orderBy: { entryTs: 'desc' },
        take: pageSize,
        skip: (page - 1) * pageSize,
        include: {
          project_mines: true,
          approvals: { include: { locations: true } },
        },
      }),
    ])

    const rows: Array<any> = []
    if (total === 0 || projects.length === 0) return { rows, total }

    const projCds = projects.map((p: any) => p.projCd)

    // 3. Payroll aggregates for THIS page's projects - using type-safe Prisma delegates.
    //    payrollCount counts every payroll; disbursed sums compensation lines
    //    of published payrolls only (canonical state: state = 'AwardPublished').
    const payrollAgg = new Map<string, { payrollCount: number; totalDisbursed: Decimal }>()
    try {
      const payrolls = await db.compensation_payroll.findMany({
        where: { proj_cd: { in: projCds } },
        select: {
          id: true,
          proj_cd: true,
          state: true,
        },
      })
      const publishedPayrollIds = payrolls
        .filter((p) => p.state === 'AWARD_PUBLISHED')
        .map((p) => p.id)

      const lines = publishedPayrollIds.length > 0
        ? await db.compensation_payroll_line.findMany({
            where: { payroll_id: { in: publishedPayrollIds } },
            select: { payroll_id: true, total_award: true },
          })
        : []

      const linesByPayrollId = new Map<string, Decimal>()
      for (const line of lines) {
        if (!line.payroll_id) continue
        const cur = linesByPayrollId.get(line.payroll_id) ?? new Decimal(0)
        linesByPayrollId.set(line.payroll_id, cur.plus(new Decimal(line.total_award?.toString() ?? '0')))
      }

      for (const p of payrolls) {
        if (!p.proj_cd) continue
        const cur = payrollAgg.get(p.proj_cd) ?? { payrollCount: 0, totalDisbursed: new Decimal(0) }
        cur.payrollCount += 1
        if (p.state === 'AWARD_PUBLISHED') {
          const award = linesByPayrollId.get(p.id) ?? new Decimal(0)
          cur.totalDisbursed = cur.totalDisbursed.plus(award)
        }
        payrollAgg.set(p.proj_cd, cur)
      }
    } catch (e) {
      console.warn('[PrismaProjectRepository] Failed to aggregate payrolls, falling back:', e)
    }

    // 3b. Employment aggregates for THIS page's projects - one grouped query.
    //     completedCount counts appointed jobs (state = 'APPOINTED');
    //     activeCount counts pipeline applications (state NOT IN ('APPOINTED', 'REJECTED')).
    const empAgg = new Map<string, { completedCount: number; activeCount: number }>()
    try {
      const empGrouped = await db.application.groupBy({
        by: ['proj_cd', 'state'],
        where: { proj_cd: { in: projCds } },
        _count: { _all: true },
      })
      for (const row of empGrouped) {
        const cur = empAgg.get(row.proj_cd) ?? { completedCount: 0, activeCount: 0 }
        const count = row._count?._all ?? 0
        if (row.state === WORKFLOW_STAGE.APPOINTED) {
          cur.completedCount += count
        } else if (row.state !== WORKFLOW_STAGE.REJECTED) {
          cur.activeCount += count
        }
        empAgg.set(row.proj_cd, cur)
      }
    } catch (e) {
      console.warn('[PrismaProjectRepository] Failed to group applications, falling back to project table values:', e)
    }

    // 3c. Proposed jobs from active proposals for THIS page's projects
    const propJobsAgg = new Map<string, number>()
    try {
      const propGrouped = await db.acq_proposal.groupBy({
        by: ['proj_cd'],
        where: {
          proj_cd: { in: projCds },
          overall_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
        },
        _sum: { employment_proposed_count: true }
      })
      for (const row of propGrouped) {
        if (row.proj_cd) {
          propJobsAgg.set(row.proj_cd, Number(row._sum?.employment_proposed_count || 0))
        }
      }
    } catch (e) {
      console.warn('[PrismaProjectRepository] Failed to group proposal jobs:', e)
    }

    // 4. Plots for THIS page's projects only (detail rows for the map/stats +
    //    per-project area sums). Bounded by the page, not the database.
    const pagePlots = await db.plot_schedule.findMany({
      where: { acq_proposal: { proj_cd: { in: projCds } } },
      select: {
        to_be_acquired_area: true,
        acq_proposal: { select: { proj_cd: true } },
      },
    })
    const plotsByProject = pagePlots.reduce((acc: any, plot: any) => {
      const pid = plot.acq_proposal?.proj_cd
      if (pid) {
        if (!acc[pid]) acc[pid] = []
        acc[pid].push(plot)
      }
      return acc
    }, {})

    // 5. Documents for THIS page's projects only
    const fileAttachments = await db.file_attachment.findMany({
      where: {
        entity_type: { in: [CHECKABLE_ENTITY_TYPES.PROJECT, 'project-master', 'project_master'] },
        entity_id: { in: projCds }
      },
      include: {
        file_record: {
          include: {
            file_version: { orderBy: { version_number: 'desc' }, take: 1 },
          },
        },
      },
    })

    // 6. Lookup maps bounded to this page's ids (mouza master rows referenced
    //    by the page's approvals + mine/area masters for org fallbacks)
    const uniqueMouzas = new Set<bigint>()
    const uniqueMines = new Set<string>()
    projects.forEach((p: any) => {
      p.project_mines?.forEach((pm: any) => {
        if (pm.mine_cd) uniqueMines.add(pm.mine_cd)
      })
      p.approvals.forEach((a: any) => {
        a.locations?.forEach((l: any) => {
          if (l.mouzaLgd) uniqueMouzas.add(l.mouzaLgd)
        })
      })
    })

    const mouzas = await db.mouza.findMany({
      where: { mouza_lgd: { in: Array.from(uniqueMouzas) } },
    })
    const mouzaMap = new Map(mouzas.map((m) => [m.mouza_lgd.toString(), m]))

    const mines = await db.mine.findMany({
      where: { mine_cd: { in: Array.from(uniqueMines) } },
    })
    const mineMap = new Map(mines.map((m) => [m.mine_cd, m]))

    const areas = await db.area.findMany()
    const areaMap = new Map(areas.map((a) => [a.area_cd, a]))

    for (const p of projects as any[]) {
      const projPlots = plotsByProject[p.projCd] || []
      const totalAcquiredAreaNum = projPlots.reduce(
        (sum: number, pl: any) => sum + Number(pl.to_be_acquired_area || 0),
        0,
      )

      const empData = empAgg.get(p.projCd)
      const completedCount = empData?.completedCount
      const activeCount = empData?.activeCount

      const explicitProposedJobs = propJobsAgg.get(p.projCd) || 0
      const derivedJobsFromArea = Math.floor(totalAcquiredAreaNum / 2)
      const total_emp_proposed = explicitProposedJobs > 0 ? explicitProposedJobs : derivedJobsFromArea

      const total_emp_completed = completedCount ?? p.totalEmpCompleted ?? 0
      const quota = p.totalEmpSanctioned || 0
      const employmentUtilization = quota > 0 ? Number(((total_emp_completed / quota) * 100).toFixed(1)) : 0
      const activeApplicationsCount = activeCount ?? 0

      const project = Project.reconstitute({
        projCd: p.projCd,
        projNm: p.projNm,
        eclProjCd: p.eclProjCd || '',
        projectDesc: p.projectDesc,
        totalApprovedArea: p.totalApprovedArea?.toString() || '0',
        totalAcquiredArea: totalAcquiredAreaNum.toString(),
        approvedTenancyArea: p.approved_tenancy_area ? Number(p.approved_tenancy_area) : 0,
        approvedGovtArea: p.approved_govt_area ? Number(p.approved_govt_area) : 0,
        approvedPattaArea: p.approved_patta_area ? Number(p.approved_patta_area) : 0,
        approvedForestArea: p.approved_forest_area ? Number(p.approved_forest_area) : 0,
        approvedExcavationArea: p.approved_excavation_area ? Number(p.approved_excavation_area) : 0,
        approvedSafetyZoneArea: p.approved_safety_zone_area ? Number(p.approved_safety_zone_area) : 0,
        approvedObDumpArea: p.approved_ob_dump_area ? Number(p.approved_ob_dump_area) : 0,
        approvedInfraArea: p.approved_infra_area ? Number(p.approved_infra_area) : 0,
        approvedDiversionArea: p.approved_diversion_area ? Number(p.approved_diversion_area) : 0,
        approvedRehabArea: p.approved_rehab_area ? Number(p.approved_rehab_area) : 0,
        isComboProject: p.is_combo_project ?? false,
        linkedMineCodes: p.project_mines ? p.project_mines.map((pm: any) => pm.mine_cd) : [],
        totalEmpSanctioned: p.totalEmpSanctioned || 0,
        totalEmpCompleted: total_emp_completed,
        landBudget: p.landBudget?.toString() || '0',
        rrBudget: p.rrBudget?.toString() || '0',
        status: p.status || 0,
        remarks: p.remarks || null,
        tenantId: p.tenantId || 'default-tenant',
        isActive: p.isActive ?? true,
        lockedAt: p.lockedAt ?? null,
        entryTs: p.entryTs ? new Date(Number(p.entryTs) * 1000) : new Date(),
        updtTs: p.updtTs ? new Date(Number(p.updtTs) * 1000) : new Date(),
      })

      const payAgg = payrollAgg.get(p.projCd)
      const totalDisbursed = payAgg?.totalDisbursed ?? new Decimal(0)
      const payrollCount = payAgg?.payrollCount ?? 0

      const budgetCeiling = new Decimal(p.landBudget || 0).add(new Decimal(p.rrBudget || 0))
      let budgetUtilization = 0
      if (budgetCeiling.greaterThan(0)) {
        budgetUtilization = totalDisbursed.dividedBy(budgetCeiling).times(100).toNumber()
      }

      const boardApprovals: any[] = []

      const approvals = p.approvals || []
      const latestApproval = approvals.length > 0 ? approvals[approvals.length - 1] : null
      let firstMouza: any = null
      const mouzaLgds: string[] = []
      const mineCds: string[] = p.project_mines ? p.project_mines.map((pm: any) => pm.mine_cd) : []

      if (latestApproval && latestApproval.locations) {
        latestApproval.locations.forEach((loc: any) => {
          if (loc.mouzaLgd?.toString() !== '0') {
            if (!firstMouza) firstMouza = loc
            mouzaLgds.push(loc.mouzaLgd?.toString() || '')
          }
        })
      }

      let district_lgd: string[] = []
      let block_lgd: string[] = []
      let state_lgd: string | null = null

      if (mouzaLgds.length > 0) {
        const dSet = new Set<string>()
        const bSet = new Set<string>()
        mouzaLgds.forEach((lgd) => {
          const mm = mouzaMap.get(lgd) as any
          if (mm) {
            if (mm.district_lgd) dSet.add(mm.district_lgd.toString())
            if (mm.block_lgd) bSet.add(mm.block_lgd.toString())
            if (!state_lgd && mm.state_lgd) state_lgd = mm.state_lgd.toString()
          }
        })
        district_lgd = Array.from(dSet)
        block_lgd = Array.from(bSet)
      }

      let area_cd: string | null = firstMouza?.areaCd || null
      if (!area_cd) {
        const lookupCode = mineCds.length > 0 ? mineCds[0] : p.projCd
        if (lookupCode) {
          const mm = mineMap.get(lookupCode) as any
          if (mm) area_cd = mm.area_cd || null
        }
      }

      if (!state_lgd && area_cd) {
        const am = areaMap.get(area_cd) as any
        if (am && am.state_lgd) state_lgd = am.state_lgd.toString()
      }

      const prDocs = fileAttachments
        .filter((f: any) => f.entity_id === p.projCd)
        .map((f: any) => {
          const latestVersion = f.file_record?.file_version?.[0]
          return {
            id: f.file_id,
            file_name: f.file_record?.original_name || 'Document',
            file_size_kb: latestVersion ? Math.round(Number(latestVersion.size_bytes) / 1024) : 0,
            mime_type: latestVersion?.mime_type || 'application/octet-stream',
            virus_scan_status: 'clean',
          }
        })

      const approvedArea = p.totalApprovedArea ? new Decimal(p.totalApprovedArea.toString()) : new Decimal(0)
      const acquiredArea = new Decimal(totalAcquiredAreaNum)
      const areaUtilization = approvedArea.greaterThan(0)
        ? acquiredArea.dividedBy(approvedArea).times(100).toNumber()
        : 0

      rows.push({
        project,
        payrollCount,
        totalDisbursed,
        budgetUtilization,
        total_emp_completed,
        total_emp_proposed,
        employmentUtilization,
        activeApplicationsCount,
        plots: projPlots.map((pl: any) => ({
          id: pl.schedule_id?.toString() || crypto.randomUUID(),
          plot_number: pl.plot_no,
          area_acres: pl.to_be_acquired_area?.toString() || '0',
          mouza: pl.mouza?.mouza_en || '',
          land_type: pl.plot_ty || '',
          exhausted_area_for_jobs: '0',
          remaining_job_quota: 0,
        })),
        breachedProposals: [],
        boardApprovals,
        district_lgd: district_lgd[0] || null,
        block_lgd: block_lgd[0] || null,
        state_lgd,
        area_cd,
        mine_cds: mineCds.length > 0 ? mineCds : [p.projCd],
        mouza_lgds: mouzaLgds,
        pr_docs: prDocs as any,
        locked_at: p.lockedAt ?? null,
        statutory_clearances: p.statutoryClearances ? String(p.statutoryClearances) : null,
        total_acquired_area: totalAcquiredAreaNum,
        areaUtilization,
        boundary: p.boundary || null,
        approved_tenancy_area: p.approved_tenancy_area ? p.approved_tenancy_area.toString() : '0',
        approved_govt_area: p.approved_govt_area ? p.approved_govt_area.toString() : '0',
        approved_patta_area: p.approved_patta_area ? p.approved_patta_area.toString() : '0',
        approved_forest_area: p.approved_forest_area ? p.approved_forest_area.toString() : '0',
        approved_excavation_area: p.approved_excavation_area ? p.approved_excavation_area.toString() : '0',
        approved_safety_zone_area: p.approved_safety_zone_area ? p.approved_safety_zone_area.toString() : '0',
        approved_ob_dump_area: p.approved_ob_dump_area ? p.approved_ob_dump_area.toString() : '0',
        approved_infra_area: p.approved_infra_area ? p.approved_infra_area.toString() : '0',
        approved_diversion_area: p.approved_diversion_area ? p.approved_diversion_area.toString() : '0',
        approved_rehab_area: p.approved_rehab_area ? p.approved_rehab_area.toString() : '0',
        is_combo_project: p.is_combo_project ?? false,
        linked_mine_codes: p.linked_mine_codes ?? [],
      })
    }

    return { rows, total }
  }

  async updateBoundary(id: string, boundary: any): Promise<void> {
    await db.project.update({
      where: { projCd: id },
      data: {
        boundary,
        updtTs: nowEpoch(),
      },
    })
  }

  async saveBaselineLock(
      project: Project,
      approval: any,
      locations: any[],
      lockDetails: {
        approvedAreaAcres: string | number
        approvedBudgetINR: string | number
        approvedJobs: number
        userId: string
      }
    ): Promise<void> {
      await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        const aprvData = approval.toPersistence()
        await tx.projAprv.create({
        data: {
          aprvCd: aprvData.aprvCd,
          projCd: aprvData.projCd,
          aprvArea: aprvData.aprvArea,
          areaAcq: aprvData.areaAcq,
          empSanc: aprvData.empSanc,
          aprvDt: aprvData.aprvDt,
          aprvRefNo: aprvData.aprvRefNo,
          isActive: aprvData.isActive,
          aprvDocId: aprvData.aprvDocId,
          aprvType: aprvData.aprvType,
          aprvLevel: aprvData.aprvLevel,
          entryTs: aprvData.entryTs,
          updtTs: aprvData.updtTs,
        },
      })

      if (locations.length > 0) {
        await tx.projAprvLocation.createMany({
          data: locations.map((loc: any) => {
            const locData = loc.toPersistence()
            return {
              aprvLocationCode: locData.aprvLocationCode,
              aprvCd: locData.aprvCd,
              mouzaLgd: locData.mouzaLgd as bigint,
              approvedArea: locData.approvedArea,
              landClassBreakup: locData.landClassBreakup ?? undefined,
              entryTs: locData.entryTs,
              updtTs: locData.updtTs,
            }
          }),
        })
      }

      project.lock(lockDetails.userId)
      await tx.project.update({
        where: { projCd: project.id },
        data: {
          status: 1,
          lockedAt: new Date(),
          totalApprovedArea: Number(lockDetails.approvedAreaAcres),
          landBudget: Number(lockDetails.approvedBudgetINR),
          totalEmpSanctioned: lockDetails.approvedJobs,
          updtTs: Math.floor(Date.now() / 1000),
        },
      })
    })
  }
}
