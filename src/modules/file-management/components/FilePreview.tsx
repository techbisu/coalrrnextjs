'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2, FileText, Download, RefreshCw, ExternalLink, AlertCircle } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/lib/utils';
import { filePreviewConfig } from '@/core/config/file-preview.config';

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
  className,
  sandbox,
}: FilePreviewProps) {
  const isImage = mime_type.startsWith('image/');
  const isVideo = mime_type.startsWith('video/');
  const isDoc = filePreviewConfig.documentMimeTypes.includes(mime_type);
  const isSupportedPreview = isImage || isVideo || isDoc;

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loading, setLoading] = useState(isSupportedPreview);
  const [previewError, setPreviewError] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const downloadUrl = `/api/files/${file_id}/download`;
  const previewUrl = `${downloadUrl}?preview=true&k=${reloadKey}`;
  const mediaSrc = reloadKey > 0 ? `${downloadUrl}?k=${reloadKey}` : downloadUrl;

  // Reset loading/error states when source changes and guard against stalled previews
  useEffect(() => {
    if (!isSupportedPreview) {
      setLoading(false);
      setPreviewError(false);
      return;
    }

    setLoading(true);
    setPreviewError(false);

    const timeoutId = window.setTimeout(() => {
      setLoading(false);
    }, filePreviewConfig.loadTimeoutMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [file_id, mime_type, reloadKey, isSupportedPreview]);

  // Probe status header on mount or fileId change to check if background regeneration is running
  useEffect(() => {
    let isMounted = true;
    setIsRegenerating(false);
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
  }, [downloadUrl, isDoc, reloadKey]);

  const handlePreviewLoad = useCallback(() => {
    setLoading(false);
    setPreviewError(false);
  }, []);

  const handlePreviewError = useCallback(() => {
    setLoading(false);
    setPreviewError(true);
  }, []);

  const handleRetry = useCallback(() => {
    setPreviewError(false);
    setLoading(true);
    setReloadKey((prev) => prev + 1);
  }, []);

  // ReactDOM does not bind non-delegated "error" listeners on <iframe>; attach directly to catch non-bubbling errors
  useEffect(() => {
    const iframeEl = iframeRef.current;
    if (!iframeEl || !isDoc || previewError) return;

    iframeEl.addEventListener('error', handlePreviewError);
    return () => {
      iframeEl.removeEventListener('error', handlePreviewError);
    };
  }, [file_id, isDoc, previewError, reloadKey, handlePreviewError]);

  const renderPreviewFailure = () => (
    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-card text-card-foreground">
      <div className="mb-4 rounded-full bg-destructive/10 p-3 text-destructive">
        <AlertCircle className="w-8 h-8" />
      </div>
      <h3 className="font-semibold text-base mb-1">{original_name || 'Document Preview'}</h3>
      <p className="text-sm text-muted-foreground mb-5 max-w-sm">
        Unable to display the preview inline. You can retry loading, open it in a new tab, or download the file.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
          <RefreshCw className="w-4 h-4 mr-2" />
          Retry
        </Button>
        <Button type="button" variant="outline" size="sm" asChild>
          <a href={previewUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="w-4 h-4 mr-2" />
            Open in New Tab
          </a>
        </Button>
        <Button type="button" size="sm" asChild>
          <a href={downloadUrl} download>
            <Download className="w-4 h-4 mr-2" />
            Download
          </a>
        </Button>
      </div>
    </div>
  );

  const renderContent = () => {
    if (previewError) {
      return renderPreviewFailure();
    }

    if (isImage) {
      return (
        <img
          key={reloadKey}
          src={mediaSrc}
          alt={original_name}
          className="max-w-full max-h-full object-contain m-auto"
          onLoad={handlePreviewLoad}
          onError={handlePreviewError}
        />
      );
    }

    if (isVideo) {
      return (
        <video
          key={reloadKey}
          controls
          className="max-w-full max-h-full m-auto"
          onLoadedData={handlePreviewLoad}
          onError={handlePreviewError}
        >
          <source src={mediaSrc} type={mime_type} />
        </video>
      );
    }

    if (isDoc) {
      return (
        <div className="relative w-full h-full flex flex-col items-center bg-card text-card-foreground overflow-hidden">
          {isRegenerating && (
            <div className="absolute top-3 right-3 z-20 flex items-center gap-2 px-3 py-1.5 bg-warning-500 text-muted-950 text-xs font-semibold rounded-full shadow-md backdrop-blur-sm animate-pulse">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Updating document in background...</span>
            </div>
          )}
          <iframe
            ref={iframeRef}
            key={reloadKey}
            src={previewUrl}
            className="w-full h-full border-0"
            title={original_name || 'Document Preview'}
            sandbox={sandbox}
            onLoad={handlePreviewLoad}
            onError={handlePreviewError}
          />
        </div>
      );
    }

    // Fallback for unsupported preview types
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 text-center border rounded-lg bg-muted/20 m-4">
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
    <div
      className={cn(
        'relative w-full h-full rounded-lg overflow-hidden flex flex-col bg-card text-card-foreground',
        className,
      )}
    >
      {isSupportedPreview && loading && !previewError && (
        <div
          data-testid="file-preview-loading"
          className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm z-10"
        >
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      )}
      {renderContent()}
    </div>
  );
}
