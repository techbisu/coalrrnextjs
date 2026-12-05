'use client'

import * as React from 'react'
import { Label } from '@/shared/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableEmpty,
} from '@/shared/components/ui/table'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import {
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ArrowUpDown,
  Search,
  Inbox,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export type ColumnPriority = 1 | 2 | 3 | 4 | 5

export interface Column<T> {
  key: string
  header: string
  render?: (row: T) => React.ReactNode
  sortable?: boolean
  className?: string
  align?: 'left' | 'right' | 'center'
  /** 1 = always visible, 5 = first hidden as viewport shrinks */
  priority?: ColumnPriority
}

export interface DataTableProps<T> {
  columns: Column<T>[]
  data: T[]
  getRowId: (row: T) => string
  loading?: boolean
  emptyMessage?: string
  onRowClick?: (row: T) => void
  searchable?: boolean
  searchPlaceholder?: string
  pageSize?: number
  initialSort?: { key: string; dir: 'asc' | 'desc' }
  className?: string
  serverSide?: boolean
  totalRecords?: number
  currentPage?: number
  onPageChange?: (page: number) => void
  onSearchChange?: (query: string) => void
  searchQuery?: string
  headerAction?: React.ReactNode
  showRecordCount?: boolean
  /** Render action buttons for each row. Always rendered as a sticky right column. */
  actions?: (row: T) => React.ReactNode
  actionsWidth?: number // default 132
  stickyActions?: boolean // default true
  density?: 'compact' | 'comfortable' // default compact
}

const DENSITY_ROW_HEIGHT = {
  compact: 'py-2.5',
  comfortable: 'py-3',
} as const

const DENSITY_HEADER_HEIGHT = {
  compact: 'h-10',
  comfortable: 'h-12',
} as const

/**
 * Responsive visibility per column priority. A column is hidden while the viewport
 * is narrower than its breakpoint and restored at/above it, so columns drop off as
 * the viewport shrinks (priority 5 drops first).
 * `hidden` removes the cell, `<bp>:table-cell` brings the `<th>`/`<td>` back.
 */
const PRIORITY_HIDE_CLASSES: Record<ColumnPriority, string> = {
  1: '', // always visible
  2: 'hidden md:table-cell',
  3: 'hidden lg:table-cell',
  4: 'hidden xl:table-cell',
  5: 'hidden 2xl:table-cell',
}

/** Columns that do not declare a priority are always visible. */
const DEFAULT_COLUMN_PRIORITY: ColumnPriority = 1

export function DataTable<T>({
  columns,
  data,
  getRowId,
  loading,
  emptyMessage = 'No records found.',
  onRowClick,
  searchable = true,
  searchPlaceholder = 'Search…',
  pageSize: defaultPageSize = 10,
  initialSort,
  className,
  serverSide = false,
  totalRecords = 0,
  currentPage = 1,
  onPageChange,
  onSearchChange,
  searchQuery = '',
  headerAction,
  showRecordCount = true,
  actions,
  actionsWidth = 132,
  stickyActions = true,
  density = 'compact',
}: DataTableProps<T>) {
  const [sort, setSort] = React.useState<{ key: string; dir: 'asc' | 'desc' } | null>(initialSort ?? null)
  const [query, setQuery] = React.useState(searchQuery)
  const [page, setPage] = React.useState(currentPage)
  const [pageSize, setPageSize] = React.useState(defaultPageSize)

  const filtered = React.useMemo(() => {
    if (serverSide) return data
    if (!query.trim()) return data
    const q = query.toLowerCase()
    return data.filter((row) =>
      columns.some((c) => {
        const val = (row as Record<string, unknown>)?.[c.key]
        return val != null && String(val).toLowerCase().includes(q)
      }),
    )
  }, [data, query, columns, serverSide])

  const sorted = React.useMemo(() => {
    if (!sort) return filtered
    const col = columns.find((c) => c.key === sort.key)
    if (!col) return filtered
    return [...filtered].sort((a, b) => {
      const av = (a as Record<string, unknown>)?.[sort.key]
      const bv = (b as Record<string, unknown>)?.[sort.key]
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      const an = Number(av), bn = Number(bv)
      if (!isNaN(an) && !isNaN(bn)) return sort.dir === 'asc' ? an - bn : bn - an
      return sort.dir === 'asc'
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av))
    })
  }, [filtered, sort, columns])

  const totalPages = serverSide ? Math.max(1, Math.ceil(totalRecords / pageSize)) : Math.max(1, Math.ceil(sorted.length / pageSize))
  // Search/pageSize changes reset pagination using React's documented
  // "adjusting state during render" pattern: if the stored trigger no longer
  // matches the current one, reset the page state immediately (before commit)
  // instead of via setState-in-effect.
  const [prevResetTrigger, setPrevResetTrigger] = React.useState<string | null>(null)
  const resetTrigger = serverSide ? null : `${query}\u0000${pageSize}`
  if (!serverSide && resetTrigger !== prevResetTrigger) {
    setPrevResetTrigger(resetTrigger)
    if (page !== 1) setPage(1)
  }
  const safePage = serverSide ? currentPage : Math.min(page, totalPages)
  const paged = React.useMemo(
    () => serverSide ? sorted : sorted.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sorted, safePage, pageSize, serverSide],
  )

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value)
    setPage(1)
    if (onSearchChange) {
      onSearchChange(e.target.value)
    }
  }

  const handlePageChange = (newPage: number) => {
    if (serverSide && onPageChange) {
      onPageChange(newPage)
    } else {
      setPage(newPage)
    }
  }

  const handlePageSizeChange = (n: number) => {
    setPageSize(n)
    setPage(1)
  }

  const toggleSort = (key: string) => {
    setSort((prev) =>
      prev?.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    )
  }

  const rowHeight = DENSITY_ROW_HEIGHT[density]
  const headerHeight = DENSITY_HEADER_HEIGHT[density]

  const dataColumns = columns.filter((c) => c.key !== '__actions__')
  const hasActions = Boolean(actions)

  return (
    <div className={cn('space-y-3', className)}>
      {(searchable || headerAction) && (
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
          {headerAction && (
            <div className="ml-auto overflow-x-auto no-scrollbar">
              {headerAction}
            </div>
          )}
          {showRecordCount && (
            <div className={cn("text-xs text-muted-foreground whitespace-nowrap", !headerAction && "ml-auto")}>
              {serverSide ? totalRecords : filtered.length} record{serverSide ? (totalRecords !== 1 ? 's' : '') : (filtered.length !== 1 ? 's' : '')}
            </div>
          )}
        </div>
      )}

      <div className="rounded-lg border border-border/60 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className={cn('bg-muted/40', headerHeight)}>
              {dataColumns.map((c) => (
                <TableHead
                  key={c.key}
                  className={cn(
                    'text-xs font-semibold uppercase tracking-wide text-muted-foreground',
                    c.align === 'right' && 'text-right',
                    c.align === 'center' && 'text-center',
                    PRIORITY_HIDE_CLASSES[c.priority ?? DEFAULT_COLUMN_PRIORITY],
                    c.className,
                  )}
                >
                  {c.sortable ? (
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
              {hasActions && stickyActions && (
                <TableHead
                  className={cn(
                    'sticky right-0 z-10 bg-card border-l border-border/60 shadow-[-8px_0_12px_-12px_rgba(0,0,0,0.25)]',
                    `w-[${actionsWidth}px]`,
                    'text-right',
                  )}
                >
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={`skeleton-${i}`}>
                  {dataColumns.map((c) => (
                    <TableCell key={c.key}>
                      <div className="h-4 w-full max-w-[120px] animate-pulse rounded bg-muted" />
                    </TableCell>
                  ))}
                  {hasActions && stickyActions && (
                    <TableCell
                      className="sticky right-0 z-10 bg-card border-l border-border/60 shadow-[-8px_0_12px_-12px_rgba(0,0,0,0.25)]"
                    />
                  )}
                </TableRow>
              ))
            ) : paged.length === 0 ? (
              <TableEmpty
                message={emptyMessage}
                icon={<Inbox className="h-10 w-10 opacity-40" />}
              />
            ) : (
              paged.map((row, idx) => (
                <TableRow
                  key={getRowId(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    'transition-colors',
                    idx % 2 === 1 && 'bg-muted/20',
                    onRowClick &&
                      'cursor-pointer hover:bg-warning-soft dark:hover:bg-warning-soft/30',
                  )}
                >
                  {dataColumns.map((c) => (
                    <TableCell
                      key={c.key}
                      className={cn(
                        `${rowHeight} text-sm`,
                        c.align === 'right' && 'text-right tabular-nums font-mono',
                        c.align === 'center' && 'text-center',
                        PRIORITY_HIDE_CLASSES[c.priority ?? DEFAULT_COLUMN_PRIORITY],
                        c.className,
                      )}
                    >
                      {c.render ? c.render(row) : String((row as Record<string, unknown>)?.[c.key] ?? '')}
                    </TableCell>
                  ))}
                  {hasActions && stickyActions && (
                    <TableCell
                      className={cn(
                        `${rowHeight} text-right`,
                        'sticky right-0 z-10 bg-card border-l border-border/60 shadow-[-8px_0_12px_-12px_rgba(0,0,0,0.25)]',
                        `w-[${actionsWidth}px]`,
                      )}
                    >
                      <div className="flex justify-end gap-1 px-2">
                        {actions!(row)}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {!loading && (serverSide ? totalRecords > 0 : sorted.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <Label htmlFor="datatable-page-size" className="sr-only">Rows per page</Label>
            <span aria-hidden>Rows per page</span>
            <select
              id="datatable-page-size"
              value={pageSize}
              onChange={(e) => handlePageSizeChange(Number(e.target.value))}
              className="h-9 rounded border border-border bg-background px-1.5 text-xs"
            >
              {[5, 10, 25, 50].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="outline"
                className="h-9 w-9 p-0"
                onClick={() => handlePageChange(Math.max(1, safePage - 1))}
                disabled={safePage <= 1}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-9 w-9 p-0"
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
  )
}
