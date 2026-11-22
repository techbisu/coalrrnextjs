'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Folder,
  FolderOpen,
  FolderTree,
  FileText,
  ChevronRight,
  ChevronDown,
  Search,
  BookOpen,
  ShieldCheck,
  Layers,
  FileCode,
  Compass,
  Sparkles,
} from 'lucide-react';
import { Input } from '@/shared/components/ui/input';
import { Badge } from '@/shared/components/ui/badge';
import type { DocItem, DocFolder } from '@/lib/docs/docReader';

interface DocSidebarProps {
  tree: { files: DocItem[]; subfolders: DocFolder[] };
  allDocsCount: number;
  onSelectDoc?: () => void;
  basePath?: string;
  brandFooterText?: string;
}

export function DocSidebar({
  tree,
  allDocsCount,
  onSelectDoc,
  basePath = '/docs',
  brandFooterText = 'COALRR Framework',
}: DocSidebarProps) {
  const pathname = usePathname();
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  // Manual user toggles only — folder expansion is DERIVED (override ?? active-path
  // auto-expand), so there is no effect syncing derived state (no cascading renders).
  const [manualOverrides, setManualOverrides] = React.useState<Record<string, boolean>>({
    architecture: true,
  });

  const basePrefix = basePath.endsWith('/') ? basePath : `${basePath}/`;

  // Auto-expand every folder on the active doc's path so the selection is always visible.
  let activeSlug = '';
  if (pathname.startsWith(basePrefix)) {
    const raw = pathname.slice(basePrefix.length);
    try {
      activeSlug = decodeURIComponent(raw);
    } catch {
      activeSlug = raw;
    }
  }
  const autoExpandPaths = React.useMemo(() => {
    const set = new Set<string>();
    if (!activeSlug) return set;
    const walk = (folders: DocFolder[]) => {
      for (const f of folders) {
        if (activeSlug.startsWith(f.slugPath + '/')) {
          set.add(f.slugPath);
          walk(f.subfolders);
        }
      }
    };
    walk(tree.subfolders);
    return set;
  }, [activeSlug, tree.subfolders]);

  const isFolderExpanded = (slugPath: string) => manualOverrides[slugPath] ?? autoExpandPaths.has(slugPath);


  // Bring the active link into view on doc change (respects reduced motion).
  React.useEffect(() => {
    if (!activeSlug) return;
    const container = scrollRef.current;
    if (!container) return;
    const raf = requestAnimationFrame(() => {
      const el = container.querySelector('[data-active-doc="true"]');
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [activeSlug]);

  const toggleFolder = (path: string) => {
    setManualOverrides((prev) => ({
      ...prev,
      [path]: !(prev[path] ?? autoExpandPaths.has(path)),
    }));
  };

  const isSearching = searchQuery.trim().length > 0;
  const filterQuery = searchQuery.toLowerCase();

  const filterFiles = (files: DocItem[]) =>
    files.filter(
      (f) =>
        f.title.toLowerCase().includes(filterQuery) ||
        f.relativePath.toLowerCase().includes(filterQuery)
    );

  const filterFolder = (folder: DocFolder): DocFolder | null => {
    const matchingFiles = filterFiles(folder.files);
    const matchingSubfolders = folder.subfolders
      .map(filterFolder)
      .filter((sf): sf is DocFolder => sf !== null);

    if (matchingFiles.length > 0 || matchingSubfolders.length > 0) {
      return {
        ...folder,
        files: matchingFiles,
        subfolders: matchingSubfolders,
      };
    }
    return null;
  };

  const rootFiles = filterFiles(tree.files);
  const rootSubfolders = isSearching
    ? tree.subfolders.map(filterFolder).filter((sf): sf is DocFolder => sf !== null)
    : tree.subfolders;

  return (
    <aside className="w-full flex flex-col h-full bg-muted/90 dark:bg-background border-r border-border dark:border-border/80 text-foreground dark:text-foreground select-none">
      {/* Filter Input at Top of Sidebar */}
      <div className="p-3 border-b border-border/80 dark:border-border/80 bg-card/60 dark:bg-muted/40 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground dark:text-muted-foreground" />
          <Input
            type="text"
            placeholder="Filter docs..."
            aria-label="Filter documentation topics"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-8 pl-8 text-xs bg-card dark:bg-muted border-border dark:border-border text-foreground dark:text-foreground placeholder:text-muted-foreground focus-visible:ring-brand-ring/50 shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear doc filter"
              title="Clear doc filter"
              className="absolute right-2 top-2 text-xs text-muted-foreground hover:text-foreground"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Navigation Tree: General Documentation Shown FIRST */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-4 text-xs">
        {/* 1. General Documentation (Root Files) - FIRST */}
        {rootFiles.length > 0 && (
          <div className="space-y-1">
            <div className="px-1.5 py-1 text-xs font-bold uppercase tracking-wider text-muted-foreground dark:text-muted-foreground flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-brand-foreground-strong dark:text-brand-soft-foreground">
                <BookOpen className="w-3.5 h-3.5 text-brand" />
                <span>General Documentation</span>
              </div>
              <Badge variant="outline" className="text-xs py-0 px-1 font-mono text-muted-foreground">
                {rootFiles.length}
              </Badge>
            </div>

            <div className="space-y-0.5">
              {rootFiles.map((file) => {
                const href = `${basePrefix}${file.slugPath}`;
                const isActive = activeSlug === file.slugPath;

                return (
                  <Link
                    key={file.id}
                    href={href}
                    data-active-doc={isActive}
                    onClick={onSelectDoc}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs transition-all ${
                      isActive
                        ? 'bg-brand-soft text-brand-soft-foreground font-bold border-l-2 border-brand'
                        : 'text-foreground dark:text-muted-foreground hover:text-foreground hover:bg-muted/50'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive ? 'text-brand' : 'text-muted-foreground'
                        }`}
                      />
                      <span className="truncate">{file.title}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. Subfolders (Architecture, SOP, Agent Rules, etc.) - SECOND */}
        {rootSubfolders.length > 0 && (
          <div className="space-y-3 pt-3 border-t border-border dark:border-border">
            <div className="px-1.5 py-0.5 text-xs font-bold uppercase tracking-wider text-muted-foreground dark:text-muted-foreground flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-info" />
              <span>Doc Categories & Folders</span>
            </div>

            {rootSubfolders.map((folder) => {
              const isExpanded = isSearching || isFolderExpanded(folder.slugPath);
              const folderIcon =
                folder.name === 'architecture' ? (
                  <Layers className="w-3.5 h-3.5 text-info dark:text-info shrink-0" />
                ) : folder.name === 'sop' ? (
                  <Compass className="w-3.5 h-3.5 text-brand shrink-0" />
                ) : folder.name === 'agent-rules' ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-brand-foreground-strong shrink-0" />
                ) : (
                  <FileCode className="w-3.5 h-3.5 text-success shrink-0" />
                );

              return (
                <div key={folder.slugPath} className="space-y-0.5">
                  <button
                    onClick={() => toggleFolder(folder.slugPath)}
                    className="w-full flex items-center justify-between p-1.5 rounded-lg hover:bg-muted/60 dark:hover:bg-muted/60 text-foreground dark:text-foreground font-bold text-xs text-left transition-colors group"
                  >
                    <div className="flex items-center gap-2 truncate">
                      {folderIcon}
                      <span className="truncate group-hover:text-brand-foreground-strong dark:group-hover:text-brand-soft-foreground">
                        {folder.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-muted-foreground dark:text-muted-foreground shrink-0">
                      <span className="text-xs font-mono opacity-80 bg-muted/60 dark:bg-muted px-1.5 py-0 rounded">
                        {folder.files.length}
                      </span>
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="pl-2 ml-2 border-l border-border dark:border-border space-y-0.5">
                      {folder.files.map((file) => {
                        const href = `${basePrefix}${file.slugPath}`;
                        const isActive = activeSlug === file.slugPath;

                        return (
                          <Link
                            key={file.id}
                            href={href}
                            data-active-doc={isActive}
                            onClick={onSelectDoc}
                            className={`flex items-center justify-between px-2 py-1 rounded-md text-xs transition-all ${
                              isActive
                                ? 'bg-brand-soft text-brand-soft-foreground font-bold border-l-2 border-brand'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate">
                              <FileText
                                className={`w-3 h-3 shrink-0 ${
                                  isActive ? 'text-brand' : 'text-muted-foreground'
                                }`}
                              />
                              <span className="truncate">{file.title}</span>
                            </div>
                          </Link>
                        );
                      })}

                      {folder.subfolders.map((sf) => (
                        <RenderSubfolder
                          key={sf.slugPath}
                          folder={sf}
                          activeSlug={activeSlug}
                          isFolderExpanded={isFolderExpanded}
                          toggleFolder={toggleFolder}
                          isSearching={isSearching}
                          onSelectDoc={onSelectDoc}
                          basePath={basePath}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sidebar Footer */}
      <div className="p-2.5 border-t border-border dark:border-border bg-card/60 dark:bg-muted/60 backdrop-blur text-xs text-muted-foreground dark:text-muted-foreground flex items-center justify-between font-mono shrink-0">
        <span>{brandFooterText}</span>
        <span className="text-xs text-brand-foreground-strong dark:text-brand-soft-foreground font-bold">
          {allDocsCount} {allDocsCount === 1 ? 'guide' : 'docs'}
        </span>
      </div>
    </aside>
  );
}

function RenderSubfolder({
  folder,
  activeSlug,
  isFolderExpanded,
  toggleFolder,
  isSearching,
  onSelectDoc,
  basePath = '/docs',
}: {
  folder: DocFolder;
  activeSlug: string;
  isFolderExpanded: (slugPath: string) => boolean;
  toggleFolder: (path: string) => void;
  isSearching: boolean;
  onSelectDoc?: () => void;
  basePath?: string;
}) {
  const isExpanded = isSearching || isFolderExpanded(folder.slugPath);
  const basePrefix = basePath.endsWith('/') ? basePath : `${basePath}/`;

  return (
    <div className="space-y-0.5 pt-0.5">
      <button
        onClick={() => toggleFolder(folder.slugPath)}
        className="w-full flex items-center justify-between p-1 text-xs font-bold text-muted-foreground dark:text-muted-foreground hover:text-foreground dark:hover:text-foreground"
      >
        <div className="flex items-center gap-1.5 truncate">
          {isExpanded ? (
            <FolderOpen className="w-3 h-3 text-brand shrink-0" />
          ) : (
            <Folder className="w-3 h-3 text-muted-foreground shrink-0" />
          )}
          <span className="truncate">{folder.title}</span>
        </div>
        {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
      </button>

      {isExpanded && (
        <div className="pl-2 ml-1 border-l border-border dark:border-border space-y-0.5">
          {folder.files.map((file) => {
            const href = `${basePrefix}${file.slugPath}`;
            const isActive = activeSlug === file.slugPath;
            return (
              <Link
                key={file.id}
                href={href}
                data-active-doc={isActive}
                onClick={onSelectDoc}
                className={`flex items-center gap-1.5 px-2 py-1 rounded text-xs truncate transition-colors ${
                  isActive
                    ? 'bg-brand-soft text-brand-soft-foreground font-bold border-l-2 border-brand'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <FileText className="w-3 h-3 shrink-0 text-muted-foreground" />
                <span className="truncate">{file.title}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
