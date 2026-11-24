import React from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EnterpriseShell } from '@/shared/components/layout/EnterpriseShell'
import * as useMobileHook from '@/shared/hooks/use-mobile'

const mockPush = vi.fn()
const mockReplace = vi.fn()
let currentPathname = '/'

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  usePathname: () => currentPathname,
}))

vi.mock('next-themes', () => ({
  useTheme: () => ({
    resolvedTheme: 'light',
    setTheme: vi.fn(),
  }),
}))

vi.mock('@/core/authorization/providers/AuthProvider', () => ({
  useAuth: () => ({
    user: {
      id: 'usr-1',
      name: 'Test Officer',
      tenant_id: 'ecl',
      roles: ['Surveyor'],
      permissions: ['*'],
      scope: { areaCd: 'AREA-01' },
    },
    isLoading: false,
  }),
}))

vi.mock('@/localization/hooks/useAppTranslation', () => ({
  useAppTranslation: () => (key: string, def?: string) => def || key,
}))

vi.mock('@/shared/components/notifications/NotificationCenter', () => ({
  NotificationCenter: () => <div data-testid="notification-center" />,
}))

vi.mock('@/localization/components/LanguageSwitcher', () => ({
  LanguageSwitcher: () => <div data-testid="language-switcher" />,
}))

describe('EnterpriseShell Mobile Drawer', () => {
  let isMobileMock = true

  beforeEach(() => {
    vi.clearAllMocks()
    currentPathname = '/'
    isMobileMock = true
    vi.spyOn(useMobileHook, 'useIsMobile').mockImplementation(() => isMobileMock)
    window.localStorage.clear()

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))

    Element.prototype.scrollIntoView = vi.fn()
  })

  it('passes breakpoint 1024 to useIsMobile for lg drawer alignment', () => {
    const spy = vi.spyOn(useMobileHook, 'useIsMobile')
    render(<EnterpriseShell><div>Content</div></EnterpriseShell>)
    expect(spy).toHaveBeenCalledWith(1024)
  })

  it('starts with mobile drawer closed and opens upon clicking the toggle button', () => {
    isMobileMock = true
    render(<EnterpriseShell><div>Page Body</div></EnterpriseShell>)

    const toggleButton = screen.getByLabelText('Toggle sidebar')
    const aside = screen.getByRole('complementary', { name: 'Main navigation' })

    // Initially closed on mobile: aside has -translate-x-full and aria-expanded is false
    expect(aside.className).toContain('-translate-x-full')
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false')

    // Click toggle button -> drawer opens
    fireEvent.click(toggleButton)
    expect(aside.className).toContain('translate-x-0')
    expect(toggleButton.getAttribute('aria-expanded')).toBe('true')

    // Backdrop should now be visible
    const backdrop = document.querySelector('.bg-black\\/30')
    expect(backdrop).not.toBeNull()

    // Click toggle button again -> drawer closes
    fireEvent.click(toggleButton)
    expect(aside.className).toContain('-translate-x-full')
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('.bg-black\\/30')).toBeNull()
  })

  it('closes mobile drawer when clicking the backdrop overlay', () => {
    isMobileMock = true
    render(<EnterpriseShell><div>Page Body</div></EnterpriseShell>)

    const toggleButton = screen.getByLabelText('Toggle sidebar')
    const aside = screen.getByRole('complementary', { name: 'Main navigation' })

    // Open drawer
    fireEvent.click(toggleButton)
    expect(aside.className).toContain('translate-x-0')

    const backdrop = document.querySelector('.bg-black\\/30')
    expect(backdrop).not.toBeNull()

    // Click backdrop
    fireEvent.click(backdrop!)
    expect(aside.className).toContain('-translate-x-full')
    expect(document.querySelector('.bg-black\\/30')).toBeNull()
  })

  it('closes mobile drawer when pressing Escape key', () => {
    isMobileMock = true
    render(<EnterpriseShell><div>Page Body</div></EnterpriseShell>)

    const toggleButton = screen.getByLabelText('Toggle sidebar')
    const aside = screen.getByRole('complementary', { name: 'Main navigation' })

    // Open drawer
    fireEvent.click(toggleButton)
    expect(aside.className).toContain('translate-x-0')

    // Press Escape
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(aside.className).toContain('-translate-x-full')
    expect(document.querySelector('.bg-black\\/30')).toBeNull()
  })

  it('closes mobile drawer and navigates when a nav item is clicked', () => {
    isMobileMock = true
    render(<EnterpriseShell><div>Page Body</div></EnterpriseShell>)

    const toggleButton = screen.getByLabelText('Toggle sidebar')
    const aside = screen.getByRole('complementary', { name: 'Main navigation' })

    // Open drawer
    fireEvent.click(toggleButton)
    expect(aside.className).toContain('translate-x-0')

    // Find a nav item inside the drawer (e.g. Dashboard)
    const dashboardButton = screen.getByRole('button', { name: /Dashboard/i })
    fireEvent.click(dashboardButton)

    // Navigated and drawer closed
    expect(mockPush).toHaveBeenCalledWith('/')
    expect(aside.className).toContain('-translate-x-full')
  })

  it('toggles sidebarHidden preference on desktop without affecting drawer', () => {
    isMobileMock = false
    render(<EnterpriseShell><div>Page Body</div></EnterpriseShell>)

    const toggleButton = screen.getByLabelText('Toggle sidebar')

    // On desktop, clicking toggle hides the vertical sidebar and sets sidebarHidden
    fireEvent.click(toggleButton)
    expect(window.localStorage.getItem('coalrr.sidebar_hidden')).toBe('1')

    // Tapping it again reveals vertical sidebar
    fireEvent.click(toggleButton)
    expect(window.localStorage.getItem('coalrr.sidebar_hidden')).toBe('0')
  })
})
