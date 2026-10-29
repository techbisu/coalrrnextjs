export interface IPafCensusRepository {
  checkJobConsumed(panHash: string): Promise<boolean>;
  findDuplicatePanInProposal(proposalId: string, panHash: string): Promise<any | null>;
  findFamilyById(pafId: string): Promise<any | null>;
  saveCensusRecord(data: {
    familyData: any;
    memberRows: any[];
    assetRows: any[];
  }): Promise<void>;
}
