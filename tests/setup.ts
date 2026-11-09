/**
 * Test Setup - Global configuration for Vitest.
 * Runs before all tests.
 */
import { expect, afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

// Cleanup after each test
afterEach(() => {
  cleanup()
})

// Mock Next.js modules
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => ({
    get: vi.fn(),
  }),
  usePathname: () => '',
}))

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  })),
  headers: vi.fn().mockResolvedValue(new Headers()),
}))

import dotenv from 'dotenv';
dotenv.config(); // Load .env variables for tests
// Existing .env DATABASE_URL will be used automatically

// Mock Background Job Dispatcher to prevent unhandled live DB & notification errors in unit tests
vi.mock('@/core/jobs/services/JobDispatcherService', () => {
  const mockDispatch = vi.fn().mockResolvedValue({ success: true })
  class MockJobDispatcherService {
    dispatch = mockDispatch
    dispatchTenant = mockDispatch
    dispatchSystem = mockDispatch
  }
  return {
    JobDispatcherService: MockJobDispatcherService,
    jobDispatcher: new MockJobDispatcherService(),
    jobHandlers: {},
  }
})
