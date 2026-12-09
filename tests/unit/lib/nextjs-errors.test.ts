import { describe, it, expect } from 'vitest'
import {
  isDynamicServerError,
  isNextControlFlowError,
  rethrowIfNextControlFlowError,
} from '@/lib/utils/nextjs-errors'

describe('nextjs-errors helpers', () => {
  it('detects DYNAMIC_SERVER_USAGE directly and via cause chain', () => {
    const directErr = Object.assign(new Error('Dynamic server usage: cookies'), {
      digest: 'DYNAMIC_SERVER_USAGE',
    })
    const wrappedErr = new Error('Wrapped dynamic error', { cause: directErr })
    const ordinaryErr = new Error('DB connection refused')

    expect(isDynamicServerError(directErr)).toBe(true)
    expect(isDynamicServerError(wrappedErr)).toBe(true)
    expect(isDynamicServerError(ordinaryErr)).toBe(false)
    expect(isDynamicServerError(null)).toBe(false)
    expect(isDynamicServerError('DYNAMIC_SERVER_USAGE')).toBe(false)
  })

  it('detects Next.js router and dynamic control-flow errors without false positives', () => {
    const redirectErr = Object.assign(new Error('NEXT_REDIRECT'), {
      digest: 'NEXT_REDIRECT;replace;/;307;',
    })
    const notFoundErr = Object.assign(new Error('NEXT_HTTP_ERROR_FALLBACK'), {
      digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
    })
    const dynamicErr = Object.assign(new Error('Dynamic server usage'), {
      digest: 'DYNAMIC_SERVER_USAGE',
    })
    const cyclicErr: { digest?: string; cause?: unknown } = { digest: 'OTHER' }
    cyclicErr.cause = cyclicErr

    expect(isNextControlFlowError(redirectErr)).toBe(true)
    expect(isNextControlFlowError(notFoundErr)).toBe(true)
    expect(isNextControlFlowError(dynamicErr)).toBe(true)
    expect(isNextControlFlowError(cyclicErr)).toBe(false)
    expect(isNextControlFlowError(new Error('Normal failure'))).toBe(false)
  })

  it('rethrows Next.js control-flow errors and ignores ordinary runtime errors', () => {
    const dynamicErr = Object.assign(new Error('Dynamic server usage'), {
      digest: 'DYNAMIC_SERVER_USAGE',
    })
    const dbErr = new Error('ECONNRESET')

    expect(() => rethrowIfNextControlFlowError(dynamicErr)).toThrow(dynamicErr)
    expect(() => rethrowIfNextControlFlowError(dbErr)).not.toThrow()
  })
})
