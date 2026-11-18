import { describe, it, expect } from 'vitest';
import {
  getDocsDir,
  getAgentsDir,
  getRootAgentsFile,
  getAllDocFiles,
  getDocTree,
  getDocBySlug,
  formatTitle,
  extractHeadings,
} from '@/lib/docs/docReader';
import fs from 'fs';

describe('docReader', () => {
  it('resolves valid doc paths', () => {
    const docsDir = getDocsDir();
    expect(fs.existsSync(docsDir)).toBe(true);

    const rootAgentsFile = getRootAgentsFile();
    expect(fs.existsSync(rootAgentsFile)).toBe(true);
  });

  it('scans all doc files without throwing', () => {
    const docs = getAllDocFiles();
    expect(Array.isArray(docs)).toBe(true);
    expect(docs.length).toBeGreaterThan(0);

    const sample = docs[0];
    expect(sample).toHaveProperty('id');
    expect(sample).toHaveProperty('title');
    expect(sample).toHaveProperty('slug');
    expect(sample).toHaveProperty('slugPath');
    expect(sample).toHaveProperty('relativePath');
  });

  it('generates a navigation tree structure', () => {
    const tree = getDocTree();
    expect(tree).toHaveProperty('files');
    expect(tree).toHaveProperty('subfolders');
    expect(Array.isArray(tree.files)).toBe(true);
    expect(Array.isArray(tree.subfolders)).toBe(true);
  });

  it('retrieves an existing doc by slug', () => {
    const docs = getAllDocFiles();
    expect(docs.length).toBeGreaterThan(0);

    // Pick first available doc
    const firstDoc = docs[0];
    const docDetail = getDocBySlug(firstDoc.slug);
    expect(docDetail).not.toBeNull();
    if (docDetail) {
      expect(docDetail.meta.id).toBe(firstDoc.id);
      expect(typeof docDetail.content).toBe('string');
      expect(Array.isArray(docDetail.headings)).toBe(true);
    }
  });

  it('returns null for nonexistent slugs without throwing', () => {
    const notFound = getDocBySlug(['nonexistent-folder', 'fake-file']);
    expect(notFound).toBeNull();
  });

  it('formats titles properly', () => {
    expect(formatTitle('developer_handbook.md')).toBe('Developer Handbook');
    expect(formatTitle('cba_acquisition.md')).toBe('CBA Acquisition');
  });

  it('extracts markdown headings with IDs', () => {
    const md = `# Title\n\n## Section One\n\nSome text.\n\n### Sub Section\n`;
    const headings = extractHeadings(md);
    expect(headings.length).toBe(3);
    expect(headings[0]).toEqual({ id: 'title', text: 'Title', level: 1 });
    expect(headings[1]).toEqual({ id: 'section-one', text: 'Section One', level: 2 });
    expect(headings[2]).toEqual({ id: 'sub-section', text: 'Sub Section', level: 3 });
  });
});
