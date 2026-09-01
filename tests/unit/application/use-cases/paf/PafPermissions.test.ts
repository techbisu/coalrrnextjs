import { describe, it, expect, vi } from 'vitest'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

describe('PafPermissions', () => {
  it('defines the correct permissions structure', () => {
    expect(PAF_PERMISSIONS.VIEW).toBe('paf.view')
    expect(PAF_PERMISSIONS.CREATE).toBe('paf.create')
    expect(PAF_PERMISSIONS.EDIT).toBe('paf.edit')
    expect(PAF_PERMISSIONS.VERIFY).toBe('paf.verify')
    expect(PAF_PERMISSIONS.LOCK).toBe('paf.lock')
  })
})
