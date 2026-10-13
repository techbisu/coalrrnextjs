/**
 * Notification Template Validation Schema — Shared between Client & Server
 * Per AGENTS.md validation.md rule: Single source of truth for validation rules using Zod.
 * Uses translation keys (validation.*) and safeParse compliance.
 */
import { z } from 'zod';
import { NOTIFICATION_CHANNELS } from '@/core/config/notification-channels.config';

const ChannelEnum = z.enum([
  NOTIFICATION_CHANNELS.EMAIL,
  NOTIFICATION_CHANNELS.SMS,
  NOTIFICATION_CHANNELS.IN_APP,
  NOTIFICATION_CHANNELS.PUSH,
]);

export const NotificationTemplateSchema = z.object({
  id: z.string().min(1, 'validation.required').optional(),
  code: z
    .string()
    .min(1, 'validation.required')
    .max(80, 'validation.max_length')
    .regex(/^[A-Z0-9_]+$/, 'validation.invalid_code_format'),
  channel: ChannelEnum,
  subject: z
    .string()
    .max(255, 'validation.max_length')
    .nullable()
    .optional(),
  body: z.string().min(1, 'validation.required'),
  language: z.string().min(2, 'validation.required').max(10, 'validation.max_length').default('en'),
  is_active: z.boolean().default(true),
}).superRefine((data, ctx) => {
  // EMAIL channel requires a subject
  if (data.channel === NOTIFICATION_CHANNELS.EMAIL && (!data.subject || data.subject.trim() === '')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'validation.required',
      path: ['subject'],
    });
  }
});

export const CreateNotificationTemplateSchema = NotificationTemplateSchema;

export const UpdateNotificationTemplateSchema = NotificationTemplateSchema.partial().extend({
  id: z.string().min(1, 'validation.required'),
});

export type NotificationTemplateInput = z.input<typeof NotificationTemplateSchema>;
export type NotificationTemplateOutput = z.output<typeof NotificationTemplateSchema>;
export type CreateNotificationTemplateInput = z.input<typeof CreateNotificationTemplateSchema>;
export type UpdateNotificationTemplateInput = z.input<typeof UpdateNotificationTemplateSchema>;
