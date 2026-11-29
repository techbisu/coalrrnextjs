import { cn } from '@/lib/utils';

/**
 * Inline tricolour used inside the +91 phone prefixes.
 * Rendered as SVG so Windows never falls back to the regional-indicator
 * glyphs (which render as the letters "IN").
 */
export function IndiaFlag({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-flex h-3 w-[1.125rem] overflow-hidden rounded-[2px] ring-1 ring-border/70', className)}
    >
      <svg viewBox="0 0 3 2" className="h-full w-full">
        <rect width="3" height="2" fill="#FF9933" />
        <rect y="0.666" width="3" height="0.668" fill="#FFFFFF" />
        <rect y="1.334" width="3" height="0.666" fill="#138808" />
        <circle cx="1.5" cy="1" r="0.2" fill="none" stroke="#000080" strokeWidth="0.06" />
      </svg>
    </span>
  );
}
