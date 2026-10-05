import { createRawPrismaClient } from '../../src/lib/prisma-client';

const prisma = createRawPrismaClient();

async function main() {
  try {
    const columns: any[] = await prisma.$queryRawUnsafe(`
      SELECT table_schema, table_name, column_name, data_type, column_default, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'form_i_claim_plot'
      ORDER BY ordinal_position;
    `);
    console.log('Columns in physical DB for form_i_claim_plot:');
    console.table(columns);

    const tables: any[] = await prisma.$queryRawUnsafe(`
      SELECT table_schema, table_name
      FROM information_schema.tables
      WHERE table_name LIKE '%claim_plot%' OR table_name LIKE '%form_i%';
    `);
    console.log('Related tables:');
    console.table(tables);
  } catch (err) {
    console.error('Error querying DB:', err);
  } finally {
    await prisma.$disconnect();
  }
}

main();
