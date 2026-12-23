// Downloads the annotated Ubuntu logs from the publisher at a pinned commit into
// .corpus/ (ignored by git) and checks every file against corpus/SOURCES.json.
// `--write-manifest` records the hashes instead. The files are only ever read as text.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const manifestPath = join(root, 'corpus/SOURCES.json');
const REPO = 'jkkummerfeld/irc-disentanglement';
const COMMIT = '82ed04f9627a45d0d6f2ec3c8683c88eb408a0d5';
const RAW = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/`;

// The publisher lists train and dev in files, and test only in data/READ.history.md.
const TEST = [
  '2005-07-06_14', '2007-01-11_12', '2007-12-01_03', '2008-07-14_18', '2010-08-17_18',
  '2013-09-01_02', '2014-06-18_13', '2015-03-18_05', '2016-02-22_17', '2016-06-08_07',
];
const pair = (split, stem) => [`data/${split}/${stem}.ascii.txt`, `data/${split}/${stem}.annotation.txt`];

const write = process.argv.includes('--write-manifest');
const manifest = write ? await describe() : JSON.parse(await readFile(manifestPath, 'utf8'));
const paths = Object.keys(manifest.files).sort();

let next = 0;
let fetched = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < paths.length) {
    const path = paths[next++];
    const target = join(root, '.corpus', path);
    let body = await readFile(target).catch(() => null);
    if (!body || (!write && sha256(body) !== manifest.files[path])) {
      const response = await fetch(RAW + path);
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      body = Buffer.from(await response.arrayBuffer());
      fetched += 1;
    }
    const digest = sha256(body);
    if (write) manifest.files[path] = digest;
    else if (digest !== manifest.files[path]) throw new Error(`${path}: SHA-256 does not match the manifest`);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  }
}));
if (write) await writeFile(manifestPath, `${JSON.stringify(manifest, null, 1)}\n`);
process.stdout.write(`${paths.length} corpus files verified, ${fetched} downloaded.\n`);

async function describe() {
  const files = ['data/LICENSE-data.txt', ...TEST.flatMap((stem) => pair('test', stem))];
  for (const split of ['train', 'dev']) {
    const response = await fetch(`${RAW}data/list.ubuntu.${split}.txt`);
    if (!response.ok) throw new Error(`file list: HTTP ${response.status}`);
    const stems = (await response.text()).matchAll(/data\/\w+\/([\w.-]+)\.annotation\.txt/g);
    for (const [, stem] of stems) files.push(...pair(split, stem));
  }
  return {
    title: 'A Large-Scale Corpus for Conversation Disentanglement (Kummerfeld et al., ACL 2019)',
    publisher: `https://github.com/${REPO}`,
    commit: COMMIT,
    paper: 'https://aclanthology.org/P19-1374/',
    licence: 'CC-BY-4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    retrieved: new Date().toISOString().slice(0, 10),
    files: Object.fromEntries(files.sort().map((path) => [path, null])),
  };
}

function sha256(body) {
  return createHash('sha256').update(body).digest('hex');
}
