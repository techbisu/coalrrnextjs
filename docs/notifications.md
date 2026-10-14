# Notifications Module

**What it does:**  
The notifications module provides a centralized, event-driven framework for routing and delivering messages across different channels (IN_APP, SMS, EMAIL). It decouples business logic from notification delivery by relying on a central EventBus, which writes to an outbox for background processing.

**Data Flow:**  
Business Entity / UseCase → `EventBus.publish()` → `outbox_events` table → Background Job (`JobDispatcherService`) → `RecipientResolver` (reads `notification_rule`) → Template Engine → Notification Delivery (e.g., In-App, Email).

**Key Files Touched:**  
- `src/core/config/env.ts` (Validated env layer for SMTP and NOTIFICATION vars)
- `src/core/config/email.config.ts` & `src/core/config/notification.config.ts` (Zero raw `process.env.*` reads)
- `src/core/config/notification-channels.config.ts` (Canonical constants SSoT)
- `src/shared/schemas/notification-template.schema.ts` (Zod validation with `validation.*` translation keys)
- `src/core/notifications/repositories/IOutboxRepository.ts` & `src/infrastructure/persistence/repositories/PrismaOutboxRepository.ts` (Clean outbox abstraction)
- `src/core/notifications/EventBus.ts` & `src/core/notifications/OutboxPoller.ts` (Decoupled via `IOutboxRepository`)
- `src/core/notifications/services/TemplateEngine.ts` (Hardened interpolation: XSS HTML escaping + triple-brace raw HTML + missing key fallback)
- `src/core/jobs/handlers/dispatchNotification.job.ts` (Standardized provider delivery, eliminated `process.env.NODE_ENV`)

**Packages Used:**  
- `bullmq` / `ioredis`: For robust, Redis-backed background job queuing in production.
- `@prisma/client`: For database persistence within repositories and seed scripts.

---

## 1. Architecture & Outbox Repository Pattern (DEC-22)

All domain events and asynchronous notifications are persisted via `IOutboxRepository` in the same database transaction as business operations:
1. **Persistence**: `EventBus.publish(payload, tx)` persists events to `public.outbox_events` atomically.
2. **Immediate Polling**: `EventBus` dispatches `pollOutbox` to `JobDispatcherService` (runs immediately in dev; enqueued to BullMQ in prod).
3. **Locking & Concurrency**: `PrismaOutboxRepository.claimPendingBatch()` claims pending rows using `SELECT ... FOR UPDATE SKIP LOCKED` with unique worker lock IDs, preventing race conditions across multi-replica nodes.
4. **Resolution & Dispatch**: The claimed payload triggers `processDomainEvent`, which resolves recipients and notification rules, evaluates user preferences, and queues delivery tasks.

---

## 2. Triggering an Event from a Use Case

Never send emails or SMS directly from business logic. Always publish an event to the `EventBus`.

```typescript
// src/application/use-cases/example/ApproveDocumentUseCase.ts
import { EventBus } from '@/core/notifications/EventBus'

export class ApproveDocumentUseCase {
  async execute(request: { docId: string, userId: string }, tx?: Prisma.TransactionClient) {
    // ... business logic ...

    // Publish the event atomically
    await EventBus.publish({
      event_name: 'DOCUMENT_APPROVED',
      module: 'documents',
      user_id: request.userId,
      entity_id: request.docId,
      data: {
        docName: 'Annual Report',
        approvedBy: 'Admin User',
        timestamp: new Date().toISOString()
      }
    }, tx)
    
    return { success: true }
  }
}
```

---

## 3. Registering the Event & Rules in the Database (Prisma Seed)

For the background worker to deliver notifications, register the event in `event_registry`, create a template in `notification_template`, and map it via `notification_rule`.

```typescript
import { PrismaClient } from '@prisma/client'
import crypto from 'crypto'
import { NOTIFICATION_CHANNELS, NOTIFICATION_PRIORITIES } from '@/core/config/notification-channels.config'

export async function seedExampleNotification(db: PrismaClient) {
  // 1. Register Event
  const event = await db.event_registry.upsert({
    where: { event_name: 'DOCUMENT_APPROVED' },
    update: {},
    create: {
      id: crypto.randomUUID(),
      event_name: 'DOCUMENT_APPROVED',
      module: 'documents',
      description: 'Triggered when a document is approved',
      updt_ts: new Date()
    }
  })

  // 2. Create Template
  const template = await db.notification_template.upsert({
    where: { code: 'TPL_DOC_APPROVED_INAPP' },
    update: {},
    create: {
      id: crypto.randomUUID(),
      code: 'TPL_DOC_APPROVED_INAPP',
      channel: NOTIFICATION_CHANNELS.IN_APP,
      subject: 'Document Approved: {{docName}}',
      body: 'The document {{docName}} was approved by {{approvedBy}}.',
      updt_ts: new Date()
    }
  })

  // 3. Create Rule
  const existingRule = await db.notification_rule.findFirst({
    where: { event_id: event.id, template_id: template.id, recipient_resolver: 'Role:Super Administrator' }
  })
  if (!existingRule) {
    await db.notification_rule.create({
      data: {
        id: crypto.randomUUID(),
        event_id: event.id,
        template_id: template.id,
        recipient_resolver: 'Role:Super Administrator',
        priority: NOTIFICATION_PRIORITIES.NORMAL,
        is_active: true,
        updt_ts: new Date()
      }
    })
  }
}
```

---

## 4. Recipient Resolver Strategies

The `recipient_resolver` column dictates who receives the notification. Supported formats:

| Format / Strategy | Description | Example Target |
| :--- | :--- | :--- |
| `EventUser` | Sends the notification to the user who triggered the event (`user_id`). | Triggering user |
| `Role:<RoleName>` | Sends the notification to **all** users who currently hold the specified role. | `Role:Surveyor` |
| `SpecificUser:<ID>` | Sends the notification to a specific user ID. | `SpecificUser:42` |

---

## 5. Template Engine & Security Hardening (TemplateEngine)

The notification subsystem provides robust mustache-style variable interpolation via `TemplateEngine`:

1. **Standard Double-Brace (`{{variable}}`)**:
   - Automatically entity-escapes HTML characters (`&`, `<`, `>`, `"`, `'`, `` ` ``) to prevent Cross-Site Scripting (XSS).
   - Resolves deep object graphs using dot notation (e.g., `{{proposal.id}}`, `{{user.profile.name}}`).
2. **Triple-Brace (`{{{variable}}}`)**:
   - Delivers raw unescaped HTML when rich formatting is intentionally generated server-side.
3. **Missing Key Resilience**:
   - Omits undefined/null keys cleanly (replaces with empty string `""` and logs warning) rather than leaking raw `{{variable}}` template syntax to end users.

---

## 6. Validated Configuration Layer (DEC-22)

All notification and email configurations are centralized and strictly validated:

### 6.1 Validated Environment Layer (`src/core/config/env.ts`)
- `SMTP_HOST`, `SMTP_PORT` (int), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE` (bool).
- `NOTIFICATION_MAX_RETRIES` (default 3), `NOTIFICATION_RETRY_BACKOFF_MS` (default 5000).
- Automatic whitespace, surrounding quotes, and CRLF sanitization on startup.

### 6.2 Module Configs
- `src/core/config/email.config.ts`: Exports typed `emailConfig` object consuming `env`.
- `src/core/config/notification.config.ts`: Exports `notificationConfig` (`maxRetries`, `retryBackoffMs`, `defaultPriority`).
- **Rule**: Zero raw `process.env.*` reads permitted anywhere in notification logic.

---

## 7. Canonical Constants & Validation Schema

### 7.1 Constants SSoT (`src/core/config/notification-channels.config.ts`)
- **Channels**: `NOTIFICATION_CHANNELS = { EMAIL: 'EMAIL', SMS: 'SMS', IN_APP: 'IN_APP', PUSH: 'PUSH' }`
- **Priorities**: `NOTIFICATION_PRIORITIES = { URGENT: 'URGENT', HIGH: 'HIGH', NORMAL: 'NORMAL', LOW: 'LOW' }`
- **Statuses**: `NOTIFICATION_STATUSES = { PENDING: 'PENDING', QUEUED: 'QUEUED', PROCESSING: 'PROCESSING', DELIVERED: 'DELIVERED', FAILED: 'FAILED', CANCELLED: 'CANCELLED' }`

### 7.2 Template Validation Schema (`src/shared/schemas/notification-template.schema.ts`)
Shared between client and server:
- `code`: Must match `/^[A-Z0-9_]+$/` (max 80 chars).
- `channel`: Enum from `NOTIFICATION_CHANNELS`.
- `subject`: Enforced as required when `channel === NOTIFICATION_CHANNELS.EMAIL` via `.superRefine()`.
- Error messages use standard localization keys (`validation.required`, `validation.max_length`, `validation.invalid_code_format`).

---

## 8. Provider Delivery & Job Dispatcher (`dispatchNotification.job.ts`)

Notification delivery executes cleanly through `JobDispatcherService`:
- Provider routing:
  - `EMAIL` $\rightarrow$ `NodemailerProvider`
  - `SMS` $\rightarrow$ `SmsProviderFactory.getProvider()`
  - `IN_APP` $\rightarrow$ `InAppProvider`
  - `PUSH` $\rightarrow$ `MockPushProvider`
- Updates `NotificationConfig.storage` with `DELIVERED` or `FAILED`.
- **Zero Environment Branching**: No inline `process.env.NODE_ENV` checks. On provider failures, errors are rethrown so `JobDispatcherService` / BullMQ handles backoff retries according to queue policy.


