'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Loader2, FileText, Download, RefreshCw } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
<<<<<<< HEAD
import mammoth from 'mammoth';
=======
>>>>>>> origin/biswajit

interface FilePreviewProps {
  file_id: string;
  mime_type: string;
  original_name: string;
  className?: string;
  sandbox?: string;
}

export function FilePreview({
  file_id,
  mime_type,
  original_name,
  className = '',
  sandbox,
}: FilePreviewProps) {
  const [loading, setLoading] = useState(true);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const isDoc =
    mime_type === 'application/pdf' ||
    mime_type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime_type === 'application/msword';

  const downloadUrl = `/api/files/${file_id}/download`;
  const previewUrl = `${downloadUrl}?preview=true&k=${reloadKey}#toolbar=0&navpanes=0&scrollbar=0`;

  // Probe status header on mount or fileId change to check if background regeneration is running
  useEffect(() => {
    let isMounted = true;
    if (!isDoc) return;

    fetch(`${downloadUrl}?preview=true`, { method: 'HEAD' })
      .then((res) => {
        if (!isMounted) return;
        const status = res.headers.get('x-coalrr-doc-status') || res.headers.get('X-Coalrr-Doc-Status');
        if (status === 'REGENERATING') {
          setIsRegenerating(true);
        }
      })
      .catch((err) => {
        console.warn('[FilePreview] Status probe warning:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [downloadUrl, isDoc]);

  // Realtime SSE Listener: Reload viewer seamlessly when DOCUMENT_PDF_READY is received
  useEffect(() => {
    if (!isDoc) return;

    const sseUrl = '/api/workflow/realtime/stream';
    let eventSource: EventSource | null = null;

    try {
      eventSource = new EventSource(sseUrl);

      eventSource.addEventListener('WORKFLOW_UPDATED', (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          const events = data.events || [];
          const pdfReadyEvent = events.find(
            (evt: any) =>
              evt.eventName === 'DOCUMENT_PDF_READY' &&
              (evt.payload?.fileId === file_id ||
                evt.payload?.pdfFileId === file_id ||
                evt.payload?.data?.fileId === file_id ||
                evt.payload?.data?.pdfFileId === file_id)
          );

          if (pdfReadyEvent) {
            console.log('[FilePreview] Fresh PDF received via SSE. Swapping viewer.');
            setIsRegenerating(false);
            setReloadKey((k) => k + 1);
          }
        } catch (parseErr) {
          console.warn('[FilePreview] SSE parse warning:', parseErr);
        }
      });

      eventSource.onerror = () => {
        // Silent recovery on SSE disconnect
      };
    } catch (sseErr) {
      console.warn('[FilePreview] Could not initialize SSE stream:', sseErr);
    }

    return () => {
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [file_id, isDoc]);

  const handleIframeLoad = useCallback(() => {
    setLoading(false);
  }, []);

  const renderContent = () => {
    if (mime_type.startsWith('image/')) {
      return (
        <img
          src={downloadUrl}
          alt={original_name}
          className="max-w-full max-h-full object-contain"
          onLoad={() => setLoading(false)}
          onError={() => setLoading(false)}
        />
      );
    }

    if (mime_type.startsWith('video/')) {
      return (
        <video
          controls
          className="max-w-full max-h-full"
          onLoadedData={() => setLoading(false)}
        >
          <source src={downloadUrl} type={mime_type} />
        </video>
      );
    }

    if (isDoc) {
      return (
        <div className="relative w-full h-full flex flex-col items-center bg-white overflow-hidden">
          {isRegenerating && (
            <div className="absolute top-3 right-3 z-20 flex items-center gap-2 px-3 py-1.5 bg-amber-500/90 text-white text-xs font-medium rounded-full shadow-md backdrop-blur-sm animate-pulse">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Updating document in background...</span>
            </div>
          )}
          <iframe
            key={reloadKey}
            src={previewUrl}
            className="w-full h-full border-0"
            title={original_name || 'Document Preview'}
            sandbox={sandbox}
            onLoad={handleIframeLoad}
          />
        </div>
      );
    }

    // Fallback for unsupported preview types
    setLoading(false);
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center border rounded-lg bg-muted/20">
        <FileText className="w-16 h-16 text-muted-foreground mb-4" />
        <h3 className="font-semibold text-lg mb-2">{original_name}</h3>
        <p className="text-sm text-muted-foreground mb-6">
          Preview is not available for this file type.
        </p>
        <Button asChild>
          <a href={downloadUrl} download>
            <Download className="w-4 h-4 mr-2" /> Download File
          </a>
        </Button>
      </div>
    );
  };

  return (
<<<<<<< HEAD
    <div className={`relative w-full h-full rounded-lg overflow-hidden flex flex-col bg-slate-100 ${className}`}>
      {loading && mime_type !== 'application/pdf' && (
=======
    <div className={`relative w-full h-full rounded-lg overflow-hidden flex flex-col bg-muted ${className}`}>
      {loading && (
>>>>>>> origin/biswajit
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm z-10">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      )}
      {renderContent()}
    </div>
  );
}
<<<<<<< HEAD

function DocxPreviewContent({ downloadUrl, setLoading }: { downloadUrl: string; setLoading: (loading: boolean) => void }) {
  const [htmlContent, setHtmlContent] = useState<string | null>(null);
  const [useIframe, setUseIframe] = useState<boolean>(false);
  const [docxError, setDocxError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    fetch(`${downloadUrl}?preview=true&format=pdf&t=${Date.now()}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(text || `Preview unavailable (HTTP ${res.status}). Please click "Generate Document" to create it.`);
        }
        const contentType = res.headers.get('Content-Type') || '';
        if (contentType.includes('application/pdf')) {
          setUseIframe(true);
          setLoading(false);
          return null;
        }
        if (contentType.includes('application/json') || contentType.includes('text/html')) {
          throw new Error('Document file buffer is invalid or missing. Please click "Generate Document" to regenerate.');
        }
        return res.arrayBuffer();
      })
      .then(async (arrayBuffer) => {
        if (!arrayBuffer || !isMounted) return;
        
        const bytes = new Uint8Array(arrayBuffer);
        // Check for PDF signature (%PDF -> 0x25 0x50 0x44 0x46)
        if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
          if (isMounted) {
            setUseIframe(true);
            setLoading(false);
          }
          return;
        }

        // Check for valid DOCX / ZIP signature (PK -> 0x50 0x4B)
        if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4B) {
          if (isMounted) {
            setDocxError('Document is updating or invalid. Please click "Regenerate Document" to refresh.');
            setLoading(false);
          }
          return;
        }

        try {
          const result = await mammoth.convertToHtml({ arrayBuffer });
          if (isMounted) {
            setHtmlContent(result.value);
          }
        } catch (err: any) {
          if (isMounted) {
            setDocxError(err.message || 'Failed to render document preview');
          }
        } finally {
          if (isMounted) setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setDocxError(err.message);
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [downloadUrl]);

  if (useIframe) {
    return (
      <div className="w-full h-full p-2 md:p-4 bg-slate-100 flex flex-col items-center overflow-hidden">
        <iframe
          src={`${downloadUrl}?preview=true&format=pdf#toolbar=0&navpanes=0&scrollbar=0`}
          className="w-full max-w-5xl bg-white shadow-xl rounded-sm border border-slate-200 flex-1 mb-8"
          onLoad={() => setLoading(false)}
        />
      </div>
    );
  }

  if (docxError) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center bg-white rounded shadow border max-w-md my-auto mx-auto">
        <p className="text-sm text-rose-500 font-semibold mb-2">Preview Error</p>
        <p className="text-xs text-slate-600">{docxError}</p>
      </div>
    );
  }

  return (
    <div className="w-full h-full p-4 md:p-8 bg-slate-100 overflow-y-auto flex justify-center">
      <div
        className="w-full max-w-4xl bg-white p-8 md:p-12 shadow-lg border border-slate-200 text-slate-900 rounded-sm prose prose-slate max-w-none text-sm leading-relaxed"
        dangerouslySetInnerHTML={{ __html: htmlContent || '<p className="text-slate-400 italic">Rendering document preview…</p>' }}
      />
    </div>
  );
}
=======
>>>>>>> origin/biswajit
