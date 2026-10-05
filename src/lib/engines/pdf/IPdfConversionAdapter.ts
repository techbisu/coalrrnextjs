export interface PdfConversionOptions {
  timeoutMs?: number;
}

export interface IPdfConversionAdapter {
  convert(docxBuffer: Buffer, options?: PdfConversionOptions): Promise<Buffer>;
}
