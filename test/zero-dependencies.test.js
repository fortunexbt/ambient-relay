import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);

test('nothing shipped comes from a package, except discord.js in the optional live mode', async () => {
  const { dependencies = {}, optionalDependencies } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
  assert.deepEqual([Object.keys(dependencies), Object.keys(optionalDependencies)], [[], ['discord.js']]);
  const packages = [];
  for (const folder of ['src/', 'web/']) {
    for (const file of await readdir(new URL(folder, root), { recursive: true })) {
      if (!/\.(js|ts|css|html)$/.test(file)) continue;
      const source = await readFile(new URL(folder + file, root), 'utf8');
      for (const [, name] of source.matchAll(/^\s*import\s*['"]([^'"]+)|\bfrom\s*['"]([^'"]+)|\b(?:import|require|url)\(\s*['"]?([^'")]+)|@import\s*['"]([^'"]+)|\bsrc=['"]([^'"]+)/gm).map((match) => match.filter(Boolean))) {
        if (!/^(\.|\/(?!\/)|node:|data:)/.test(name) || name.includes('node_modules')) packages.push(`${folder}${file}: ${name}`);
      }
    }
  }
  assert.deepEqual(packages, ['src/live/discord-adapter.js: discord.js']);
});
