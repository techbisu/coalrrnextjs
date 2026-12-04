import { NextResponse } from 'next/server'
import { downloadFileUseCase, prepareFileDownloadUseCase, Container } from '@/infrastructure/di/Container'
import { PrepareFileDownloadUseCase } from '@/modules/file-management/application/use-cases/PrepareFileDownloadUseCase'
import { getCurrentUser } from '@/lib/auth'
import { verifyAndScopeDownloadToken } from '@/core/authorization/utils/signed-token'
import { ROLE_NAMES } from '@/core/config/rbac.config'

export async function HEAD(request: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const file_id = (await params).fileId
  try {
    const docInstance = await Container.documentInstanceRepository.findByFileId(file_id)
    const docStatus = docInstance?.status === 'GENERATING' ? 'REGENERATING' : 'UP_TO_DATE'
    return new NextResponse(null, {
      status: 200,
      headers: {
        'x-coalrr-doc-status': docStatus,
      },
    })
  } catch {
    return new NextResponse(null, { status: 200 })
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ fileId: string }> }) {
  const file_id = (await params).fileId
  const url = new URL(request.url)
  const token = url.searchParams.get('token')
  const isPreview = url.searchParams.get('preview') === 'true'
  const forcePdf = url.searchParams.get('format') === 'pdf'

  try {
    // 1. Authenticate user: Token-based or active session
    let user: any = null
    let tokenPayload: any = null

    if (token) {
      const requestedFormat = forcePdf ? 'pdf' : url.searchParams.get('format') || undefined
      const verification = verifyAndScopeDownloadToken(token, {
        requestedFileId: file_id,
        isPreview,
        requestedFormat,
      })

      if (!verification.valid) {
        return new NextResponse(verification.error || 'Forbidden', { status: verification.status })
      }

      tokenPayload = verification.payload!
      const userObj = typeof tokenPayload.user === 'object' && tokenPayload.user !== null ? tokenPayload.user : {}
      const user_id = tokenPayload.userId || tokenPayload.user_id || tokenPayload.sub || userObj.id || 'guest-via-token'
      const user_name = tokenPayload.userName || tokenPayload.user_name || tokenPayload.name || userObj.name || 'External Guest'

      const tokenRoles = Array.isArray(tokenPayload.roles)
        ? tokenPayload.roles
        : Array.isArray(userObj.roles)
          ? userObj.roles
          : []

      const tokenPermissions: string[] = Array.isArray(tokenPayload.permissions)
        ? [...tokenPayload.permissions]
        : Array.isArray(tokenPayload.perms)
          ? [...tokenPayload.perms]
          : Array.isArray(userObj.permissions)
            ? [...userObj.permissions]
            : []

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
          tokenPermissions.push('document.download_docx')
        }
      }

      user = {
        id: user_id,
        name: user_name,
        roles: tokenRoles,
        permissions: tokenPermissions,
      }
    } else {
      const currentUser = await getCurrentUser()
      const citizen = currentUser ? null : await (await import('@/lib/citizen-auth')).getCurrentCitizen().catch(() => null)

      if (!currentUser && !citizen) return new NextResponse('Unauthorized', { status: 401 })
      if (currentUser) {
        user = currentUser
      } else if (citizen) {
        user = {
          id: citizen.id,
          name: citizen.full_name,
          roles: [ROLE_NAMES.CITIZEN],
          permissions: ['document.view', 'document.download_docx', 'document.generate', 'claim.view'],
        }
      }
    }

    // 2. Delegate file preparation, security guards, format conversion, and watermarking to application use case
    const useCase = prepareFileDownloadUseCase ?? new PrepareFileDownloadUseCase(downloadFileUseCase, Container.documentInstanceRepository)
    const result = await useCase.execute({
      fileId: file_id,
      user,
      isPreview,
      forcePdf,
      token,
      tokenPayload,
    })

    if (result.isFailure) {
      const errorMsg = result.error as string
      const status = errorMsg.includes('Forbidden') ? 403 : 404
      return new NextResponse(errorMsg, { status })
    }

    const { buffer, mimeType, originalName, docStatusHeader, resolverVersion } = result.value!

    // 3. Build HTTP response headers
    const responseHeaders: Record<string, string> = {
      'Content-Type': mimeType,
      'Content-Disposition': `inline; filename="${originalName}"`,
      'Cache-Control': isPreview ? 'no-cache, no-store, must-revalidate' : 'private, max-age=60',
    }

    if (resolverVersion) {
      responseHeaders['ETag'] = `"${resolverVersion}"`
      if (docStatusHeader) {
        responseHeaders['X-Coalrr-Doc-Status'] = docStatusHeader
      }
    }

    return new NextResponse(new Uint8Array(buffer), {
      headers: responseHeaders,
    })
  } catch (error: any) {
    console.error('[GET /api/files/[fileId]/download] Error:', error)
    return new NextResponse(error.message || 'Not Found', { status: 404 })
  }
}
