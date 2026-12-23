// Lays a room out as a score. Every person is a strand that swells when they speak.
// Conversations are the annotators' reply links: strands lean together when one person
// answers another, and a call nobody answered hangs on its own near Relay's line.
// This view knows who answered whom. The bot does not.
import { HORIZON } from '../../src/core/decision.js';

export const TONES = ['#efc28f', '#e08d74', '#d8b3a2', '#c98a4b', '#f0dcc0', '#bd6d63'];
const LEAD = 0.35;
const TAIL = 0.7;
const STEP = 0.12;
const FOLLOW_MINUTES = 4;

export function unpackRoom(raw) {
  return {
    ...raw,
    messages: raw.messages.map(([id, minute, author, to, text, bot]) => ({ id, minute, author, to, text, bot: bot === 1 })),
  };
}

export function layOut(room) {
  const shown = room.messages.filter((message) => message.id >= room.first);
  const start = shown[0].minute;
  const end = room.last + 1;
  const at = spreadWithinMinutes(shown);
  const byId = new Map(shown.map((message) => [message.id, message]));

  const parent = new Map(shown.map(({ id }) => [id, id]));
  const find = (id) => {
    while (parent.get(id) !== id) id = parent.get(id);
    return id;
  };
  const links = room.replies.filter(([a, b]) => byId.has(a) && byId.has(b));
  for (const [a, b] of links) parent.set(find(b), find(a));

  const threads = new Map();
  for (const message of shown) {
    const root = find(message.id);
    if (!threads.has(root)) threads.set(root, { id: root, messages: [], people: [], call: null });
    const thread = threads.get(root);
    thread.messages.push(message);
    if (!thread.people.includes(message.author)) thread.people.push(message.author);
  }
  room.calls.forEach((call, index) => {
    const thread = threads.get(find(call.messages[0]));
    thread.call ??= index;
  });
  const list = [...threads.values()];
  for (const thread of list) {
    const call = thread.call === null ? null : room.calls[thread.call];
    thread.lonely = Boolean(call) && call.outcome !== 'answered' && thread.people.length === 1;
    thread.from = at.get(thread.messages[0].id) - LEAD;
    thread.until = at.get(thread.messages.at(-1).id) + TAIL;
    if (thread.lonely) thread.until = Math.min(end, Math.max(thread.until, call.minute + HORIZON));
    thread.height = Math.min(6, thread.people.length) * (thread.messages.length === 1 && !call ? 0.6 : 1) + 0.25;
  }
  const crowd = pack(list.filter((thread) => !thread.lonely));
  const alone = pack(list.filter((thread) => thread.lonely));
  const slots = crowd + alone + 1.2;
  for (const thread of list) {
    thread.top = thread.lonely ? slots - thread.top - thread.height : thread.top;
    thread.lanes = new Map(thread.people.map((person, i) => [person, thread.top + 0.5 + (i % 6) * 0.95]));
  }

  const threadOf = new Map(list.flatMap((thread) => thread.messages.map(({ id }) => [id, thread])));
  const place = new Map(shown.map((message) => [message.id, { t: at.get(message.id), y: threadOf.get(message.id).lanes.get(message.author), thread: threadOf.get(message.id).id }]));
  const leans = links.filter(([a, b]) => byId.get(a).author !== byId.get(b).author).map(([a, b]) => ({ t: at.get(b), from: byId.get(b).author, to: byId.get(a).author, thread: threadOf.get(b), minute: at.get(b) }));

  const voices = new Map();
  for (const message of shown) voices.set(message.author, [...(voices.get(message.author) ?? []), message]);
  const strands = [...voices].flatMap(([person, own]) => strandsOf(person, own, place, threads, leans, room.calls, threadOf));
  return { start, end, slots, crowd, strands, place, threads: list, threadOf, voices: voices.size, count: shown.length };
}

// The logs only stamp minutes, so messages are spaced evenly inside each one.
function spreadWithinMinutes(messages) {
  const inMinute = new Map();
  for (const { minute } of messages) inMinute.set(minute, (inMinute.get(minute) ?? 0) + 1);
  const seen = new Map();
  return new Map(messages.map(({ id, minute }) => {
    const rank = seen.get(minute) ?? 0;
    seen.set(minute, rank + 1);
    return [id, minute + (rank + 0.5) / inMinute.get(minute)];
  }));
}

// First fit: each conversation takes the highest place that is free for as long as it lasts.
function pack(threads) {
  const placed = [];
  let total = 0;
  for (const thread of [...threads].sort((a, b) => a.from - b.from)) {
    const clashes = placed.filter((other) => other.from < thread.until + 0.4 && thread.from < other.until + 0.4).sort((a, b) => a.top - b.top);
    let top = 0;
    for (const other of clashes) {
      if (top + thread.height <= other.top) break;
      top = Math.max(top, other.top + other.height);
    }
    thread.top = top;
    placed.push(thread);
    total = Math.max(total, top + thread.height);
  }
  return total;
}

function strandsOf(person, messages, place, threads, leans, calls, threadOf) {
  const runs = [];
  for (const message of messages) {
    const last = runs.at(-1)?.at(-1);
    const sameThread = last && threadOf.get(last.id) === threadOf.get(message.id);
    if (last && message.minute - last.minute <= (sameThread ? HORIZON : FOLLOW_MINUTES)) runs.at(-1).push(message);
    else runs.push([message]);
  }
  return runs.map((run) => {
    const points = run.map((message) => ({ ...place.get(message.id), loud: 0.35 + 0.65 * Math.min(1, message.text.length / 90) }));
    const lonely = threads.get(points.at(-1).thread).lonely;
    const from = points[0].t - LEAD;
    const until = lonely ? threads.get(points.at(-1).thread).until : points.at(-1).t + TAIL;
    const own = leans.filter((lean) => (lean.from === person || lean.to === person) && lean.t >= from && lean.t <= until);
    const samples = [];
    const count = Math.max(4, Math.ceil((until - from) / STEP));
    let leg = 0;
    for (let i = 0; i <= count; i += 1) {
      const t = from + ((until - from) * i) / count;
      while (leg < points.length - 1 && t > (points[leg].t + points[leg + 1].t) / 2) leg += 1;
      const here = points[leg];
      let y = pathAt(points, t);
      for (const lean of own) {
        const other = lean.thread.lanes.get(lean.from === person ? lean.to : lean.from);
        y += (other - y) * 0.36 * Math.exp(-(((t - lean.t) / 0.32) ** 2));
      }
      let energy = 0;
      for (const point of points) {
        const away = (t - point.t) / 0.17;
        if (away > -4 && away < 4) energy += point.loud * Math.exp(-away * away);
      }
      const last = points.at(-1).t;
      const opening = Math.min(1, (t - from) / LEAD);
      const closing = lonely ? Math.max(0, 1 - Math.max(0, t - last - 0.5) / Math.max(1, until - last)) ** 0.7 : Math.min(1, (until - t) / TAIL);
      samples.push({ t, y, energy: Math.min(1.5, energy), fade: Math.max(0, Math.min(opening, closing)), thread: here.thread });
    }
    return { person, lonely, samples };
  });
}

function pathAt(points, t) {
  let i = points.findIndex((point) => point.t > t);
  if (i === -1) return points.at(-1).y;
  if (i === 0) return points[0].y;
  const [a, b] = [points[i - 1], points[i]];
  if (a.y === b.y) return a.y;
  const width = Math.min(1.4, b.t - a.t);
  const x = Math.max(0, Math.min(1, (t - (b.t - width)) / width));
  return a.y + (b.y - a.y) * x * x * (3 - 2 * x);
}

export function clock(minute) {
  return `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

export function toneOf(person) {
  let sum = 0;
  for (const letter of person) sum = (sum * 31 + letter.charCodeAt(0)) >>> 0;
  return sum % 6;
}
