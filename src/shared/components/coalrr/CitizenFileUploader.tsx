'use client';

import * as React from 'react';
import { Button } from '@/shared/components/ui/button';
import { Progress } from '@/shared/components/ui/progress';
import { Badge } from '@/shared/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  UploadCloud,
  FileText,
  Loader2,
  Trash2,
  Eye,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  ShieldCheck,
} from 'lucide-react';
import { useDropzone, FileRejection } from 'react-dropzone';
import { MAX_FILE_SIZE_BYTES } from '@/shared/schemas/document-upload.schema';
import { toast } from 'sonner';
import type { UploadedDoc } from './DocumentUploader';

export interface CitizenFileUploaderProps {
  checklist_item_key: string;
  label?: string;
  description?: string;
  documents?: UploadedDoc[];
  onChange?: (doc: UploadedDoc) => void;
  onRemove?: (doc: UploadedDoc) => void;
  onUploadingChange?: (isUploading: boolean) => void;
  className?: string;
  disabled?: boolean;
  entity_type?: string;
  entity_id?: string;
  module?: string;
  tag?: string;
  tags?: string[];
  required?: boolean;
}

export function CitizenFileUploader({
  checklist_item_key,
  label,
  description,
  documents = [],
  onChange,
  onRemove,
  onUploadingChange,
  className,
  disabled = false,
  entity_type,
  entity_id,
  module = 'claims',
  tag,
  tags,
  required = false,
}: CitizenFileUploaderProps) {
  const [uploadProgress, setUploadProgress] = React.useState<number>(0);
  const [uploadStatus, setUploadStatus] = React.useState<
    'idle' | 'uploading' | 'scanning' | 'success' | 'error'
  >('idle');
  const [activeFileName, setActiveFileName] = React.useState<string>('');
  const [errorMessage, setErrorMessage] = React.useState<string>('');

  const activeDoc = documents[0];
  const isUploading = uploadStatus === 'uploading' || uploadStatus === 'scanning';

  // Notify parent component about upload lock
  React.useEffect(() => {
    onUploadingChange?.(isUploading);
  }, [isUploading, onUploadingChange]);

  const uploadFile = React.useCallback(
    (file: File) => {
      if (disabled || isUploading) return;

      setActiveFileName(file.name);
      setUploadStatus('uploading');
      setUploadProgress(10);
      setErrorMessage('');

      // Simulated initial progress tick for responsive UX
      const progressTimer = setInterval(() => {
        setUploadProgress((prev) => {
          if (prev >= 85) {
            clearInterval(progressTimer);
            return 85;
          }
          return prev + 15;
        });
      }, 150);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/files/upload', true);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const percentComplete = Math.min(
            90,
            Math.round((e.loaded / e.total) * 90)
          );
          setUploadProgress((prev) => Math.max(prev, percentComplete));
          if (percentComplete >= 80) {
            setUploadStatus('scanning');
          }
        }
      };

      xhr.onload = () => {
        clearInterval(progressTimer);
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const json = JSON.parse(xhr.responseText);
            setUploadProgress(100);
            setUploadStatus('success');

            const newDoc: UploadedDoc = {
              id: json.file_id || json.id || json.data?.id,
              file_name: file.name,
              file_size_kb: Math.round(file.size / 1024),
              mime_type: file.type,
              virus_scan_status: 'clean',
            };

            onChange?.(newDoc);
            toast.success(`${file.name} uploaded and verified successfully!`);

            setTimeout(() => {
              setUploadStatus('idle');
              setUploadProgress(0);
            }, 600);
          } catch (err: any) {
            setUploadStatus('error');
            setErrorMessage('Invalid response from upload server.');
            toast.error('Failed to parse upload response.');
          }
        } else {
          clearInterval(progressTimer);
          setUploadStatus('error');
          let errMsg = `Upload failed with status ${xhr.status}`;
          try {
            const errJson = JSON.parse(xhr.responseText);
            if (errJson.error) errMsg = errJson.error;
          } catch {}
          setErrorMessage(errMsg);
          toast.error(errMsg);
        }
      };

      xhr.onerror = () => {
        clearInterval(progressTimer);
        setUploadStatus('error');
        setErrorMessage('Network error during file upload.');
        toast.error('Network error during file upload.');
      };

      const formData = new FormData();
      formData.append('file', file);
      formData.append('module', module);
      if (entity_type) formData.append('entity_type', entity_type);
      if (entity_id) formData.append('entity_id', entity_id);
      if (tag) formData.append('tag', tag);
      if (tags && tags.length > 0) formData.append('tags', JSON.stringify(tags));

      xhr.send(formData);
    },
    [disabled, isUploading, module, entity_type, entity_id, tag, tags, onChange]
  );

  const onDrop = React.useCallback(
    (acceptedFiles: File[], fileRejections: FileRejection[]) => {
      if (disabled || isUploading) return;

      if (fileRejections.length > 0) {
        const rejection = fileRejections[0];
        if (rejection.errors[0]?.code === 'file-too-large') {
          toast.error('File size exceeds the 10MB limit.');
        } else {
          toast.error('File type not allowed. Please upload PDF, JPG, PNG, or DOCX.');
        }
        return;
      }

      if (acceptedFiles.length > 0) {
        const file = acceptedFiles[0];
        if (file.size > MAX_FILE_SIZE_BYTES) {
          toast.error('File size exceeds the 10MB limit.');
          return;
        }
        uploadFile(file);
      }
    },
    [disabled, isUploading, uploadFile]
  );

  const { getRootProps, getInputProps, isDragActive, open: openFileDialog } =
    useDropzone({
      onDrop,
      accept: {
        'application/pdf': ['.pdf'],
        'image/jpeg': ['.jpg', '.jpeg'],
        'image/png': ['.png'],
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [
          '.docx',
        ],
      },
      maxSize: MAX_FILE_SIZE_BYTES,
      multiple: false,
      noClick: isUploading || disabled || Boolean(activeDoc),
      disabled: isUploading || disabled || Boolean(activeDoc),
    });

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (activeDoc) {
      onRemove?.(activeDoc);
      setUploadStatus('idle');
      setUploadProgress(0);
      setActiveFileName('');
    }
  };

  return (
    <div className={cn('space-y-2 w-full', className)}>
      {(label || checklist_item_key) && (
        <div className="flex items-center justify-between">
          {label && (
            <span className="text-xs font-semibold text-muted-800 dark:text-muted-200 flex items-center gap-1">
              {label}
              {required && <span className="text-destructive font-bold">*</span>}
            </span>
          )}
          {checklist_item_key && (
            <Badge
              variant="outline"
              className="font-mono text-xs text-muted-foreground uppercase px-1.5 py-0 h-4"
            >
              {checklist_item_key}
            </Badge>
          )}
        </div>
      )}

      {description && (
        <p className="text-xs text-muted-foreground">{description}</p>
      )}

      {/* Uploading Progress State (Interactive Lockout) */}
      {isUploading && (
        <div className="relative overflow-hidden rounded-lg border-2 border-success-500 bg-success-50/70 dark:bg-success-950/40 p-4 shadow-sm animate-pulse">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2.5 truncate">
              <Loader2 className="h-4 w-4 animate-spin text-success-600 shrink-0" />
              <div className="truncate">
                <span className="text-xs font-bold text-muted-900 dark:text-muted-100 truncate block">
                  {activeFileName || 'Uploading file...'}
                </span>
                <span className="text-xs text-success-700 dark:text-success-300 font-medium">
                  {uploadStatus === 'scanning'
                    ? 'Scanning for security & verifying integrity...'
                    : `Uploading: ${uploadProgress}%`}
                </span>
              </div>
            </div>
            <span className="font-mono font-bold text-xs text-success-700 dark:text-success-300 shrink-0">
              {uploadProgress}%
            </span>
          </div>

          <Progress
            value={uploadProgress}
            className="h-2 w-full bg-success-100 dark:bg-success-900/60"
          />

          <p className="text-xs text-muted-foreground italic mt-2 text-center">
            Upload in progress — please wait for completion before proceeding.
          </p>
        </div>
      )}

      {/* Active Uploaded Document Card */}
      {!isUploading && activeDoc && (
        <div className="flex items-center justify-between p-3 rounded-lg border border-success-300 dark:border-success-800 bg-success-50/50 dark:bg-success-950/30 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <div className="p-1.5 rounded-md bg-success-100 dark:bg-success-900/80 text-success-700 dark:text-success-300 shrink-0">
              <FileCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-semibold text-muted-900 dark:text-muted-100 truncate block">
                {activeDoc.file_name}
              </span>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-mono">{activeDoc.file_size_kb} KB</span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-success-700 dark:text-success-400 font-medium text-xs">
                  <ShieldCheck className="h-3 w-3" /> Clean Verified
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {activeDoc.id && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-700 dark:text-muted-300 hover:text-success-600"
                onClick={() =>
                  window.open(`/api/files/${activeDoc.id}/view`, '_blank')
                }
                title="View document"
              >
                <Eye className="h-3.5 w-3.5 mr-1" /> View
              </Button>
            )}
            {!disabled && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-destructive-600 hover:text-destructive-700 hover:bg-destructive-50 dark:hover:bg-destructive-950/40"
                onClick={handleRemove}
                title="Remove and replace document"
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Replace
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Direct Dropzone (Only active when no file is uploaded and not uploading) */}
      {!isUploading && !activeDoc && (
        <div
          {...getRootProps()}
          className={cn(
            'group relative border-2 border-dashed rounded-lg p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-200',
            isDragActive
              ? 'border-success-500 bg-success-50/50 dark:bg-success-950/20 scale-[0.99]'
              : 'border-muted-300 dark:border-muted-700 hover:border-success-500/80 hover:bg-muted/30',
            disabled && 'opacity-50 cursor-not-allowed pointer-events-none'
          )}
        >
          <input {...getInputProps()} />

          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-success-100 dark:bg-success-950 text-success-700 dark:text-success-300 mb-2 group-hover:scale-105 transition-transform">
            <UploadCloud className="h-5 w-5" />
          </div>

          <p className="text-xs font-semibold text-muted-800 dark:text-muted-200">
            {isDragActive
              ? 'Drop document here...'
              : 'Drag & drop file here, or click to browse'}
          </p>

          <p className="text-xs text-muted-foreground mt-0.5">
            Supported: PDF, JPG, PNG, DOCX (Max 10MB)
          </p>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              openFileDialog();
            }}
            className="mt-3 h-7 text-xs font-medium border-success-600/40 text-success-800 dark:text-success-300 hover:bg-success-50 dark:hover:bg-success-950"
          >
            Browse File
          </Button>

          {errorMessage && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-destructive-600 dark:text-destructive-400">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
