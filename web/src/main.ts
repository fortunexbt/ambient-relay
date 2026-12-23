import '@fontsource/alegreya/latin-400.css';
import '@fontsource/alegreya/latin-400-italic.css';
import '@fontsource/alegreya/latin-500-italic.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './styles.css';

import { createSyntheticConfig } from '../../src/config.js';
import { playThroughGates } from '../../src/core/archive.js';
import { DEFAULT_SETTINGS, PRICES } from '../../src/core/listener.js';
import { perform, study } from '../../src/core/rooms.js';
import { ANYTHING_ELSE, TOPIC_IDS, topicById } from '../../src/core/topics.js';
import model from '../../src/model/weights.json';
import firstRoom from '../../src/rooms/2007-01-11_12.json';
import { ROOMS, openRoom, pickMoment, withYou } from './state.js';
import { clock, toneOf } from './score.js';
import { RoomSound } from './sound';
import { RELAY_TONE, createStrands, type Ribbon, type Sample } from './strands';
import { answersIn, captionView, contestMark, detailView, escape, priceWords, summaryView, tradeMark, waitChart } from './views.js';

type Outcome = { kind: string; reason: string; minute: number; message: { id: number; minute: number; author: string }; topic?: string };
type State = ReturnType<typeof openRoom>;

const $ = <T extends Element>(selector: string) => document.querySelector(selector) as T;
const stage = $<HTMLElement>('.stage');
const scroller = $<HTMLDivElement>('.scroller');
const sheet = $<HTMLDivElement>('.sheet');
const canvas = $<HTMLCanvasElement>('.sheet canvas');
const marks = $<HTMLDivElement>('.marks');
const caption = $<HTMLParagraphElement>('.caption');
const playhead = $<HTMLDivElement>('.playhead');
const slider = $<HTMLInputElement>('#price');
const listen = $<HTMLButtonElement>('#listen');
const receipt = $<HTMLDetailsElement>('.receipt');
const still = matchMedia('(prefers-reduced-motion: reduce)');

const loaders = import.meta.glob<{ default: unknown }>('../../src/rooms/*.json');
const strands = createStrands(canvas);
const HEAD = 34;
let state: State = openRoom(firstRoom, model, { ...DEFAULT_SETTINGS });
let raw: unknown = firstRoom;
let view = { width: 0, height: 0, perMinute: 1, slot: 1, base: 0 };
let relayLines: { key: number; ribbon: Ribbon; grow: number; target: number; samples: Sample[] }[] = [];
let sound: RoomSound | null = null;
let playing: { minute: number; next: number } | null = null;
let focusAmount = 0;
let visible = true;
let dirty = true;
let last = 0;

const xOf = (minute: number) => (minute - state.layout.start) * view.perMinute;
const yOf = (slot: number) => HEAD + slot * view.slot;

function measure() {
  view.width = scroller.clientWidth;
  view.height = scroller.clientHeight;
  const span = state.layout.end - state.layout.start;
  const narrow = view.width < 700;
  view.perMinute = Math.max(narrow ? 17 : 19, view.width / span);
  view.base = view.height - (narrow ? 40 : 46);
  view.slot = (view.base - 44 - HEAD) / state.layout.slots;
  sheet.style.width = `${Math.round(span * view.perMinute)}px`;
  canvas.style.width = `${view.width}px`;
  stage.style.setProperty('--alone', `${yOf(state.layout.crowd + 0.6)}px`);
  strands?.load(0, state.layout.strands.map((strand: { person: string; samples: Sample[] }, i: number) => ({ samples: strand.samples, tone: toneOf(strand.person), seed: i * 1.7 })));
  buildRelay(true);
  renderMarks();
  dirty = true;
}

// Relay's part: a thin resting line, a listening line beside each call it is waiting on,
// as bright as the chance that somebody answers next, and a rise wherever it comes in.
function buildRelay(settle = false) {
  const base = (view.base - HEAD) / view.slot;
  const { start, end, place } = state.layout;
  const wanted = new Map<number, Sample[]>();
  const rest: Sample[] = [];
  for (let t = start; t <= end; t += 0.5) rest.push({ t, y: base, energy: 0, fade: 0.34, thread: -1 });
  wanted.set(-1, rest);
  for (const outcome of state.outcomes as Outcome[]) {
    const spot = place.get(outcome.message.id);
    const rows = state.table.get(outcome.message.id);
    if (!spot || !rows || rows[0].call < 0.5 || outcome.kind === 'held') continue;
    const taken = rows.findIndex((row: { taken: number }) => row.taken > 0.5);
    const spoke = outcome.kind === 'answer';
    const until = spoke ? outcome.minute + 1 : outcome.message.minute + (taken === -1 ? rows.length : taken + 1);
    const samples: Sample[] = [];
    for (let t = spot.t; t < until; t += 0.2) {
      const row = rows[Math.min(rows.length - 1, Math.max(0, Math.floor(t - outcome.message.minute)))];
      samples.push({ t, y: spot.y + 0.42, energy: 0, fade: 0.12 + Math.min(0.8, row.hazards[0] * 2.4), thread: spot.thread });
    }
    if (samples.length > 1) wanted.set(outcome.message.id * 2, samples);
    if (spoke) {
      const arrive = until + 0.1;
      const rise: Sample[] = [];
      for (let i = 0; i <= 44; i += 1) {
        const x = i / 44;
        const bend = x * x * (3 - 2 * x);
        rise.push({ t: arrive - 1.5 * (1 - x) ** 1.6, y: base + (spot.y - base) * bend, energy: x, fade: 0.55 + 0.6 * x, thread: spot.thread });
      }
      for (let i = 1; i <= 12; i += 1) rise.push({ t: arrive + i * 0.12, y: spot.y, energy: Math.exp(-(((i - 4) / 4) ** 2)) * 1.4, fade: 1.2 * (1 - i / 12), thread: spot.thread });
      wanted.set(outcome.message.id * 2 + 1, rise);
    }
  }
  const instant = settle || still.matches;
  const before = new Map(relayLines.map((line) => [line.key, line]));
  relayLines = [...wanted].map(([key, samples]) => {
    const old = before.get(key);
    return { key, samples, grow: instant || key === -1 ? 1 : old?.grow ?? 0, target: 1, ribbon: { samples, tone: RELAY_TONE, seed: 0 } };
  });
  if (!instant) for (const [key, line] of before) if (!wanted.has(key)) relayLines.push({ ...line, target: 0 });
  loadRelay();
}

function loadRelay() {
  strands?.load(1, relayLines.map(({ ribbon, samples, grow }) => ({
    ...ribbon,
    samples: grow >= 1 ? samples : samples.slice(0, Math.max(0, Math.round(samples.length * grow))),
  })));
  dirty = true;
}

function renderMarks() {
  const parts: string[] = [];
  const { start, end, place } = state.layout;
  for (let minute = Math.ceil(start / 10) * 10; minute < end; minute += 10) {
    parts.push(`<span class="time" style="left:${xOf(minute)}px">${clock(minute)}</span>`);
  }
  for (const call of state.room.calls) {
    const id = call.messages[0];
    const spot = place.get(id);
    const message = state.messages.find((item: { id: number }) => item.id === id);
    if (!spot || !message) continue;
    parts.push(`<button type="button" class="ask ${call.outcome === 'answered' ? 'met' : ''} ${call.you ? 'you' : ''}" data-id="${id}" style="left:${xOf(spot.t)}px;top:${yOf(spot.y)}px" aria-label="${escape(`${message.author} at ${clock(message.minute)}: ${message.text.slice(0, 140)}`)}"></button>`);
  }
  let from = start;
  const silence = (until: number) => {
    const quiet = until - from;
    const [left, width] = [xOf(from) + 13, quiet * view.perMinute - 26];
    if (width > 12) parts.push(`<span class="rest" style="left:${left}px;width:${width}px;top:${view.base}px"><b>${quiet}</b></span>`);
  };
  for (const outcome of [...answersIn(state), ...heldIn()].sort((a, b) => a.minute - b.minute) as Outcome[]) {
    const waited = outcome.reason === 'left-hanging' ? outcome.minute + 1 : outcome.minute;
    if (outcome.kind === 'held') {
      parts.push(`<button type="button" class="fermata" data-id="${outcome.message.id}" style="left:${xOf(waited)}px;top:${view.base}px" aria-label="Held for a person at ${clock(outcome.minute)}"><svg viewBox="0 0 30 18"><path d="M2 16a13 13 0 0 1 26 0"/><circle cx="15" cy="13" r="2.6"/></svg></button>`);
      continue;
    }
    silence(waited);
    parts.push(`<button type="button" class="entrance" data-id="${outcome.message.id}" style="left:${xOf(waited)}px;top:${view.base}px" aria-label="Relay answers ${escape(outcome.message.author)} at ${clock(outcome.minute)}"></button>`);
    from = waited;
  }
  silence(end);
  marks.innerHTML = parts.join('');
  select(state.selected, false);
}

function heldIn() {
  return (state.outcomes as Outcome[]).filter((outcome) => outcome.kind === 'held' && outcome.message.id >= state.room.first);
}

function select(id: number, bring = true) {
  state.selected = id;
  for (const button of marks.querySelectorAll<HTMLElement>('[data-id]')) button.classList.toggle('on', Number(button.dataset.id) === id);
  $('.said').innerHTML = detailView(state);
  $('.wait').innerHTML = waitChart(state);
  if (receipt.open) showReceipt();
  if (!playing) say(null);
  dirty = true;
  if (!bring) return;
  const spot = state.layout.place.get(id);
  const x = xOf(spot.t) - scroller.scrollLeft;
  if (x < 40 || x > view.width - 40) scroller.scrollTo({ left: xOf(spot.t) - view.width * 0.4, behavior: still.matches ? 'auto' : 'smooth' });
}

function decide() {
  state.outcomes = perform(state.messages, state.table, state.settings);
  buildRelay();
  renderMarks();
  renderPrice();
}

function renderPrice() {
  const step = PRICES.indexOf(state.settings.price);
  slider.value = String(step);
  const words = priceWords(state.settings.price);
  slider.setAttribute('aria-valuetext', `${words} people left hanging`);
  $('#price-out').textContent = `${words} ${words === '1' ? 'person' : 'people'}`;
  $('.summary').innerHTML = summaryView(state);
  $('#setting').textContent = `AMBIENT_RELAY_INTERRUPTION_PRICE=${state.settings.price}`;
  $('#trade-now').innerHTML = tradeMark(step);
  $('#contest-now').innerHTML = contestMark(step);
}

function open(next: unknown, settings = state.settings) {
  stop();
  raw = next;
  state = openRoom(next, model, settings);
  scroller.scrollLeft = 0;
  measure();
  renderPrice();
}

function showReceipt() {
  const own = state.selected === state.you?.id;
  const { price, topics } = state.settings;
  const { outcomes } = playThroughGates({ ...state.room, messages: state.messages.map((m: any) => [m.id, m.minute, m.author, m.to, m.text, m.bot ? 1 : 0, m.mentioned]) }, createSyntheticConfig({ price, topics }), model);
  const found = outcomes.find((outcome: { eventId: string }) => outcome.eventId === `m${state.selected}`);
  $('.receipt pre').textContent = found ? JSON.stringify(found.receipt, null, 2) : own ? 'Still listening when the log ends.' : 'Relay was still listening when the log ended.';
}

function nearest(event: PointerEvent | MouseEvent, reach: number) {
  const box = sheet.getBoundingClientRect();
  const [x, y] = [event.clientX - box.left, event.clientY - box.top];
  let best: { id: number; distance: number } | null = null;
  const consider = (id: number, left: number, top: number, favour: number) => {
    const distance = Math.hypot(left - x, top - y) * favour;
    if (distance < reach && (!best || distance < best.distance)) best = { id, distance };
  };
  for (const [id, spot] of state.layout.place) consider(id, xOf(spot.t), yOf(spot.y), 1);
  for (const call of state.room.calls) {
    const spot = state.layout.place.get(call.messages[0]);
    if (spot) consider(call.messages[0], xOf(spot.t), yOf(spot.y), 0.5);
  }
  for (const outcome of [...answersIn(state), ...heldIn()]) consider(outcome.message.id, xOf(outcome.minute + 1), view.base, 0.5);
  return (best as { id: number } | null)?.id ?? null;
}

// Shows the message under the pointer, or the selected decision when nothing is.
function say(id: number | null) {
  const shown = id ?? state.selected;
  const message = state.messages.find((item: { id: number }) => item.id === shown);
  const spot = state.layout.place.get(shown);
  if (!message || !spot) return;
  caption.innerHTML = id === null || id === state.selected ? captionView(state) : `<b>${escape(message.author)}</b> <em>${escape(message.text.slice(0, 150))}</em>`;
  const x = xOf(spot.t) - scroller.scrollLeft;
  caption.classList.toggle('on', x > -20 && x < view.width + 20);
  const half = caption.offsetWidth / 2;
  caption.style.left = `${Math.max(half + 10, Math.min(view.width - half - 10, x))}px`;
  caption.style.top = `${Math.max(HEAD + caption.offsetHeight, yOf(spot.y))}px`;
}

function stop() {
  playing = null;
  playhead.hidden = true;
  listen.setAttribute('aria-pressed', 'false');
  listen.querySelector('span')!.textContent = 'Listen to the room';
  say(null);
  dirty = true;
}

function play() {
  sound ??= new RoomSound();
  void sound.resume();
  const shown = state.messages.filter((message: { id: number }) => message.id >= state.room.first);
  const from = state.layout.start + scroller.scrollLeft / view.perMinute;
  playing = { minute: from, next: shown.findIndex((message: { id: number }) => state.layout.place.get(message.id).t >= from) };
  playhead.hidden = false;
  listen.setAttribute('aria-pressed', 'true');
  listen.querySelector('span')!.textContent = 'Stop';
}

function advance(elapsed: number) {
  if (!playing) return;
  const before = playing.minute;
  playing.minute += Math.min(0.2, elapsed / 1150);
  const shown = state.messages.filter((message: { id: number }) => message.id >= state.room.first);
  while (playing.next >= 0 && playing.next < shown.length) {
    const message = shown[playing.next];
    const spot = state.layout.place.get(message.id);
    if (spot.t > playing.minute) break;
    if (!message.bot) sound!.murmur(message.author, message.text.length, toneOf(`${message.author}seat`) / 2.5 - 1);
    say(message.id);
    playing.next += 1;
  }
  for (const outcome of answersIn(state)) {
    if (outcome.minute + 1 > before && outcome.minute + 1 <= playing.minute) {
      sound!.relay();
      select(outcome.message.id, false);
    }
  }
  const x = xOf(playing.minute);
  playhead.style.transform = `translateX(${x}px)`;
  if (x - scroller.scrollLeft > view.width * 0.6) scroller.scrollLeft = x - view.width * 0.6;
  if (playing.minute >= state.layout.end) stop();
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(100, now - last);
  last = now;
  if (!visible || document.hidden) return;
  advance(elapsed);
  if (relayLines.some((line) => line.grow !== line.target)) {
    for (const line of relayLines) {
      const step = elapsed / 420;
      line.grow = line.target ? Math.min(1, line.grow + step) : Math.max(0, line.grow - step * 1.6);
    }
    relayLines = relayLines.filter((line) => line.target || line.grow > 0);
    loadRelay();
  }
  const focusing = playing ? 0 : 1;
  if (focusAmount !== focusing) {
    focusAmount += Math.sign(focusing - focusAmount) * Math.min(Math.abs(focusing - focusAmount), elapsed / 300);
    dirty = true;
  }
  if (still.matches && !dirty && !playing) return;
  dirty = false;
  strands?.draw({
    width: view.width, height: view.height, ratio: Math.min(2, devicePixelRatio),
    left: xOf(0) * -1 + scroller.scrollLeft, perMinute: view.perMinute, top: HEAD, slot: view.slot,
    time: still.matches ? 0 : now / 1000,
    focus: state.layout.place.get(state.selected)?.thread ?? -2, focusAmount: focusAmount * 0.8,
    playhead: playing?.minute ?? 1e9,
  });
}

$<HTMLSelectElement>('#rooms').innerHTML = ROOMS.map(({ id, label }) => `<option value="${id}">${label}</option>`).join('');
$<HTMLSelectElement>('#rooms').value = state.room.id;
$<HTMLSelectElement>('#rooms').addEventListener('change', async (event) => {
  const id = (event.target as HTMLSelectElement).value;
  open((await loaders[`../../src/rooms/${id}.json`]()).default);
});
$('#topics').innerHTML = TOPIC_IDS.map((id) => `<label><input type="checkbox" value="${id}" checked /><span>${(id === 'other' ? ANYTHING_ELSE : topicById(id)).label}</span></label>`).join('');
$('#topics').addEventListener('change', () => {
  state.settings = { ...state.settings, topics: [...document.querySelectorAll<HTMLInputElement>('#topics input:checked')].map((input) => input.value) };
  decide();
});
slider.addEventListener('input', () => {
  state.settings = { ...state.settings, price: PRICES[Number(slider.value)] };
  decide();
});
marks.addEventListener('click', (event) => {
  // Only the keyboard lands here. Pointers go through the sheet, which finds the nearest mark.
  const button = (event.target as Element).closest<HTMLElement>('[data-id]');
  if (button) select(Number(button.dataset.id));
});
sheet.addEventListener('click', (event) => {
  if ((event.target as Element).closest('[data-id]')) return;
  const id = nearest(event, 36);
  if (id !== null) {
    stop();
    select(id);
  }
});
sheet.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse' || playing) return;
  say(nearest(event, 20));
});
sheet.addEventListener('pointerleave', () => !playing && say(null));
listen.addEventListener('click', () => (playing ? stop() : play()));
receipt.addEventListener('toggle', () => receipt.open && showReceipt());
$('#say').addEventListener('submit', (event) => {
  event.preventDefault();
  const input = $<HTMLInputElement>('#line');
  const text = input.value.trim() || input.placeholder;
  const middle = Math.floor(state.layout.start + (scroller.scrollLeft + view.width * 0.35) / view.perMinute);
  const { settings } = state;
  stop();
  state = withYou(raw, model, settings, { text, minute: Math.min(middle, state.room.last - 4) });
  measure();
  renderPrice();
  select(state.you.id);
  stage.scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' });
});
scroller.addEventListener('scroll', () => { dirty = true; if (!playing) say(null); }, { passive: true });
new ResizeObserver(measure).observe(scroller);
new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(stage);
document.addEventListener('keydown', (event) => event.key === 'Escape' && stop());

measure();
renderPrice();
// A narrow screen opens on the moment described below it, not on the start of the hour.
const opening = xOf(state.layout.place.get(state.selected).t);
if (opening > view.width - 40) scroller.scrollLeft = opening - view.width * 0.45;
say(null);
document.documentElement.classList.add('live');
if (!strands) document.documentElement.classList.add('flat');
requestAnimationFrame(frame);
