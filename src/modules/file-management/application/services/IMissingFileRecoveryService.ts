export interface RecoveredFileDownload {
  buffer: Buffer
  mimeType: string
  originalName: string
}

export interface IMissingFileRecoveryService {
  recoverMissingFile(fileId: string): Promise<RecoveredFileDownload | null>
}
