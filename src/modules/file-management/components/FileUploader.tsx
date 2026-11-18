'use client';

import React, { useState } from 'react';
import { Button } from '@/shared/components/ui/button';
import { Progress } from '@/shared/components/ui/progress';
import { UploadCloud, X, Loader2 } from 'lucide-react';
import { uploadFileAction } from '../actions';

interface FileUploaderProps {
  module: string;
  entity_type?: string;
  entity_id?: string;
  multiple?: boolean;
  maxFiles?: number;
  onUploadComplete?: (fileIds: string[]) => void;
}

export function FileUploader({ module, entity_type, entity_id, multiple = false, maxFiles = 10, onUploadComplete }: FileUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [files, setFiles] = useState<File[]>([]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (uploading) return;
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFiles = Array.from(e.dataTransfer.files);
      setFiles((prev) => multiple ? [...prev, ...droppedFiles].slice(0, maxFiles) : [droppedFiles[0]]);
    }
  };

  const handleUpload = async () => {
    if (files.length === 0 || uploading) return;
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

        const currentPct = Math.round(((i + 0.3) / total) * 100);
        setProgress(currentPct);

        const res = await uploadFileAction(formData);
        
        if (!res.success) throw new Error(res.error || 'Upload failed');
        uploadedIds.push(res.fileRecord?.id as string);

        setProgress(Math.round(((i + 1) / total) * 100));
      }
      
      setFiles([]);
      if (onUploadComplete) onUploadComplete(uploadedIds);
      
    } catch (error: any) {
      console.error(error);
      alert(error.message || 'Upload failed');
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  return (
    <div className="w-full space-y-3">
      <div 
        onDragOver={(e) => { e.preventDefault(); if (!uploading) setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
          uploading ? 'opacity-50 pointer-events-none cursor-not-allowed bg-muted/20' :
          isDragging ? 'border-primary bg-primary/10' : 'border-muted-foreground/25 hover:border-primary/50'
        }`}
      >
        <UploadCloud className="w-10 h-10 mx-auto text-muted-foreground mb-4" />
        <p className="text-sm text-muted-foreground mb-2">
          Drag and drop your files here, or click to select
        </p>
        <input 
          type="file" 
          disabled={uploading}
          multiple={multiple} 
          className="hidden" 
          id="file-upload" 
          onChange={(e) => {
            if (e.target.files) {
              const selected = Array.from(e.target.files);
              setFiles((prev) => multiple ? [...prev, ...selected].slice(0, maxFiles) : [selected[0]]);
            }
          }} 
        />
        <Button variant="secondary" disabled={uploading} onClick={() => document.getElementById('file-upload')?.click()}>
          Select Files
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
            Upload in progress — please wait for completion before proceeding.
          </p>
        </div>
      )}

      {files.length > 0 && !uploading && (
        <div className="space-y-2">
          {files.map((f, i) => (
            <div key={i} className="flex items-center justify-between p-2 border rounded-md text-sm">
              <span className="truncate">{f.name}</span>
              <Button 
                variant="ghost" 
                size="icon" 
                aria-label="Remove uploaded file" 
                title="Remove uploaded file" 
                onClick={() => setFiles(files.filter((_, idx) => idx !== i))}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          ))}
          <Button className="w-full" onClick={handleUpload} disabled={uploading}>
            {uploading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            Upload {files.length} {files.length === 1 ? 'file' : 'files'}
          </Button>
        </div>
      )}
    </div>
  );
}
