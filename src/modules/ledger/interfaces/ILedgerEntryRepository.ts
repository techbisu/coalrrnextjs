export interface form_d_ledger_entry {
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

export type FormDLedgerEntryWithPlotAndMouza = form_d_ledger_entry

export interface ILedgerEntryRepository {
  findManyOrderedByPaidAtDesc(): Promise<FormDLedgerEntryWithPlotAndMouza[]>
  findLastEntryByProject(project_id: string): Promise<form_d_ledger_entry | null>
  create(data: Omit<form_d_ledger_entry, 'id' | 'paid_at' | 'entry_ts' | 'updt_ts' | 'del_ts' | 'entry_by' | 'updt_by'>): Promise<form_d_ledger_entry>
}
