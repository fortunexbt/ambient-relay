// Rebuilds everything the relay learned and everything the lab shows from the corpus:
//   src/model/weights.json     the three logistic models
//   src/model/evaluation.json  how it does on the ten held-out rooms, against simpler bots
//   src/rooms/*.json           those ten rooms, renamed, with what really happened
// Run scripts/corpus/fetch.js first. The output is deterministic.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { logistic, score } from '../../src/core/decision.js';
import { soundsLikeDistress } from '../../src/core/distress.js';
import { BASELINES, costOf, intervals, rates, resample, tally, total } from '../../src/core/evaluation.js';
import { DEFAULT_SETTINGS, PRICES } from '../../src/core/listener.js';
import { perform, study } from '../../src/core/rooms.js';
import { loadSplits } from './dataset.js';
import { fitLogistic, logLoss, rankAccuracy } from './fit.js';
import { rowsFor } from './rows.js';

const root = join(fileURLToPath(new URL('../..', import.meta.url)));
const RIDGE = 10;
const CONTEXT_MINUTES = 15;
const three = (value) => (value === null ? null : Math.round(value * 1000) / 1000);

const logs = await loadSplits();
const rows = Object.fromEntries(Object.entries(logs).map(([split, list]) => {
  const merged = { call: [], taken: [], coming: [] };
  for (const log of list) for (const [key, own] of Object.entries(rowsFor(log))) for (const row of own) merged[key].push(row);
  return [split, merged];
}));

const model = {};
const fit = {};
for (const part of ['call', 'taken', 'coming']) {
  model[part] = fitLogistic(rows.train[part], Object.keys(rows.train[part][0].features), { ridge: RIDGE });
  const base = rows.train[part].reduce((sum, row) => sum + row.label, 0) / rows.train[part].length;
  const judged = rows.test[part].map((row) => ({ p: logistic(score(model[part], row.features)), label: row.label }));
  fit[part] = {
    trainingRows: rows.train[part].length,
    heldOutRows: judged.length,
    rankAccuracy: three(rankAccuracy(judged)),
    logLoss: three(logLoss(judged)),
    logLossOfBaseRate: three(logLoss(judged.map(({ label }) => ({ p: base, label })))),
    calibration: calibration(judged),
  };
}

await mkdir(join(root, 'src/model'), { recursive: true });
await mkdir(join(root, 'src/rooms'), { recursive: true });
await save('src/model/weights.json', model);

const rooms = logs.test.map(exportRoom);
for (const room of rooms) await writeFile(join(root, 'src/rooms', `${room.id}.json`), `${JSON.stringify(room)}\n`);

const played = rooms.map((room) => {
  const heard = room.messages.map(unpack);
  return { room, heard, table: study(heard, model) };
});
const measure = (entrancesOf) => {
  const tallies = played.map((item) => tally(entrancesOf(item).filter(({ id }) => id >= item.room.first), item.room.calls));
  const sum = total(tallies);
  const { precision, recall } = rates(sum);
  const spread = intervals(tallies);
  return {
    ...sum,
    precision: three(precision),
    recall: three(recall),
    precisionInterval: spread.precision?.map(three) ?? null,
    recallInterval: spread.recall?.map(three) ?? null,
  };
};
// The question that could embarrass the forecast: with the same ears, would a fixed wait
// do as well? The wait and the confidence it needs are picked for each price on training
// rooms, then both are charged the same costs on the held-out ones.
const rehearsal = logs.train.filter((_, index) => index % 4 === 0).map((log) => {
  const room = exportRoom(log);
  const heard = room.messages.map(unpack);
  return { room, heard, table: study(heard, model) };
});
const fixedWait = ({ heard, table }, wait, sure) => {
  const stopwatch = new Map([...table].map(([id, beliefs]) => [id, beliefs.map((belief) => ({
    ...belief, price: belief.waited === wait && belief.open >= sure ? Infinity : 0,
  }))]));
  return spoken(perform(heard, stopwatch, DEFAULT_SETTINGS));
};
const own = (item, entrances) => entrances.filter(({ id }) => id >= item.room.first);
const fixedRules = [];
for (let wait = 0; wait <= 10; wait += 1) {
  for (const sure of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
    fixedRules.push({ wait, sure, entrances: rehearsal.map((item) => own(item, fixedWait(item, wait, sure))) });
  }
}
const contest = PRICES.map((price) => {
  const costOn = (rule) => rehearsal.reduce((sum, item, i) => sum + costOf(rule.entrances[i], item.room.calls, price), 0);
  const best = fixedRules.reduce((a, b) => (costOn(b) < costOn(a) ? b : a));
  const relay = played.map((item) => costOf(own(item, spoken(perform(item.heard, item.table, { ...DEFAULT_SETTINGS, price }))), item.room.calls, price));
  const fixed = played.map((item) => costOf(own(item, fixedWait(item, best.wait, best.sure)), item.room.calls, price));
  const silent = played.map((item) => costOf([], item.room.calls, price));
  return {
    price,
    relay: three(sumOf(relay)),
    fixed: three(sumOf(fixed)),
    silent: three(sumOf(silent)),
    fixedWait: best.wait,
    fixedSure: best.sure,
    savedInterval: resample(relay.map((cost, i) => fixed[i] - cost), sumOf).map(three),
  };
});

const evaluation = {
  heldOut: {
    rooms: rooms.length,
    messages: rooms.reduce((sum, room) => sum + room.messages.filter((m) => m[0] >= room.first && !m[5]).length, 0),
    calls: count('calls'),
    answered: count('answered'),
    leftHanging: count('left hanging'),
    unknown: count('unknown'),
  },
  training: {
    logs: logs.train.length,
    messages: rows.train.call.length,
    calls: logs.train.reduce((sum, log) => sum + log.calls.length, 0),
    pickedUpWithin: pickUps(logs.train),
    distressRuleFired: logs.train.reduce((sum, log) => sum + log.messages.filter((m) => m.author && soundsLikeDistress(m.text)).length, 0),
    distressRuleRead: logs.train.reduce((sum, log) => sum + log.messages.filter((m) => m.author).length, 0),
  },
  fit,
  forecast: forecast(),
  contest,
  relay: PRICES.map((price) => ({
    price,
    ...measure(({ heard, table }) => spoken(perform(heard, table, { ...DEFAULT_SETTINGS, price }))),
  })),
  baselines: Object.entries(BASELINES).map(([id, bot]) => ({ id, label: bot.label, ...measure(({ heard }) => bot.run(heard)) })),
};
await save('src/model/evaluation.json', evaluation);
process.stdout.write(`${JSON.stringify({ heldOut: evaluation.heldOut, training: evaluation.training }, null, 1)}\n`);
for (const [part, { rankAccuracy: rank, logLoss: loss, logLossOfBaseRate: base }] of Object.entries(fit)) {
  process.stdout.write(`${part.padEnd(7)} rank ${rank} loss ${loss} (base rate ${base})\n`);
}
for (const row of evaluation.forecast.within) process.stdout.write(`forecast ${JSON.stringify(row)}\n`);
for (const row of contest) process.stdout.write(`contest ${JSON.stringify(row)}\n`);
for (const row of [...evaluation.relay, ...evaluation.baselines]) {
  process.stdout.write(`${String(row.price ?? row.id).padEnd(11)} spoke ${row.spoke} right ${row.right}/${row.hanging} over ${row.spokeOver} precision ${row.precision} [${row.precisionInterval}] recall ${row.recall} [${row.recallInterval}]\n`);
}

function spoken(outcomes) {
  return outcomes.filter((outcome) => outcome.kind === 'answer').map((outcome) => ({ id: outcome.message.id, minute: outcome.minute }));
}

// One forecast per call, made at the end of the minute it was asked in, for calls still
// open then: will anybody answer within the horizon, and by which minute?
function forecast() {
  const made = played.flatMap(({ room, table }) => room.calls.flatMap((call) => {
    if (call.outcome === 'unknown' || !table.has(call.messages[0])) return [];
    if (call.pickedUpAt !== null && call.pickedUpAt <= call.minute) return [];
    const { hazards } = table.get(call.messages[0])[0];
    return [{ hazards, took: call.outcome === 'answered' ? call.pickedUpAt - call.minute : Infinity }];
  }));
  const base = pickUps(logs.train);
  return {
    calls: made.length,
    within: [1, 2, 3, 5, 10, 14].map((minutes) => {
      const judged = made.map(({ hazards, took }) => ({
        p: 1 - hazards.slice(0, minutes).reduce((left, hazard) => left * (1 - hazard), 1),
        label: took <= minutes ? 1 : 0,
      }));
      return {
        minutes,
        said: three(judged.reduce((sum, { p }) => sum + p, 0) / judged.length),
        happened: three(judged.reduce((sum, { label }) => sum + label, 0) / judged.length),
        rankAccuracy: three(rankAccuracy(judged)),
      };
    }),
    trainingPickUps: base,
  };
}

function sumOf(values) {
  return values.reduce((sum, value) => sum + value, 0);
}

function count(outcome) {
  return rooms.reduce((sum, room) => sum + room.calls.filter((call) => outcome === 'calls' || call.outcome === outcome).length, 0);
}

function pickUps(list) {
  const known = list.flatMap((log) => log.calls.filter((call) => call.outcome !== 'unknown').map((call) => (
    call.outcome === 'answered' ? call.pickedUpAt - log.messages[call.opener].minute : Infinity)));
  return Object.fromEntries([0, 1, 2, 3, 5, 10, 15].map((minute) => [minute, three(known.filter((t) => t <= minute).length / known.length)]));
}

function calibration(judged, bins = 10) {
  return Array.from({ length: bins }, (_, bin) => {
    const own = judged.filter(({ p }) => Math.min(bins - 1, Math.floor(p * bins)) === bin);
    return own.length === 0 ? null : {
      rows: own.length,
      said: three(own.reduce((sum, { p }) => sum + p, 0) / own.length),
      happened: three(own.reduce((sum, { label }) => sum + label, 0) / own.length),
    };
  });
}

// Messages are arrays to keep the files small: [id, minute, author, to, text, bot].
function exportRoom(log) {
  const start = log.messages[log.first].minute;
  const messages = log.messages.flatMap((message, id) => (
    message.author && message.text && message.minute >= start - CONTEXT_MINUTES
      ? [[id, message.minute, message.author, message.to, message.text.slice(0, 400), message.bot ? 1 : 0]] : []));
  const kept = new Set(messages.map(([id]) => id));
  const replies = [...log.parents].flatMap(([id, targets]) => (
    id >= log.first && kept.has(id) ? targets.filter((target) => target !== id && kept.has(target)).map((target) => [target, id]) : []));
  return {
    id: log.stem,
    first: log.first,
    last: log.lastMinute,
    messages,
    replies,
    calls: log.calls.map((call) => ({
      messages: call.own.filter((id) => kept.has(id)),
      minute: log.messages[call.opener].minute,
      outcome: call.outcome,
      pickedUpBy: call.pickedUpBy,
      pickedUpAt: call.pickedUpAt,
    })),
  };
}

function unpack([id, minute, author, to, text, bot]) {
  return { id, minute, author, to, text, bot: bot === 1 };
}

async function save(path, value) {
  await writeFile(join(root, path), `${JSON.stringify(value, null, 1)}\n`);
}
