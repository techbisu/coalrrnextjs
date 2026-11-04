import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import QRCode from 'qrcode';
import { uploadConfig } from '@/core/config/upload.config';

export interface WatermarkQrBakeOptions {
  status: string;
  instanceId: string;
  applicationId?: string;
  verificationUrl?: string;
  actorName?: string;
  downloaderName?: string;
  timestamp?: Date | string | number;
}

export class WatermarkQrBakingService {
  /**
   * Bakes statutory footer metadata and verification QR code into a PDF buffer.
   */
  static async bake(pdfBuffer: Buffer, options: WatermarkQrBakeOptions): Promise<Buffer> {
    if (!pdfBuffer || pdfBuffer.length === 0) {
      throw new Error('[WatermarkQrBakingService] Cannot bake empty PDF buffer');
    }

    const {
      status = 'DRAFT',
      instanceId,
      verificationUrl = `${uploadConfig.qrBaseUrl}/verify/${instanceId}`,
      actorName,
      downloaderName,
      timestamp = new Date(),
    } = options;

    const formattedDate = timestamp instanceof Date 
      ? timestamp.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
      : new Date(timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    const normalizedStatus = status.toUpperCase().trim();
    const isStatutorilySealed = ['APPROVED', 'SIGNED', 'COMPLETED'].includes(normalizedStatus);

    const inputBytes = new Uint8Array(pdfBuffer);
    const pdfDoc = await PDFDocument.load(inputBytes);
    const pages = pdfDoc.getPages();
    const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    // Generate QR code image buffer (PNG)
    const qrCodeBuffer = await QRCode.toBuffer(verificationUrl, { margin: 1, scale: 4 });
    const qrImage = await pdfDoc.embedPng(new Uint8Array(qrCodeBuffer));
    const qrDims = qrImage.scale(0.28); // Standard compact QR dimension ~28-35pt

    for (const page of pages) {
      const { width } = page.getSize();

      // 1. Footer container: Draw solid white background block to hide any page bleed-through
      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: 52,
        color: rgb(1, 1, 1),
      });

      // 2. Footer Metadata text
      const downloader = actorName || downloaderName || 'COALRR User';
      const footerLine1 = `Downloaded By: ${downloader} | Date: ${formattedDate} | File ID: ${instanceId} | COALRR System`;

      page.drawText(footerLine1, {
        x: 35,
        y: 24,
        size: 7.5,
        font: helvetica,
        color: rgb(0.3, 0.3, 0.3),
        maxWidth: width - qrDims.width - 60,
      });

      // 4. Verification QR Code
      const qrX = width - qrDims.width - 35;
      page.drawImage(qrImage, {
        x: qrX,
        y: 12,
        width: qrDims.width,
        height: qrDims.height,
      });

      page.drawText('Scan to Verify', {
        x: qrX - 2,
        y: 4,
        size: 5.5,
        font: helvetica,
        color: rgb(0.5, 0.5, 0.5),
      });
    }

    const bakedBytes = await pdfDoc.save();
    return Buffer.from(bakedBytes);
  }
}
