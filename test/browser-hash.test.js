import assert from 'node:assert/strict';
import { createHash as nodeCreateHash } from 'node:crypto';
import { test } from 'node:test';

import { createHash as browserCreateHash } from '../web/src/node-crypto.js';

const browser = (text) => browserCreateHash('sha256').update(text, 'utf8').digest('hex');
const node = (text) => nodeCreateHash('sha256').update(text, 'utf8').digest('hex');

test('browser SHA-256 gives the NIST example digests', () => {
  const vectors = [
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
    [
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
      'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1',
    ],
    ['a'.repeat(1_000_000), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0'],
  ];
  for (const [text, digest] of vectors) assert.equal(browser(text), digest);
});

test('browser SHA-256 matches node:crypto at every length from 0 to 300 bytes', () => {
  for (let length = 0; length <= 300; length += 1) {
    const text = Array.from({ length }, (_, i) => String.fromCharCode((i * 31 + length) % 128)).join('');
    assert.equal(browser(text), node(text), `${length} bytes`);
  }
});

test('browser SHA-256 matches node:crypto on text outside ASCII', () => {
  for (const text of ['{"content":"naïve café ☕ 日本"}', 'Привет, мир', '👩‍🚀🏳️‍🌈', 'é'.repeat(200), 'half a pair \ud83d']) {
    assert.equal(browser(text), node(text), text);
  }
});
