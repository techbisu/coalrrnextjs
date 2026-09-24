export interface FormDLedgerEntry {
  id: string;
  project_id: string;
  paid_at?: Date | null;
  entry_ts?: Date | null;
  updt_ts?: Date | null;
  del_ts?: Date | null;
  entry_by?: string | null;
  updt_by?: string | null;
  [key: string]: any;
}

export type FormDLedgerEntryWithPlotAndMouza = FormDLedgerEntry
export type form_d_ledger_entry = FormDLedgerEntry

export interface ILedgerEntryRepository {
  findManyOrderedByPaidAtDesc(): Promise<FormDLedgerEntryWithPlotAndMouza[]>
  findLastEntryByProject(project_id: string): Promise<FormDLedgerEntry | null>
  create(data: Omit<FormDLedgerEntry, 'id' | 'paid_at' | 'entry_ts' | 'updt_ts' | 'del_ts' | 'entry_by' | 'updt_by'>): Promise<FormDLedgerEntry>
}
