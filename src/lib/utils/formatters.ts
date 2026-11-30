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

export function timeAgo(val: string | number | Date | null | undefined): string {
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
 * Date-of-birth display, DD/MM/YYYY (statutory form convention, e.g. "01/01/2000").
 * Missing or unparseable values return the supplied fallback.
 */
export function formatDOB(
  value: string | number | Date | null | undefined,
  fallback = 'N/A'
): string {
  if (value === null || value === undefined || value === '') return fallback
  const d = new Date(value)
  if (isNaN(d.getTime())) return fallback
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  return `${day}/${month}/${d.getFullYear()}`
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

/**
 * Masked Aadhaar display for UI and document rendering (DEC-3, PII Protection):
 * maskAadhaar('123456789012') → "•••• •••• 9012".
 */
export function maskAadhaar(rawAadhaar?: string | null): string {
  if (!rawAadhaar || !rawAadhaar.trim()) return '—'
  const clean = rawAadhaar.trim().replace(/\s+/g, '')
  if (clean.length >= 4) {
    return `•••• •••• ${clean.slice(-4)}`
  }
  return clean
}

/**
 * Masked Phone Number display for safe rendering and Audit Logs (DEC-3, PII Protection):
 * maskPhoneNumber('9876543210') -> "+91 ******3210"
 * maskPhoneNumber('+919876543210') -> "+91 ******3210"
 */
export function maskPhoneNumber(phone?: string | null): string {
  if (!phone || !phone.trim()) return '—'
  const clean = phone.trim().replace(/\D/g, '')
  if (clean.length < 4) return '+91 ******'
  const last4 = clean.slice(-4)
  return `+91 ******${last4}`
}

/**
 * Masked Email display for safe rendering and Audit Logs (DEC-3, PII Protection):
 * maskEmail('citizen@example.com') -> "c*****n@example.com"
 */
export function maskEmail(email?: string | null): string {
  if (!email || !email.trim()) return '—'
  const clean = email.trim()
  const atIndex = clean.indexOf('@')
  if (atIndex <= 1) return '***@' + (clean.split('@')[1] || '')
  const name = clean.slice(0, atIndex)
  const domain = clean.slice(atIndex)
  if (name.length <= 2) {
    return `${name[0]}*${domain}`
  }
  return `${name[0]}${'*'.repeat(name.length - 2)}${name[name.length - 1]}${domain}`
}

/**
 * Masked Bank Account display for safe rendering (DEC-3, PII Protection):
 * maskBankAccount('123456789012') -> "•••• 9012"
 */
export function maskBankAccount(accountNo?: string | null): string {
  if (!accountNo || !accountNo.trim()) return '—'
  const clean = accountNo.trim()
  if (clean.length >= 4) {
    return `•••• ${clean.slice(-4)}`
  }
  return '••••'
}


/**
 * Banker's rounding (Round Half to Even) to specified decimal places.
 * Complies with IEEE 754 financial precision and statutory compensation calculations.
 */
export function roundToBankers(value: string | number | { toString(): string } | null | undefined, decimals = 2): string {
  if (value == null) return Number(0).toFixed(decimals)
  try {
    const str = typeof value === 'object' && 'toString' in value ? value.toString() : String(value)
    const n = parseFloat(str)
    if (isNaN(n)) return Number(0).toFixed(decimals)
    
    const factor = Math.pow(10, decimals)
    const shifted = n * factor
    const integerPart = Math.floor(shifted)
    const fractionalPart = shifted - integerPart
    
    const epsilon = 1e-9
    let roundedInteger: number
    if (Math.abs(fractionalPart - 0.5) < epsilon) {
      roundedInteger = integerPart % 2 === 0 ? integerPart : integerPart + 1
    } else {
      roundedInteger = Math.round(shifted)
    }
    
    return (roundedInteger / factor).toFixed(decimals)
  } catch {
    return Number(0).toFixed(decimals)
  }
}

/**
 * Calculates current age in full completed years from a given date of birth.
 * Returns null if dob is null, undefined, invalid, or in the future.
 */
export function calculateAge(dob: string | Date | null | undefined): number | null {
  if (!dob) return null
  const birthDate = typeof dob === 'string' ? new Date(dob) : dob
  if (isNaN(birthDate.getTime())) return null

  const today = new Date()
  let age = today.getFullYear() - birthDate.getFullYear()
  const monthDiff = today.getMonth() - birthDate.getMonth()

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--
  }

  return age >= 0 ? age : null
}

