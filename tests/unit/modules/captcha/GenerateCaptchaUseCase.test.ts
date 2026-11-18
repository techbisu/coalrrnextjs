import { describe, expect, it, vi } from 'vitest'
import { GenerateCaptchaUseCase } from '@/modules/captcha/application/use-cases/GenerateCaptchaUseCase'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { PrismaCaptchaAuditRepository } from '@/modules/captcha/infrastructure/repositories/PrismaCaptchaAuditRepository'
import { Audit } from '@/core/audit/services/AuditService'

describe('GenerateCaptchaUseCase', () => {
  it('generates captcha and dispatches expireCaptchas with system scope in unauthenticated context', async () => {
    const mockCaptchaRepo = {
      saveChallenge: vi.fn().mockImplementation(async (payload) => ({
        id: payload.id,
        ...payload,
      })),
      getChallengeById: vi.fn(),
      markSolved: vi.fn(),
      expireOlderThan: vi.fn(),
    }

    const mockConfigRepo = {
      getConfig: vi.fn().mockResolvedValue({
        id: 'cfg-1',
        provider: 'math',
        difficulty: 'easy',
        expiration_minutes: 5,
        max_attempts: 3,
        enable_audio: false,
      }),
      updateConfig: vi.fn(),
    }

    const auditSpy = vi.spyOn(Audit, 'logCustomAction')
    const dispatchSystemSpy = vi.spyOn(jobDispatcher, 'dispatchSystem')

    const auditRepo = new PrismaCaptchaAuditRepository()
    const useCase = new GenerateCaptchaUseCase(
      mockCaptchaRepo as any,
      mockConfigRepo as any,
      auditRepo
    )

    const result = await useCase.execute('login', '127.0.0.1', 'Vitest-Agent')

    expect(result).toHaveProperty('id')
    expect(result).toHaveProperty('challenge')
    expect(result).toHaveProperty('expires_at')
    expect(mockCaptchaRepo.saveChallenge).toHaveBeenCalledTimes(1)
    expect(auditSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: 'CAPTCHA_GENERATED: login',
        ipAddress: '127.0.0.1',
      })
    )
    expect(dispatchSystemSpy).toHaveBeenCalledWith('expireCaptchas', {})
  })
})
