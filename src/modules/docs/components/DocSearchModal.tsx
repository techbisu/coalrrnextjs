'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Search, FileText, Folder, BookOpen, X, ArrowRight } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Badge } from '@/shared/components/ui/badge';
import type { DocItem } from '@/lib/docs/docReader';

interface DocSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  allDocs: DocItem[];
  basePath?: string;
}

export function DocSearchModal({
  isOpen,
  onClose,
  allDocs,
  basePath = '/docs',
}: DocSearchModalProps) {
  const router = useRouter();
  const [query, setQuery] = React.useState('');

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
        else {
          // Open search modal handled by parent
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredDocs = React.useMemo(() => {
    if (!query.trim()) return allDocs.slice(0, 8);
    const q = query.toLowerCase();
    return allDocs
      .filter(
        (doc) =>
          doc.title.toLowerCase().includes(q) ||
          doc.relativePath.toLowerCase().includes(q) ||
          doc.category.toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [allDocs, query]);

  const handleSelect = (slugPath: string) => {
    onClose();
    const prefix = basePath.endsWith('/') ? basePath : `${basePath}/`;
    router.push(`${prefix}${slugPath}`);
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl p-0 gap-0 overflow-hidden bg-popover border-border text-popover-foreground shadow-2xl">
        <DialogHeader className="p-4 border-b border-border bg-muted/50 flex flex-row items-center gap-3 space-y-0">
          <DialogTitle className="sr-only">Search Documentation</DialogTitle>
          <Search className="w-4 h-4 text-brand shrink-0" />
          <Input
            type="text"
            placeholder="Search documentation by title, category, or path..."
            aria-label="Search documentation"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            className="border-0 bg-transparent text-sm text-popover-foreground placeholder:text-muted-foreground focus-visible:ring-0 h-9 p-0"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="text-xs text-muted-foreground hover:text-muted-foreground p-1"
            >
              Clear
            </button>
          )}
        </DialogHeader>

        <div className="p-2 max-h-[60vh] overflow-y-auto space-y-1 text-xs divide-y divide-border/60">
          {filteredDocs.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground space-y-1">
              <p>No documentation found matching &ldquo;{query}&rdquo;</p>
              <p className="text-xs text-muted-foreground">Try searching for keywords like &ldquo;workflow&rdquo;, &ldquo;architecture&rdquo;, or &ldquo;checklist&rdquo;</p>
            </div>
          ) : (
            filteredDocs.map((doc) => (
              <button
                key={doc.id}
                onClick={() => handleSelect(doc.slugPath)}
                className="w-full flex items-center justify-between p-3 rounded-lg hover:bg-muted/60 text-left transition-colors group"
              >
                <div className="space-y-0.5 min-w-0 pr-3">
                  <div className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span className="font-semibold text-foreground group-hover:text-brand-foreground-strong dark:group-hover:text-brand-soft-foreground truncate">
                      {doc.title}
                    </span>
                    <Badge variant="outline" className="text-xs py-0 px-1.5 bg-muted border-border text-muted-foreground">
                      {doc.category}
                    </Badge>
                  </div>
                  <p className="text-xs font-mono text-muted-foreground truncate pl-5">
                    {doc.relativePath}
                  </p>
                </div>

                <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-brand shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            ))
          )}
        </div>

        <div className="p-2.5 bg-muted/50 border-t border-border/80 text-xs text-muted-foreground flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span>Press <kbd className="px-1 py-0.5 bg-muted text-muted-foreground rounded font-mono text-xs ">Esc</kbd> to exit</span>
          </div>
          <span>Showing {filteredDocs.length} of {allDocs.length} docs</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
