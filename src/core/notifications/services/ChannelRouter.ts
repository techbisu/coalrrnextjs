import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { NotificationConfig } from '../NotificationConfig'
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_STATUSES,
  type NotificationChannel,
} from '@/core/config/notification-channels.config'

export class ChannelRouter {
  public static async dispatch(
    event_id: string,
    event_name: string,
    channel: string,
    priority: string,
    contactInfo: string,
    recipient_id: string | undefined,
    payload: Record<string, any>
  ) {
    // 1. Create a notification_log entry (status PENDING)
    const log = await NotificationConfig.storage.createNotificationLog({
      event_id: event_name,
      recipient_id,
      recipient_contact: contactInfo,
      channel,
      payload: JSON.stringify(payload),
      status: NOTIFICATION_STATUSES.PENDING,
      priority,
    })

    // 2. Check user preferences to see if we should abort
    if (recipient_id) {
      const isOptedOut = await NotificationConfig.storage.isUserOptedOut(recipient_id, channel)
      if (isOptedOut) {
        await NotificationConfig.storage.updateNotificationLog(log.id, {
          status: NOTIFICATION_STATUSES.CANCELLED,
          failure_reason: 'user opted out'
        })
        return
      }
    }

    // 3. Mark as QUEUED and push to our queue mechanism
    await NotificationConfig.storage.updateNotificationLog(log.id, {
      status: NOTIFICATION_STATUSES.QUEUED
    })

    let numericPriority = 3; // NORMAL
    if (priority === NOTIFICATION_PRIORITIES.URGENT) numericPriority = 1;
    if (priority === NOTIFICATION_PRIORITIES.HIGH) numericPriority = 2;
    if (priority === NOTIFICATION_PRIORITIES.LOW) numericPriority = 4;

    await jobDispatcher.dispatch('dispatchNotification', {
      logId: log.id,
      channel: channel as NotificationChannel,
      recipient_contact: contactInfo,
      payload,
      retry_count: 0
    }, { priority: numericPriority })
  }
}
