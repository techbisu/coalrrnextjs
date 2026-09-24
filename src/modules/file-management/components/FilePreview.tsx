'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Loader2, FileText, Download } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import mammoth from 'mammoth';
import DOMPurify from 'isomorphic-dompurify';


interface FilePreviewProps {
  file_id: string;
  mime_type: string;
  original_name: string;
  className?: string;
}

export function FilePreview({ file_id, mime_type, original_name, className = '' }: FilePreviewProps) {
  const [loading, setLoading] = useState(true);
  const downloadUrl = `/api/files/${file_id}/download`;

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

    if (mime_type === 'application/pdf') {
      return (
        <div className="w-full h-full flex flex-col items-center bg-white overflow-hidden">
          <iframe 
            src={`${downloadUrl}#toolbar=0&navpanes=0&scrollbar=0`} 
            className="w-full h-full border-0"
            onLoad={() => setLoading(false)}
          />
        </div>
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



    if (mime_type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || mime_type === 'application/msword') {
      return <DocxPreviewContent downloadUrl={downloadUrl} setLoading={setLoading} />;
    }


    // Fallback for unsupported preview types (DOCX, ZIP, etc)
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
    <div className={`relative w-full h-full rounded-lg overflow-hidden flex flex-col bg-muted ${className}`}>
      {loading && mime_type !== 'application/pdf' && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm z-10">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      )}
      {renderContent()}
    </div>
  );
}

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
      <div className="w-full h-full p-2 md:p-4 bg-muted flex flex-col items-center overflow-hidden">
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
        <p className="text-sm text-destructive font-semibold mb-2">Preview Error</p>
        <p className="text-xs text-muted-foreground">{docxError}</p>
      </div>
    );
  }

  return (
    <div className="w-full h-full p-4 md:p-8 bg-muted overflow-y-auto flex justify-center">
      <div
        className="w-full max-w-4xl bg-white p-8 md:p-12 shadow-lg border border-border text-foreground rounded-sm prose prose-slate max-w-none text-sm leading-relaxed"
        dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(
            htmlContent || '<p class="text-muted-foreground italic">Rendering document preview…</p>',
            {
              USE_PROFILES: { html: true },
              FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'form'],
              FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'style'],
            },
          ),
        }}
      />
    </div>
  );
}
