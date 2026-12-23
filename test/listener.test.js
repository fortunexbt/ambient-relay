import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';

import { soundsLikeDistress } from '../src/core/distress.js';
import { Listener, PRICES, DEFAULT_SETTINGS } from '../src/core/listener.js';
import { perform, study } from '../src/core/rooms.js';
import { TOPIC_IDS, topicOf } from '../src/core/topics.js';

const model = JSON.parse(await readFile(new URL('../src/model/weights.json', import.meta.url), 'utf8'));
const say = (id, minute, author, text, more = {}) => ({ id, minute, author, text, to: [], bot: false, ...more });
const ASK = 'does anyone know why my wifi card is not detected after the upgrade?';
const listen = (messages, settings = DEFAULT_SETTINGS) => perform(messages, study(messages, model), settings);
const answers = (outcomes) => outcomes.filter((outcome) => outcome.kind === 'answer');

describe('waiting', () => {
  test('comes in when a question is left alone, and not straight away', () => {
    const [entrance, ...others] = answers(listen([say(1, 0, 'asker', ASK), say(2, 14, 'other', 'lol')]));
    assert.equal(entrance.message.id, 1);
    assert.equal(entrance.topic, 'network');
    assert.ok(entrance.minute >= 1 && entrance.minute <= 5, `came in after ${entrance.minute}`);
    assert.equal(others.length, 0);
  });

  test('stays out when somebody answers by name', () => {
    const outcomes = listen([
      say(1, 0, 'asker', ASK),
      say(2, 0, 'helper', 'asker: which card is it? lspci will tell you', { to: ['asker'] }),
      say(3, 16, 'other', 'lol'),
    ]);
    assert.equal(answers(outcomes).length, 0);
    assert.equal(outcomes.find(({ message }) => message.id === 1).reason, 'picked-up');
  });

  test('does not answer small talk or replies between people', () => {
    const outcomes = listen([
      say(1, 0, 'a', 'good night all'),
      say(2, 1, 'b', 'a: yes, that worked, thanks', { to: ['a'] }),
      say(3, 14, 'c', 'lol'),
    ]);
    assert.equal(answers(outcomes).length, 0);
  });

  test('a higher price never makes it speak more, up to silence', () => {
    const messages = [say(1, 0, 'asker', ASK), say(2, 14, 'other', 'lol')];
    const counts = PRICES.map((price) => answers(listen(messages, { ...DEFAULT_SETTINGS, price })).length);
    for (let i = 1; i < counts.length; i += 1) assert.ok(counts[i] <= counts[i - 1]);
    assert.equal(counts.at(-1), 0);
  });

  test('a topic it does not know is left to people', () => {
    const settings = { ...DEFAULT_SETTINGS, topics: TOPIC_IDS.filter((id) => id !== 'network') };
    const outcomes = listen([say(1, 0, 'asker', ASK), say(2, 14, 'other', 'lol'), say(3, 16, 'other', 'lol')], settings);
    assert.equal(answers(outcomes).length, 0);
    assert.equal(outcomes.find(({ message }) => message.id === 1).reason, 'topic-off');
  });

  test('two people left alone are not answered in the same minute', () => {
    const entrances = answers(listen([
      say(1, 0, 'one', ASK),
      say(2, 0, 'two', 'can anyone help me, my sound stopped working after the update?'),
      say(3, 14, 'other', 'lol'),
    ], { ...DEFAULT_SETTINGS, price: 0.5 }));
    assert.equal(entrances.length, 2);
    assert.notEqual(entrances[0].minute, entrances[1].minute);
  });

  test('being called by name is answered at once', () => {
    const listener = new Listener({ model });
    assert.equal(listener.hear(say(1, 0, 'asker', 'my grub menu is gone', { mentioned: true })).kind, 'answer');
  });
});

describe('distress', () => {
  test('is held at every price, topic and even when Relay is called by name', () => {
    for (const price of PRICES) {
      const listener = new Listener({ model, settings: { ...DEFAULT_SETTINGS, price, topics: [] } });
      const held = listener.hear(say(1, 0, 'a', "I can't go on, there's no point in living", { mentioned: true }));
      assert.equal(held.kind, 'held');
      assert.deepEqual(listener.tick(0), []);
    }
  });

  test('knows the speaker from the process', () => {
    for (const text of ['I want to die', 'thinking about hurting myself', 'i feel so hopeless', 'nobody would care if i was gone', "I'm exhausted"]) {
      assert.equal(soundsLikeDistress(text), true, text);
    }
    for (const text of ['kill the process', 'it dies on boot', 'this driver is hopeless', "I'm desperate for a wifi driver", 'suicidal tendencies of my hard disk', "i can't go on the internet"]) {
      assert.equal(soundsLikeDistress(text), false, text);
    }
  });
});

test('topics come from the words used, with a fallback', () => {
  assert.equal(topicOf('alsa has no sound').id, 'sound');
  assert.equal(topicOf('grub will not boot from the usb disk').id, 'disks');
  assert.equal(topicOf('what is love').id, 'other');
});

test('a message is read once and its text is not kept', () => {
  const listener = new Listener({ model });
  const { message } = listener.hear(say(1, 0, 'asker', ASK));
  assert.equal('text' in message, false);
});
