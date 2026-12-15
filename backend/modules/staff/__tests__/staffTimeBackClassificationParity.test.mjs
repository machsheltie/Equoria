/**
 * Outage time-back: the DateTime rulebook matches the schema (Equoria-89c8x,
 * Equoria-t6d58, docs/features/admin-time-back.md invariant 7).
 *
 * Every DateTime field in packages/database/prisma/ must sit in
 * exactly one list of timeBackClassification.mjs, and every listed field must
 * still be a DateTime field in the schema. A new date column that nobody
 * classified would otherwise be silently left alone by every time-back.
 *
 * Every field classified as a past event or a pending deadline must also have
 * exactly one moving rule in timeBackRules.mjs (movedFieldRules, the list apply
 * and preview walk), aimed at that field's own table, column and primary key,
 * and moved by whole days exactly when the column is a calendar date
 * (Equoria-t6d58). A moved field without a rule would pass the lists above and
 * never move. The fields that are deliberately not moved are the neverMoved
 * list, each with its reason there.
 *
 * The schema is read through Prisma's own parser (the get_dmmf export of the
 * schema WebAssembly module the installed Prisma CLI ships and runs for
 * `prisma generate`), on this checkout's composed schema. The generated client's
 * Prisma.dmmf is not used: the client is shared between worktrees and can be
 * generated from another branch's schema.
 */

import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder, TextEncoder } from 'node:util';
import {
  pastEventFields,
  pendingDeadlineFields,
  neverMovedFields,
  unruledFields,
  dateTimeClassification,
} from '../services/timeBackClassification.mjs';
import { movedFieldRules } from '../services/timeBackRules.mjs';
import { readPrismaSchema } from '../../../../scripts/lib/prismaSchemaFiles.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const databasePackage = path.join(repoRoot, 'packages', 'database');
const schemaDir = path.join(databasePackage, 'prisma');

/** The exports of Prisma's schema module this loader calls. */
const neededExports = Object.freeze([
  'memory',
  '__wbindgen_start',
  '__wbindgen_malloc',
  '__wbindgen_free',
  '__wbindgen_export_0',
  '__externref_table_dealloc',
  'get_dmmf',
]);

/**
 * Parse a Prisma schema into its DMMF with the Prisma CLI's own schema module.
 * The loader follows the module layout of Prisma 6.8 (wasm-bindgen glue that
 * Prisma bundles into its CLI and does not export). When an upgrade changes
 * that layout, every failure below names the installed Prisma version and the
 * part that changed, so the loader can be brought in line with it.
 */
function prismaSchemaDmmf(schemaText) {
  const { WebAssembly } = globalThis;
  const requireFromDatabase = createRequire(path.join(databasePackage, 'package.json'));
  const prismaPackagePath = requireFromDatabase.resolve('prisma/package.json');
  const prismaVersion = JSON.parse(readFileSync(prismaPackagePath, 'utf8')).version;
  const upgradeError = what =>
    new Error(
      `Prisma ${prismaVersion}: ${what}. This loader follows the schema module of Prisma 6.8; ` +
        'update prismaSchemaDmmf in this test to match the installed Prisma.',
    );
  const wasmPath = path.join(path.dirname(prismaPackagePath), 'build', 'prisma_schema_build_bg.wasm');
  if (!existsSync(wasmPath)) {
    throw upgradeError(`the CLI ships no schema module at ${wasmPath}`);
  }
  const module = new WebAssembly.Module(readFileSync(wasmPath));
  const exported = new Set(WebAssembly.Module.exports(module).map(({ name }) => name));
  const missingExports = neededExports.filter(name => !exported.has(name));
  if (missingExports.length > 0) {
    throw upgradeError(`the schema module no longer exports ${missingExports.join(', ')}`);
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const runtime = { wasm: null, panicMessage: '' };
  const readString = (pointer, length) =>
    decoder.decode(new Uint8Array(runtime.wasm.memory.buffer, pointer >>> 0, length));
  // The import names are the module's own (wasm-bindgen), not Equoria's.
  const bindings = new Map([
    ['__wbindgen_error_new', (pointer, length) => new Error(readString(pointer, length))],
    [
      '__wbindgen_throw',
      (pointer, length) => {
        throw new Error(readString(pointer, length));
      },
    ],
    [
      '__wbindgen_init_externref_table',
      () => {
        const table = runtime.wasm.__wbindgen_export_0;
        const base = table.grow(4);
        table.set(0, undefined);
        table.set(base, undefined);
        table.set(base + 1, null);
        table.set(base + 2, true);
        table.set(base + 3, false);
      },
    ],
  ]);
  const imports = {};
  for (const { module: namespace, name } of WebAssembly.Module.imports(module)) {
    const binding = name.startsWith('__wbg_setmessage_')
      ? (pointer, length) => {
          runtime.panicMessage = readString(pointer, length);
        }
      : bindings.get(name);
    if (!binding) {
      throw upgradeError(`the schema module needs an unknown import ${namespace}.${name}`);
    }
    imports[namespace] ??= {};
    imports[namespace][name] = binding;
  }
  const wasm = new WebAssembly.Instance(module, imports).exports;
  runtime.wasm = wasm;
  wasm.__wbindgen_start();

  const input = new TextEncoder().encode(JSON.stringify({ prismaSchema: schemaText, noColor: true }));
  const inputPointer = wasm.__wbindgen_malloc(input.length, 1) >>> 0;
  new Uint8Array(wasm.memory.buffer, inputPointer, input.length).set(input);
  let result;
  try {
    result = wasm.get_dmmf(inputPointer, input.length);
  } catch (error) {
    throw new Error(`Prisma's schema parser panicked: ${runtime.panicMessage || error.message}`, {
      cause: error,
    });
  }
  if (!Array.isArray(result) || result.length !== 4) {
    throw upgradeError('get_dmmf no longer returns [pointer, length, error index, failed]');
  }
  const [outputPointer, outputLength, errorIndex, failed] = result;
  if (failed) {
    const error = wasm.__wbindgen_export_0.get(errorIndex);
    wasm.__externref_table_dealloc(errorIndex);
    throw error;
  }
  const output = readString(outputPointer, outputLength);
  wasm.__wbindgen_free(outputPointer, outputLength, 1);
  const dmmf = JSON.parse(output);
  if (!Array.isArray(dmmf?.datamodel?.models)) {
    throw upgradeError('the DMMF has no datamodel.models list');
  }
  return dmmf;
}

describe('time-back DateTime rulebook matches the schema (Equoria-89c8x)', () => {
  let schemaDateTimeFields;
  /** 'Model.field' -> { table, column, id, calendarDate } as the database names them. */
  let schemaDateTimeColumns;

  beforeAll(() => {
    const dmmf = prismaSchemaDmmf(readPrismaSchema(schemaDir));
    schemaDateTimeColumns = new Map(
      dmmf.datamodel.models.flatMap(model => {
        const idFields = model.fields.filter(field => field.isId);
        const id = idFields.length === 1 ? (idFields[0].dbName ?? idFields[0].name) : null;
        return model.fields
          .filter(field => field.kind === 'scalar' && field.type === 'DateTime')
          .map(field => [
            `${model.name}.${field.name}`,
            {
              table: model.dbName ?? model.name,
              column: field.dbName ?? field.name,
              id,
              calendarDate: field.nativeType?.[0] === 'Date',
            },
          ]);
      }),
    );
    schemaDateTimeFields = [...schemaDateTimeColumns.keys()];
  });

  it('reads the DateTime fields from the schema', () => {
    expect(schemaDateTimeFields).toContain('Horse.dateOfBirth');
    expect(schemaDateTimeFields).toContain('TimeBack.windowStart');
  });

  it('classifies every DateTime field in the schema', () => {
    const unclassified = schemaDateTimeFields.filter(key => !(key in dateTimeClassification));
    expect(unclassified).toEqual([]);
  });

  it('lists only fields that are still DateTime fields in the schema', () => {
    const inSchema = new Set(schemaDateTimeFields);
    const notInSchema = Object.keys(dateTimeClassification).filter(key => !inSchema.has(key));
    expect(notInSchema).toEqual([]);
  });

  it('puts each field in exactly one list', () => {
    const listed = [...pastEventFields, ...pendingDeadlineFields, ...neverMovedFields, ...unruledFields];
    const repeated = listed.filter((key, index) => listed.indexOf(key) !== index);
    expect(repeated).toEqual([]);
  });

  it('refuses a schema that does not parse', () => {
    expect(() => prismaSchemaDmmf('model Broken {')).toThrow();
  });

  describe('every moved field has a moving rule (Equoria-t6d58)', () => {
    const movedFields = [...pastEventFields, ...pendingDeadlineFields];
    const ruleKeys = movedFieldRules.map(rule => rule.key);

    it('gives every past-event and pending-deadline field a rule that apply walks', () => {
      const withoutRule = movedFields.filter(key => !ruleKeys.includes(key));
      expect(withoutRule).toEqual([]);
    });

    it('gives each moved field one rule only', () => {
      const repeated = ruleKeys.filter((key, index) => ruleKeys.indexOf(key) !== index);
      expect(repeated).toEqual([]);
    });

    it("aims each rule at the field's own table, column and primary key", () => {
      const misaimed = movedFieldRules
        .map(rule => {
          const expected = schemaDateTimeColumns.get(rule.key);
          if (!expected) {
            return `${rule.key}: not a DateTime field in the schema`;
          }
          const actual = { table: rule.table, column: rule.column, id: rule.id };
          const wanted = { table: expected.table, column: expected.column, id: expected.id };
          return JSON.stringify(actual) === JSON.stringify(wanted)
            ? null
            : `${rule.key}: rule ${JSON.stringify(actual)}, schema ${JSON.stringify(wanted)}`;
        })
        .filter(Boolean);
      expect(misaimed).toEqual([]);
    });

    it('moves a calendar-date column by whole days and an instant by the pause', () => {
      const wrongType = movedFieldRules
        .filter(rule => (rule.type === 'date') !== schemaDateTimeColumns.get(rule.key)?.calendarDate)
        .map(rule => `${rule.key}: rule type ${rule.type ?? 'instant'}`);
      expect(wrongType).toEqual([]);
    });
  });
});
