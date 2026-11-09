import { NextResponse } from 'next/server';
import { JobQueue } from '@/core/jobs/JobQueue';
import { generateDocumentUseCase } from '@/infrastructure/di/Container';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { compensationWindowSweepJob } from '@/core/jobs/handlers/compensationWindowSweep.job';
import { employmentPublicationSweepJob } from '@/core/jobs/handlers/employmentPublicationSweep.job';
import { form3WindowExpirySweepJob } from '@/core/jobs/handlers/form3WindowExpirySweep.job';

import { env } from '@/core/config/env';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  // Enforce CRON_SECRET header or fallback to Super Admin session
  const authHeader = req.headers.get('authorization');
  const cronSecret = env.CRON_SECRET;
  const isAuthorizedCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!isAuthorizedCron) {
    const auth = await authorizeApi('*');
    if (!auth.success) return auth.response;
  }

  try {
    // 1. Dispatch periodic sweeps via JobDispatcherService
    await jobDispatcher.dispatchSystem('compensationWindowSweep', {});
    await jobDispatcher.dispatchSystem('employmentPublicationSweep', {});
    await jobDispatcher.dispatchSystem('form3WindowExpirySweep', {});

    // 2. Process asynchronous queue jobs
    const processedCount = await JobQueue.processNext(10, async (jobType, payload) => {
      switch (jobType) {
        case 'GENERATE_DOCUMENT':
          await generateDocumentUseCase.execute({ instanceId: payload.instanceId });
          break;
        case 'COMPENSATION_WINDOW_SWEEP':
          await compensationWindowSweepJob(payload);
          break;
        case 'EMPLOYMENT_PUBLICATION_SWEEP':
          await employmentPublicationSweepJob(payload);
          break;
        case 'FORM3_WINDOW_EXPIRY_SWEEP':
          await form3WindowExpirySweepJob(payload);
          break;
        default:
          throw new Error(`Unknown job type: ${jobType}`);
      }
    });

    return NextResponse.json({ success: true, processedCount });
  } catch (error: any) {
    console.error('[Cron] Job processing failed:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
