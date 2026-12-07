/**
 * Outage time-back: the DateTime rulebook matches the schema (Equoria-89c8x,
 * docs/features/admin-time-back.md invariant 7).
 *
 * Every DateTime field in packages/database/prisma/schema.prisma must sit in
 * exactly one list of timeBackClassification.mjs, and every listed field must
 * still be a DateTime field in the schema. A new date column that nobody
 * classified would otherwise be silently left alone by every time-back.
 *
 * The schema is read through Prisma's own parser (the get_dmmf export of the
 * schema WebAssembly module the installed Prisma CLI ships and runs for
 * `prisma generate`), on this checkout's schema file. The generated client's
 * Prisma.dmmf is not used: the client is shared between worktrees and can be
 * generated from another branch's schema.
 */

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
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

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const databasePackage = path.join(repoRoot, 'packages', 'database');
const schemaPath = path.join(databasePackage, 'prisma', 'schema.prisma');

/**
 * Parse a Prisma schema into its DMMF with the Prisma CLI's own schema module.
 * The bindings below are the four the module imports; an unknown import means
 * the installed Prisma changed its module and this loader must follow it.
 */
function prismaSchemaDmmf(schemaText) {
  const { WebAssembly } = globalThis;
  const requireFromDatabase = createRequire(path.join(databasePackage, 'package.json'));
  const wasmPath = path.join(
    path.dirname(requireFromDatabase.resolve('prisma/package.json')),
    'build',
    'prisma_schema_build_bg.wasm',
  );
  const module = new WebAssembly.Module(readFileSync(wasmPath));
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
      throw new Error(`Prisma's schema module needs an unknown import ${namespace}.${name}`);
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
  const [outputPointer, outputLength, errorIndex, failed] = result;
  if (failed) {
    const error = wasm.__wbindgen_export_0.get(errorIndex);
    wasm.__externref_table_dealloc(errorIndex);
    throw error;
  }
  const output = readString(outputPointer, outputLength);
  wasm.__wbindgen_free(outputPointer, outputLength, 1);
  return JSON.parse(output);
}

describe('time-back DateTime rulebook matches the schema (Equoria-89c8x)', () => {
  let schemaDateTimeFields;

  beforeAll(() => {
    const dmmf = prismaSchemaDmmf(readFileSync(schemaPath, 'utf8'));
    schemaDateTimeFields = dmmf.datamodel.models.flatMap(model =>
      model.fields
        .filter(field => field.kind === 'scalar' && field.type === 'DateTime')
        .map(field => `${model.name}.${field.name}`),
    );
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
});
