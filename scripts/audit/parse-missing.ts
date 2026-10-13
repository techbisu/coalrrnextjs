import fs from 'fs';
import path from 'path';

const report = JSON.parse(fs.readFileSync('scripts/audit/out/translation-audit-report.json', 'utf8'));
const items = report.codeKeysMissingInDb;
console.log('Total missing in DB:', items.length);

const grouped: Record<string, Array<{ key: string; rawKey: string; file: string; line: number; context: string }>> = {};

for (const item of items) {
  const [mod, key] = item.moduleKey.split('::');
  if (!grouped[mod]) grouped[mod] = [];
  grouped[mod].push({
    key,
    rawKey: item.rawKey,
    file: item.file,
    line: item.line,
    context: item.context
  });
}

fs.writeFileSync('scripts/audit/out/grouped-missing.json', JSON.stringify(grouped, null, 2));
console.log('Grouped modules:', Object.keys(grouped));
