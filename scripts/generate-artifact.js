import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { renderScore } from '../src/presentation/terminal.js';
import { replayRoom } from '../src/replay.js';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const artifactPath = join(projectRoot, 'artifacts/replay.txt');
const expected = renderScore(await replayRoom());

if (process.argv.includes('--check')) {
  const current = await readFile(artifactPath, 'utf8');
  if (current !== expected) {
    process.stderr.write('The replay artifact is stale. Run npm run artifact.\n');
    process.exitCode = 1;
  } else {
    process.stdout.write('The replay artifact matches the engine.\n');
  }
} else {
  await writeFile(artifactPath, expected, { encoding: 'utf8', mode: 0o644 });
  process.stdout.write('Updated artifacts/replay.txt\n');
}
