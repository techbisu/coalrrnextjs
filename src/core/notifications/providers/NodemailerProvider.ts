import nodemailer from 'nodemailer'
import { INotificationProvider } from '../interfaces/INotificationProvider'
import { NotificationJob } from '../types'
import { emailConfig } from '../../config/email.config'
import { wrapInEmailLayout } from '../templates/email-layout.template'

export class NodemailerProvider implements INotificationProvider {
  private transporter: nodemailer.Transporter

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: emailConfig.host,
      port: emailConfig.port,
      secure: emailConfig.secure,
      auth: {
        user: emailConfig.user,
        pass: emailConfig.pass,
      },
    })
  }

  async deliver(job: NotificationJob): Promise<{ success: boolean; externalId?: string }> {
    try {
      const subject = job.payload.subject || 'Notification'
      const rawBody = job.payload.body || ''

      let htmlContent = job.payload.html
      let textContent = job.payload.text || rawBody

      // Auto-wrap in official ECL HTML Email Layout if not already provided
      if (!htmlContent && rawBody) {
        const wrapped = wrapInEmailLayout({
          title: subject,
          messageHtml: rawBody,
          recipientName: job.payload.recipient_name || job.payload.eventData?.user_name,
          referenceId: job.payload.eventData?.entity_id || job.payload.entity_id,
        })
        htmlContent = wrapped.html
        if (!job.payload.text) {
          textContent = wrapped.text
        }
      }

      const info = await this.transporter.sendMail({
        from: emailConfig.fromAddress,
        to: job.recipient_contact,
        subject,
        text: textContent,
        html: htmlContent || rawBody,
      })

      return { success: true, externalId: info.messageId }
    } catch (error) {
      console.error('[NodemailerProvider] Failed to send email:', error)
      return { success: false }
    }
  }
}
