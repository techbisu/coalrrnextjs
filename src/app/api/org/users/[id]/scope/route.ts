import { NextRequest, NextResponse } from 'next/server';
import { assignUserScopeUseCase, listUserScopeHistoryUseCase } from '@/infrastructure/di/Container';
import { getCurrentUser } from '@/lib/auth';
import { ScopeLevel } from '@/lib/generated/prisma/client';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { hasAnyPermission, isPrivileged } from '@/core/authorization/utils/auth-user-guards';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    
    const { id } = await params;
    
    if (!isPrivileged(user) && !hasAnyPermission(user, ['org.view', 'user.view']) && user.id !== id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    
    const result = await listUserScopeHistoryUseCase.execute({ userId: id });
    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 });
    
    return NextResponse.json(result.value);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['org.manage', 'user.manage']);
    if (!auth.success) return auth.response;
    
    const { id } = await params;
    const body = await req.json();
    
    const result = await assignUserScopeUseCase.execute({
      userId: id,
      scopeLevel: body.scopeLevel as ScopeLevel,
      areaCd: body.areaCd,
      mineCd: body.mineCd,
      assignerId: auth.user.id
    });
    
    if (result.isFailure) return NextResponse.json({ error: result.error }, { status: 400 });
    
    return NextResponse.json(result.value);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

