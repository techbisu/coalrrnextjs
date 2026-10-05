export * from './IPdfConversionAdapter';
export * from './LibreOfficeConversionAdapter';
export * from './WatermarkQrBakingService';

import { LibreOfficeConversionAdapter } from './LibreOfficeConversionAdapter';

export class PdfService {
  private static readonly adapter = new LibreOfficeConversionAdapter();

  /**
   * Converts a DOCX buffer to a PDF buffer using LibreOfficeConversionAdapter.
   * Fails loud per BR-21 if LibreOffice is not installed.
   * @param docxBuffer Binary buffer of the generated DOCX
   * @returns Binary buffer of the PDF
   */
  static async convertToPdf(docxBuffer: Buffer): Promise<Buffer> {
    return this.adapter.convert(docxBuffer);
  }
}
