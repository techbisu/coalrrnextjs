import 'dotenv/config';
// Read‑only script to gather statistics about document templates, signatures, and instances.
// Run with: npx ts-node scripts/audit/getDocumentCensus.ts

import { createRawPrismaClient } from '../../src/lib/prisma-client';

const prisma = createRawPrismaClient();

async function main() {
  // Count of all document templates
  const templateCount = await prisma.document_template.count();

  // For each template, gather field and signature counts
  const templates = await prisma.document_template.findMany({
    select: {
      id: true,
      template_code: true,
      document_template_field: {
        select: { id: true }
      },
      document_template_signature: {
        select: { id: true }
      }
    }
  });

  const templateStats = templates.map(t => ({
    id: t.id,
    templateCode: t.template_code,
    fieldCount: t.document_template_field.length,
    signatureRuleCount: t.document_template_signature.length
  }));

  // Document instances per template
  const instances = await prisma.document_instance.groupBy({
    by: ['template_code'],
    _count: { _all: true }
  });

  const instanceStats = instances.map(i => ({
    templateCode: i.template_code,
    instanceCount: i._count._all
  }));

  const result = {
    templateCount,
    templateStats,
    instanceStats
  };

  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch(e => {
    console.error('Error during census:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
