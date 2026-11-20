export * from './IPdfConversionAdapter';
export * from './LibreOfficeConversionAdapter';
export * from './WatermarkQrBakingService';
export * from './ChromiumPdfService';

import { LibreOfficeConversionAdapter } from './LibreOfficeConversionAdapter';
import { ChromiumPdfService, ChromiumPdfOptions } from './ChromiumPdfService';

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

  /**
   * Renders an HTML document string to a vector PDF buffer using headless Chromium.
   * @param html Full HTML document string including inline CSS and assets
   * @param options Rendering configuration options
   * @returns Binary buffer of the generated PDF
   */
  static async renderHtmlToPdf(html: string, options?: ChromiumPdfOptions): Promise<Buffer> {
    return ChromiumPdfService.renderHtmlToPdf(html, options);
  }
}
