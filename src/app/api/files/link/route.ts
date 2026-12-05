import { NextResponse } from 'next/server';
import { linkFileUseCase } from '@/infrastructure/di/Container';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getCurrentUser } from '@/lib/auth';
import { getCurrentCitizen } from '@/lib/citizen-auth';

export async function POST(request: Request) {
  try {
    // RBAC: require file.link permission (or wildcard)
    const auth = await authorizeApi('*');
    if (!auth.success) return auth.response;
    const owner_id = auth.user.id;

    const body = await request.json();
    const { file_id, entity_type, entity_id, module, tags, tag, attachment_type, description } = body;

    if (!file_id || !entity_type || !entity_id) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Ownership verification: only the file owner may link it
    const existing = await linkFileUseCase['repo'].findById(file_id);
    if (!existing || existing.file.ownerId !== owner_id) {
      return NextResponse.json({ error: 'File not found or access denied' }, { status: 403 });
    }

    const result = await linkFileUseCase.execute({
      fileId: file_id,
      entityType: entity_type,
      entityId: entity_id,
      module,
      ownerId: owner_id,
      tags: tags || tag || attachment_type || description,
    });

    if (result.isFailure) {
      return NextResponse.json({ error: result.error as string }, { status: 404 });
    }

    return NextResponse.json({ success: true, file_id: result.value?.id });
  } catch (error: any) {
    console.error('Link File Error:', error);
    return NextResponse.json({ error: 'Internal Server Error', details: error.message }, { status: 500 });
  }
}
