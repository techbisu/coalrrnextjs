export function formatINR(value: string | number | { toString(): string } | null | undefined): string {
  if (value == null) return '₹0.00'
  const str = typeof value === 'object' && 'toString' in value ? value.toString() : value
  const n = typeof str === 'string' ? Number(str) : str
  if (isNaN(n)) {
    // Non-numeric strings pass through unchanged; NaN numbers / nullish
    // degrade safely instead of rendering "NaN"/"undefined" in documents.
    if (typeof value === 'number') return '₹0.00'
    return String(value)
  }
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n)
}

export const formatRupee = formatINR


export function formatNumber(value: string | number, decimals = 2): string {
  const n = typeof value === 'string' ? Number(value) : value
  if (isNaN(n)) return value as string
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: decimals }).format(n)
}

export function timeAgo(val: string | number | null | undefined): string {
  if (!val) return 'Unknown'
  
  let d: number
  if (typeof val === 'number') {
    d = val > 1e11 ? val : val * 1000
  } else if (!isNaN(Number(val))) {
    const num = Number(val)
    d = num > 1e11 ? num : num * 1000
  } else {
    d = new Date(val).getTime()
  }

  if (isNaN(d)) return 'Unknown'

  const diff = Date.now() - d
  const sec = Math.floor(diff / 1000)
  if (sec < 0) return 'Just now'
  if (sec < 60) return `${sec}s ago`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  return `${day}d ago`
}

export function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000)
}

/**
 * Fixed-decimal numeric display (toFixed semantics with NaN guard).
 * Use when trailing zeros matter (e.g. acres: "2.5000"). For grouped
 * thousands separators use formatNumber instead.
 */
export function formatFixedNumber(value: string | number | undefined | null, decimals = 2): string {
  const num = typeof value === 'number' ? value : parseFloat(String(value || 0))
  return isNaN(num) ? Number(0).toFixed(decimals) : num.toFixed(decimals)
}

/** Date-only display, en-IN: "25 Aug 2026". */
export function formatDate(value: string | number | Date): string {
  return new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

/**
 * Date of Birth display formatted as DD/MM/YYYY (e.g. 12/04/1985).
 * Safely handles Date objects, timestamps, ISO strings, YYYY-MM-DD strings,
 * and already formatted DD/MM/YYYY strings without timezone shifts.
 * Falls back to `fallback` (default 'N/A') on invalid or missing values.
 */
export function formatDOB(
  value: string | number | Date | null | undefined,
  fallback = 'N/A'
): string {
  if (value == null) return fallback

  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return fallback

    // Match YYYY-MM-DD or YYYY/MM/DD (with optional timestamp suffix like T00:00:00... or space)
    const ymdMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/)
    if (ymdMatch) {
      const year = ymdMatch[1]
      const month = ymdMatch[2].padStart(2, '0')
      const day = ymdMatch[3].padStart(2, '0')
      const y = Number(year)
      const m = Number(month)
      const d = Number(day)
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 0) {
        const testDate = new Date(Date.UTC(y, m - 1, d))
        if (
          testDate.getUTCFullYear() === y &&
          testDate.getUTCMonth() === m - 1 &&
          testDate.getUTCDate() === d
        ) {
          return `${day}/${month}/${year}`
        }
      }
      return fallback
    }

    // Match DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)
    if (dmyMatch) {
      const day = dmyMatch[1].padStart(2, '0')
      const month = dmyMatch[2].padStart(2, '0')
      const year = dmyMatch[3]
      const y = Number(year)
      const m = Number(month)
      const d = Number(day)
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 0) {
        const testDate = new Date(Date.UTC(y, m - 1, d))
        if (
          testDate.getUTCFullYear() === y &&
          testDate.getUTCMonth() === m - 1 &&
          testDate.getUTCDate() === d
        ) {
          return `${day}/${month}/${year}`
        }
      }
      return fallback
    }

    // Generic parse fallback
    const parsed = new Date(trimmed)
    if (isNaN(parsed.getTime())) return fallback
    const day = String(parsed.getDate()).padStart(2, '0')
    const month = String(parsed.getMonth() + 1).padStart(2, '0')
    const year = parsed.getFullYear()
    return `${day}/${month}/${year}`
  }

  if (value instanceof Date) {
    if (isNaN(value.getTime())) return fallback
    const day = String(value.getDate()).padStart(2, '0')
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const year = value.getFullYear()
    return `${day}/${month}/${year}`
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return fallback
    const parsed = new Date(value)
    if (isNaN(parsed.getTime())) return fallback
    const day = String(parsed.getDate()).padStart(2, '0')
    const month = String(parsed.getMonth() + 1).padStart(2, '0')
    const year = parsed.getFullYear()
    return `${day}/${month}/${year}`
  }

  return fallback
}

/** Date + time display, en-IN: "25 Aug 2026, 10:30 am". */
export function formatDateTime(value: string | number | Date): string {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

/**
 * Indian compact currency magnitude: "1.25 Cr" / "3.50 Lakhs",
 * grouped number below ₹1,00,000. Non-positive/NaN → "0.00".
 */
export function formatINRCompact(value: number): string {
  const val = Number(value)
  if (isNaN(val) || val <= 0) return '0.00'
  if (val >= 10000000) return `${(val / 10000000).toFixed(2)} Cr`
  if (val >= 100000) return `${(val / 100000).toFixed(2)} Lakhs`
  return val.toLocaleString('en-IN')
}

export const formatLakhsCrores = formatINRCompact


/** Human-readable byte size: 1536 → "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Bytes'
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1)
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

/**
 * Masked PAN display for UI rendering (never expose full PAN — security.md):
 * maskPan('1234') → "***-****-1234".
 */
export function maskPan(panLast4?: string | null, fullPan?: string | null): string {
  if (panLast4 && panLast4.length === 4) {
    return `***-****-${panLast4}`
  }
  if (fullPan && fullPan.length >= 4) {
    return `***-****-${fullPan.slice(-4)}`
  }
  return '***-****-****'
}
