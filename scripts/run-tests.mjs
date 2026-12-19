import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Ejecuta las pruebas puras de `tests/logic.test.ts` sin añadir un runner pesado:
 * esbuild (ya presente vía Vite) transpila el TypeScript y `node --test` lo ejecuta.
 */
const outDir = await mkdtemp(path.join(tmpdir(), 'rackvol-tests-'));
const outFile = path.join(outDir, 'logic.test.mjs');

try {
  await build({
    entryPoints: ['tests/logic.test.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: outFile,
    sourcemap: 'inline',
    logLevel: 'warning',
  });

  const result = spawnSync(process.execPath, ['--test', outFile], {
    stdio: 'inherit',
  });
  process.exitCode = result.status ?? 1;
} finally {
  await rm(outDir, { recursive: true, force: true });
}
