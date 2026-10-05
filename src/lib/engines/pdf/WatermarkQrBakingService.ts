import { PDFDocument, rgb, StandardFonts, degrees } from 'pdf-lib';
import QRCode from 'qrcode';
import { uploadConfig } from '@/core/config/upload.config';

export interface WatermarkQrBakeOptions {
  status: string;
  instanceId: string;
  applicationId?: string;
  verificationUrl?: string;
  actorName?: string;
  timestamp?: Date | string | number;
}

export class WatermarkQrBakingService {
  /**
   * Bakes statutory watermarks, footer metadata, and verification QR code
   * into a PDF buffer.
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
      const { width, height } = page.getSize();

      // 1. Watermark: If document is NOT yet sealed (e.g. DRAFT / UNDER_REVIEW), draw semi-transparent watermark
      if (!isStatutorilySealed) {
        const watermarkText = 'DRAFT — FOR REVIEW ONLY';
        const fontSize = 42;
        const textWidth = helveticaBold.widthOfTextAtSize(watermarkText, fontSize);
        const textHeight = helveticaBold.heightAtSize(fontSize);

        page.drawText(watermarkText, {
          x: width / 2 - textWidth / 3,
          y: height / 2 - textHeight / 2,
          size: fontSize,
          font: helveticaBold,
          color: rgb(0.85, 0.2, 0.2), // Light red
          opacity: 0.18,
          rotate: degrees(35),
        });
      }

      // 2. Footer container: Draw solid white background block to hide any page bleed-through
      page.drawRectangle({
        x: 0,
        y: 0,
        width: width,
        height: 52,
        color: rgb(1, 1, 1),
      });

      // 3. Top rule separating content from statutory footer
      page.drawLine({
        start: { x: 30, y: 52 },
        end: { x: width - 30, y: 52 },
        thickness: 0.75,
        color: isStatutorilySealed ? rgb(0.2, 0.5, 0.2) : rgb(0.75, 0.75, 0.75),
      });

      // 4. Footer Metadata text
      const statusPrefix = isStatutorilySealed
        ? `DIGITALLY ATTESTED & STATUTORILY SEALED [${normalizedStatus}]`
        : `DRAFT ARTIFACT [${normalizedStatus}]`;

      const auditTrail = actorName ? ` | Actor: ${actorName}` : '';
      const footerLine1 = `${statusPrefix} | Instance: ${instanceId}`;
      const footerLine2 = `Generated: ${formattedDate} | SSoT Verified via COALRR Statutory Engine${auditTrail}`;

      page.drawText(footerLine1, {
        x: 35,
        y: 34,
        size: 7.5,
        font: helveticaBold,
        color: isStatutorilySealed ? rgb(0.1, 0.4, 0.1) : rgb(0.4, 0.4, 0.4),
        maxWidth: width - qrDims.width - 60,
      });

      page.drawText(footerLine2, {
        x: 35,
        y: 20,
        size: 6.5,
        font: helvetica,
        color: rgb(0.45, 0.45, 0.45),
        maxWidth: width - qrDims.width - 60,
      });

      // 5. Verification QR Code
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
