import { NextResponse } from 'next/server';
import { JobQueue } from '@/core/jobs/JobQueue';
import { generateDocumentUseCase } from '@/infrastructure/di/Container';
import { authorizeApi } from '@/core/authorization/middleware/authorize';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  // Enforce CRON_SECRET header or fallback to Super Admin session
  const authHeader = req.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  const isAuthorizedCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!isAuthorizedCron) {
    const auth = await authorizeApi('*');
    if (!auth.success) return auth.response;
  }

  try {
    const processedCount = await JobQueue.processNext(10, async (jobType, payload) => {
      switch (jobType) {
        case 'GENERATE_DOCUMENT':
          await generateDocumentUseCase.execute({ instanceId: payload.instanceId });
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
