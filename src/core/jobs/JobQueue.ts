import { db } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';
import { getRequestContext, runWithRequestContext } from '@/core/context/RequestContext';
import type { TenantTransactionContext } from '@/core/database/ITransactionManager';

export const JOB_TYPES = {
  FORM3_WINDOW_EXPIRY_SWEEP: 'FORM3_WINDOW_EXPIRY_SWEEP',
  COMPENSATION_WINDOW_SWEEP: 'COMPENSATION_WINDOW_SWEEP',
  EMPLOYMENT_PUBLICATION_SWEEP: 'EMPLOYMENT_PUBLICATION_SWEEP',
  GENERATE_DOCUMENT: 'GENERATE_DOCUMENT',
} as const;

export type BackgroundJobType = (typeof JOB_TYPES)[keyof typeof JOB_TYPES] | (string & {});

export class JobQueue {
  private static readonly SYSTEM_JOB_TYPES: ReadonlySet<string> = new Set([
    JOB_TYPES.FORM3_WINDOW_EXPIRY_SWEEP,
    JOB_TYPES.COMPENSATION_WINDOW_SWEEP,
    JOB_TYPES.EMPLOYMENT_PUBLICATION_SWEEP,
  ]);
  /**
   * Enqueues a new background job to be processed.
   */
  static async enqueue(job_type: BackgroundJobType, payload: Record<string, any>) {
    if (Object.prototype.hasOwnProperty.call(payload, '__tenant_context') || Object.prototype.hasOwnProperty.call(payload, '__execution_scope')) {
      throw new Error('Reserved job metadata cannot be supplied in the business payload');
    }
    const context = getRequestContext();
    const tenantContext: TenantTransactionContext | undefined = context.tenantId && context.userId
      ? { tenant_id: context.tenantId, user_id: context.userId, access_mode: context.accessMode ?? 'user' }
      : undefined;
    const executionScope = tenantContext ? 'tenant' : JobQueue.SYSTEM_JOB_TYPES.has(job_type) ? 'system' : undefined;
    if (!executionScope) throw new Error(`Job '${job_type}' requires tenant context before enqueue`);
    const jobPayload = {
      ...payload,
      __execution_scope: executionScope,
      ...(tenantContext ? { __tenant_context: tenantContext } : {}),
    };
    return await db.background_job.create({
      data: {
        id: uuidv4(),
        job_type,
        payload: JSON.stringify(jobPayload),
        status: 'PENDING',
        updt_ts: new Date(),
      },
    });
  }

  /**
   * Processes all pending jobs (up to a limit).
   * Note: This acquires a lock on the job to prevent concurrent execution.
   */
  static async processNext(limit: number = 10, processor: (type: string, payload: any) => Promise<void>) {
    const lockId = uuidv4();
    
    // 1. Find jobs to lock
    const pendingJobs = await db.background_job.findMany({
      where: {
        status: 'PENDING',
      },
      take: limit,
      orderBy: { id: 'asc' },
    });

    if (pendingJobs.length === 0) return 0;

    const jobIds = pendingJobs.map(j => j.id);

    // 2. Lock them
    await db.background_job.updateMany({
      where: {
        id: { in: jobIds },
        status: 'PENDING', // Ensure they haven't been picked up
      },
      data: {
        status: 'PROCESSING',
        locked_by: lockId,
        updt_ts: new Date(),
      },
    });

    // 3. Fetch only the successfully locked jobs
    const lockedJobs = await db.background_job.findMany({
      where: {
        id: { in: jobIds },
        locked_by: lockId,
        status: 'PROCESSING',
      },
    });

    // 4. Process them
    for (const job of lockedJobs) {
      try {
        const rawPayload = JSON.parse(job.payload);
        const tenantContext = rawPayload.__tenant_context as TenantTransactionContext | undefined;
        const executionScope = rawPayload.__execution_scope;
        if (executionScope !== 'tenant' && executionScope !== 'system') throw new Error('Missing background job execution scope');
        if (executionScope === 'tenant' && (!tenantContext?.tenant_id || !tenantContext?.user_id)) throw new Error('Tenant job missing tenant context');
        if (executionScope === 'system' && tenantContext) throw new Error('System job must not carry tenant context');
        const { __tenant_context: _context, __execution_scope: _scope, ...payload } = rawPayload;
        await runWithRequestContext({
          userId: tenantContext?.user_id ?? `SYSTEM:${job.job_type}`,
          tenantId: tenantContext?.tenant_id,
          accessMode: tenantContext?.access_mode ?? 'admin',
        }, async () => processor(job.job_type, payload));
        
        // Mark as completed
        await db.background_job.update({
          where: { id: job.id },
          data: {
            status: 'COMPLETED',
            locked_by: null,
            updt_ts: new Date(),
          },
        });
      } catch (error: any) {
        // Mark as failed
        const newAttempts = job.attempts + 1;
        const newStatus = newAttempts >= job.max_attempts ? 'FAILED' : 'PENDING';
        
        await db.background_job.update({
          where: { id: job.id },
          data: {
            status: newStatus,
            attempts: newAttempts,
            locked_by: null,
            updt_ts: new Date(),
          },
        });
      }
    }

    return lockedJobs.length;
  }
}
