'use client';

import React, { useState, useRef, useId, useEffect, useCallback } from 'react';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { Progress } from '@/shared/components/ui/progress';
import { UploadCloud, X, Loader2, CheckCircle2, Tag, Paperclip, Download, Eye } from 'lucide-react';
import { uploadFileAction } from '../actions';

export interface AttachedFileMeta {
  attachment_id?: string;
  file_id: string;
  file_name: string;
  file_size_kb?: number;
  mime_type?: string;
  tags?: string[];
  entry_ts?: string;
}

export interface FileUploaderProps {
  module: string;
  entity_type?: string;
  entity_id?: string;
  tag?: string;
  tags?: string[];
  fileId?: string;
  fileIds?: string[];
  multiple?: boolean;
  maxFiles?: number;
  maxSizeMb?: number;
  accept?: string;
  className?: string;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  showExisting?: boolean;
  onUploadComplete?: (fileIds: string[]) => void;
  onRemove?: (fileId: string) => void;
}

export function FileUploader({
  module,
  entity_type,
  entity_id,
  tag,
  tags,
  fileId,
  fileIds,
  multiple = false,
  maxFiles = 10,
  maxSizeMb = 10,
  accept,
  className = '',
  label,
  compact = false,
  disabled = false,
  showExisting = true,
  onUploadComplete,
  onRemove,
}: FileUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [files, setFiles] = useState<File[]>([]);
  const [lastUploadedCount, setLastUploadedCount] = useState<number | null>(null);
  const [existingAttachments, setExistingAttachments] = useState<AttachedFileMeta[]>([]);
  const [loadingAttachments, setLoadingAttachments] = useState(false);

  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const effectiveTags = (tags && tags.length > 0) ? tags : tag ? [tag] : [];

  const explicitFileIds = React.useMemo(() => {
    if (fileIds && fileIds.length > 0) return fileIds;
    if (fileId) return [fileId];
    return [];
  }, [fileId, fileIds]);

  const fetchExisting = useCallback(async () => {
    if (!showExisting || !entity_type || !entity_id || entity_id.startsWith('draft-')) {
      return;
    }
    try {
      setLoadingAttachments(true);
      const res = await fetch(`/api/files/entity/${entity_type}/${entity_id}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setExistingAttachments(json.data);
        }
      }
    } catch {
      // Non-fatal if fetch fails or offline
    } finally {
      setLoadingAttachments(false);
    }
  }, [showExisting, entity_type, entity_id]);

  useEffect(() => {
    fetchExisting();
  }, [fetchExisting]);

  const displayedAttachments: AttachedFileMeta[] = React.useMemo(() => {
    if (!multiple && fileId !== undefined && !fileId) {
      return [];
    }

    let list = existingAttachments;
    if (effectiveTags.length > 0 && existingAttachments.length > 0) {
      list = existingAttachments.filter((a) =>
        a.tags && a.tags.length > 0
          ? a.tags.some((t) => effectiveTags.includes(t))
          : true
      );
    }

    const existingFileIdSet = new Set(list.map((a) => a.file_id));
    for (const fid of explicitFileIds) {
      if (fid && !existingFileIdSet.has(fid)) {
        list = [
          ...list,
          {
            file_id: fid,
            file_name: label ? `${label}` : 'Attached Document',
            tags: effectiveTags,
          },
        ];
        existingFileIdSet.add(fid);
      }
    }
    return list;
  }, [existingAttachments, effectiveTags, explicitFileIds, label, multiple, fileId]);

  const filterFiles = (rawFiles: File[]): File[] => {
    const valid: File[] = [];
    const maxBytes = maxSizeMb * 1024 * 1024;

    for (const f of rawFiles) {
      if (f.size > maxBytes) {
        alert(`File "${f.name}" exceeds the maximum size limit of ${maxSizeMb}MB.`);
        continue;
      }
      valid.push(f);
    }
    return valid;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (uploading || disabled) return;
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFiles = filterFiles(Array.from(e.dataTransfer.files));
      if (droppedFiles.length === 0) return;
      setLastUploadedCount(null);
      setFiles((prev) => multiple ? [...prev, ...droppedFiles].slice(0, maxFiles) : [droppedFiles[0]]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selected = filterFiles(Array.from(e.target.files));
      if (selected.length === 0) return;
      setLastUploadedCount(null);
      setFiles((prev) => multiple ? [...prev, ...selected].slice(0, maxFiles) : [selected[0]]);
    }
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const handleUpload = async () => {
    if (files.length === 0 || uploading || disabled) return;
    setUploading(true);
    setProgress(15);
    
    try {
      const uploadedIds: string[] = [];
      const total = files.length;
      
      for (let i = 0; i < total; i++) {
        const file = files[i];
        const formData = new FormData();
        formData.append('file', file);
        formData.append('module', module);
        if (entity_type) formData.append('entity_type', entity_type);
        if (entity_id) formData.append('entity_id', entity_id);

        if (effectiveTags.length > 0) {
          formData.append('tags', JSON.stringify(effectiveTags));
          formData.append('tag', effectiveTags[0]);
        }

        const currentPct = Math.round(((i + 0.3) / total) * 100);
        setProgress(currentPct);

        const res = await uploadFileAction(formData);
        
        if (!res.success) throw new Error(res.error || 'Upload failed');
        const fid = res.fileRecord?.id as string;
        uploadedIds.push(fid);

        if (res.fileRecord) {
          const newAtt: AttachedFileMeta = {
            file_id: fid,
            file_name: res.fileRecord.original_name || file.name,
            file_size_kb: Math.round(file.size / 1024),
            mime_type: res.fileRecord.mime_type || file.type,
            tags: effectiveTags,
            entry_ts: new Date().toISOString(),
          };
          setExistingAttachments((prev) => {
            const filtered = prev.filter((a) => a.file_id !== fid);
            return multiple ? [...filtered, newAtt] : [newAtt];
          });
        }

        setProgress(Math.round(((i + 1) / total) * 100));
      }
      
      setLastUploadedCount(uploadedIds.length);
      setFiles([]);
      fetchExisting();
      if (onUploadComplete) onUploadComplete(uploadedIds);
      
    } catch (error: any) {
      console.error(error);
      alert(error.message || 'Upload failed');
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const isInteractiveDisabled = uploading || disabled;

  return (
    <div className={`w-full space-y-3 ${className}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {label && (
          <span className="text-xs font-semibold text-foreground">{label}</span>
        )}
        {effectiveTags.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
              <Tag className="w-3 h-3 text-primary/70" /> Tag:
            </span>
            {effectiveTags.map((t) => (
              <Badge key={t} variant="secondary" className="font-mono text-[10px] tracking-wide">
                {t}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div 
        onDragOver={(e) => { e.preventDefault(); if (!isInteractiveDisabled) setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-lg text-center transition-colors ${
          compact ? 'p-4' : 'p-8'
        } ${
          isInteractiveDisabled ? 'opacity-50 pointer-events-none cursor-not-allowed bg-muted/20' :
          isDragging ? 'border-primary bg-primary/10' : 'border-muted-foreground/25 hover:border-primary/50'
        }`}
      >
        <UploadCloud className={`${compact ? 'w-6 h-6 mb-2' : 'w-10 h-10 mb-4'} mx-auto text-muted-foreground`} />
        <p className={`${compact ? 'text-xs' : 'text-sm'} text-muted-foreground mb-2`}>
          Drag and drop your files here, or click to select
        </p>
        {accept && (
          <p className="text-[11px] text-muted-foreground/80 mb-2">
            Accepted: {accept} (max {maxSizeMb}MB)
          </p>
        )}
        <input 
          ref={inputRef}
          type="file" 
          disabled={isInteractiveDisabled}
          multiple={multiple} 
          accept={accept}
          className="hidden" 
          id={inputId} 
          onChange={handleFileChange} 
        />
        <Button 
          type="button"
          variant="secondary" 
          size={compact ? 'sm' : 'default'}
          disabled={isInteractiveDisabled} 
          onClick={() => inputRef.current?.click()}
        >
          Select {multiple ? 'Files' : 'File'}
        </Button>
      </div>

      {uploading && (
        <div className="space-y-1.5 p-3 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40">
          <div className="flex justify-between text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <span className="flex items-center gap-1.5">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Uploading {files.length} file(s)...
            </span>
            <span className="font-mono">{progress}%</span>
          </div>
          <Progress value={progress} className="h-2 w-full bg-emerald-100" />
          <p className="text-[10px] text-muted-foreground italic text-center">
            Upload in progress — mapping file attachment and recording document tags...
          </p>
        </div>
      )}

      {lastUploadedCount !== null && lastUploadedCount > 0 && !uploading && files.length === 0 && (
        <div className="flex items-center gap-2 p-2.5 rounded-md border border-success/30 bg-success-soft text-success text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{lastUploadedCount} file{lastUploadedCount === 1 ? '' : 's'} uploaded & attached successfully.</span>
        </div>
      )}

      {files.length > 0 && !uploading && (
        <div className="space-y-2">
          {files.map((f, i) => (
            <div key={i} className="flex items-center justify-between p-2 border rounded-md text-xs sm:text-sm">
              <span className="truncate max-w-[200px] sm:max-w-xs">{f.name}</span>
              <span className="text-[11px] text-muted-foreground font-mono">
                {(f.size / (1024 * 1024)).toFixed(2)} MB
              </span>
              <Button 
                type="button"
                variant="ghost" 
                size="icon" 
                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                aria-label="Remove uploaded file" 
                title="Remove uploaded file" 
                onClick={() => setFiles(files.filter((_, idx) => idx !== i))}
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))}
          <Button type="button" size={compact ? 'sm' : 'default'} className="w-full" onClick={handleUpload} disabled={isInteractiveDisabled}>
            {uploading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            Upload {files.length} {files.length === 1 ? 'file' : 'files'}
          </Button>
        </div>
      )}

      {showExisting && displayedAttachments.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="flex items-center gap-1 font-medium text-foreground">
              <Paperclip className="w-3.5 h-3.5 text-primary" />
              Attached Records ({displayedAttachments.length})
            </span>
            {loadingAttachments && <Loader2 className="w-3 h-3 animate-spin" />}
          </div>
          <div className="border rounded-md divide-y text-xs bg-muted/10">
            {displayedAttachments.map((att) => (
              <div key={att.file_id || att.attachment_id} className="flex items-center justify-between p-2 hover:bg-muted/30 transition-colors">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium text-foreground truncate max-w-[160px] sm:max-w-xs">{att.file_name}</span>
                  {att.tags && att.tags.length > 0 && (
                    <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                      {att.tags[0]}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0 ml-2">
                  <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-primary" asChild title="View / Preview">
                    <a href={`/api/files/${att.file_id}/download`} target="_blank" rel="noreferrer">
                      <Eye className="w-3.5 h-3.5 text-primary" />
                    </a>
                  </Button>
                  <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" asChild title="Download">
                    <a href={`/api/files/${att.file_id}/download`} download>
                      <Download className="w-3 h-3" />
                    </a>
                  </Button>
                  {onRemove && !disabled && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground hover:text-destructive"
                      type="button"
                      title="Remove attachment"
                      onClick={() => {
                        setExistingAttachments((prev) => prev.filter((a) => a.file_id !== att.file_id));
                        onRemove(att.file_id);
                      }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}