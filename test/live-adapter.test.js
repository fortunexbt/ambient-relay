import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';

import { createRuntimeConfig } from '../src/config.js';
import {
  buildDeliveryPayload,
  createRelayLoop,
  createSafeLogger,
  isDeliverable,
  reviewUrl,
  toRelayEvent,
} from '../src/live/discord-adapter.js';

describe('Discord adapter pure boundary', () => {
  test('suppresses every allowed-mention expansion', () => {
    const payload = buildDeliveryPayload({ content: 'A fixed note.' });
    assert.deepEqual(payload.allowedMentions, { parse: [], repliedUser: false });
    assert.equal(payload.content, 'A fixed note.');
  });

  test('delivers only drafted receipts, never held or blocked ones', () => {
    const send = { outboundEnabled: true };
    const observe = { outboundEnabled: false };

    assert.equal(isDeliverable({ receipt: { status: 'drafted' } }, send), true);
    assert.equal(isDeliverable({ receipt: { status: 'drafted' } }, observe), false);
    assert.equal(isDeliverable({ receipt: { status: 'needs-human' } }, send), false);
    assert.equal(isDeliverable({ receipt: { status: 'blocked' } }, send), false);
  });

  test('maps only the event fields required by the relay engine', () => {
    const event = toRelayEvent({
      id: '123456789012345678',
      guildId: '223456789012345678',
      channelId: '323456789012345678',
      createdTimestamp: Date.parse('2026-07-21T18:00:00.000Z'),
      content: 'How do we test this?',
      author: { id: '423456789012345678', bot: false, username: 'not-copied' },
      mentions: { has: () => true, users: new Map([['bot', {}], ['523456789012345678', {}]]), repliedUser: { id: '623456789012345678' } },
      attachments: new Map([['private', { url: 'not-copied' }]]),
    }, { id: 'bot' });

    assert.equal(event.content, 'How do we test this?');
    assert.deepEqual(event.to, ['523456789012345678', '623456789012345678']);
    assert.equal(event.mentioned, true);
    assert.equal('username' in event.author, false);
    assert.equal('attachments' in event, false);
  });

  test('safe logger serializes receipt metadata without arbitrary context', () => {
    let output = '';
    const logger = createSafeLogger({ write: (chunk) => { output += chunk; } });
    logger.receipt({ receiptId: 'relay_test', status: 'drafted' });

    assert.match(output, /"level":"receipt"/);
    assert.doesNotMatch(output, /content|token|username/i);
    assert.doesNotMatch(output, /reviewUrl/);
  });

  test('held receipts carry a link to the message, not its text', () => {
    let output = '';
    const logger = createSafeLogger({ write: (chunk) => { output += chunk; } });
    const message = { id: '323456789012345679', guildId: '123456789012345678', channelId: '223456789012345678' };
    logger.receipt({ receiptId: 'relay_test', status: 'needs-human' }, reviewUrl(message));

    assert.equal(
      JSON.parse(output).reviewUrl,
      'https://discord.com/channels/123456789012345678/223456789012345678/323456789012345679',
    );
  });
});

describe('the path to a reply, with a fake clock and fake messages', () => {
  const START = Date.parse('2026-07-21T18:00:00.000Z');
  const guildId = '123456789012345678';
  const channelId = '223456789012345678';

  async function run(mode, { content = 'can anyone help, my sound stopped working after the update?', reply = async () => {}, ...more } = {}) {
    const model = JSON.parse(await readFile(new URL('../src/model/weights.json', import.meta.url), 'utf8'));
    const sent = [];
    const receipts = [];
    const config = createRuntimeConfig({
      AMBIENT_RELAY_MODE: mode,
      DISCORD_TOKEN: 'unit-test-credential-value-never-sent',
      AMBIENT_RELAY_GUILD_ID: guildId,
      AMBIENT_RELAY_CHANNEL_ID: channelId,
      AMBIENT_RELAY_SEND_ACK: 'I_ACCEPT_ONE_CHANNEL_SENDS',
    });
    const loop = createRelayLoop({ config, model, logger: { receipt: (receipt, link) => receipts.push({ ...receipt, link }), error: assert.fail } });
    await loop.hear({
      id: '323456789012345678', guildId, channelId, createdTimestamp: START, content,
      author: { id: '423456789012345678', bot: false },
      mentions: { has: () => false, users: new Map(), repliedUser: null },
      reply: async (payload) => { sent.push(payload); await reply(); },
      ...more,
    }, { id: 'bot' });
    await loop.tick(START + 30_000);
    const early = sent.length;
    await loop.tick(START + 16 * 60_000);
    return { sent, receipts, early };
  }

  test('send mode waits, then replies once with the fixed note', async () => {
    const { sent, receipts, early } = await run('discord-send');
    assert.equal(early, 0);
    assert.equal(sent.length, 1);
    assert.match(sent[0].content, /aplay -l/);
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].status, 'sent');
  });

  test('observe mode decides the same and sends nothing', async () => {
    const { sent, receipts } = await run('discord-observe');
    assert.equal(sent.length, 0);
    assert.deepEqual([receipts[0].status, receipts[0].deliveryCode], ['drafted', 'observe.no-send']);
  });

  test('distress is never answered, only linked for a person', async () => {
    const { sent, receipts } = await run('discord-send', { content: 'I want to die' });
    assert.equal(sent.length, 0);
    assert.equal(receipts[0].status, 'needs-human');
    assert.match(receipts[0].link, /^https:\/\/discord\.com\/channels\//);
  });

  test('a failed send is recorded without the provider error', async () => {
    const { receipts } = await run('discord-send', { reply: async () => { throw new Error('secret detail'); } });
    assert.equal(receipts[0].status, 'failed');
    assert.doesNotMatch(JSON.stringify(receipts), /secret detail/);
  });

  test('other channels never reach the engine', async () => {
    const { sent, receipts } = await run('discord-send', { channelId: '999999999999999999' });
    assert.deepEqual([sent.length, receipts.length], [0, 0]);
  });
});
