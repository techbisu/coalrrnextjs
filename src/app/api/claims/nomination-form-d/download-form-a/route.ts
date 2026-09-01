import { NextRequest, NextResponse } from 'next/server'
import { FormAResolver } from '@/modules/document-engine/application/resolvers/FormAResolver'
import { DocxGeneratorEngine, PdfService } from '@/lib/engines'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if ('error' in auth && auth.error) {
      return auth.error
    }

    const url = new URL(req.url)
    const poolId = url.searchParams.get('pool_id') || url.searchParams.get('id') || ''
    const format = (url.searchParams.get('format') || 'docx').toLowerCase() // 'docx' or 'pdf'

    if (!poolId) {
      return new NextResponse('Missing required query parameter: pool_id', { status: 400 })
    }

    const resolver = new FormAResolver()
    const resolved = await resolver.resolve(poolId)

    if (!resolved.fields || resolved.fields.Status === 'NOT_FOUND') {
      return new NextResponse('Nomination pool record not found for Form-A generation', { status: 404 })
    }

    const payload = {
      ...(resolved.fields as any),
      ...(resolved.tables as any),
    }

    // Generate exact docx buffer from Form-A-Template.docx
    const docxBuffer = DocxGeneratorEngine.generate('Form-A-Template.docx', payload)
    
    const nomineeName = String(resolved.fields.NomineeName || 'Nominee')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
    const safeCode = String(resolved.fields.ApplicationCode || poolId)
      .replace(/[^a-zA-Z0-9_-]/g, '_')

    if (format === 'pdf') {
      try {
        const pdfBuffer = await PdfService.convertToPdf(docxBuffer)
        return new NextResponse(new Uint8Array(pdfBuffer), {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="Form-A_${nomineeName}_${safeCode}.pdf"`,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        })
      } catch (pdfErr) {
        console.warn('[Form-A Download] PDF conversion failed, falling back to DOCX download:', pdfErr)
      }
    }

    return new NextResponse(new Uint8Array(docxBuffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="Form-A_${nomineeName}_${safeCode}.docx"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    })
  } catch (error: any) {
    console.error('[Download Form-A] Error:', error)
    return new NextResponse(error.message || 'Server Error generating Form-A', { status: 500 })
  }
}
