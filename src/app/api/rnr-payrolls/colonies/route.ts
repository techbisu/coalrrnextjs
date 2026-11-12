// GET /api/rnr-payrolls/colonies — List colonies with plot statistics
// POST /api/rnr-payrolls/colonies — Create new resettlement colony & batch plots
import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container, colonyPlotRepository } from '@/infrastructure/di/Container'
import { z } from 'zod'

const createColonySchema = z.object({
  colony_code: z
    .string()
    .min(2, 'Colony code must be at least 2 characters')
    .max(50, 'Colony code cannot exceed 50 characters')
    .regex(/^[A-Za-z0-9_-]+$/, 'Colony code can only contain alphanumeric characters, underscores, and dashes'),
  colony_name: z
    .string()
    .min(2, 'Colony name must be at least 2 characters')
    .max(200, 'Colony name cannot exceed 200 characters'),
  proj_cd: z.string().max(30).optional().nullable(),
  mouza_lgd: z.union([z.number(), z.string(), z.bigint()]).optional().nullable(),
  total_plots: z
    .number()
    .int('Total plots must be an integer')
    .min(1, 'Colony must have at least 1 plot')
    .max(5000, 'Maximum 5000 plots allowed per batch'),
  is_urban: z.boolean().optional(),
})

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const projCd = searchParams.get('proj_cd') || undefined

    const colonies = await colonyPlotRepository.findAllColonies(projCd)
    return ok(colonies)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/colonies] Unexpected error:', e)
    return serverError('Failed to fetch resettlement colonies')
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['rnr.create', 'colony.create', 'admin', '*'])
    if (!auth.success) return auth.response

    const body = await readJson<Record<string, unknown>>(req)
    if (!body) return badRequest('Invalid request payload')

    const parsed = createColonySchema.safeParse(body)
    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const created = await colonyPlotRepository.createColony({
      ...parsed.data,
      entry_by: auth.user.id,
    })

    await Container.auditService.logCustomAction({
      activity: `Created resettlement colony ${parsed.data.colony_code.toUpperCase()} (${parsed.data.colony_name}) with ${parsed.data.total_plots} plots`,
      userId: auth.user.id,
    })

    return ok(created, { status: 201 })
  } catch (e: any) {
    console.error('[POST /api/rnr-payrolls/colonies] Unexpected error:', e)
    if (e?.code === 'P2002') {
      return badRequest('A resettlement colony with this colony code already exists')
    }
    return serverError('Failed to create resettlement colony')
  }
}
