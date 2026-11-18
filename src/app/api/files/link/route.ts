import { NextResponse } from 'next/server';
import { linkFileUseCase } from '@/infrastructure/di/Container';
import { getCurrentUser } from '@/lib/auth';
import { getCurrentCitizen } from '@/lib/citizen-auth';

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    const citizen = user ? null : await getCurrentCitizen().catch(() => null);

    if (!user && !citizen) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const owner_id = user ? user.id : citizen!.id;

    const body = await request.json();
    const { file_id, entity_type, entity_id, module, tags, tag, attachment_type, description } = body;

    if (!file_id || !entity_type || !entity_id) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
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
