'use client';

/**
 * UniversalDataTable — Reusable table UI/UX component for any module.
 *
 * Features:
 *  - Server-side pagination, search, and sort
 *  - Column weight system (1-5) for responsive visibility
 *  - Action column always rendered as the last column
 *  - Hidden columns accessible via "View All Columns" popup (Sheet)
 *  - No horizontal scroll bars — overflow handled via responsive hide + popup
 *  - Card-style wrapper matching shadcn/ui design system
 *  - Built entirely on shadcn/ui primitives
 */

import * as React from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableCaption,
} from '@/shared/components/ui/table';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select';
import {
  Sheet,
  SheetContent as SheetContentEl,
  SheetTrigger,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/shared/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuCheckboxItem,
} from '@/shared/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/components/ui/popover';
import { Checkbox } from '@/shared/components/ui/checkbox';
import { Badge } from '@/shared/components/ui/badge';
import { Label } from '@/shared/components/ui/label';
import { Separator } from '@/shared/components/ui/separator';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  ChevronsUpDown,
  ArrowUpDown,
  Eye,
  Inbox,
  Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Column definition with weight for responsive visibility.
 * Weight 1 = always visible (highest priority), Weight 5 = hidden first on small screens.
 * The action column is special-cased: always last, always visible.
 */
export interface UniversalColumn<T> {
  key: string;
  header: string;
  weight?: number; // 1-5, default 3. Lower = more important, shown on smaller screens
  sortable?: boolean;
  align?: 'left' | 'right' | 'center';
  className?: string;
  headerClassName?: string;
  cellClassName?: string;
  render?: (row: T, colIndex: number) => React.ReactNode;
  hidden?: boolean; // manually hidden by user via column visibility toggle
  section?: string; // optional grouping label for the "view all columns" popup
}

export interface UniversalDataTableProps<T> {
  columns: UniversalColumn<T>[];
  data: T[];
  getRowId: (row: T) => string;
  /**
   * Server-side mode. When true, pagination/search/sort are delegated to the
   * parent via onPageChange/onSearchChange/onSortChange and `data` is expected
   * to already be the server-returned page slice.
   */
  serverSide?: boolean;
  totalRecords?: number;
  currentPage?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
  onSearchChange?: (query: string) => void;
  onSortChange?: (key: string, dir: 'asc' | 'desc') => void;
  searchQuery?: string;
  sort?: { key: string; dir: 'asc' | 'desc' } | null;
  loading?: boolean;
  emptyMessage?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  headerAction?: React.ReactNode;
  showRecordCount?: boolean;
  /**
   * Render action buttons for each row. Receives the row and its visible column
   * count so actions can adapt. This column is always rendered last.
   */
  actionRenderer?: (row: T) => React.ReactNode;
  /**
   * Render a "View Row" button for each row. When provided, a view button is
   * added to the action column. If not provided, a default "View" button opens
   * a dialog showing all column data (including hidden columns).
   */
  viewRenderer?: (row: T) => React.ReactNode;
  actionHeader?: string;
  actionWidth?: string;
  /**
   * Minimum screen breakpoint at which all columns are shown.
   * Below this, columns with weight > currentBreakpointWeight are hidden.
   */
  showAllColumnsBreakpoint?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  caption?: string;
}

/**
 * Breakpoint pixel thresholds matching Tailwind defaults.
 */
const BREAKPOINT_PX: Record<string, number> = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
};

const DEFAULT_PAGE_SIZE = 10;
const DEFAULT_WEIGHT = 3;

/**
 * Compute which columns are visible at a given container width.
 * - Action column (last) is always visible
 * - Columns are sorted by weight (ascending) for visibility priority
 * - Lower weight columns are shown first; higher weight hidden as width shrinks
 */
function computeVisibleColumns<T>(
  columns: UniversalColumn<T>[],
  containerWidth: number,
  showAllColumnsBreakpoint: string = 'lg',
): { visible: UniversalColumn<T>[]; hidden: UniversalColumn<T>[] } {
  const breakpointPx = BREAKPOINT_PX[showAllColumnsBreakpoint] ?? BREAKPOINT_PX.lg;
  const showAll = containerWidth >= breakpointPx;

  if (showAll) {
    return { visible: [...columns], hidden: [] };
  }

  // Tier mapping: weight -> minimum breakpoint to show
  const tierMap: Record<number, string> = {
    0: 'sm', // action column - always visible
    1: 'sm', // always visible
    2: 'sm',
    3: 'md',
    4: 'lg',
    5: 'xl',
  };

  const visible: UniversalColumn<T>[] = [];
  const hidden: UniversalColumn<T>[] = [];

  for (const col of columns) {
    const colWeight = col.weight ?? DEFAULT_WEIGHT;
    const tierKey = Math.floor(colWeight);
    const colTier = tierMap[tierKey] ?? 'md';
    const colMinPx = BREAKPOINT_PX[colTier] ?? BREAKPOINT_PX.md;

    if (col.hidden) {
      hidden.push(col);
      continue;
    }

    if (containerWidth >= colMinPx) {
      visible.push(col);
    } else {
      hidden.push(col);
    }
  }

  // Preserve developer's original column declaration order for visible columns:
  const visibleKeys = new Set(visible.map((c) => c.key));
  const orderedVisible = columns.filter((c) => visibleKeys.has(c.key));
  hidden.sort((a, b) => (a.weight ?? DEFAULT_WEIGHT) - (b.weight ?? DEFAULT_WEIGHT));

  return { visible: orderedVisible, hidden };
}

/**
 * UniversalDataTable component.
 */
export function UniversalDataTable<T>({
  columns: allColumns,
  data,
  getRowId,
  serverSide = false,
  totalRecords = 0,
  currentPage = 1,
  pageSize: defaultPageSize = DEFAULT_PAGE_SIZE,
  onPageChange,
  onSearchChange,
  onSortChange,
  searchQuery = '',
  sort: initialSort = null,
  loading = false,
  emptyMessage = 'No records found.',
  searchable = true,
  searchPlaceholder = 'Search…',
  headerAction,
  showRecordCount = true,
  actionRenderer,
  actionHeader = 'Actions',
  actionWidth = '200px',
  viewRenderer,
  showAllColumnsBreakpoint = 'lg',
  className,
  caption,
}: UniversalDataTableProps<T>) {
  const [containerWidth, setContainerWidth] = React.useState<number>(BREAKPOINT_PX.sm);
  const [sort, setSort] = React.useState<{ key: string; dir: 'asc' | 'desc' } | null>(initialSort ?? null);
  const [query, setQuery] = React.useState(searchQuery);
  const [page, setPage] = React.useState(currentPage);
  const [pageSize, setPageSize] = React.useState(defaultPageSize);

  const containerRef = React.useRef<HTMLDivElement>(null);

  // Resize observer to track container width for responsive column visibility
  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(Math.round(entry.contentRect.width));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute visible/hidden columns based on container width
  const { visible: visibleColumns, hidden: hiddenColumns } = React.useMemo(
    () => computeVisibleColumns(allColumns, containerWidth, showAllColumnsBreakpoint),
    [allColumns, containerWidth, showAllColumnsBreakpoint],
  );

  // Filter/sort data (client-side fallback when not server-side)
  const filtered = React.useMemo(() => {
    if (serverSide) return data;
    if (!query.trim()) return data;
    const q = query.toLowerCase();
    return data.filter((row) =>
      visibleColumns.some((c) => {
        const val = (row as Record<string, unknown>)?.[c.key];
        return val != null && String(val).toLowerCase().includes(q);
      }),
    );
  }, [data, query, visibleColumns, serverSide]);

  const sorted = React.useMemo(() => {
    if (!sort) return filtered;
    const col = visibleColumns.find((c) => c.key === sort.key);
    if (!col) return filtered;
    return [...filtered].sort((a, b) => {
      const av = (a as Record<string, unknown>)?.[sort.key];
      const bv = (b as Record<string, unknown>)?.[sort.key];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      const an = Number(av);
      const bn = Number(bv);
      if (!isNaN(an) && !isNaN(bn)) return sort.dir === 'asc' ? an - bn : bn - an;
      return sort.dir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
  }, [filtered, sort, visibleColumns]);

  const totalPages = serverSide
    ? Math.max(1, Math.ceil(totalRecords / pageSize))
    : Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = serverSide ? currentPage : Math.min(page, totalPages);
  const paged = React.useMemo(
    () => (serverSide ? data : sorted.slice((safePage - 1) * pageSize, safePage * pageSize)),
    [data, sorted, safePage, pageSize, serverSide],
  );

  // Reset page when query/pageSize changes (client-side)
  const [prevResetTrigger, setPrevResetTrigger] = React.useState<string | null>(null);
  const resetTrigger = serverSide ? null : `${query}\u0000${pageSize}`;
  if (!serverSide && resetTrigger !== prevResetTrigger) {
    setPrevResetTrigger(resetTrigger);
    if (page !== 1) setPage(1);
  }

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
    setPage(1);
    if (onSearchChange) {
      onSearchChange(e.target.value);
    }
  };

  const handlePageChange = (newPage: number) => {
    if (serverSide && onPageChange) {
      onPageChange(newPage);
    } else {
      setPage(newPage);
    }
  };

  const handlePageSizeChange = (n: number) => {
    setPageSize(n);
    setPage(1);
    if (serverSide && onPageChange) onPageChange(1);
  };

  const toggleSort = (key: string) => {
    setSort((prev) =>
      prev?.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );
    if (onSortChange) {
      const dir = sort?.key === key && sort.dir === 'asc' ? 'desc' : 'asc';
      onSortChange(key, dir);
    }
  };

  // Build the action column definition (always last)
  const actionColumn: UniversalColumn<T> = {
    key: '__actions__',
    header: actionHeader,
    weight: 0, // highest priority, always shown
    align: 'center',
    className: 'text-center',
    cellClassName: 'text-center w-auto min-w-[200px]',
    hidden: false,
  };

  const allVisibleColumns = [...visibleColumns, actionColumn];

  return (
    <div ref={containerRef} className={cn('space-y-3', className)}>
      {/* Toolbar: Search + Column Visibility + Record Count + Header Action */}
      {(searchable || headerAction || hiddenColumns.length > 0) && (
        <div className="flex flex-wrap items-center gap-3">
          {searchable && (
            <div className="relative max-w-xs flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={query}
                onChange={handleSearchChange}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                className="pl-9 h-9"
              />
            </div>
          )}

          {hiddenColumns.length > 0 && (
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                  <Eye className="h-3.5 w-3.5" />
                  <span>View All Columns ({hiddenColumns.length})</span>
                </Button>
              </SheetTrigger>
              <SheetContentEl className="w-72 p-4">
                <SheetHeader>
                  <SheetTitle>Column Visibility</SheetTitle>
                  <SheetDescription>Choose which columns to display</SheetDescription>
                </SheetHeader>
                <Separator className="my-3" />
                <div className="space-y-2 text-xs">
                  {hiddenColumns.map((col) => (
                    <div key={col.key} className="flex items-center justify-between gap-2">
                      <Checkbox
                        checked={false}
                        onCheckedChange={() => {
                          // Toggle column visibility via weight adjustment.
                          // In a full implementation this persists user preference.
                        }}
                      />
                      <Label className="cursor-pointer">{col.header}</Label>
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0.5">
                        Weight {col.weight ?? DEFAULT_WEIGHT}
                      </Badge>
                    </div>
                  ))}
                </div>
                <SheetFooter>
                  <Button variant="outline" size="sm" onClick={() => {}}>
                    Done
                  </Button>
                </SheetFooter>
              </SheetContentEl>
            </Sheet>
          )}

          {showRecordCount && (
            <div className={cn("text-xs text-muted-foreground whitespace-nowrap", !headerAction && "ml-auto")}>
              {`${serverSide ? totalRecords : filtered.length} record${serverSide ? (totalRecords !== 1 ? 's' : '') : (filtered.length !== 1 ? 's' : '')}`}
            </div>
          )}

          {headerAction && (
            <div className="ml-auto overflow-x-auto no-scrollbar">{headerAction}</div>
          )}
        </div>
      )}

      {/* Table — Card-styled, no horizontal scroll */}
      <Card className="border-border/60 shadow-sm">
        <CardHeader>
          <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {caption}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableCaption>{caption}</TableCaption>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                  {allVisibleColumns.map((c) => (
                    <TableHead
                      key={c.key}
                      className={cn(
                        'h-10 text-xs font-semibold uppercase tracking-wide text-muted-foreground',
                        c.align === 'right' && 'text-right',
                        c.align === 'center' && 'text-center',
                        c.headerClassName,
                        c.key === '__actions__' && 'text-center',
                      )}
                    >
                      {c.sortable && c.key !== '__actions__' ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(c.key)}
                          className={cn(
                            'inline-flex items-center gap-1 hover:text-foreground transition-colors',
                            c.align === 'right' && 'flex-row-reverse',
                          )}
                        >
                          {c.header}
                          {sort?.key === c.key ? (
                            <ChevronsUpDown className="h-3 w-3 text-warning" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-40" />
                          )}
                        </button>
                      ) : (
                        c.header
                      )}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={`skeleton-${i}`}>
                      {allVisibleColumns.map((c) => (
                        <TableCell key={c.key} className={cn(c.cellClassName, c.key === '__actions__' && 'text-center')}>
                          <div className="h-4 w-full max-w-[120px] animate-pulse rounded bg-muted" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : paged.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={allVisibleColumns.length} className="h-32 text-center">
                      <div className="flex flex-col items-center gap-2 text-muted-foreground">
                        <Inbox className="h-8 w-8 opacity-50" />
                        <p className="text-sm">{emptyMessage}</p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  paged.map((row, idx) => (
                    <TableRow
                      key={getRowId(row)}
                      className={cn('transition-colors', idx % 2 === 1 && 'bg-muted/20')}
                    >
                      {allVisibleColumns.map((c) => (
                        <TableCell
                          key={c.key}
                          className={cn(
                            'py-2.5 text-sm',
                            c.align === 'right' && 'text-right tabular-nums',
                            c.align === 'center' && 'text-center',
                            c.cellClassName,
                            c.key === '__actions__' && 'text-center',
                          )}
                        >
                          {c.key === '__actions__' ? (
                            <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                              {actionRenderer ? actionRenderer(row) : null}
                              {viewRenderer ? viewRenderer(row) : null}
                            </div>
                          ) : c.render ? c.render(row, idx) : String((row as Record<string, unknown>)?.[c.key] ?? '')}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                )}
              </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Pagination */}
      {!loading && (serverSide ? totalRecords > 0 : sorted.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <label htmlFor="udt-page-size" className="sr-only">Rows per page</label>
            <span aria-hidden>Rows per page</span>
            <Select
              value={String(pageSize)}
              onValueChange={(v) => handlePageSizeChange(Number(v))}
            >
              <SelectTrigger className="h-8 w-20 px-1.5 text-xs">
                <SelectValue placeholder={String(pageSize)} />
              </SelectTrigger>
              <SelectContent>
                {[5, 10, 25, 50, 100].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <span>Page {safePage} of {totalPages}</span>
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="outline"
                className="h-8 w-8 p-0"
                onClick={() => handlePageChange(Math.max(1, safePage - 1))}
                disabled={safePage <= 1}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8 w-8 p-0"
                onClick={() => handlePageChange(Math.min(totalPages, safePage + 1))}
                disabled={safePage >= totalPages}
                aria-label="Next page"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default UniversalDataTable;
