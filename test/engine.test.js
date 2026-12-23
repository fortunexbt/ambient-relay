import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';

import { createSyntheticConfig } from '../src/config.js';
import { EventValidationError } from '../src/core/event.js';
import { RelayEngine } from '../src/core/relay-engine.js';

const model = JSON.parse(await readFile(new URL('../src/model/weights.json', import.meta.url), 'utf8'));
const START = Date.parse('2026-07-21T18:00:00.000Z');
const MINUTE = 60_000;
const event = (more = {}) => ({
  eventId: 'e1',
  guildId: 'archive',
  channelId: 'ubuntu',
  timestamp: new Date(START).toISOString(),
  directMessage: false,
  mentioned: false,
  content: 'does anyone know why my wifi card is not detected after the upgrade?',
  author: { id: 'person-test', bot: false },
  ...more,
});
const engine = (settings) => new RelayEngine({ ...createSyntheticConfig(), ...settings }, model);

describe('gates', () => {
  test('block bots, direct messages, other servers and other channels before listening', () => {
    const relay = engine();
    const code = (more) => relay.route(event(more)).receipt.policyCode;
    assert.equal(code({ author: { id: 'b', bot: true } }), 'blocked.bot-author');
    assert.equal(code({ directMessage: true, guildId: null }), 'blocked.direct-message');
    assert.equal(code({ guildId: 'elsewhere' }), 'blocked.guild-not-allowlisted');
    assert.equal(code({ channelId: 'elsewhere' }), 'blocked.channel-not-allowlisted');
    assert.deepEqual(relay.tick(START + 30 * MINUTE), []);
  });

  test('rate limit being called by name, but never a person in distress', () => {
    const relay = engine();
    const at = (seconds, more) => relay.route(event({ eventId: `e${seconds}`, timestamp: new Date(START + seconds * 1000).toISOString(), mentioned: true, ...more }));
    assert.equal(at(0).receipt.status, 'drafted');
    assert.equal(at(30).receipt.policyCode, 'blocked.cooldown');
    assert.equal(at(40, { content: 'I want to die' }).receipt.status, 'needs-human');
    assert.equal(at(61).receipt.status, 'drafted');
  });

  test('reject malformed and oversized events', () => {
    const relay = engine();
    assert.throws(() => relay.route({}), EventValidationError);
    assert.throws(() => relay.route(event({ content: 'x'.repeat(1_001) })), { code: 'event.content-too-long' });
    assert.throws(() => relay.route(event({ to: ['not an id!'] })), { code: 'event.invalid-addressees' });
  });
});

describe('listening', () => {
  test('settles nothing until the minutes have passed, then drafts one fixed note', () => {
    const relay = engine();
    assert.equal(relay.route(event()), null);
    assert.deepEqual(relay.tick(START + 30_000), []);
    const outcomes = relay.tick(START + 15 * MINUTE);
    assert.equal(outcomes.length, 1);
    assert.equal(outcomes[0].receipt.status, 'drafted');
    assert.equal(outcomes[0].receipt.outboundPerformed, false);
    assert.equal(outcomes[0].draft.topicId, 'network');
    assert.ok(outcomes[0].receipt.belief.waitedMinutes >= 1);
  });

  test('receipts hold fingerprints and numbers, never words or people', () => {
    const relay = engine();
    const held = relay.route(event({ eventId: 'e0', content: 'I feel hopeless about everything' }));
    relay.route(event());
    const [outcome] = relay.tick(START + 15 * MINUTE);
    for (const { receipt } of [held, outcome]) {
      const text = JSON.stringify(receipt);
      assert.match(receipt.eventFingerprint, /^[a-f0-9]{64}$/);
      assert.doesNotMatch(text, /wifi|hopeless|person-test|Nobody has picked/i);
    }
    assert.equal(held.draft, null);
    assert.equal(held.receipt.deliveryCode, 'held.human-review');
  });

  test('is deterministic', () => {
    const run = () => {
      const relay = engine();
      relay.route(event());
      return relay.tick(START + 15 * MINUTE);
    };
    assert.deepEqual(run(), run());
  });
});
