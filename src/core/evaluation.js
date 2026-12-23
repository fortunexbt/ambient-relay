// Scores a way of behaving against what really happened in the room.
import { readText } from './words.js';
import { HORIZON } from './decision.js';

// truth: { calls: [{ messages: [id], outcome, minute }] }. An entrance is right when it
// is the first to reach a call that nobody picked up within the horizon. Calls too close
// to the end of the log to know about are left out on both sides.
export function tally(entrances, calls) {
  const callOf = new Map(calls.flatMap((call) => call.messages.map((id) => [id, call])));
  const reached = new Set();
  let spoke = 0;
  let spokeOver = 0;
  for (const { id } of entrances) {
    const call = callOf.get(id);
    if (call?.outcome === 'unknown') continue;
    spoke += 1;
    if (call?.outcome === 'left hanging' && !reached.has(call)) reached.add(call);
    else if (call?.outcome === 'answered') spokeOver += 1;
  }
  return {
    spoke,
    right: reached.size,
    spokeOver,
    hanging: calls.filter((call) => call.outcome === 'left hanging').length,
  };
}

// What a way of behaving cost, in people left hanging. Every caller pays for the minutes
// they waited, and every needless message pays the price. This is the same sum the
// decision rule tries to keep small, so a rule that only looks clever loses here.
export function costOf(entrances, calls, price) {
  const { spoke, right } = tally(entrances, calls);
  const firstTo = new Map();
  const callOf = new Map(calls.flatMap((call) => call.messages.map((id) => [id, call])));
  for (const { id, minute } of entrances) {
    const call = callOf.get(id);
    if (call) firstTo.set(call, Math.min(minute, firstTo.get(call) ?? Infinity));
  }
  let waiting = 0;
  for (const call of calls) {
    if (call.outcome === 'unknown') continue;
    const until = Math.min(call.minute + HORIZON, call.pickedUpAt ?? Infinity, firstTo.get(call) ?? Infinity);
    waiting += (until - call.minute) / HORIZON;
  }
  return waiting + price * (spoke - right);
}

export function total(tallies) {
  const sum = { spoke: 0, right: 0, spokeOver: 0, hanging: 0 };
  for (const item of tallies) for (const key of Object.keys(sum)) sum[key] += item[key];
  return sum;
}

export function rates({ spoke, right, hanging }) {
  return { precision: spoke ? right / spoke : null, recall: hanging ? right / hanging : null };
}

// Whole rooms are resampled, because messages in one room are not independent.
export function intervals(tallies, { draws = 2000, seed = 7 } = {}) {
  const random = generator(seed);
  const samples = { precision: [], recall: [] };
  for (let draw = 0; draw < draws; draw += 1) {
    const picked = tallies.map(() => tallies[Math.floor(random() * tallies.length)]);
    const { precision, recall } = rates(total(picked));
    if (precision !== null) samples.precision.push(precision);
    if (recall !== null) samples.recall.push(recall);
  }
  const range = (values) => {
    if (values.length === 0) return null;
    values.sort((a, b) => a - b);
    return [values[Math.floor(values.length * 0.025)], values[Math.ceil(values.length * 0.975) - 1]];
  };
  return { precision: range(samples.precision), recall: range(samples.recall) };
}

// 95% interval for a statistic of per-room values, resampling rooms.
export function resample(values, statistic, { draws = 2000, seed = 7 } = {}) {
  const random = generator(seed);
  const results = Array.from({ length: draws }, () => statistic(values.map(() => values[Math.floor(random() * values.length)])));
  results.sort((a, b) => a - b);
  return [results[Math.floor(draws * 0.025)], results[Math.ceil(draws * 0.975) - 1]];
}

function generator(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The simpler bots Relay is compared with. Each gets the same messages.
export const BASELINES = Object.freeze({
  everything: {
    label: 'Answers every message',
    run: (messages) => messages.filter((message) => !message.bot).map(({ id, minute }) => ({ id, minute })),
  },
  keywords: {
    label: 'Keyword stations, one a minute',
    run: (messages) => {
      let last = -Infinity;
      return messages.filter((message) => {
        if (message.bot || message.minute - last < 1 || !matchesKeywordStation(message.text)) return false;
        last = message.minute;
        return true;
      }).map(({ id, minute }) => ({ id, minute }));
    },
  },
  timer: {
    label: 'Waits five minutes after a question mark',
    run: (messages) => messages.flatMap((message, index) => {
      if (message.bot || message.to.length > 0 || !readText(message.text).questionMark) return [];
      const due = message.minute + 5;
      if (messages.at(-1).minute < due) return [];
      const answered = messages.slice(index + 1).some((later) => later.minute <= due && !later.bot && later.to.includes(message.author));
      return answered ? [] : [{ id: message.id, minute: due }];
    }),
  },
});

// Version 1 of this project was these three keyword lists. The emotional list only ever
// held drafts for a person, so it never counted as speaking.
const STATIONS = [
  ['api', 'bug', 'build', 'code', 'database', 'deploy', 'error', 'script', 'server', 'test'],
  ['anxious', 'exhausted', 'feel', 'frustrated', 'overwhelmed', 'sad', 'stuck', 'worried'],
  ['?', 'explain', 'help', 'how', 'what', 'when', 'where', 'why'],
];

export function matchesKeywordStation(text) {
  const found = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const scores = STATIONS.map((keywords) => keywords.filter((keyword) => (keyword === '?'
    ? text.includes('?')
    : found.some((word) => word.startsWith(keyword) && /^(?:s|es|ed|d|ing)?$/.test(word.slice(keyword.length))))).length);
  const best = Math.max(...scores);
  return best > 0 && scores.indexOf(best) !== 1;
}

export { HORIZON };
