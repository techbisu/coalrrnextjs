import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { AgencyImportSchema } from '@/shared/schemas/paf.schema'

export async function POST(req: Request) {
  try {
    const auth = await authorizeApi(PAF_PERMISSIONS.CREATE)
    if (!auth.success) return auth.response

    const body = await req.json()
    const parseResult = AgencyImportSchema.safeParse(body)
    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parseResult.error.format() },
        { status: 400 }
      )
    }

    const { proposal_id, proj_cd, file_id, raw_data, rows } = parseResult.data

    if (!auth.user.tenant_id) {
      return NextResponse.json({ error: 'Tenant context is required' }, { status: 403 })
    }

    await jobDispatcher.dispatchTenant('importAgencyCensus', {
      proposalId: proposal_id,
      projCd: proj_cd || '',
      uploadedBy: String(auth.user.id),
      fileId: file_id ?? undefined,
      rawData: raw_data ?? undefined,
      rows: rows ?? undefined,
    }, {
      tenant_id: auth.user.tenant_id,
      user_id: String(auth.user.id),
      access_mode: 'worker',
    })

    return NextResponse.json({
      success: true,
      message: 'Agency census import dispatched successfully',
    }, { status: 202 })
  } catch (error: any) {
    console.error('[API] POST /api/paf/agency-import error:', error)
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
