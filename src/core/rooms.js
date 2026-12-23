// Plays a whole recorded room through a Listener. Beliefs do not depend on the
// settings, so they are worked out once and reused when somebody moves the slider.
import { HORIZON } from './decision.js';
import { Listener, beliefs } from './listener.js';
import { Room } from './listening.js';

export function study(messages, model) {
  const room = new Room({ keepMinutes: Infinity });
  for (const message of messages) room.hear(message);
  const table = new Map();
  room.messages.forEach((message, index) => {
    if (message.bot) return;
    const rows = [];
    let call;
    for (let waited = 0; waited < HORIZON; waited += 1) {
      const belief = beliefs(room.messages, index, message.minute + waited, model, call);
      call = belief.call;
      rows.push(belief);
      if (call < 0.02) break;
    }
    table.set(message.id, rows);
  });
  return table;
}

export function perform(messages, table, settings) {
  const listener = new Listener({
    settings,
    believe: (heard, index, minute) => {
      const rows = table.get(heard[index].id);
      return rows[Math.min(minute - heard[index].minute, rows.length - 1)];
    },
  });
  const outcomes = [];
  let next = 0;
  const last = messages.at(-1).minute;
  for (let minute = messages[0].minute; minute <= last; minute += 1) {
    while (next < messages.length && messages[next].minute <= minute) {
      const outcome = listener.hear(messages[next]);
      if (outcome.kind !== 'listening') outcomes.push({ minute, ...outcome });
      next += 1;
    }
    for (const outcome of listener.tick(minute)) outcomes.push({ minute, ...outcome });
  }
  return outcomes;
}
