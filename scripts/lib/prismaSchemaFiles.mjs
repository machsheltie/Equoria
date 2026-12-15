import fs from 'node:fs';
import path from 'node:path';

/**
 * Return every Prisma source under a schema directory in stable order.
 * Migrations are SQL history, not schema sources, and are deliberately
 * excluded even though they live beside the multi-file schema.
 */
export function listPrismaSchemaFiles(schemaDir) {
  const files = [];
  const visit = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'migrations') visit(full);
      } else if (entry.isFile() && entry.name.endsWith('.prisma')) {
        files.push(full);
      }
    }
  };
  visit(schemaDir);
  return files.sort();
}

/** Compose the schema sources for tools that parse Prisma text themselves. */
export function readPrismaSchema(schemaDir) {
  return listPrismaSchemaFiles(schemaDir)
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');
}
