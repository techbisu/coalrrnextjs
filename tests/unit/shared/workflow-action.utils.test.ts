import { describe, it, expect } from 'vitest';
import { formatActionLabel } from '@/shared/utils/workflow-action.utils';

describe('formatActionLabel', () => {
  it('converts canonical UPPER_SNAKE action codes into title-case words', () => {
    expect(formatActionLabel('FORWARD')).toBe('Forward');
    expect(formatActionLabel('PEER_FORWARD')).toBe('Peer Forward');
    expect(formatActionLabel('RE_CAPTURE_FROM_REJECTED')).toBe('Re Capture From Rejected');
  });

  it('handles empty and malformed input without throwing', () => {
    expect(formatActionLabel('')).toBe('');
    expect(formatActionLabel('__')).toBe('');
  });
});
