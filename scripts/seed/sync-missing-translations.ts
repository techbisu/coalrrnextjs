/**
 * scripts/seed/sync-missing-translations.ts
 *
 * Upserts all 498 missing translation keys into public.translation
 * for English ('en') and Hindi ('hi') languages using pg Client.
 */
import 'dotenv/config'
import { Client } from 'pg'
import { randomUUID } from 'crypto'
import fs from 'fs'
import path from 'path'
import { resolveDatabaseUrl } from '../../src/core/config/database.config'

async function syncTranslations() {
  console.log('🔄 Connecting to PostgreSQL database...')
  const client = new Client({ connectionString: resolveDatabaseUrl() })
  await client.connect()

  try {
    // Check columns of public.translation
    const colsRes = await client.query(`
      SELECT column_name FROM information_schema.columns 
      WHERE table_schema = 'public' AND table_name = 'translation';
    `)
    const cols = colsRes.rows.map(r => r.column_name)
    console.log('Columns in public.translation:', cols)

    // Verify languages exist in DB
    const langRes = await client.query(`
      SELECT language_id, code, name FROM public.language WHERE code IN ('en', 'hi');
    `)

    let enId: string | null = null
    let hiId: string | null = null

    for (const row of langRes.rows) {
      if (row.code === 'en') enId = row.language_id
      if (row.code === 'hi') hiId = row.language_id
    }

    if (!enId) {
      enId = randomUUID()
      await client.query(`
        INSERT INTO public.language (language_id, code, name, native_name, is_default, updt_ts)
        VALUES ($1, 'en', 'English', 'English', true, NOW());
      `, [enId])
      console.log('Created missing English language in public.language')
    }

    if (!hiId) {
      hiId = randomUUID()
      await client.query(`
        INSERT INTO public.language (language_id, code, name, native_name, is_default, updt_ts)
        VALUES ($1, 'hi', 'Hindi', 'हिन्दी', false, NOW());
      `, [hiId])
      console.log('Created missing Hindi language in public.language')
    }

    console.log(`Using languages: en (${enId}), hi (${hiId})`)

    const dictPath = path.resolve('scripts/audit/out/all-generated-translations.json')
    const translationsByModule: Record<string, Record<string, { en: string; hi: string }>> = 
      JSON.parse(fs.readFileSync(dictPath, 'utf8'))

    let totalUpserts = 0
    let totalModules = 0

    await client.query('BEGIN')

    for (const [moduleName, keys] of Object.entries(translationsByModule)) {
      totalModules++
      for (const [key, pair] of Object.entries(keys)) {
        // Upsert EN
        await client.query(`
          INSERT INTO public.translation (translation_id, module, key, language_id, value, updt_ts)
          VALUES ($1, $2, $3, $4, $5, NOW())
          ON CONFLICT (module, key, language_id)
          DO UPDATE SET value = EXCLUDED.value, updt_ts = NOW();
        `, [randomUUID(), moduleName, key, enId, pair.en])
        totalUpserts++

        // Upsert HI
        await client.query(`
          INSERT INTO public.translation (translation_id, module, key, language_id, value, updt_ts)
          VALUES ($1, $2, $3, $4, $5, NOW())
          ON CONFLICT (module, key, language_id)
          DO UPDATE SET value = EXCLUDED.value, updt_ts = NOW();
        `, [randomUUID(), moduleName, key, hiId, pair.hi])
        totalUpserts++
      }
    }

    await client.query('COMMIT')
    console.log(`✅ Successfully upserted ${totalUpserts} translations across ${totalModules} modules into public.translation!`)
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('❌ Error during translation sync:', err)
    throw err
  } finally {
    await client.end()
  }
}

syncTranslations().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
