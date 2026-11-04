import { PdfService } from '@/lib/engines';
import QRCode from 'qrcode';
import { NextResponse } from 'next/server';
import { downloadFileUseCase, Container } from '@/infrastructure/di/Container';
import { getCurrentUser } from '@/lib/auth';
import { uploadConfig } from '@/core/config/upload.config';
import { hasAnyPermission } from '@/core/authorization/utils/auth-user-guards';
import { verifyAndScopeDownloadToken } from '@/core/authorization/utils/signed-token';

export async function GET(request: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const file_id = (await params).fileId;
  const url = new URL(request.url);
  const token = url.searchParams.get('token');
  const isPreview = url.searchParams.get('preview') === 'true';
  const forcePdf = url.searchParams.get('format') === 'pdf';

  try {
    // 1. Permission Check
    let user_id = 'anonymous';
    let user_name = 'Anonymous User';
    let user: any = null;
    let tokenPayload: any = null;

    if (token) {
      // 1.1 Verify token cryptographic signature and enforce token-scoped authorization
      const requestedFormat = forcePdf ? 'pdf' : url.searchParams.get('format') || undefined;
      const verification = verifyAndScopeDownloadToken(token, {
        requestedFileId: file_id,
        isPreview,
        requestedFormat,
      });

      if (!verification.valid) {
        return new NextResponse(verification.error || 'Forbidden', { status: verification.status });
      }

      tokenPayload = verification.payload!;

      const userObj = typeof tokenPayload.user === 'object' && tokenPayload.user !== null ? tokenPayload.user : {};
      user_id = tokenPayload.userId || tokenPayload.user_id || tokenPayload.sub || userObj.id || 'guest-via-token';
      user_name = tokenPayload.userName || tokenPayload.user_name || tokenPayload.name || userObj.name || 'External Guest';

      const tokenRoles = Array.isArray(tokenPayload.roles)
        ? tokenPayload.roles
        : Array.isArray(userObj.roles)
          ? userObj.roles
          : [];

      const tokenPermissions: string[] = Array.isArray(tokenPayload.permissions)
        ? [...tokenPayload.permissions]
        : Array.isArray(tokenPayload.perms)
          ? [...tokenPayload.perms]
          : Array.isArray(userObj.permissions)
            ? [...userObj.permissions]
            : [];

      // Token policy: if token explicitly allows raw DOCX or has DOCX download scope
      if (
        tokenPayload.allowRawDocx === true ||
        tokenPayload.allowDocx === true ||
        tokenPayload.scope === 'raw_docx' ||
        tokenPayload.scope === 'document.download_docx' ||
        tokenPayload.scope === '*' ||
        tokenPayload.action === 'download_docx' ||
        userObj.allowRawDocx === true
      ) {
        if (!tokenPermissions.includes('document.download_docx')) {
          tokenPermissions.push('document.download_docx');
        }
      }

      user = {
        id: user_id,
        name: user_name,
        roles: tokenRoles,
        permissions: tokenPermissions,
      };
    } else {
      // Validate active session (enterprise employee or citizen portal)
      const currentUser = await getCurrentUser();
      const citizen = currentUser ? null : await (await import('@/lib/citizen-auth')).getCurrentCitizen().catch(() => null);

      if (!currentUser && !citizen) return new NextResponse('Unauthorized', { status: 401 });
      if (currentUser) {
        user = currentUser;
        user_id = currentUser.id;
        user_name = currentUser.name || currentUser.email || 'Authorized User';
      } else if (citizen) {
        user_id = citizen.id;
        user_name = citizen.full_name || 'Citizen';
        user = {
          id: citizen.id,
          name: citizen.full_name,
          roles: ['citizen'],
          permissions: ['document.view', 'document.download_docx', 'document.generate', 'claim.view'],
        };
      }
    }

    // 2. Fetch File
    const result = await downloadFileUseCase.execute({ fileId: file_id, userId: user_id });
    if (result.isFailure) {
      return new NextResponse(result.error as string, { status: 404 });
    }
    let { buffer, mimeType: mime_type, originalName: original_name } = result.value!;

    const isDocx = mime_type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || mime_type === 'application/msword';

    // 2.2 Dual Format Download Security Guard: Raw .docx download permission check
    const isRequestingRawDocx = isDocx && !forcePdf && !isPreview;
    if (isRequestingRawDocx) {
      // Enforce format-level token policy and scope
      if (token && tokenPayload) {
        const docxScopeCheck = verifyAndScopeDownloadToken(token, {
          requestedFileId: file_id,
          isPreview,
          isRequestingRawDocx: true,
        });
        if (!docxScopeCheck.valid) {
          return new NextResponse(docxScopeCheck.error || 'Forbidden', { status: docxScopeCheck.status });
        }
      }

      const canDownloadDocx = hasAnyPermission(user, ['document.download_docx', 'document.edit', 'document.generate']);

      if (!canDownloadDocx) {
        return new NextResponse('Forbidden: Requires permission (document.download_docx or document.edit) to download editable DOCX files.', { status: 403 });
      }
    }

    // 2.3 Look up if file belongs to a document instance
    const docInstance = await Container.documentInstanceRepository.findByFileId(file_id);

    let docStatusHeader = 'UP_TO_DATE';

    // 2.5 Serve Pre-baked PDF if available, or convert if non-instance document
    if (isPreview || forcePdf) {
      const pdfTarget = (docInstance as any)?.pdf_file_id || docInstance?.generated_pdf_id || docInstance?.generated_pdf_path;
      if (pdfTarget) {
        // Version-keyed immutable artifact: Serve pre-baked PDF directly from storage
        if (pdfTarget !== file_id) {
          const pdfResult = await downloadFileUseCase.execute({ fileId: pdfTarget, userId: user_id });
          if (pdfResult.isSuccess && pdfResult.value) {
            buffer = pdfResult.value.buffer;
            mime_type = 'application/pdf';
            original_name = original_name.replace(/\.docx?$/i, '.pdf');
          }
        }
        if (docInstance?.status === 'GENERATING') {
          docStatusHeader = 'REGENERATING';
        }
      } else if (isDocx) {
        // Fallback for standalone DOCX without pre-baked PDF
        try {
          buffer = await PdfService.convertToPdf(buffer);
          mime_type = 'application/pdf';
          original_name = original_name.replace(/\.docx?$/i, '.pdf');
        } catch (e) {
          console.error('DOCX to PDF conversion failed during preview:', e);
        }
      }
    }

    // 4. Dynamic Watermarking & QR Code for PDFs (skipped if preview)

    if (mime_type === 'application/pdf' && !isPreview) {
      try {
        const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib');
        const pdfDoc = await PDFDocument.load(buffer);
        const pages = pdfDoc.getPages();
        const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
        
        // Generate QR code image buffer (PNG)
        const qrUrl = `${uploadConfig.qrBaseUrl}/verify/${file_id}`;
        const qrCodeBuffer = await QRCode.toBuffer(qrUrl, { margin: 1, scale: 4 });
        const qrImage = await pdfDoc.embedPng(qrCodeBuffer);
        const qrDims = qrImage.scale(0.28); // scale down the QR code

        // Use real user details if authenticated, fallback for tokens
        let downloaderName = user_name;
        const isGenericName = !downloaderName || ['Authorized User', 'Anonymous User', 'External Guest', 'COALRR User'].includes(downloaderName);

        if (isGenericName && docInstance) {
          if (docInstance.entry_by) {
            try {
              const { db } = await import('@/lib/db');
              const strEntry = String(docInstance.entry_by).trim();
              const numEntry = Number(strEntry);
              if (!isNaN(numEntry) && Number.isInteger(numEntry) && numEntry > 0) {
                const u = await ((db as any).auth_user || (db as any).user)?.findUnique({
                  where: { user_id: numEntry },
                  select: { name: true, email: true },
                }).catch(() => null);
                if (u?.name) downloaderName = u.name;
                else if (u?.email) downloaderName = u.email;
              }
              if ((!downloaderName || ['Authorized User', 'Anonymous User', 'External Guest', 'COALRR User'].includes(downloaderName)) && (db as any).account) {
                const acc = await (db as any).account.findUnique({
                  where: { id: strEntry },
                  select: { full_name: true },
                }).catch(() => null);
                if (acc?.full_name) downloaderName = acc.full_name;
              }
            } catch (err) {
              console.warn('[download/route] Fallback user lookup non-fatal error:', err);
            }
          }
          if ((!downloaderName || ['Authorized User', 'Anonymous User', 'External Guest', 'COALRR User'].includes(downloaderName)) && docInstance.application_id) {
            try {
              const { db } = await import('@/lib/db');
              if ((db as any).form_i_claim) {
                const claim = await (db as any).form_i_claim.findUnique({
                  where: { id: docInstance.application_id },
                  select: { claimant_name: true },
                }).catch(() => null);
                if (claim?.claimant_name) downloaderName = claim.claimant_name;
              }
            } catch {}
          }
        }
        if (!downloaderName) {
          downloaderName = 'Authorized User';
        }
        const timestamp = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
        const footerText = `Downloaded By: ${downloaderName} | Date: ${timestamp} | File ID: ${file_id} | COALRR System`;

        for (const page of pages) {
          const { width } = page.getSize();
          
          // Draw solid white background block to hide previously scanned footprints
          page.drawRectangle({
            x: 0,
            y: 0,
            width: width,
            height: 55,
            color: rgb(1, 1, 1),
          });

          // Draw footer text at the bottom left with text wrapping
          page.drawText(footerText, {
            x: 40,
            y: 35,
            size: 8,
            font: helvetica,
            color: rgb(0.3, 0.3, 0.3),
            maxWidth: width - qrDims.width - 100,
            lineHeight: 10,
          });

          // Draw actual QR code image at the bottom right
          page.drawImage(qrImage, {
            x: width - qrDims.width - 40,
            y: 20,
            width: qrDims.width,
            height: qrDims.height,
          });
          
          // Draw tiny text below QR code
          page.drawText(`Scan to Verify`, {
             x: width - qrDims.width - 40,
             y: 10,
             size: 6,
             font: helvetica,
             color: rgb(0.5, 0.5, 0.5),
          });
        }

        buffer = Buffer.from(await pdfDoc.save());
      } catch (pdfError) {
        console.error('Failed to apply PDF watermark and QR code, proceeding with original:', pdfError);
      }
    }

    // 5. Stream response with appropriate cache and status headers
    const responseHeaders: Record<string, string> = {
      'Content-Type': mime_type,
      'Content-Disposition': `inline; filename="${original_name}"`,
      'Cache-Control': isPreview ? 'no-cache, no-store, must-revalidate' : 'private, max-age=60',
    };

    if (docInstance?.resolver_version) {
      responseHeaders['ETag'] = `"${docInstance.resolver_version}"`;
      responseHeaders['X-Coalrr-Doc-Status'] = docStatusHeader;
    }

    return new NextResponse(new Uint8Array(buffer), {
      headers: responseHeaders,
    });
  } catch (error: any) {
    console.error('Download Error:', error);
    return new NextResponse(error.message || 'Not Found', { status: 404 });
  }
}
