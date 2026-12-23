import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(here, '..');

test('default CLI is credential-free and matches the checked-in proof', async () => {
  const result = spawnSync(process.execPath, ['src/cli.js'], {
    cwd: projectRoot,
    encoding: 'utf8',
    env: { NO_COLOR: '1' },
  });
  const artifact = await readFile(join(projectRoot, 'artifacts/replay.txt'), 'utf8');

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout, artifact);
  assert.match(result.stdout, /Sent 0\.$/m);
});

test('live CLI refuses to start without explicit configuration', () => {
  const result = spawnSync(process.execPath, ['src/cli.js', 'live'], {
    cwd: projectRoot,
    encoding: 'utf8',
    env: {},
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /live\.mode-required/);
  assert.equal(result.stdout, '');
});

test('replay refuses a room or price it does not have', () => {
  const run = (...args) => spawnSync(process.execPath, ['src/cli.js', 'replay', ...args], { cwd: projectRoot, encoding: 'utf8', env: {} });
  assert.match(run('../../package').stderr, /replay\.room-unknown/);
  assert.match(run('--price=99').stderr, /config\.price-invalid/);
});
