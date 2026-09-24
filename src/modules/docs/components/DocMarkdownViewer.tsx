'use client';

import * as React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Link from 'next/link';
import { Copy, Check, ExternalLink, Info, AlertTriangle, FileCode } from 'lucide-react';
import { toast } from 'sonner';

interface DocMarkdownViewerProps {
  content: string;
}

export function DocMarkdownViewer({ content }: DocMarkdownViewerProps) {
  return (
    <div className="space-y-2 text-foreground dark:text-foreground text-xs sm:text-sm leading-normal max-w-none">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => {
            const text = String(children);
            const id = text
              .toLowerCase()
              .replace(/[^\w\s-]/g, '')
              .replace(/\s+/g, '-');
            return (
              <h1
                id={id}
                className="scroll-m-20 text-xl sm:text-2xl font-extrabold tracking-tight text-foreground dark:text-foreground border-b border-border dark:border-border pb-2 mt-5 mb-2.5 first:mt-0 flex items-center justify-between group"
              >
                <a href={`#${id}`} className="hover:text-brand-foreground-strong dark:hover:text-brand-soft-foreground transition-colors">
                  {children}
                </a>
                <span className="text-muted-foreground dark:text-foreground opacity-0 group-hover:opacity-100 text-base font-mono">
                  #
                </span>
              </h1>
            );
          },
          h2: ({ children }) => {
            const text = String(children);
            const id = text
              .toLowerCase()
              .replace(/[^\w\s-]/g, '')
              .replace(/\s+/g, '-');
            return (
              <h2
                id={id}
                className="scroll-m-20 text-base sm:text-lg font-bold tracking-tight text-foreground dark:text-foreground mt-4 mb-2 pb-1 first:mt-0 border-b border-border dark:border-border/80 flex items-center justify-between group"
              >
                <a href={`#${id}`} className="hover:text-brand-foreground-strong dark:hover:text-brand-soft-foreground transition-colors">
                  {children}
                </a>
                <span className="text-muted-foreground dark:text-foreground opacity-0 group-hover:opacity-100 text-sm font-mono">
                  #
                </span>
              </h2>
            );
          },
          h3: ({ children }) => {
            const text = String(children);
            const id = text
              .toLowerCase()
              .replace(/[^\w\s-]/g, '')
              .replace(/\s+/g, '-');
            return (
              <h3
                id={id}
                className="scroll-m-20 text-sm font-bold text-foreground dark:text-foreground mt-3 mb-1 first:mt-0 flex items-center gap-1.5 group"
              >
                <a href={`#${id}`} className="hover:text-brand-foreground-strong dark:hover:text-brand-soft-foreground transition-colors">
                  {children}
                </a>
              </h3>
            );
          },
          h4: ({ children }) => {
            // Strip markdown emphasis chars first to match the extractor's slug scheme
            // (extractHeadings strips *_~` before slugging, so TOC hrefs align).
            const text = String(children).replace(/[\*_\~\`]/g, '');
            const id = text
              .toLowerCase()
              .replace(/[^\w\s-]/g, '')
              .replace(/\s+/g, '-');
            return (
              <h4
                id={id}
                className="scroll-m-20 text-xs sm:text-sm font-semibold text-foreground dark:text-foreground mt-2.5 mb-1 first:mt-0 flex items-center gap-1.5 group"
              >
                <a href={`#${id}`} className="hover:text-brand-foreground-strong dark:hover:text-brand-soft-foreground transition-colors">
                  {children}
                </a>
              </h4>
            );
          },
          p: ({ children }) => (
            <p className="my-1.5 first:mt-0 leading-relaxed text-foreground dark:text-muted-foreground text-xs sm:text-sm">
              {children}
            </p>
          ),
          ul: ({ children }) => (
            <ul className="my-2 first:mt-0 ml-5 list-disc space-y-0.5 text-foreground dark:text-muted-foreground text-xs sm:text-sm">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 ml-5 list-decimal space-y-0.5 text-foreground dark:text-muted-foreground text-xs sm:text-sm">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-normal py-0.5">{children}</li>,
          blockquote: ({ children }) => {
            const contentStr = String(children);
            const isNote = contentStr.includes('[!NOTE]');
            const isWarning = contentStr.includes('[!WARNING]') || contentStr.includes('[!CAUTION]');
            const isImportant = contentStr.includes('[!IMPORTANT]') || contentStr.includes('[!TIP]');

            if (isNote || isImportant) {
              return (
                <div className="my-3 p-3 rounded-lg bg-info-soft/60 dark:bg-info-soft/40 border border-info/60 dark:border-info/50 text-info-soft-foreground text-xs space-y-1 shadow-xs">
                  <div className="flex items-center gap-1.5 font-bold text-info-soft-foreground text-xs">
                    <Info className="w-3.5 h-3.5" />
                    <span>NOTE / TIP</span>
                  </div>
                  <div>{children}</div>
                </div>
              );
            }

            if (isWarning) {
              return (
                <div className="my-3 p-3 rounded-lg bg-warning-soft/80 dark:bg-warning-soft/40 border border-warning dark:border-warning/60 text-warning-soft-foreground dark:text-warning-soft-foreground text-xs space-y-1 shadow-xs">
                  <div className="flex items-center gap-1.5 font-bold text-warning-soft-foreground dark:text-warning-soft-foreground text-xs">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>WARNING</span>
                  </div>
                  <div>{children}</div>
                </div>
              );
            }

            return (
              <blockquote className="my-3 pl-3 border-l-3 border-brand italic text-muted-foreground dark:text-muted-foreground bg-muted/60 dark:bg-muted/50 py-1.5 rounded-r-md text-xs">
                {children}
              </blockquote>
            );
          },
          table: ({ children }) => (
            <div className="my-3 w-full overflow-x-auto rounded-lg border border-border dark:border-border bg-card shadow-xs">
              <table className="w-full text-left text-xs border-collapse min-w-[550px]">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-muted/90 dark:bg-muted/90 text-foreground dark:text-foreground font-bold border-b border-border dark:border-border">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-border bg-card dark:bg-muted/30">
              {children}
            </tbody>
          ),
          tr: ({ children }) => (
            <tr className="hover:bg-muted/80 dark:hover:bg-muted/40 transition-colors">{children}</tr>
          ),
          th: ({ children }) => <th className="py-2 px-3 font-semibold text-foreground dark:text-foreground text-xs">{children}</th>,
          td: ({ children }) => (
            <td className="py-1.5 px-3 text-foreground dark:text-muted-foreground text-xs leading-normal font-mono text-xs break-words max-w-sm">
              {children}
            </td>
          ),
          a: ({ href, children }) => {
            if (!href) return <span>{children}</span>;

            // Handle codebase file:// links e.g. file:///d:/coalrrnextjs/src/...
            if (href.startsWith('file://') || href.includes('file:///')) {
              const cleanPath = href
                .replace(/^file:\/\/\/[a-zA-Z]:\/coalrrnextjs\//i, '')
                .replace(/^file:\/\/\//i, '')
                .replace(/^file:\/\//i, '');
              const filename = cleanPath.split('/').pop() || cleanPath;

              return (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(cleanPath);
                    toast.success(`Copied path: ${cleanPath}`);
                  }}
                  title={`Click to copy relative path: ${cleanPath}`}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 my-0.5 rounded bg-brand-soft dark:bg-brand-soft/60 border border-brand/40 dark:border-brand text-brand-soft-foreground dark:text-brand-soft-foreground text-xs font-mono hover:bg-success-soft dark:hover:bg-success-soft transition-colors"
                >
                  <FileCode className="w-3 h-3 text-brand shrink-0" />
                  <span className="truncate max-w-[280px]">{filename}</span>
                </button>
              );
            }

            // Handle internal markdown file links e.g. ./architecture/application.md or application.md
            if (href.endsWith('.md') || href.includes('.md#')) {
              const cleanHref = href
                .replace(/^\.\//, '')
                .replace(/^\.\.\//, '')
                .replace(/\.md/, '');
              const docUrl = cleanHref.startsWith('docs/') ? `/${cleanHref}` : `/docs/${cleanHref}`;

              return (
                <Link
                  href={docUrl}
                  className="text-brand-foreground-strong dark:text-brand-soft-foreground font-bold hover:underline inline-flex items-center gap-0.5"
                >
                  {children}
                </Link>
              );
            }

            // External links
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-foreground-strong dark:text-brand-soft-foreground hover:underline inline-flex items-center gap-1 font-medium"
              >
                {children}
                <ExternalLink className="w-3 h-3 inline opacity-70" />
              </a>
            );
          },
          code: ({ className, children, ...props }) => {
            const isInline = !className && !String(children).includes('\n');
            const codeText = String(children).replace(/\n$/, '');

            if (isInline) {
              return (
                <code
                  className="px-1 py-0.5 rounded bg-muted dark:bg-muted text-brand-soft-foreground dark:text-brand-soft-foreground font-mono text-xs font-semibold border border-border dark:border-border"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            return <CodeBlock code={codeText} language={(className || '').replace('language-', '')} />;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    toast.success('Code copied to clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative my-3 rounded-lg bg-muted border border-border overflow-hidden text-xs shadow-md">
      <div className="flex items-center justify-between px-3 py-1.5 bg-background/60 border-b border-border text-xs font-mono text-muted-foreground">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-destructive/80" />
          <div className="w-2 h-2 rounded-full bg-warning/80" />
          <div className="w-2 h-2 rounded-full bg-success/80" />
          <span className="ml-1 font-semibold text-muted-foreground">{language || 'code'}</span>
        </div>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-muted-foreground hover:text-foreground bg-background/60 hover:bg-background px-2 py-0.5 rounded border border-border transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-brand-foreground-strong" />
              <span className="text-brand-foreground-strong font-medium">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      <pre className="p-3 overflow-x-auto font-mono text-xs leading-snug text-foreground">
        <code>{code}</code>
      </pre>
    </div>
  );
}
