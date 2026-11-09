import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { downloadFileUseCase, jobDispatcher, resolverRegistry, documentInstanceRepository } from '@/infrastructure/di/Container';
import { DocumentFingerprintService } from '@/modules/document-engine/domain/services/DocumentFingerprintService';
import { withRequestContext } from '@/app/api/_server';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ instanceId: string }> }
) {
  return withRequestContext(req, async () => {
  const auth = await authorizeApi('project.view');
  if (!auth.success) {
    return auth.response;
  }
  if (!auth.user.tenant_id) {
    return NextResponse.json({ error: 'Tenant context is required' }, { status: 403 });
  }

  const { instanceId } = await params;
  if (!instanceId) {
    return NextResponse.json({ error: 'instanceId is required' }, { status: 400 });
  }

  try {
    // 1. Fetch document instance with template via repository
    const instance = await documentInstanceRepository.findById(instanceId);

    if (!instance) {
      return NextResponse.json({ error: 'Document instance not found' }, { status: 404 });
    }

    // 2. If no PDF exists yet, trigger generation and return 202 GENERATING
    if (!instance.pdf_file_id) {
      const claim = await documentInstanceRepository.claimPdfGeneration(instanceId);

      if (claim.claimed) {
        await jobDispatcher.dispatchTenant('generateDocument', { instanceId }, {
          tenant_id: auth.user.tenant_id,
          user_id: String(auth.user.id),
          access_mode: 'worker',
        });
      }

      return NextResponse.json(
        {
          status: 'GENERATING',
          message: 'Document PDF artifact is being generated in background',
          pollAfterMs: 1500,
        },
        {
          status: 202,
          headers: {
            'X-Coalrr-Doc-Status': 'GENERATING',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        }
      );
    }

    // 3. Cheap re-resolve to compute live content fingerprint
    let isStale = false;
    let liveFingerprint = instance.pdf_fingerprint;

    try {
      const resolver = resolverRegistry.getResolver(instance.template_code);
      const resolvedData = await resolver.resolve(instance.application_id!, {
        form_data: (instance.form_data as any) || {},
        context_id: instance.context_id || undefined,
      });

      const currentPayloadHash = DocumentFingerprintService.computeResolverPayloadHash(resolvedData);
      const templateVerHash = DocumentFingerprintService.computeTemplateVersionHash(instance.document_template);
      liveFingerprint = DocumentFingerprintService.computeFingerprint({
        templateCode: instance.template_code,
        templateVerHash,
        formData: instance.form_data,
        signatureData: instance.signature_data_json,
        reviewData: instance.review_data_json,
        status: instance.status,
        resolverPayloadHash: currentPayloadHash,
      });

      if (liveFingerprint !== instance.pdf_fingerprint) {
        isStale = true;
      }
    } catch (reResolveErr: any) {
      console.warn(`[preview/route] Cheap re-resolve check skipped for ${instanceId}:`, reResolveErr.message);
    }

    // 4. If Stale: Trigger background regeneration without blocking the viewer!
    if (isStale) {
      const claim = await documentInstanceRepository.claimPdfGeneration(instanceId);

      if (claim.claimed) {
        await jobDispatcher.dispatchTenant('generateDocument', { instanceId }, {
          tenant_id: auth.user.tenant_id,
          user_id: String(auth.user.id),
          access_mode: 'worker',
        });
      }
    }

    // 5. Conditional GET / ETag check (if fresh)
    const clientEtag = req.headers.get('if-none-match');
    if (!isStale && instance.pdf_fingerprint && clientEtag === `"${instance.pdf_fingerprint}"`) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          'ETag': `"${instance.pdf_fingerprint}"`,
          'X-Coalrr-Doc-Status': 'UP_TO_DATE',
          'Cache-Control': 'private, immutable, max-age=31536000',
        },
      });
    }

    // 6. Serve PDF file artifact directly from storage
    const fileResult = await downloadFileUseCase.execute({
      fileId: instance.pdf_file_id,
      userId: auth.user.id,
    });

    if (fileResult.isFailure) {
      // PDF file record missing: trigger regeneration via repository
      await documentInstanceRepository.setPdfStatus(instanceId, 'GENERATING');
      await jobDispatcher.dispatchTenant('generateDocument', { instanceId }, {
          tenant_id: auth.user.tenant_id,
          user_id: String(auth.user.id),
          access_mode: 'worker',
        });

      return NextResponse.json(
        {
          status: 'GENERATING',
          message: 'PDF artifact missing from storage, regeneration queued',
          pollAfterMs: 1500,
        },
        { status: 202 }
      );
    }

    const headers = new Headers();
    headers.set('Content-Type', 'application/pdf');
    headers.set('Content-Disposition', `inline; filename="${instance.template_code}_${instance.application_id}.pdf"`);

    if (isStale) {
      headers.set('X-Coalrr-Doc-Status', 'REGENERATING');
      headers.set('Cache-Control', 'no-cache, must-revalidate');
    } else {
      headers.set('X-Coalrr-Doc-Status', 'UP_TO_DATE');
      headers.set('Cache-Control', 'private, immutable, max-age=31536000');
      if (instance.resolver_version) {
        headers.set('ETag', `"${instance.resolver_version}"`);
      }
    }

    return new NextResponse(new Uint8Array(fileResult.value!.buffer), { headers });
  } catch (error: any) {
    console.error(`[preview/route] Error serving preview for ${instanceId}:`, error);
    return NextResponse.json({ error: error.message || 'Failed to serve preview' }, { status: 500 });
  }
  });
}
