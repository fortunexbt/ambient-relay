// Everything the page says, as functions from state to HTML. The build uses the same
// functions to write the first screen into index.html before any script runs.
import { HORIZON, patience } from '../../src/core/decision.js';
import { tally } from '../../src/core/evaluation.js';
import { DEFAULT_SETTINGS, PRICES } from '../../src/core/listener.js';
import { topicById } from '../../src/core/topics.js';
import evaluation from '../../src/model/evaluation.json' with { type: 'json' };
import { clock } from './score.js';

export const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const percent = (value) => `${Math.round(value * 100)}%`;
const minutes = (count) => (count === 0 ? 'less than a minute' : count === 1 ? '1 minute' : `${count} minutes`);
const people = (count) => (count === 1 ? '1 person' : `${count} people`);
const times = (count) => (count === 0 ? 'never speaks' : count === 1 ? 'speaks once' : `speaks ${count} times`);

export function priceWords(price) {
  const shown = price < 1 ? price.toFixed(2).replace(/0$/, '') : price.toFixed(1).replace(/\.0$/, '');
  return shown;
}

export function answersIn(state) {
  return state.outcomes.filter((outcome) => outcome.kind === 'answer' && outcome.message.id >= state.room.first);
}

export function summaryView(state) {
  const entrances = answersIn(state);
  const own = entrances.filter((outcome) => outcome.message.id !== state.you?.id);
  const calls = state.room.calls.filter((call) => !call.you);
  const { spoke, right, spokeOver, hanging } = tally(own.map((outcome) => ({ id: outcome.message.id, minute: outcome.minute })), calls);
  const needless = spoke - right - spokeOver;
  const parts = [];
  if (right) parts.push(`${right === 1 ? 'One reaches' : `${right} reach`} somebody nobody else answered`);
  if (spokeOver) parts.push(`${spokeOver === 1 ? 'one talks' : `${spokeOver} talk`} over a person who did answer`);
  if (needless) parts.push(`${needless === 1 ? 'one was' : `${needless} were`} not needed`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  const unknown = own.length - spoke;
  return `At this price Relay <strong>${times(own.length)}</strong> in ${state.room.last + 1 - state.layout.start} minutes. ${list ? `${list[0].toUpperCase()}${list.slice(1)}. ` : ''}${unknown ? `${unknown === 1 ? 'One comes' : `${unknown} come`} too near the end of the log to judge. ` : ''}It leaves ${hanging - right === 0 ? 'nobody' : people(hanging - right)} hanging.`;
}

export function detailView(state) {
  const message = state.messages.find(({ id }) => id === state.selected);
  const outcome = state.outcomes.find((item) => item.message.id === message.id);
  const rows = state.table.get(message.id);
  const call = state.room.calls.find((item) => item.messages.includes(message.id));
  const quote = `<blockquote>${escape(message.text)}</blockquote><p class="who">${message.id === state.you?.id ? 'You' : escape(message.author)} at ${clock(message.minute)}</p>`;
  if (outcome?.kind === 'held') {
    return `${quote}<p class="verdict held">Held for a person</p><p>This reads like somebody may be struggling, so Relay says nothing and asks a person to look. That rule is fixed. The slider, the topics and the forecast have no say in it.</p>${message.id === state.you?.id ? '<p>This room is a recording, so nobody will see what you wrote. If you meant it, please tell somebody you trust, or find a free line in your country at <a href="https://findahelpline.com">findahelpline.com</a>.</p>' : ''}`;
  }
  if (outcome?.reason === 'named') {
    return `${quote}<p class="verdict">Answers at once</p><p>Relay was called by name, so there is nothing to wait for.</p>${noteView(outcome.topic)}`;
  }
  if (!rows || rows[0].call < 0.02) {
    return `${quote}<p class="verdict quiet">Stays quiet</p><p>Relay gives this less than a 2% chance of being a call to the room.</p>`;
  }
  const first = rows[0];
  const plan = patience(first.open, first.hazards, state.settings.price);
  const spokeAt = outcome?.kind === 'answer' ? outcome.minute : null;
  const forecast = first.taken > 0.5
    ? `By the end of that minute Relay thought somebody had already picked it up.`
    : `Relay gave a ${percent(first.coming)} chance that somebody would answer, ${plan === null ? 'and would not have spoken at this price even if nobody came' : `which made ${plan === 0 ? 'no silence' : `${minutes(plan)} of silence`} worth it`}.`;
  const real = call ? truthOf(state, call, spokeAt) : 'The annotators did not mark this as a call to the room.';
  const verdict = spokeAt !== null
    ? `Comes in after ${minutes(spokeAt - message.minute)}`
    : { 'picked-up': 'Hears somebody pick it up', 'not-a-call': 'Stays quiet', 'already-spoke-to-them': 'Already spoke to them', 'topic-off': 'Leaves it to people who know' }[outcome?.reason] ?? 'Stays quiet';
  const waited = spokeAt === null ? null : spokeAt - message.minute;
  const replanned = waited !== null && plan !== null && waited !== plan ? ` As the room went on it changed its mind and waited ${waited}.` : '';
  return `${quote}<p class="verdict${spokeAt === null ? ' quiet' : ''}">${verdict}</p><p>${forecast}${replanned} ${real}</p>${spokeAt !== null ? noteView(outcome.topic) : ''}`;
}

// The same decision in two lines, for the score itself.
export function captionView(state) {
  const message = state.messages.find(({ id }) => id === state.selected);
  const outcome = state.outcomes.find((item) => item.message.id === message.id);
  const rows = state.table.get(message.id);
  const words = message.text.length > 84 ? `${message.text.slice(0, 80).trimEnd()}…` : message.text;
  const said = `<b>${escape(message.author)}</b> <em>${escape(words)}</em>`;
  if (outcome?.kind === 'held') return `${said}<span>Held for a person. Relay stays silent.</span>`;
  if (outcome?.reason === 'named') return `${said}<span>Called by name, so Relay answers at once.</span>`;
  if (!rows || rows[0].call < 0.5) return said;
  const waited = outcome?.kind === 'answer' ? outcome.minute - message.minute : null;
  const call = state.room.calls.find((item) => item.messages.includes(message.id));
  const end = waited !== null ? `Relay waited ${minutes(waited)}, then spoke.` : call?.pickedUpAt != null ? `Somebody did, after ${minutes(call.pickedUpAt - message.minute)}.` : 'Relay stayed quiet.';
  return `${said}<span>${percent(rows[0].coming)} chance somebody answers. ${end}</span>`;
}

function truthOf(state, call, spokeAt) {
  if (call.you) return 'In this version of the hour nobody answers you.';
  if (call.outcome === 'unknown') return 'The log ends too soon to know whether anybody did.';
  if (call.outcome === 'left hanging') return 'Nobody else ever did.';
  const helper = state.messages.find(({ id }) => id === call.pickedUpBy)?.author;
  const when = `${escape(helper)} answered at ${clock(call.pickedUpAt)}`;
  if (spokeAt === null) return `${when}.`;
  return spokeAt < call.pickedUpAt ? `${when}, so this one talked over a person on the way.` : `${when} and Relay missed that, so this one was not needed.`;
}

function noteView(topic) {
  const html = escape(topicById(topic).note).replace(/`([^`]+)`/g, '<code>$1</code>');
  return `<p class="note"><span>Relay</span> ${html}</p>`;
}

// Two readings of the same minutes: how much Relay would pay to speak, and when it
// expected a person.
export function waitChart(state) {
  const rows = state.table.get(state.selected);
  const message = state.messages.find(({ id }) => id === state.selected);
  const outcome = state.outcomes.find((item) => item.message.id === message.id);
  if (!rows || rows[0].call < 0.02 || outcome?.kind === 'held' || outcome?.reason === 'named') return '';
  const [W, H, L, R] = [560, 236, 8, 8];
  const x = (minute) => L + (minute * (W - L - R)) / HORIZON;
  const [low, high] = [Math.log2(0.06), Math.log2(PRICES.at(-1))];
  const y = (price) => 128 - ((Math.log2(Math.max(0.06, price)) - low) / (high - low)) * 112;
  const spoke = outcome?.kind === 'answer' ? outcome.minute - message.minute : null;
  const until = spoke ?? rows.length - 1;
  const steps = rows.map((row, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(row.price).toFixed(1)}H${x(i + 1).toFixed(1)}`);
  const line = y(state.settings.price);
  const call = state.room.calls.find((item) => item.messages.includes(message.id));
  const came = call?.pickedUpAt != null ? call.pickedUpAt - message.minute : null;
  const floor = 206;
  const bars = rows[0].hazards.map((hazard, i) => `<rect x="${(x(i) + 2).toFixed(1)}" y="${(floor - hazard * 62 - 1).toFixed(1)}" width="${(x(1) - x(0) - 4).toFixed(1)}" height="${(hazard * 62 + 1).toFixed(1)}"/>`).join('');
  const label = `Worth of speaking each minute after the question, against your price of ${priceWords(state.settings.price)}. ${spoke === null ? 'Relay does not speak.' : `It crosses after ${minutes(spoke)}.`}`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
<path class="later" d="${steps.join('')}"/><path class="worth" d="${steps.slice(0, until + 1).join('')}"/>
<line class="price" x1="${L}" x2="${W - R}" y1="${line}" y2="${line}"/><text class="price-label" x="${W - R}" y="${line - 7}" text-anchor="end">your price</text>
${spoke === null ? '' : `<circle class="entry" cx="${x(spoke)}" cy="${y(rows[spoke].price)}" r="6"/>`}
<text class="axis" x="${L}" y="${y(rows[0].price) > 40 ? 14 : 124}">worth of speaking</text>
<g class="hazard">${bars}</g><line class="floor" x1="${L}" x2="${W - R}" y1="${floor}" y2="${floor}"/>
<text class="axis" x="${W - R}" y="160" text-anchor="end">chance somebody answers in each minute, as forecast when it was asked</text>
${came === null || came >= HORIZON ? '' : `<g class="came"><circle cx="${x(Math.max(0.15, came - 0.5))}" cy="${floor}" r="5"/></g>`}
${[0, 5, 10, 15].map((minute) => `<text class="axis" x="${x(minute)}" y="${H - 10}" text-anchor="${minute === 0 ? 'start' : minute === 15 ? 'end' : 'middle'}">${minute === 0 ? 'asked' : `${minute} min`}</text>`).join('')}
</svg>`;
}

const TRADE = { w: 560, h: 380, l: 46, r: 14, t: 14, b: 46 };
const tradeX = (recall) => TRADE.l + recall * (TRADE.w - TRADE.l - TRADE.r);
const tradeY = (precision) => TRADE.h - TRADE.b - precision * (TRADE.h - TRADE.t - TRADE.b);

// How many of the people nobody answered it reaches, against how often it was right to speak.
export function tradePlot() {
  const drawn = evaluation.relay.filter((row) => row.spoke >= 10);
  const path = drawn.map((row, i) => `${i ? 'L' : 'M'}${tradeX(row.recall).toFixed(1)} ${tradeY(row.precision).toFixed(1)}`).join('');
  const names = { everything: ['answers everything', -10, -12, 'end'], keywords: ['keyword match', 0, -12, 'middle'], timer: ['five-minute timer', -12, 5, 'end'] };
  const rivals = evaluation.baselines.map((row) => {
    const [name, dx, dy, anchor] = names[row.id];
    const [x, y] = [tradeX(row.recall), tradeY(row.precision)];
    return `<circle class="dot" cx="${x}" cy="${y}" r="6"/><text class="strong" x="${x + dx}" y="${y + dy}" text-anchor="${anchor}">${name}</text>`;
  }).join('');
  const lines = [0.25, 0.5, 0.75, 1].map((value) => `<line class="grid" x1="${TRADE.l}" x2="${TRADE.w - TRADE.r}" y1="${tradeY(value)}" y2="${tradeY(value)}"/><text x="${TRADE.l - 8}" y="${tradeY(value) + 5}" text-anchor="end">${value * 100}%</text>`).join('');
  const ticks = [0, 0.5, 1].map((value) => `<text x="${tradeX(value)}" y="${TRADE.h - TRADE.b + 20}" text-anchor="${value === 0 ? 'start' : value === 1 ? 'end' : 'middle'}">${value * 100}%</text>`).join('');
  return `<svg viewBox="0 0 ${TRADE.w} ${TRADE.h}" role="img" aria-label="${tradeLabel()}">${lines}<line class="grid" x1="${TRADE.l}" x2="${TRADE.w - TRADE.r}" y1="${tradeY(0)}" y2="${tradeY(0)}"/>${ticks}
<text x="${TRADE.w - TRADE.r}" y="${TRADE.h - 4}" text-anchor="end">people reached, of those nobody answered</text><text class="strong" x="${TRADE.l + 8}" y="${TRADE.t + 18}">times speaking was right</text>
<path class="curve" d="${path}"/>${rivals}<g id="trade-now">${tradeMark(PRICES.indexOf(DEFAULT_SETTINGS.price))}</g></svg>`;
}

function tradeLabel() {
  return evaluation.baselines.map((row) => `${row.label}: right ${percent(row.precision)}, reaches ${percent(row.recall)}.`).join(' ');
}

export function tradeMark(step) {
  const row = evaluation.relay[step];
  if (row.precision === null) return `<text class="cool" x="${tradeX(0) + 12}" y="${tradeY(0) - 12}">silent at this price</text>`;
  const [x, y] = [tradeX(row.recall), tradeY(row.precision)];
  const [[left, right], [low, high]] = [row.recallInterval, row.precisionInterval];
  return `<line class="whisker" x1="${tradeX(left)}" x2="${tradeX(right)}" y1="${y}" y2="${y}"/><line class="whisker" x1="${x}" x2="${x}" y1="${tradeY(low)}" y2="${tradeY(high)}"/><circle class="now" cx="${x}" cy="${y}" r="9"/>`;
}

const FORE = { w: 560, h: 300, l: 46, r: 14, t: 18, b: 40 };
export function forecastPlot() {
  const rows = evaluation.forecast.within;
  const x = (minute) => FORE.l + (minute / 14) * (FORE.w - FORE.l - FORE.r);
  const y = (share) => FORE.h - FORE.b - (share / 0.8) * (FORE.h - FORE.t - FORE.b);
  const line = (key) => `M${x(0)} ${y(0)}${rows.map((row) => `L${x(row.minutes).toFixed(1)} ${y(row[key]).toFixed(1)}`).join('')}`;
  const label = rows.map((row) => `Within ${row.minutes} minutes, forecast ${percent(row.said)}, happened ${percent(row.happened)}.`).join(' ');
  const last = rows.at(-1);
  return `<svg viewBox="0 0 ${FORE.w} ${FORE.h}" role="img" aria-label="${label}">
${[0, 0.2, 0.4, 0.6].map((share) => `<line class="grid" x1="${FORE.l}" x2="${FORE.w - FORE.r}" y1="${y(share)}" y2="${y(share)}"/><text x="${FORE.l - 8}" y="${y(share) + 5}" text-anchor="end">${Math.round(share * 100)}%</text>`).join('')}
${[0, 5, 10, 14].map((minute) => `<text x="${x(minute)}" y="${FORE.h - 14}" text-anchor="${minute === 0 ? 'start' : minute === 14 ? 'end' : 'middle'}">${minute === 0 ? 'asked' : `${minute} min`}</text>`).join('')}
<path class="curve" d="${line('said')}"/><path class="rival" d="${line('happened')}"/>
${rows.map((row) => `<circle class="dot" cx="${x(row.minutes)}" cy="${y(row.happened)}" r="4.5"/>`).join('')}
<text class="cool" x="${x(14)}" y="${y(last.said) + (last.said > last.happened ? -12 : 24)}" text-anchor="end">what Relay forecast</text><text class="strong" x="${x(14)}" y="${y(last.happened) + (last.said > last.happened ? 24 : -12)}" text-anchor="end">what happened</text></svg>`;
}

const cost = (value) => value.toFixed(1);

// The same ears with a stopwatch instead of a forecast, tuned on training rooms.
export function contestMark(step) {
  const row = evaluation.contest[step];
  if (row.relay === row.silent) return `At this price neither finds a reason to speak, and both cost ${cost(row.silent)} people left hanging.`;
  const [low, high] = row.savedInterval;
  const gap = row.fixed - row.relay;
  const verdict = low > 0 ? 'The forecast wins, and the gap holds up when the rooms are resampled.'
    : high < 0 ? 'The stopwatch wins at this price.'
      : 'That gap is too small to call from ten rooms.';
  return `At your price the best stopwatch waits ${minutes(row.fixedWait)} and costs <strong>${cost(row.fixed)}</strong> people left hanging. Relay costs <strong>${cost(row.relay)}</strong>, which is ${cost(Math.abs(gap))} ${gap >= 0 ? 'fewer' : 'more'} (95% interval ${cost(low)} to ${cost(high)}). Never speaking costs ${cost(row.silent)}. ${verdict}`;
}

// Which prices each side clearly wins, so nobody has to find the bad ones on the slider.
function contestSummary() {
  const range = (rows) => (rows.length === 0 ? null : `${rows.length} prices between ${rows[0].price.toFixed(1)} and ${rows.at(-1).price.toFixed(1)}`);
  const forecast = range(evaluation.contest.filter((row) => row.savedInterval[0] > 0 && row.relay !== row.silent));
  const stopwatch = range(evaluation.contest.filter((row) => row.savedInterval[1] < 0));
  return `Of the ${PRICES.length} prices on the slider, the stopwatch clearly wins at ${stopwatch ?? 'none'} and the forecast at ${forecast ?? 'none'}. The rest are too close to call. So the forecast earns its keep when interrupting is expensive, and a plain three-minute wait or less is as good or better when it’s cheap.`;
}

export function evidenceView() {
  const { heldOut, training, forecast, baselines } = evaluation;
  const step = PRICES.indexOf(DEFAULT_SETTINGS.price);
  const relay = evaluation.relay[step];
  const base = Object.fromEntries(baselines.map((row) => [row.id, row]));
  const soon = training.pickedUpWithin;
  const count = (value) => value.toLocaleString('en-GB');
  return `<section class="evidence" aria-label="How well it does">
<div><h2>Does it know when somebody is coming?</h2>
<p>In the ${training.logs} logs Relay learned from, ${percent(soon[1])} of questions got an answer by the next minute, ${percent(soon[5])} within five and only ${percent(soon[15])} within fifteen. After a few quiet minutes, usually nobody is coming.</p>
<p>Here is its forecast for the ${forecast.calls} questions still open after their first minute, in ten rooms it never learned from.</p>
<figure class="plot">${forecastPlot()}</figure></div>
<div><h2>Does it speak to the right people?</h2>
<p>Those ten rooms hold ${count(heldOut.messages)} messages and ${relay.hanging} people whose question nobody answered. At the default price Relay speaks ${relay.spoke} times and reaches ${relay.right} of them. Matching keywords speaks ${base.keywords.spoke} times to reach ${base.keywords.right}.</p>
<figure class="plot">${tradePlot()}</figure>
<p>The line is every price on the slider. The cross is your price, with 95% intervals from resampling whole rooms.</p></div>
<div class="plain"><h2>Is the forecast worth more than a stopwatch?</h2>
<div><p>A simpler bot could use the same ears and always wait the same number of minutes. I tuned one for each price on 39 of the training logs, then charged both for each needless message and each minute somebody waited.</p><p>${contestSummary()}</p></div>
<div><p id="contest-now">${contestMark(step)}</p></div></div>
<div class="plain"><h2>What this can’t tell you</h2>
<div><p>A log can’t answer back. Somebody Relay talked over in this replay might have stayed away, and somebody it reached might not have been helped. Relay’s notes are only a fixed first step for each topic.</p>
<p>Its forecast is too hopeful about late answers, as the first chart shows. I also saw results from these ten rooms while I was fixing mistakes and picking the default price, so they were kept out of the training but I wasn’t blind to them.</p>
<p>The logs stamp minutes, so Relay decides once a minute. It learned from one technical channel in English, and another community needs its own fit.</p></div>
<div><p>The conversations are real public chat from <a href="https://github.com/jkkummerfeld/irc-disentanglement">a corpus by Kummerfeld and others</a>, used under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. People marked who was replying to whom. I renamed everybody after British moths and masked links and addresses.</p>
<p>The strands on the score show who really answered, which Relay isn’t told. It hears each message as it arrives.</p></div></div>
<div class="plain"><h2>Take it to your own channel</h2>
<div><p>The <a href="https://github.com/fortunexbt/ambient-relay">source</a> has a Discord adapter that runs this same code, limited to one channel and off until you turn it on. It is tested with fake messages and has never been run on a live server.</p></div>
<div><p>Your setting so far:</p><code class="setting" id="setting">AMBIENT_RELAY_INTERRUPTION_PRICE=${DEFAULT_SETTINGS.price}</code></div></div>
</section>`;
}
