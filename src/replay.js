// Plays one of the ten held-out rooms through the real engine, gates and receipts included.
import { readFile, readdir } from 'node:fs/promises';

import { createSyntheticConfig, RuntimeConfigurationError } from './config.js';
import { playThroughGates } from './core/archive.js';
import { tally } from './core/evaluation.js';

const ROOMS = new URL('./rooms/', import.meta.url);
export const DEFAULT_ROOM = '2007-01-11_12';

export async function listRooms() {
  return (await readdir(ROOMS)).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5)).sort();
}

export async function replayRoom({ room: id = DEFAULT_ROOM, ...settings } = {}) {
  if (!(await listRooms()).includes(id)) throw new RuntimeConfigurationError('replay.room-unknown');
  const room = JSON.parse(await readFile(new URL(`${id}.json`, ROOMS), 'utf8'));
  const model = JSON.parse(await readFile(new URL('./model/weights.json', import.meta.url), 'utf8'));
  const config = createSyntheticConfig(settings);
  const { outcomes, spokenAt } = playThroughGates(room, config, model);

  const entrances = [...spokenAt].map(([eventId, at]) => ({ id: Number(eventId.slice(1)), minute: at })).filter(({ id: index }) => index >= room.first);
  return {
    room: id,
    price: config.price,
    mode: config.mode,
    startsAt: room.messages.find(([index]) => index >= room.first)[1],
    endsAt: room.last,
    heard: room.messages.filter(([index]) => index >= room.first).length,
    entrances,
    messages: new Map(room.messages.map(([index, at, author, , text]) => [index, { minute: at, author, text }])),
    outcomes: outcomes.filter(({ eventId }) => Number(eventId.slice(1)) >= room.first),
    result: tally(entrances, room.calls),
    outcomeOf: Object.fromEntries(room.calls.flatMap((call) => call.messages.map((index) => [index, call.outcome]))),
    outboundMessages: outcomes.filter((outcome) => outcome.receipt.outboundPerformed).length,
  };
}
