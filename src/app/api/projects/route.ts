/**
 * Projects API - Refactored to use Clean Architecture.
 * Uses validation middleware, use cases, and proper error handling.
 */
export const dynamic = 'force-dynamic'

// Force recompile after M53 annexure column alignment: 2026-09-23T13:24:00
import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { serverError, ok } from '../_lib'
import type { NextRequest } from 'next/server'
import { validateBody, validateQuery } from '@/application/middleware/validation'
import { PaginationSchema } from '@/application/validators/schemas'
import { CreateProjectSchema } from '@/shared/schemas/project.schema'
import { createProjectUseCase, getProjectDashboardUseCase } from '@/infrastructure/di/Container'
import { enterpriseRateLimiter, getClientIdentifier } from '@/infrastructure/security'
import { DomainException, ValidationException } from '@/core/errors'
import { DuplicateProjectException } from '@/domain/entities/project'

export async function GET(req: NextRequest) {
  try {
    // Rate limiting
    const clientId = getClientIdentifier(req)
    const rateLimit = enterpriseRateLimiter.check(clientId)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests', retryAfter: rateLimit.retryAfter },
        { 
          status: 429,
          headers: {
            'X-RateLimit-Limit': '100',
            'X-RateLimit-Remaining': rateLimit.remaining.toString(),
            'X-RateLimit-Reset': new Date(rateLimit.resetAt).toISOString(),
            'Retry-After': (rateLimit.retryAfter || 0).toString(),
          }
        }
      )
    }

    // Authorization
    const auth = await authorizeApi('project.view', { allowCitizen: false })
    if (!auth.success) return auth.response
    const userScope = auth.user.scope

    // Validation
    const queryResult = validateQuery(req, PaginationSchema)
    if (!queryResult.success) return queryResult.error

    // Execute use case
    const result = await getProjectDashboardUseCase!.execute({
      ...queryResult.data,
      userScope,
    })

    if (result.isFailure) {
      if ((result.error as any) instanceof ValidationException) {
        return NextResponse.json(
          { error: String(result.error), details: (result.error as any) },
          { status: 400 }
        )
      }
      throw result.error
    }

    return ok({
      success: true,
      data: result.value.projects,
      meta: {
        total: result.value.total,
        page: result.value.page,
        pageSize: result.value.pageSize,
        totalPages: result.value.totalPages,
      },
    })
  } catch (e: any) {
    console.error('GET /api/projects error:', e)
    return serverError('Failed to load projects', e.message)
  }
}

export async function POST(req: NextRequest) {
  try {
    // Rate limiting
    const clientId = getClientIdentifier(req)
    const rateLimit = enterpriseRateLimiter.check(clientId)
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests', retryAfter: rateLimit.retryAfter },
        { status: 429 }
      )
    }

    // Authorization
    const auth = await authorizeApi('project.create', { allowCitizen: false })
    if (!auth.success) return auth.response

    // Validation
    const bodyResult = await validateBody(req, CreateProjectSchema)
    if (!bodyResult.success) return bodyResult.error

    // Force API reload for domain entity changes

    // Execute use case
    const result = await createProjectUseCase!.execute({
      ...bodyResult.data,
      user_id: auth.user.id,
    })

    if (result.isFailure) {
      if ((result.error as any) instanceof ValidationException) {
        return NextResponse.json(
          { error: String(result.error), details: (result.error as any) },
          { status: 400 }
        )
      }
      if (
        result.error instanceof DuplicateProjectException ||
        String((result.error as any)?.code || '').includes('DUPLICATE')
      ) {
        const dupErr = result.error as any
        return NextResponse.json(
          { error: dupErr?.message || String(result.error), code: dupErr?.code || 'DUPLICATE_PROJECT_CODE' },
          { status: 409 }
        )
      }
      if ((result.error as any) instanceof DomainException) {
        const domainErr = result.error as DomainException
        const isDuplicate =
          domainErr.message.toLowerCase().includes('already exists') ||
          domainErr.code.includes('DUPLICATE')
        return NextResponse.json(
          { error: domainErr.message, code: domainErr.code },
          { status: isDuplicate ? 409 : 400 }
        )
      }
      if (typeof result.error === 'string') {
        const isDuplicate =
          result.error.toLowerCase().includes('already exists') ||
          result.error.includes('DUPLICATE')
        return NextResponse.json(
          { error: result.error, code: isDuplicate ? 'DUPLICATE_PROJECT_CODE' : 'VALIDATION_FAILED' },
          { status: isDuplicate ? 409 : 400 }
        )
      }
      throw (result as any).error
    }

    return ok(
      { success: true, data: result.value },
      { status: 201 }
    )
  } catch (e: any) {
    if (e?.code === 'P2002') {
      return NextResponse.json(
        {
          error: 'A project with this Project Code or ECL Reference Code already exists.',
          code: 'DUPLICATE_PROJECT_CODE',
        },
        { status: 409 }
      )
    }
    console.error('POST /api/projects error:', e)
    return serverError('Failed to create project', e.message)
  }
}
