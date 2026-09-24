import { MockEdxOutcomeUseCase } from '@/application/use-cases/edx/MockEdxOutcomeUseCase'

const globalForEdxDI = globalThis as unknown as {
  mockEdxOutcomeUseCase: MockEdxOutcomeUseCase | undefined
}

export const mockEdxOutcomeUseCase =
  globalForEdxDI.mockEdxOutcomeUseCase ?? new MockEdxOutcomeUseCase()

if (process.env.NODE_ENV !== 'production') {
  globalForEdxDI.mockEdxOutcomeUseCase = mockEdxOutcomeUseCase
}
