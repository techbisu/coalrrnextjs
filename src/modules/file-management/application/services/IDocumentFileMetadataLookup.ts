export interface DocumentFileMetadata {
  pdf_file_id: string | null
  generated_pdf_id: string | null
  generated_pdf_path: string | null
  status: string
  resolver_version: string | null
}

export interface IDocumentFileMetadataLookup {
  findByFileId(fileId: string): Promise<DocumentFileMetadata | null>
}
