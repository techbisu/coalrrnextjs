import { describe, it, expect, vi } from 'vitest';
import { TemplateEngine } from '@/core/notifications/services/TemplateEngine';

describe('TemplateEngine', () => {
  it('should compile simple double-brace variables', () => {
    const template = 'Hello, {{name}}! Welcome to {{platform}}.';
    const data = { name: 'Alice', platform: 'COALRR' };
    const result = TemplateEngine.compile(template, data);
    expect(result).toBe('Hello, Alice! Welcome to COALRR.');
  });

  it('should escape HTML characters in double-brace variables to prevent XSS', () => {
    const template = 'User comment: {{comment}}';
    const data = { comment: '<script>alert("xss")</script> & "quotes"' };
    const result = TemplateEngine.compile(template, data);
    expect(result).toBe('User comment: &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &quot;quotes&quot;');
    expect(result).not.toContain('<script>');
  });

  it('should support triple-brace variables for intentional unescaped HTML', () => {
    const template = 'Email body: {{{htmlSnippet}}}';
    const data = { htmlSnippet: '<strong>Important Notice</strong>' };
    const result = TemplateEngine.compile(template, data);
    expect(result).toBe('Email body: <strong>Important Notice</strong>');
  });

  it('should resolve nested dot-notation properties', () => {
    const template = 'Proposal {{proposal.id}} submitted by {{user.profile.fullName}}.';
    const data = {
      proposal: { id: 'PROP-101' },
      user: {
        profile: {
          fullName: 'Suresh Kumar',
        },
      },
    };
    const result = TemplateEngine.compile(template, data);
    expect(result).toBe('Proposal PROP-101 submitted by Suresh Kumar.');
  });

  it('should handle missing keys safely without throwing or leaking raw tokens', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const template = 'Hello {{missingField}}, your token is {{{missingToken}}}.';
    const result = TemplateEngine.compile(template, {});
    expect(result).toBe('Hello , your token is .');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Missing key in template data: {{missingField}}'));
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Missing key in template data: {{{missingToken}}}'));
    warnSpy.mockRestore();
  });

  it('should return empty string for null or empty template', () => {
    expect(TemplateEngine.compile('', { name: 'John' })).toBe('');
    expect(TemplateEngine.compile(null as any, { name: 'John' })).toBe('');
  });
});
