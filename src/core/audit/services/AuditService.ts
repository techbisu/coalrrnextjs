import { getRequestContext } from '@/core/context/RequestContext'

// Lazy import to avoid circular dependency:
// AuditService → JobDispatcherService → processDomainEvent.job → AuditService
let _jobDispatcher: any = undefined
const getJobDispatcher = async () => {
  if (!_jobDispatcher) {
    const mod = await import('@/core/jobs/services/JobDispatcherService')
    _jobDispatcher = mod.jobDispatcher
  }
  return _jobDispatcher
}

export class AuditService {
  /**
   * Automatically queues an audit event based on a database change 
   * (e.g., from Prisma Extension)
   */
  async updateRecord(
    table: string, 
    action: 'CREATE' | 'UPDATE' | 'DELETE', 
    conditions: any, 
    oldData: any, 
    newData: any, 
    userId?: string,
    ipAddress?: string,
    userAgent?: string,
    timestamp?: Date
  ) {
    // Dispatch to centralized JobDispatcherService
    const jd = await getJobDispatcher()
    if (!jd) {
       console.warn('JobDispatcher not initialized');
       return;
    }
    const context = getRequestContext()
    const executionScope: 'tenant' | 'system' =
      context.tenantId && context.userId ? 'tenant' : 'system'

    await jd.dispatch('auditLog', {
      type: 'RECORD_CHANGE',
      payload: {
        table,
        action,
        conditions,
        oldData,
        newData,
        userId,
        ipAddress,
        userAgent,
        timestamp: timestamp || new Date()
      }
    }, { executionScope })
  }

  /**
   * Manually logs a custom business activity
   */
  async logCustomAction(options: {
    activity: string,
    userId?: string,
    ipAddress?: string,
    userAgent?: string,
    timestamp?: Date,
    metadata?: Record<string, unknown>,
    [key: string]: any
  }) {
    // Dispatch to centralized JobDispatcherService
    const jd = await getJobDispatcher()
    if (!jd) {
       console.warn('JobDispatcher not initialized');
       return;
    }
    const { activity, userId, ipAddress, userAgent, timestamp, metadata, ...rest } = options
    const context = getRequestContext()
    const executionScope: 'tenant' | 'system' =
      context.tenantId && context.userId ? 'tenant' : 'system'

    await jd.dispatch('auditLog', {
      type: 'CUSTOM_ACTIVITY',
      payload: {
        activity,
        userId,
        ipAddress,
        userAgent,
        timestamp: timestamp || new Date(),
        metadata,
        ...rest,
      }
    }, { executionScope })
  }

  /**
   * Fallback for older interface compatibility (if needed)
   */
  async activity(options: any) {
    await this.logCustomAction({
      activity: options.description || options.event || 'UNKNOWN',
      userId: options.metadata?.user_id,
    })
  }

  /**
   * Fallback for older interface compatibility
   */
  async log(module: string, eventType: string, description: string, metadata: any) {
    await this.logCustomAction({
      activity: description || eventType || 'UNKNOWN',
      userId: metadata?.user_id,
    })
  }
}

// Export a singleton for backwards compatibility, but prefer DI when possible
export const Audit = new AuditService()
