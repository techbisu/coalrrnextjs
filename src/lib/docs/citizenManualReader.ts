import fs from 'fs';
import path from 'path';
import type { DocItem, DocFolder, DocHeading, DocDetail } from './docReader';

export function getCitizenManualDir(): string {
  const candidates = [
    path.join(process.cwd(), 'docs', 'citizen-manual'),
    path.join(process.cwd(), 'src', 'content', 'citizen-manual'),
    path.join(process.cwd(), '..', 'docs', 'citizen-manual'),
    path.join(process.cwd(), '..', 'src', 'content', 'citizen-manual'),
    path.resolve(__dirname, '..', '..', '..', 'docs', 'citizen-manual'),
    path.resolve(__dirname, '..', '..', 'content', 'citizen-manual'),
  ];
  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir)) {
        return dir;
      }
    } catch {
      // ignore access error
    }
  }
  return path.join(process.cwd(), 'docs', 'citizen-manual');
}

export const CITIZEN_MANUAL_DIR = getCitizenManualDir();

// Slug aliases allowing both numeric filenames and short URL slugs
const SLUG_ALIASES: Record<string, string> = {
  'form-i-claims': '01-how-to-file-form-i-land-compensation-claim',
  'employment-nomination': '02-how-to-nominate-for-employment-form-a',
  'candidate-employment': '03-how-nominated-candidate-applies-for-employment-form-v',
  'compensation-tracking': '04-how-to-check-compensation-award-and-dbt-payment',
  'paf-census': '05-how-to-participate-in-paf-census-and-get-card',
  'grievances-objections': '06-how-to-view-public-notices-and-file-objections',
};

function getFileHeader(fullPath: string, maxBytes: number = 4096): string {
  try {
    const fd = fs.openSync(fullPath, 'r');
    const buf = Buffer.alloc(maxBytes);
    const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
    fs.closeSync(fd);
    return buf.toString('utf-8', 0, bytesRead);
  } catch {
    return '';
  }
}

export function formatManualTitle(name: string): string {
  let clean = name
    .replace(/\.md$/i, '')
    .replace(/^\d+-/, '')
    .replace(/-/g, ' ')
    .replace(/_/g, ' ');

  return clean
    .split(' ')
    .map((word) => {
      if (!word) return '';
      if (['and', 'of', 'for', 'in', 'to', 'the', 'on', 'with', 'by'].includes(word.toLowerCase())) {
        return word.toLowerCase();
      }
      if (['cba', 'cil', 'r&r', 'paf', 'dbt', 'pfms', 'hof', 'pan', 'otp', 'qr', 'ecl'].includes(word.toLowerCase())) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ')
    .trim();
}

function extractTitleFromContent(content: string, fallbackName: string): string {
  const match = content.match(/^#\s+(.+)$/m);
  if (match && match[1]) {
    return match[1].replace(/[*_~`]/g, '').trim();
  }
  return formatManualTitle(fallbackName);
}

function calculateReadingTime(content: string): number {
  const wordCount = content.trim().split(/\s+/).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

export function extractHeadings(content: string): DocHeading[] {
  const lines = content.split('\n');
  const headings: DocHeading[] = [];

  for (const line of lines) {
    const match = line.match(/^(#{2,4})\s+(.+)$/);
    if (match) {
      const level = match[1].length;
      const rawText = match[2].trim();
      if (!rawText) continue;

      const id = rawText
        .toLowerCase()
        .replace(/[*_~`]/g, '')
        .replace(/[^\w\s-]/g, '')
        .replace(/\s+/g, '-');

      if (id) {
        headings.push({ id, text: rawText, level });
      }
    }
  }

  return headings;
}

export function getAllCitizenManualDocs(): DocItem[] {
  const dir = getCitizenManualDir();
  if (!fs.existsSync(dir)) return [];

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const docs: DocItem[] = [];

  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith('.md')) {
      const fullPath = path.join(dir, entry.name);
      const stats = fs.statSync(fullPath);
      const headerSnippet = getFileHeader(fullPath, 4096);
      const baseSlug = entry.name.replace(/\.md$/i, '');

      docs.push({
        id: baseSlug,
        title: extractTitleFromContent(headerSnippet, entry.name),
        slug: [baseSlug],
        slugPath: baseSlug,
        relativePath: `docs/citizen-manual/${entry.name}`,
        category: 'Citizen Portal User Manual',
        sizeBytes: stats.size,
        updatedAt: stats.mtime.toISOString(),
        readingTimeMinutes: Math.max(1, Math.ceil(stats.size / 1200)),
      });
    }
  }

  // Natural numeric ordering: 01, 02, 03...
  docs.sort((a, b) => a.slugPath.localeCompare(b.slugPath, undefined, { numeric: true }));
  return docs;
}

export function getCitizenManualTree(): { files: DocItem[]; subfolders: DocFolder[] } {
  const files = getAllCitizenManualDocs();
  return { files, subfolders: [] };
}

export function getCitizenManualDocBySlug(slug: string[] | string): DocDetail | null {
  const allDocs = getAllCitizenManualDocs();
  if (allDocs.length === 0) return null;

  let targetSlug = Array.isArray(slug) ? slug.join('/') : slug;

  // Resolve short alias if provided
  if (SLUG_ALIASES[targetSlug]) {
    targetSlug = SLUG_ALIASES[targetSlug];
  }

  const index = allDocs.findIndex(
    (d) => d.slugPath === targetSlug || d.slugPath.endsWith(targetSlug)
  );

  if (index === -1) {
    // Try matching without leading numbers
    const cleanTarget = targetSlug.replace(/^\d+-/, '');
    const fallbackIndex = allDocs.findIndex((d) => d.slugPath.includes(cleanTarget));
    if (fallbackIndex === -1) return null;
    return getCitizenManualDocBySlug(allDocs[fallbackIndex].slug);
  }

  const meta = allDocs[index];
  const dir = getCitizenManualDir();
  const filePath = path.join(dir, `${meta.slugPath}.md`);

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const headings = extractHeadings(content);
    const prevDoc = index > 0 ? allDocs[index - 1] : null;
    const nextDoc = index < allDocs.length - 1 ? allDocs[index + 1] : null;

    return {
      meta,
      content,
      headings,
      prevDoc,
      nextDoc,
    };
  } catch (err) {
    console.error(`Error reading citizen manual file at ${filePath}:`, err);
    return null;
  }
}

export function searchCitizenManualDocs(query: string): DocItem[] {
  if (!query || !query.trim()) return [];
  const q = query.toLowerCase().trim();
  const allDocs = getAllCitizenManualDocs();
  const dir = getCitizenManualDir();

  return allDocs.filter((doc) => {
    if (doc.title.toLowerCase().includes(q)) return true;
    try {
      const filePath = path.join(dir, `${doc.slugPath}.md`);
      const content = fs.readFileSync(filePath, 'utf-8');
      return content.toLowerCase().includes(q);
    } catch {
      return false;
    }
  });
}
