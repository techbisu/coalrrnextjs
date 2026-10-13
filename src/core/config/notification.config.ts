import { env } from '@/core/config/env';
import { NOTIFICATION_PRIORITIES } from '@/core/config/notification-channels.config';

export const notificationConfig = {
  maxRetries: env.NOTIFICATION_MAX_RETRIES,
  retryBackoffMs: env.NOTIFICATION_RETRY_BACKOFF_MS,
  defaultPriority: NOTIFICATION_PRIORITIES.NORMAL,
} as const;

