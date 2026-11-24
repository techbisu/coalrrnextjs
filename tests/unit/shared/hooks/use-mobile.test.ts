import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useIsMobile } from '@/shared/hooks/use-mobile'

describe('useIsMobile', () => {
  let listeners: Array<() => void> = []

  beforeEach(() => {
    listeners = []
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1024,
    })

    window.matchMedia = vi.fn().mockImplementation((query: string) => {
      const match = query.match(/max-width:\s*(\d+)px/)
      const maxPx = match ? parseInt(match[1], 10) : 767
      const matches = window.innerWidth <= maxPx
      return {
        matches,
        media: query,
        onchange: null,
        addEventListener: vi.fn((event: string, cb: () => void) => {
          if (event === 'change') listeners.push(cb)
        }),
        removeEventListener: vi.fn((event: string, cb: () => void) => {
          listeners = listeners.filter((l) => l !== cb)
        }),
        addListener: vi.fn((cb: () => void) => listeners.push(cb)),
        removeListener: vi.fn((cb: () => void) => {
          listeners = listeners.filter((l) => l !== cb)
        }),
        dispatchEvent: vi.fn(),
      }
    })
  })

  it('returns false by default when viewport is desktop size (1024px) with default 768px breakpoint', () => {
    window.innerWidth = 1024
    const { result } = renderHook(() => useIsMobile())
    expect(result.current).toBe(false)
  })

  it('returns true when viewport is mobile size (500px) with default 768px breakpoint', () => {
    window.innerWidth = 500
    const { result } = renderHook(() => useIsMobile())
    expect(result.current).toBe(true)
  })

  it('supports custom breakpoint 1024px for lg drawer layout', () => {
    // 900px is tablet/mobile for lg breakpoint (1024)
    window.innerWidth = 900
    const { result } = renderHook(() => useIsMobile(1024))
    expect(result.current).toBe(true)

    // 1024px is desktop
    act(() => {
      window.innerWidth = 1024
      listeners.forEach((l) => l())
    })
    expect(result.current).toBe(false)
  })
})
