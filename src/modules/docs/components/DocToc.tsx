'use client';

import * as React from 'react';
import { AlignLeft, ChevronRight } from 'lucide-react';
import type { DocHeading } from '@/lib/docs/docReader';

interface DocTocProps {
  headings: DocHeading[];
}

export function DocToc({ headings }: DocTocProps) {
  const [activeId, setActiveId] = React.useState<string>('');

  React.useEffect(() => {
    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
            break;
          }
        }
      },
      { rootMargin: '-80px 0px -40% 0px' }
    );

    headings.forEach((h) => {
      const el = document.getElementById(h.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [headings]);

  if (headings.length === 0) {
    return null;
  }

  return (
    <div className="w-64 shrink-0 hidden lg:block px-4 py-4 space-y-3 border-l border-border dark:border-border text-xs sticky top-14 h-[calc(100vh-3.5rem)]">
      <div className="flex items-center gap-2 font-bold text-foreground dark:text-foreground uppercase tracking-wider text-xs ">
        <AlignLeft className="w-3.5 h-3.5 text-brand" />
        <span>On This Page</span>
      </div>

      <nav className="space-y-1 overflow-y-auto max-h-[calc(100vh-160px)] pr-2">
        {headings.map((heading) => {
          const isActive = activeId === heading.id;
          const isH1 = heading.level === 1;
          const isH2 = heading.level === 2;
          const isH3 = heading.level === 3;

          return (
            <a
              key={heading.id}
              href={`#${heading.id}`}
              className={`block truncate transition-colors py-1 ${
                isH1 ? 'font-bold text-foreground dark:text-foreground' : isH2 ? 'pl-2 text-muted-foreground dark:text-muted-foreground' : 'pl-4 text-muted-foreground dark:text-muted-foreground text-xs '
              } ${
                isActive
                  ? 'text-brand font-semibold border-l-2 border-brand pl-2'
                  : 'hover:text-foreground'
              }`}
            >
              {heading.text}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
