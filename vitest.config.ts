import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html', 'lcov'],
      exclude: [
        'node_modules/',
        'tests/',
        '**/*.d.ts',
        '**/*.config.*',
        '**/mockData',
        '.next/',
      ],
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 70,
        statements: 70,
      },
    },
    include: ['tests/**/*.test.{ts,tsx}'],
  },
  resolve: {
    alias: {
      '@/components/ui': path.resolve(__dirname, './src/shared/components/ui'),
      '@/hooks': path.resolve(__dirname, './src/shared/hooks'),
      '@/authorization': path.resolve(__dirname, './src/core/authorization'),
      '@/audit': path.resolve(__dirname, './src/core/audit'),
      '@/notifications': path.resolve(__dirname, './src/core/notifications'),
      '@/lib/engines/workflow': path.resolve(__dirname, './src/core/workflow'),
      '@': path.resolve(__dirname, './src'),
      'server-only': path.resolve(__dirname, './tests/mocks/server-only.ts'),
    },
  },
})
