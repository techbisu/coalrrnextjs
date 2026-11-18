/**
 * GET /api/milestones/definitions?moduleCode=LAND_SCHEDULE&entityType=acq_land_schedule
 *
 * Returns DB-driven milestone definitions for a module.
 * Replaces the hardcoded milestoneConfig import in ManualMilestonePanel and
 * milestone API routes — any new module just needs rows in milestone_definition.
 */
import { NextRequest, NextResponse } from 'next/server'
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { MODULE_CODES, WORKFLOW_CODES, normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config'

export async function GET(req: NextRequest) {
  const auth = await authorizeApi(['milestone.view', 'proposal.view', 'workflow.view', 'employment.view'])
  if (!auth.success) return auth.response

  try {
    const { searchParams } = req.nextUrl
    const moduleCode = searchParams.get('moduleCode')
    const acqModeId = searchParams.get('acqModeId') || undefined
    const entityType = searchParams.get('entityType') || undefined

    if (!moduleCode && !acqModeId) {
      return NextResponse.json({ error: 'moduleCode or acqModeId query param is required' }, { status: 400 })
    }

    const rawModule = moduleCode?.trim()
    const targetModule = (rawModule && Object.values(WORKFLOW_CODES).includes(rawModule as any))
      ? rawModule
      : (rawModule ? normalizeModuleCode(rawModule) : MODULE_CODES.LAND_SCHEDULE)
    let canonicalEntity = entityType || undefined
    if (entityType) {
      try {
        canonicalEntity = normalizeCheckableEntityType(entityType)
      } catch {}
    }
    const result = await manualMilestoneService.getDefinitionsForModule(targetModule, canonicalEntity, acqModeId)
    if (!result.isSuccess) {
      return NextResponse.json({ error: result.error }, { status: 500 })
    }

    return NextResponse.json({ definitions: result.value })
  } catch (e: any) {
    console.error('[GET /api/milestones/definitions] error:', e)
    return NextResponse.json({ error: 'Failed to load milestone definitions', message: e.message }, { status: 500 })
  }
}
