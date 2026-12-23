// Decides, minute by minute, whether to speak. It hears every message once and is asked
// at the end of each minute. No clock, network, randomness or hashing lives here.
import { HORIZON, leftHanging, logistic, score, speakingPrice } from './decision.js';
import { soundsLikeDistress } from './distress.js';
import { Room, callFeatures, nobodySpoke, roomFeatures } from './listening.js';
import { TOPIC_IDS, topicOf } from './topics.js';

export const DEFAULT_SETTINGS = Object.freeze({
  price: 1.414,
  topics: TOPIC_IDS,
  cooldownMinutes: 1,
});
// Quarter-octave steps from an eighth to about 5.7, where it never finds a reason to speak.
export const PRICES = Object.freeze(Array.from({ length: 23 }, (_, step) => Math.round(2 ** ((step - 12) / 4) * 1000) / 1000));

// Everything Relay believes about message `index` once `minute` has passed.
export function beliefs(messages, index, minute, model, call = undefined) {
  const message = messages[index];
  const waited = minute - message.minute;
  const chanceCall = call ?? logistic(score(model.call, callFeatures(messages, index)));
  const now = roomFeatures(messages, index, minute);
  const chanceTaken = nobodySpoke(now) ? 0 : logistic(score(model.taken, now));
  // Looking ahead, nobody answers but the room keeps talking at its present pace, and
  // every message that is not an answer makes the next one less likely to be.
  const { waited: perWait, justAsked, othersSince: perOther } = model.coming.weights;
  const still = score(model.coming, { ...now, waited: 0, justAsked: 0, othersSince: 0 });
  const pace = Math.expm1(now.density);
  const others = Math.expm1(now.othersSince);
  const hazards = [];
  for (let ahead = waited; ahead < HORIZON; ahead += 1) {
    const passed = Math.log1p(others + pace * (ahead - waited));
    hazards.push(logistic(still + perWait * Math.log1p(ahead) + perOther * passed + (ahead === 0 ? justAsked : 0)));
  }
  const open = chanceCall * (1 - chanceTaken);
  return {
    waited,
    call: chanceCall,
    taken: chanceTaken,
    coming: 1 - hazards.reduce((left, hazard) => left * (1 - hazard), 1),
    hanging: leftHanging(open, hazards),
    price: speakingPrice(open, hazards),
    open,
    hazards,
  };
}

export class Listener {
  #room = new Room();
  #waiting = [];
  #spokeTo = new Map();
  #lastSpoke = -Infinity;
  #believe;

  // `believe` lets the lab reuse beliefs it has already worked out for a recorded room.
  constructor({ settings = DEFAULT_SETTINGS, model, believe }) {
    this.settings = settings;
    this.#believe = believe ?? ((messages, index, minute, call) => beliefs(messages, index, minute, model, call));
  }

  // For messages that shape the room but are never candidates for an answer.
  overhear(message) {
    return this.#room.hear(message);
  }

  // Returns what is already settled: `held` for a person, `answer` when Relay was
  // called by name, `ignore` for bots, or `listening`.
  hear(message) {
    const heard = this.#room.hear(message);
    if (message.bot) return { kind: 'ignore', reason: 'bot', message: heard };
    if (soundsLikeDistress(message.text)) return { kind: 'held', reason: 'distress', message: heard };
    if (message.mentioned) {
      this.#spoke(heard, message.minute);
      return { kind: 'answer', reason: 'named', message: heard, topic: topicOf(message.text).id };
    }
    this.#waiting.push({ message: heard, position: this.#room.dropped + this.#room.messages.length - 1, topic: topicOf(message.text).id, best: null });
    return { kind: 'listening', reason: 'listening', message: heard };
  }

  // Call once `minute` is over. At most one entrance comes back, because two at once
  // is a crowd. Quiet outcomes are messages Relay has stopped waiting on.
  tick(minute) {
    const messages = this.#room.messages;
    const settled = [];
    const ready = [];
    this.#waiting = this.#waiting.filter((entry) => {
      const { message } = entry;
      const waited = minute - message.minute;
      if (waited < 0) return true;
      const index = entry.position - this.#room.dropped;
      if (waited >= HORIZON || index < 0) {
        settled.push(this.#quiet(entry));
        return false;
      }
      const belief = this.#believe(messages, index, minute, entry.call);
      entry.call = belief.call;
      entry.latest = belief;
      if (!entry.best || belief.price > entry.best.price) entry.best = belief;
      if (belief.call < 0.02) {
        settled.push(this.#quiet(entry));
        return false;
      }
      const lately = this.#spokeTo.get(message.author);
      if (lately !== undefined && minute - lately < HORIZON) {
        entry.spokenTo = true;
        return true;
      }
      entry.spokenTo = false;
      if (belief.price >= this.settings.price && this.settings.topics.includes(entry.topic)) ready.push(entry);
      return true;
    });
    if (ready.length > 0 && minute - this.#lastSpoke >= this.settings.cooldownMinutes) {
      const chosen = ready.reduce((a, b) => (b.latest.price > a.latest.price ? b : a));
      this.#waiting = this.#waiting.filter((entry) => entry !== chosen);
      this.#spoke(chosen.message, minute);
      settled.push({ kind: 'answer', reason: 'left-hanging', minute, message: chosen.message, topic: chosen.topic, belief: chosen.latest });
    }
    return settled;
  }

  #spoke(message, minute) {
    this.#lastSpoke = minute;
    this.#spokeTo.set(message.author, minute);
  }

  #quiet(entry) {
    const belief = entry.best;
    let reason = 'not-sure-enough';
    if (entry.spokenTo) reason = 'already-spoke-to-them';
    else if (!belief || belief.call < 0.5) reason = 'not-a-call';
    else if (entry.latest.taken >= 0.5) reason = 'picked-up';
    else if (belief.price >= this.settings.price && !this.settings.topics.includes(entry.topic)) reason = 'topic-off';
    return { kind: 'quiet', reason, message: entry.message, topic: entry.topic, belief: belief ?? undefined };
  }
}
