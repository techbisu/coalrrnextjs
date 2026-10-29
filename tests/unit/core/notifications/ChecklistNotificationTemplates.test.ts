import { describe, it, expect } from 'vitest';
import { TemplateEngine } from '@/core/notifications/services/TemplateEngine';

describe('ChecklistNotificationTemplates (N4, DEC-22)', () => {
  const actionRequiredTemplate = {
    code: 'CHECKLIST_ACTION_REQUIRED',
    channel: 'IN_APP',
    subject: 'Action Required: Checklist Item for {{entity_no}}',
    body: 'Action is required on checklist item "{{item_title}}" in stage {{stage_label}} for entity {{entity_no}}.',
  };

  const stageClearedTemplate = {
    code: 'CHECKLIST_STAGE_CLEARED',
    channel: 'IN_APP',
    subject: 'Checklist Stage Cleared: {{stage_label}} for {{entity_no}}',
    body: 'All mandatory requirements for stage {{stage_label}} have been cleared for entity {{entity_no}}.',
  };

  it('correctly interpolates valid template variables', () => {
    const data = {
      entity_no: 'PROP-2026-0042',
      stage_label: 'Section 4 Verification',
      item_title: 'Revenue Plan & Survey Verification',
    };

    const compiledSubject = TemplateEngine.compile(actionRequiredTemplate.subject, data);
    const compiledBody = TemplateEngine.compile(actionRequiredTemplate.body, data);

    expect(compiledSubject).toBe('Action Required: Checklist Item for PROP-2026-0042');
    expect(compiledBody).toBe(
      'Action is required on checklist item "Revenue Plan &amp; Survey Verification" in stage Section 4 Verification for entity PROP-2026-0042.'
    );

    const clearedSubject = TemplateEngine.compile(stageClearedTemplate.subject, data);
    const clearedBody = TemplateEngine.compile(stageClearedTemplate.body, data);

    expect(clearedSubject).toBe('Checklist Stage Cleared: Section 4 Verification for PROP-2026-0042');
    expect(clearedBody).toBe(
      'All mandatory requirements for stage Section 4 Verification have been cleared for entity PROP-2026-0042.'
    );
  });

  it('sanitizes XSS attack vectors in double-brace variables', () => {
    const maliciousData = {
      entity_no: '<script>alert("xss")</script>',
      stage_label: '<img src=x onerror=alert(1)>',
      item_title: 'Revenue & "Tenancy" Plan \'Test\'',
    };

    const compiledSubject = TemplateEngine.compile(actionRequiredTemplate.subject, maliciousData);
    const compiledBody = TemplateEngine.compile(actionRequiredTemplate.body, maliciousData);

    // Assert script tags are escaped
    expect(compiledSubject).not.toContain('<script>');
    expect(compiledSubject).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');

    // Assert img onerror is escaped
    expect(compiledBody).not.toContain('<img src=x onerror=alert(1)>');
    expect(compiledBody).toContain('&lt;img src=x onerror=alert(1)&gt;');

    // Assert quotes and ampersands are escaped
    expect(compiledBody).toContain('Revenue &amp; &quot;Tenancy&quot; Plan &#39;Test&#39;');
  });

  it('preserves raw HTML only when explicit triple-brace syntax is used', () => {
    const rawTemplate = 'Notice: {{{html_content}}} (Ref: {{ref_no}})';
    const payload = {
      html_content: '<strong>Urgent Notice</strong>',
      ref_no: 'REF-<123>',
    };

    const result = TemplateEngine.compile(rawTemplate, payload);
    // Raw HTML inside {{{ }}} is unescaped
    expect(result).toContain('<strong>Urgent Notice</strong>');
    // Double-brace ref_no is escaped
    expect(result).toContain('REF-&lt;123&gt;');
  });

  it('safely handles missing variables without leaking raw {{var}} tokens', () => {
    const incompleteData = {
      entity_no: 'PROP-999',
    };

    const result = TemplateEngine.compile(actionRequiredTemplate.body, incompleteData);
    // Missing keys resolve to empty string
    expect(result).not.toContain('{{item_title}}');
    expect(result).not.toContain('{{stage_label}}');
    expect(result).toBe('Action is required on checklist item "" in stage  for entity PROP-999.');
  });
});
