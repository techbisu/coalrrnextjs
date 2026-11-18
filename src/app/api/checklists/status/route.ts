import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'
import { Container } from '@/infrastructure/di/Container'
import { authorizeModuleApi } from '@/core/authorization/middleware/authorize'
import { z } from 'zod'
import { ChecklistQuerySchema } from '@/shared/schemas/checklist.schema'
import { normalizeModuleCode } from '@/core/config/module-codes.config'

export async function GET(req: NextRequest) {
  try {
    // 1. Input Validation (Zod)
    const { searchParams } = new URL(req.url)
    const query = {
      moduleCode: searchParams.get('moduleCode'),
      checkableType: searchParams.get('checkableType'),
      checkableId: searchParams.get('checkableId'),
    }

    const parseResult = ChecklistQuerySchema.safeParse(query)
    if (!parseResult.success) {
      return NextResponse.json({ error: 'Invalid parameters', details: parseResult.error }, { status: 400 })
    }

    const { moduleCode: rawModuleCode, checkableType, checkableId } = parseResult.data;
    const moduleCode = normalizeModuleCode(rawModuleCode);

    // 2. Mandatory Auth Check (Dynamic per Module)
    const auth = await authorizeModuleApi(moduleCode, 'view')
    if (!auth.success) return auth.response

    const userPermissions = auth.user?.permissions || []

    // 3. Execute UseCase
    const result = await Container.getChecklistStatusUseCase!.execute({
      moduleCode,
      checkableType,
      checkableId,
      userPermissions,
    });

    if (result.isFailure) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json(result.value);
  } catch (error: any) {
    console.error('[API] Error fetching checklist status:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
