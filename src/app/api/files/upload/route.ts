import { NextResponse } from 'next/server';
import { uploadFileUseCase } from '@/infrastructure/di/Container';
import { DocumentUploadSchema } from '@/shared/schemas/document-upload.schema';
import { getCurrentUser } from '@/lib/auth';
import { getCurrentCitizen } from '@/lib/citizen-auth';
import path from 'path';

export async function POST(request: Request) {
  try {
    // Get authenticated user — support both enterprise employee session and public citizen portal session (DEC-3)
    const user = await getCurrentUser();
    const citizen = user ? null : await getCurrentCitizen().catch(() => null);

    if (!user && !citizen) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const owner_id = user ? user.id : citizen!.id;

    const formData = await request.formData();
    const file = formData.get('file') as File;
    const entity_type = formData.get('entity_type') as string | null;
    const entity_id = formData.get('entity_id') as string | null;
    const module = formData.get('module') as string | null;
    const rawTags = formData.get('tags') as string | null;
    const tag = formData.get('tag') as string | null;
    const tagsList: string[] = [];
    if (rawTags) {
      try {
        const parsed = JSON.parse(rawTags);
        if (Array.isArray(parsed)) tagsList.push(...parsed);
      } catch {
        tagsList.push(rawTags);
      }
    }
    if (tag && !tagsList.includes(tag)) tagsList.push(tag);
    if (module && !tagsList.includes(module)) tagsList.push(module);
    if (tagsList.length === 0) tagsList.push('documents');

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    // Validate using the unified schema
    const validation = DocumentUploadSchema.safeParse({ file });
    if (!validation.success) {
      const errorMsg = (validation.error as any).errors?.[0]?.message || 'Validation failed';
      return NextResponse.json(
        { error: errorMsg },
        { status: 400 }
      );
    }

    // Sanitize filename to prevent path traversal / injection
    const original_name = path.basename(file.name).replace(/[^a-zA-Z0-9.-]/g, '_');

    const buffer = Buffer.from(await file.arrayBuffer());

    const result = await uploadFileUseCase.execute({
      buffer,
      originalName: original_name,
      mimeType: file.type,
      sizeBytes: file.size,
      ownerId: owner_id,
      entityType: entity_type || undefined,
      entityId: entity_id || undefined,
      module: module || 'documents',
      tags: tagsList,
    });

    if (result.isFailure) {
      return NextResponse.json({ error: result.error as string }, { status: 400 });
    }

    return NextResponse.json({ success: true, file_id: result.value?.id });
  } catch (error: any) {
    console.error('Upload Error:', error);
    return NextResponse.json({ error: 'Internal Server Error', details: error.message }, { status: 500 });
  }
}
