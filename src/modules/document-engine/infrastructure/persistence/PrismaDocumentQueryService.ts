import { IDocumentQueryService } from '../../application/queries/IDocumentQueryService'
import { db } from '@/lib/db'

export class PrismaDocumentQueryService implements IDocumentQueryService {
  async getProposal(proposalId: string, includeRelations = true): Promise<any> {
    const isUuid = proposalId.length === 36 && proposalId.includes('-');
    
    if (!isUuid) {
        return await this.getProposalByProjectOrNumber(proposalId, includeRelations);
    }

    return await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId as any },
      include: includeRelations ? {
        acqu_mode: true,
        mine: true,
        area: true,
        project: true,
        plot_schedule: {
          include: { mouza: true },
          orderBy: { schedule_id: 'asc' }
        }
      } : undefined
    })
  }

  async getProposalByProjectOrNumber(applicationId: string, includeRelations = true): Promise<any> {
    return await db.acq_proposal.findFirst({
      where: { OR: [{ proposal_no: applicationId }, { proj_cd: applicationId }] },
      include: includeRelations ? {
        mine: true,
        area: true,
        project: true,
        plot_schedule: {
          include: { mouza: true },
          orderBy: { schedule_id: 'asc' }
        }
      } : undefined
    })
  }

  async getProject(projCd: string): Promise<any> {
    return await db.project.findUnique({
      where: { projCd },
      include: { project_mines: true }
    })
  }

  async getMineMaster(mineCd: string): Promise<any> {
    return await db.mine.findUnique({ where: { mine_cd: mineCd } })
  }

  async getAreaMaster(areaCd: string): Promise<any> {
    return await db.area.findUnique({ where: { area_cd: areaCd } })
  }

  async getPlots(id: string, isUuid: boolean, includeRelations = true, mineCd?: string): Promise<any[]> {
    const plotWhereOr: any[] = []
    if (isUuid) {
      plotWhereOr.push({ proposal_id: id })
    }
    plotWhereOr.push({ acq_proposal: { proj_cd: id } })
    plotWhereOr.push({ acq_proposal: { proposal_no: id } })
    if (mineCd) {
      plotWhereOr.push({ acq_proposal: { mine_cd: mineCd } })
    }

    return await db.plot_schedule.findMany({
      where: { OR: plotWhereOr },
      include: includeRelations ? {
        mouza: true,
        plot_schedule_land_type: {
          include: {
            landtype: true,
            sub_landtype: true
          }
        }
      } : undefined,
      orderBy: { schedule_id: 'asc' },
    })
  }

  async getAllMines(): Promise<Array<{ mine_cd: string; mine_en: string }>> {
    return db.mine.findMany({
      select: { mine_cd: true, mine_en: true },
      where: { is_active: true },
    }).catch(() => [])
  }

  async getAllAreas(): Promise<Array<{ area_cd: string; area_en: string }>> {
    return db.area.findMany({
      select: { area_cd: true, area_en: true },
      where: { is_active: true },
    }).catch(() => [])
  }
}
