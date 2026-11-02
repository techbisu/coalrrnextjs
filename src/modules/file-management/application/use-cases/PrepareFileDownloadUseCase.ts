import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { DownloadFileUseCase } from './DownloadFileUseCase'
import { IDocumentInstanceRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { uploadConfig } from '@/core/config/upload.config'
import { hasAnyPermission } from '@/core/authorization/utils/auth-user-guards'
import { PdfService } from '@/lib/engines'
import QRCode from 'qrcode'

export interface PrepareFileDownloadRequest {
  fileId: string
  user: {
    id: string
    name?: string
    roles?: string[]
    permissions?: string[]
  }
  isPreview?: boolean
  forcePdf?: boolean
  token?: string | null
  tokenPayload?: any
}

export interface PreparedFileDownloadResponse {
  buffer: Buffer
  mimeType: string
  originalName: string
  isPreview: boolean
  docStatusHeader?: string
  resolverVersion?: number | string | null
}

export class PrepareFileDownloadUseCase
  implements IUseCase<PrepareFileDownloadRequest, PreparedFileDownloadResponse>
{
  constructor(
    private readonly downloadFileUseCase: DownloadFileUseCase,
    private readonly documentInstanceRepository: IDocumentInstanceRepository
  ) {}

  async execute(request: PrepareFileDownloadRequest): Promise<Result<PreparedFileDownloadResponse>> {
    try {
      const { fileId, user, isPreview = false, forcePdf = false, token, tokenPayload } = request

      // 1. Fetch file from storage
      const result = await this.downloadFileUseCase.execute({ fileId, userId: user.id })
      if (result.isFailure) {
        return Fail(result.error as string)
      }

      let { buffer, mimeType, originalName } = result.value!
      const isDocx =
        mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        mimeType === 'application/msword'

      // 2. Dual Format Download Security Guard: Raw .docx download permission check
      const isRequestingRawDocx = isDocx && !forcePdf && !isPreview
      if (isRequestingRawDocx) {
        if (token && tokenPayload) {
          const { verifyAndScopeDownloadToken } = await import('@/core/authorization/utils/signed-token')
          const docxScopeCheck = verifyAndScopeDownloadToken(token, {
            requestedFileId: fileId,
            isPreview,
            isRequestingRawDocx: true,
          })
          if (!docxScopeCheck.valid) {
            return Fail(docxScopeCheck.error || 'Forbidden: Token scope does not permit raw DOCX download')
          }
        }

        const canDownloadDocx = hasAnyPermission(user, [
          'document.download_docx',
          'document.edit',
          'document.generate',
        ])

        if (!canDownloadDocx) {
          return Fail('Forbidden: Requires permission (document.download_docx or document.edit) to download editable DOCX files.')
        }
      }

      // 3. Document instance lookup for pre-baked artifacts & state
      const docInstance = await this.documentInstanceRepository.findByFileId(fileId)
      let docStatusHeader = 'UP_TO_DATE'

      // 4. Serve pre-baked PDF or convert standalone DOCX to PDF on preview/forcePdf
      if (isPreview || forcePdf) {
        const pdfTarget =
          (docInstance as any)?.pdf_file_id ||
          docInstance?.generated_pdf_id ||
          docInstance?.generated_pdf_path
        if (pdfTarget) {
          if (pdfTarget !== fileId) {
            const pdfResult = await this.downloadFileUseCase.execute({ fileId: pdfTarget, userId: user.id })
            if (pdfResult.isSuccess && pdfResult.value) {
              buffer = pdfResult.value.buffer
              mimeType = 'application/pdf'
              originalName = originalName.replace(/\.docx?$/i, '.pdf')
            }
          }
          if (docInstance?.status === 'GENERATING') {
            docStatusHeader = 'REGENERATING'
          }
        } else if (isDocx) {
          try {
            buffer = await PdfService.convertToPdf(buffer)
            mimeType = 'application/pdf'
            originalName = originalName.replace(/\.docx?$/i, '.pdf')
          } catch (e) {
            console.error('[PrepareFileDownloadUseCase] DOCX to PDF conversion failed during preview:', e)
          }
        }
      }

      // 5. Dynamic Watermarking & QR Code for PDFs (skipped if preview or already pre-baked instance PDF)
      const isPreBakedInstancePdf =
        docInstance &&
        (docInstance.generated_pdf_id === fileId ||
          docInstance.generated_pdf_path === fileId ||
          (docInstance as any).pdf_file_id === fileId)

      if (mimeType === 'application/pdf' && !isPreview && !isPreBakedInstancePdf) {
        try {
          const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib')
          const pdfDoc = await PDFDocument.load(buffer)
          const pages = pdfDoc.getPages()
          const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica)

          const qrUrl = `${uploadConfig.qrBaseUrl}/verify/${fileId}`
          const qrCodeBuffer = await QRCode.toBuffer(qrUrl, { margin: 1, scale: 4 })
          const qrImage = await pdfDoc.embedPng(qrCodeBuffer)
          const qrDims = qrImage.scale(0.28)

          const downloaderName = user.name || 'User'
          const timestamp = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
          const footerText = `Downloaded By: ${downloaderName} | Date: ${timestamp} | File ID: ${fileId} | COALRR System`

          for (const page of pages) {
            const { width } = page.getSize()

            page.drawRectangle({
              x: 0,
              y: 0,
              width: width,
              height: 55,
              color: rgb(1, 1, 1),
            })

            page.drawText(footerText, {
              x: 40,
              y: 35,
              size: 8,
              font: helvetica,
              color: rgb(0.3, 0.3, 0.3),
              maxWidth: width - qrDims.width - 100,
              lineHeight: 10,
            })

            page.drawImage(qrImage, {
              x: width - qrDims.width - 40,
              y: 20,
              width: qrDims.width,
              height: qrDims.height,
            })

            page.drawText('Scan to Verify', {
              x: width - qrDims.width - 40,
              y: 10,
              size: 6,
              font: helvetica,
              color: rgb(0.5, 0.5, 0.5),
            })
          }

          buffer = Buffer.from(await pdfDoc.save())
        } catch (pdfError) {
          console.error('[PrepareFileDownloadUseCase] Failed to apply PDF watermark/QR, serving original:', pdfError)
        }
      }

      return Ok({
        buffer,
        mimeType,
        originalName,
        isPreview,
        docStatusHeader,
        resolverVersion: docInstance?.resolver_version,
      })
    } catch (error: any) {
      console.error('[PrepareFileDownloadUseCase] Error preparing file download:', error)
      return Fail(error.message || 'Failed to prepare file for download')
    }
  }
}
