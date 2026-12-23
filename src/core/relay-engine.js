// The safety gates around the listener. Every event crosses the policy before Relay may
// listen to it, and every draft crosses it again before it may be delivered.
import { soundsLikeDistress } from './distress.js';
import { normalizeEvent } from './event.js';
import { Listener } from './listener.js';
import { evaluatePolicy } from './policy.js';
import { createReceipt, fingerprintEvent, reviseReceipt } from './receipt.js';
import { topicById } from './topics.js';

const MINUTE = 60_000;

export class RelayEngine {
  #listener;
  #pending = new Map();
  #lastDraftAt;
  #nextMinute = null;

  constructor(config, model) {
    this.config = config;
    this.#listener = new Listener({
      model,
      settings: { price: config.price, topics: config.topics, cooldownMinutes: Math.ceil(config.cooldownMs / MINUTE) },
    });
  }

  // Returns an outcome when the event is settled at once, or null while Relay listens.
  route(input) {
    const event = normalizeEvent(input);
    const at = Date.parse(event.timestamp);
    // Being called by name is still rate limited. A person in distress never is.
    const cooldownFrom = event.mentioned && !soundsLikeDistress(event.content) ? this.#lastDraftAt : undefined;
    const policy = evaluatePolicy(event, this.config, cooldownFrom, at);
    const entry = { eventId: event.eventId, eventFingerprint: fingerprintEvent(event), createdAt: event.timestamp };
    const message = {
      id: event.eventId,
      minute: Math.floor(at / MINUTE),
      author: event.author.id,
      to: event.to,
      text: event.content,
      bot: event.author.bot,
      mentioned: event.mentioned,
    };
    this.#nextMinute ??= message.minute;

    if (!policy.allowed) {
      if (['blocked.bot-author', 'blocked.cooldown'].includes(policy.code)) this.#listener.overhear(message);
      return this.#settle(entry, { policyCode: policy.code, reason: policy.code });
    }
    const heard = this.#listener.hear(message);
    if (heard.kind === 'held') return this.#settle(entry, { reason: 'distress', delivery: delivery('held.human-review', true) });
    if (heard.kind === 'answer') {
      this.#lastDraftAt = at;
      return this.#settle(entry, { reason: 'named', draft: draftFor(heard.topic), delivery: this.#undelivered() });
    }
    this.#pending.set(event.eventId, { ...entry, event: { author: { bot: false }, directMessage: false, guildId: event.guildId, channelId: event.channelId } });
    return null;
  }

  // Settles every minute that has fully passed by `now`, in milliseconds.
  tick(now) {
    const outcomes = [];
    if (this.#nextMinute === null) return outcomes;
    const through = Math.floor(now / MINUTE) - 1;
    for (; this.#nextMinute <= through; this.#nextMinute += 1) {
      for (const result of this.#listener.tick(this.#nextMinute)) {
        const { event, ...entry } = this.#pending.get(result.message.id);
        this.#pending.delete(result.message.id);
        if (result.kind === 'quiet') {
          outcomes.push(this.#settle(entry, { reason: result.reason, belief: result.belief }));
          continue;
        }
        const at = (this.#nextMinute + 1) * MINUTE;
        const policy = evaluatePolicy(event, this.config, this.#lastDraftAt, at);
        if (!policy.allowed) {
          outcomes.push(this.#settle(entry, { policyCode: policy.code, reason: policy.code, belief: result.belief }));
          continue;
        }
        this.#lastDraftAt = at;
        outcomes.push(this.#settle(entry, {
          reason: result.reason,
          belief: result.belief,
          draft: draftFor(result.topic),
          delivery: this.#undelivered(),
        }));
      }
    }
    return outcomes;
  }

  finalizeDelivery(outcome, result) {
    return Object.freeze({ ...outcome, receipt: reviseReceipt(outcome.receipt, result) });
  }

  #undelivered() {
    if (this.config.mode === 'discord-send') return delivery('delivery.awaiting-explicit-send');
    if (this.config.mode === 'discord-observe') return delivery('observe.no-send');
    return delivery('dry-run.synthetic-default');
  }

  #settle({ eventId, eventFingerprint, createdAt }, { policyCode = 'allowed.listening', reason, belief, draft = null, delivery: result = delivery('delivery.not-requested') }) {
    const receipt = createReceipt({ eventFingerprint, createdAt, config: this.config, policyCode, reason, draft, belief, delivery: result });
    return Object.freeze({ eventId, draft, receipt });
  }
}

export function draftFor(topicId) {
  const topic = topicById(topicId);
  return Object.freeze({ topicId: topic.id, content: topic.note });
}

function delivery(code, held = false) {
  return Object.freeze({ performed: false, failed: false, held, code });
}
