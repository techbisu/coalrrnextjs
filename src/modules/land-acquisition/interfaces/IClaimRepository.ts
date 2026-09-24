export interface IClaimRepository {
  /** Optional Prisma `where` (e.g. org-scope fragment from ScopeEnforcement). */
  findAll(where?: Record<string, unknown>): Promise<any[]>
  findById(id: string): Promise<any | null>
  findByCitizenAndPlot(citizen_id_hash: string, plot_id: string): Promise<any | null>
  create(data: any): Promise<any>
  update(id: string, data: any): Promise<any>
}
