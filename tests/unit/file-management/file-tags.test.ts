import { describe, it, expect } from 'vitest'
import { safeParseTags } from '@/shared/utils/file-tags'
import { FileRecord } from '@/modules/file-management/domain/entities/FileRecord'

describe('safeParseTags & FileRecord tags handling', () => {
  it('returns null for null, undefined, or empty string', () => {
    expect(safeParseTags(null)).toBeNull()
    expect(safeParseTags(undefined)).toBeNull()
    expect(safeParseTags('')).toBeNull()
    expect(safeParseTags('   ')).toBeNull()
  })

  it('handles JSON string array properly', () => {
    expect(safeParseTags('["survey", "land", "valuation"]')).toEqual(['survey', 'land', 'valuation'])
  })

  it('handles plain string without quotes (e.g. Rate Valuation)', () => {
    expect(safeParseTags('Rate Valuation')).toEqual(['Rate Valuation'])
  })

  it('handles comma-separated plain string', () => {
    expect(safeParseTags('Rate Valuation, Land Acquisition, 2026')).toEqual([
      'Rate Valuation',
      'Land Acquisition',
      '2026',
    ])
  })

  it('handles arrays passed directly', () => {
    expect(safeParseTags(['tag1', 'tag2', ''])).toEqual(['tag1', 'tag2'])
  })

  it('handles JSON object strings gracefully', () => {
    expect(safeParseTags('{"type":"valuation","dept":"land"}')).toEqual(['valuation', 'land'])
  })

  it('handles JSON scalars (numeric, boolean, null) properly without falling through', () => {
    expect(safeParseTags('null')).toBeNull()
    expect(safeParseTags('123')).toEqual(['123'])
    expect(safeParseTags('true')).toEqual(['true'])
    expect(safeParseTags('false')).toEqual(['false'])
  })

  it('flattens array values and filters out nested objects without producing [object Object]', () => {
    expect(safeParseTags('{"a": ["x", "y"]}')).toEqual(['x', 'y'])
    expect(safeParseTags('{"a": {"b": 1}}')).toBeNull()
    expect(safeParseTags('{"tags": ["x"], "nested": {"b": 1}, "num": 42}')).toEqual(['x', '42'])
  })

  it('creates FileRecord with non-JSON tags safely', () => {
    const rawDbTags = 'Rate Valuation, Section 11'
    const parsed = safeParseTags(rawDbTags)

    const file = FileRecord.create({
      id: 'test-file-1',
      originalName: 'valuation_report.pdf',
      checksum: 'abc123hash',
      ownerId: 'user-1',
      tags: parsed,
      isActive: true,
    })

    expect(file.tags).toEqual(['Rate Valuation', 'Section 11'])
  })
})
