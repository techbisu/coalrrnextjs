import { NextRequest, NextResponse } from 'next/server';
import { orgQueryService, updateMineAdjacencyUseCase } from '@/infrastructure/di/Container';
import { authorizeApi } from '@/core/authorization/middleware/authorize';

export async function GET(req: NextRequest, { params }: { params: Promise<{ mineCd: string }> }) {
  try {
    const auth = await authorizeApi(['org.view', 'mine.view']);
    if (!auth.success) {
      return auth.response;
    }

    const { mineCd } = await params;

    const result = await orgQueryService.getAdjacentMines(mineCd);
    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 });

    return NextResponse.json(result.value);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ mineCd: string }> }) {
  try {
    const auth = await authorizeApi(['org.admin', 'mine.admin']);
    if (!auth.success) {
      return auth.response;
    }

    const { mineCd } = await params;
    const body = await req.json();

    const result = await updateMineAdjacencyUseCase.execute({
      mineCd,
      adjacentMineIds: body.adjacentMineIds,
    });

    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 });

    return NextResponse.json({ success: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
