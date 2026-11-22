'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Search, FileText, ArrowRight, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { Badge } from '@/shared/components/ui/badge';
import type { DocItem } from '@/lib/docs/docReader';

interface CitizenDocSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  allDocs: DocItem[];
}

export function CitizenDocSearchModal({ isOpen, onClose, allDocs }: CitizenDocSearchModalProps) {
  const router = useRouter();
  const [query, setQuery] = React.useState('');

  const filteredDocs = React.useMemo(() => {
    if (!query.trim()) return allDocs;
    const q = query.toLowerCase();
    return allDocs.filter(
      (doc) =>
        doc.title.toLowerCase().includes(q) ||
        doc.slugPath.toLowerCase().includes(q)
    );
  }, [allDocs, query]);

  const handleSelect = (slugPath: string) => {
    onClose();
    router.push(`/citizen/manual/${slugPath}`);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-xl p-0 gap-0 overflow-hidden bg-card border-border shadow-2xl">
        <DialogHeader className="p-3 border-b border-border/80 flex flex-row items-center gap-2 space-y-0">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <Input
            placeholder="Search citizen user manuals…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="border-0 shadow-none focus-visible:ring-0 text-sm h-9 bg-transparent"
            autoFocus
          />
        </DialogHeader>

        <div className="max-h-80 overflow-y-auto p-2 divide-y divide-border/40">
          {filteredDocs.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No citizen guides match &ldquo;{query}&rdquo;
            </div>
          ) : (
            filteredDocs.map((doc) => (
              <button
                key={doc.id}
                onClick={() => handleSelect(doc.slugPath)}
                className="w-full text-left p-2.5 rounded-lg hover:bg-muted/60 transition-colors flex items-center justify-between group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                      {doc.title}
                    </p>
                    <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                      {doc.readingTimeMinutes} min read
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
