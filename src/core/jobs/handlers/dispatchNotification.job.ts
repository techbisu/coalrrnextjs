import { NotificationJob } from '../../notifications/types'
import { NotificationConfig } from '../../notifications/NotificationConfig'
import { InAppProvider, MockPushProvider } from '../../notifications/providers/MockProviders'
import { NodemailerProvider } from '../../notifications/providers/NodemailerProvider'
import { SmsProviderFactory } from '../../notifications/providers/sms/SmsProviderFactory'
import { NOTIFICATION_CHANNELS, NOTIFICATION_STATUSES } from '@/core/config/notification-channels.config'

export const dispatchNotification = async (job: NotificationJob): Promise<void> => {
  console.log(`[dispatchNotification.job] Dispatching ${job.channel} to ${job.recipient_contact}`)
  
  let provider;
  
  switch (job.channel) {
    case NOTIFICATION_CHANNELS.EMAIL:
      provider = new NodemailerProvider();
      break;
    case NOTIFICATION_CHANNELS.SMS:
      provider = SmsProviderFactory.getProvider();
      break;
    case NOTIFICATION_CHANNELS.IN_APP:
      provider = new InAppProvider();
      break;
    case NOTIFICATION_CHANNELS.PUSH:
      provider = new MockPushProvider();
      break;
    default:
      throw new Error(`No provider registered for channel ${job.channel}`);
  }

  try {
    const result = await provider.deliver(job)

    if (result.success) {
      await NotificationConfig.storage.updateNotificationLog(job.logId, { 
        status: NOTIFICATION_STATUSES.DELIVERED, 
        delivered_at: new Date() 
      })
    } else {
      throw new Error('Provider returned false for success')
    }
  } catch (error: any) {
    await NotificationConfig.storage.updateNotificationLog(job.logId, { 
      status: NOTIFICATION_STATUSES.FAILED, 
      failure_reason: error.message 
    });
    // Rethrow error so JobDispatcherService / BullMQ captures the failure and triggers backoff retries if configured
    throw error;
  }
}

