export interface MasterLookupQueryParams {
  modelName: string
  whereWithBigInt?: any
  whereWithNumber?: any
  orderBy?: Record<string, 'asc' | 'desc'>
  take?: number
}

export interface IMasterLookupRepository {
  findLookupRecords(params: MasterLookupQueryParams): Promise<any[]>
  getLatestMasterVersion(): Promise<string>
  getAreas(activeOnly?: boolean): Promise<Array<{ area_cd: string; area_en: string }>>
  getMines(activeOnly?: boolean): Promise<Array<{ mine_cd: string; mine_en: string; area_cd: string | null }>>
  getApprovedMouzaLgdsByProject(projCd: string): Promise<bigint[]>
}
