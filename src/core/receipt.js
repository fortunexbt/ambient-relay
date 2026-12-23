import { fingerprint } from './hash.js';

// Taken when a message arrives, so nothing has to hold on to its text to write a
// receipt fifteen minutes later.
export function fingerprintEvent(event) {
  return fingerprint({
    eventId: event.eventId,
    guildId: event.guildId,
    channelId: event.channelId,
    authorId: event.author.id,
    timestamp: event.timestamp,
    content: event.content,
  });
}

export function createReceipt({ eventFingerprint, createdAt, config, policyCode, reason, draft = null, belief = null, delivery }) {
  const draftFingerprint = draft ? fingerprint({ topicId: draft.topicId, content: draft.content }) : null;
  const status = statusFor(policyCode, draft, delivery);
  const seen = belief ? {
    waitedMinutes: belief.waited,
    chanceCall: round(belief.call),
    chancePickedUp: round(belief.taken),
    chanceLeftHanging: round(belief.hanging),
    worthUpTo: round(belief.price),
  } : null;
  const seed = {
    eventFingerprint,
    draftFingerprint,
    mode: config.mode,
    policyCode,
    reason,
    belief: seen,
    price: config.price,
    deliveryCode: delivery.code,
    outboundPerformed: delivery.performed,
  };

  return Object.freeze({
    receiptId: `relay_${fingerprint(seed).slice(0, 16)}`,
    createdAt,
    mode: config.mode,
    status,
    policyCode,
    reason,
    action: draft ? 'draft.reply' : 'none',
    topicId: draft?.topicId ?? null,
    price: config.price,
    belief: seen && Object.freeze(seen),
    deliveryCode: delivery.code,
    outboundPerformed: delivery.performed,
    eventFingerprint,
    draftFingerprint,
  });
}

export function reviseReceipt(receipt, delivery) {
  const seed = {
    priorReceiptId: receipt.receiptId,
    deliveryCode: delivery.code,
    outboundPerformed: delivery.performed,
  };
  return Object.freeze({
    ...receipt,
    receiptId: `relay_${fingerprint(seed).slice(0, 16)}`,
    status: delivery.performed ? 'sent' : delivery.failed ? 'failed' : receipt.status,
    deliveryCode: delivery.code,
    outboundPerformed: delivery.performed,
  });
}

function statusFor(policyCode, draft, delivery) {
  if (policyCode.startsWith('blocked.')) return 'blocked';
  if (delivery.held) return 'needs-human';
  if (!draft) return 'quiet';
  if (delivery.performed) return 'sent';
  if (delivery.failed) return 'failed';
  return 'drafted';
}

function round(value) {
  return Math.round(value * 100) / 100;
}
