import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { getRequestContext, runWithRequestContext } from '@/core/context/RequestContext'

const testJobName = '__job_envelope_security_test__'
let JobDispatcherService: any
let jobHandlers: Record<string, (payload: any) => Promise<any>>

describe('job execution envelope security', () => {
  let dispatcher: any

  beforeAll(async () => {
    vi.unmock('@/core/jobs/services/JobDispatcherService')
    const module = await import('@/core/jobs/services/JobDispatcherService')
    JobDispatcherService = module.JobDispatcherService
    jobHandlers = module.jobHandlers
    dispatcher = new JobDispatcherService()
  }, 60000)

  afterEach(() => {
    delete jobHandlers[testJobName]
  })

  it('rejects caller-supplied reserved tenant metadata', async () => {
    jobHandlers[testJobName] = async () => undefined

    await expect(dispatcher.dispatch(testJobName, {
      __tenant_context: { tenant_id: 'attacker', user_id: 'attacker', access_mode: 'admin' },
    })).rejects.toThrow('Reserved job metadata')
  })

  it('rejects a job without explicit or inherited execution scope', async () => {
    jobHandlers[testJobName] = async () => undefined

    await expect(dispatcher.dispatch(testJobName, { value: 1 })).rejects.toThrow('requires explicit tenant or system execution scope')
  })

  it('defaults to system scope for known system jobs without active tenant context', async () => {
    let observed: ReturnType<typeof getRequestContext> | undefined
    const originalHandler = jobHandlers.expireCaptchas
    try {
      jobHandlers.expireCaptchas = async () => {
        observed = getRequestContext()
      }
      await dispatcher.dispatch('expireCaptchas', {})
      expect(observed).toMatchObject({ userId: 'SYSTEM:JOB:expireCaptchas', accessMode: 'admin' })
      expect(observed?.tenantId).toBeUndefined()
    } finally {
      jobHandlers.expireCaptchas = originalHandler
    }
  })

  it('defaults to system scope for auditLog without active tenant context', async () => {
    let observed: ReturnType<typeof getRequestContext> | undefined
    const originalHandler = jobHandlers.auditLog
    try {
      jobHandlers.auditLog = async () => {
        observed = getRequestContext()
      }
      await dispatcher.dispatch('auditLog', { type: 'CUSTOM_ACTIVITY', payload: {} })
      expect(observed).toMatchObject({ userId: 'SYSTEM:JOB:auditLog', accessMode: 'admin' })
      expect(observed?.tenantId).toBeUndefined()
    } finally {
      jobHandlers.auditLog = originalHandler
    }
  })

  it('propagates trusted tenant context and strips envelope metadata', async () => {
    let observed: ReturnType<typeof getRequestContext> | undefined
    let payload: unknown
    jobHandlers[testJobName] = async (receivedPayload) => {
      observed = getRequestContext()
      payload = receivedPayload
    }

    await dispatcher.dispatchTenant(testJobName, { value: 1 }, {
      tenant_id: 'tenant-a',
      user_id: 'user-a',
      access_mode: 'worker',
    })

    expect(observed).toMatchObject({ tenantId: 'tenant-a', userId: 'user-a', accessMode: 'worker' })
    expect(payload).toEqual({ value: 1 })
  })

  it('propagates system scope without tenant context', async () => {
    let observed: ReturnType<typeof getRequestContext> | undefined
    jobHandlers[testJobName] = async () => {
      observed = getRequestContext()
    }

    await dispatcher.dispatchSystem(testJobName, {})

    expect(observed).toMatchObject({ userId: `SYSTEM:JOB:${testJobName}`, accessMode: 'admin' })
    expect(observed?.tenantId).toBeUndefined()
  })

  it('inherits tenant context from the active request context', async () => {
    let observed: ReturnType<typeof getRequestContext> | undefined
    jobHandlers[testJobName] = async () => {
      observed = getRequestContext()
    }

    await runWithRequestContext({ tenantId: 'tenant-b', userId: 'user-b', accessMode: 'user' }, async () => {
      await dispatcher.dispatch(testJobName, {})
    })

    expect(observed).toMatchObject({ tenantId: 'tenant-b', userId: 'user-b', accessMode: 'user' })
  })
})
