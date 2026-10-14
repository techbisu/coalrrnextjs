import fs from 'fs';
import path from 'path';

const seedPath = path.resolve('prisma/seed/translations.seed.ts');
let seedContent = fs.readFileSync(seedPath, 'utf8');

const dictPath = path.resolve('scripts/audit/out/all-generated-translations.json');
const additionalTranslations = JSON.parse(fs.readFileSync(dictPath, 'utf8'));

// We want to export or embed ADDITIONAL_TRANSLATIONS into translations.seed.ts
// and merge them into the flatten loop so `npx prisma db seed` seeds all of them!

const injectionMarker = '  // Iterate over translation object and insert flat keys required by next-intl/DB';

const additionCode = `  // Additional 498 application translation keys synchronized across all 20 modules
  const additionalTranslations: Record<string, Record<string, { en: string; hi: string }>> = ${JSON.stringify(additionalTranslations, null, 2)}

  // Merge additional translations into the flatKeys processing
  for (const [moduleName, keys] of Object.entries(additionalTranslations)) {
    for (const [key, values] of Object.entries(keys)) {
      for (const [langCode, val] of Object.entries(values)) {
        if (langs[langCode]) {
          await db.translation.upsert({
            where: { module_key_language_id: { module: moduleName, key: key, language_id: langs[langCode] } },
            update: { value: val as string, updt_ts: new Date() },
            create: {
              translation_id: randomUUID(),
              module: moduleName,
              key: key,
              language_id: langs[langCode],
              value: val as string,
              updt_ts: new Date()
            }
          })
        }
      }
    }
  }

`;

if (!seedContent.includes('additionalTranslations')) {
  seedContent = seedContent.replace(injectionMarker, additionCode + injectionMarker);
  fs.writeFileSync(seedPath, seedContent, 'utf8');
  console.log('Successfully injected additional translations into prisma/seed/translations.seed.ts');
} else {
  console.log('Already injected into prisma/seed/translations.seed.ts');
}
