// The published numbers have to come out of the code and the rooms in this repository.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { BASELINES, costOf, tally, total } from '../src/core/evaluation.js';
import { DEFAULT_SETTINGS, PRICES } from '../src/core/listener.js';
import { perform, study } from '../src/core/rooms.js';
import { ROOMS } from '../web/src/state.js';
import { unpackRoom } from '../web/src/score.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8'));
const evaluation = read('model/evaluation.json');
const model = read('model/weights.json');
const played = ROOMS.map(({ id }) => {
  const room = unpackRoom(read(`rooms/${id}.json`));
  return { room, table: study(room.messages, model) };
});
const judged = ({ room }, entrances) => entrances.filter(({ id }) => id >= room.first);
const entrancesAt = (item, price) => judged(item, perform(item.room.messages, item.table, { ...DEFAULT_SETTINGS, price })
  .filter(({ kind }) => kind === 'answer').map(({ message, minute }) => ({ id: message.id, minute })));
const counts = ({ spoke, right, spokeOver, hanging }) => ({ spoke, right, spokeOver, hanging });

test('Relay reproduces its published held-out counts and costs at every price', () => {
  PRICES.forEach((price, step) => {
    const entrances = played.map((item) => entrancesAt(item, price));
    assert.deepEqual(total(played.map((item, i) => tally(entrances[i], item.room.calls))), counts(evaluation.relay[step]), `price ${price}`);
    const cost = played.reduce((sum, item, i) => sum + costOf(entrances[i], item.room.calls, price), 0);
    assert.ok(Math.abs(cost - evaluation.contest[step].relay) < 0.001, `cost at ${price}: ${cost}`);
  });
});

test('the simpler bots reproduce their published counts', () => {
  for (const row of evaluation.baselines) {
    const tallies = played.map((item) => tally(judged(item, BASELINES[row.id].run(item.room.messages)), item.room.calls));
    assert.deepEqual(total(tallies), counts(row), row.id);
  }
});
