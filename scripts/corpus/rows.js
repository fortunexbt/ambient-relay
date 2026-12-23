// Training rows for the three questions the relay asks itself.
import { HORIZON } from '../../src/core/decision.js';
import { Room, callFeatures, nobodySpoke, roomFeatures } from '../../src/core/listening.js';

export function listen(log) {
  const room = new Room({ keepMinutes: Infinity });
  const heard = new Map();
  log.messages.forEach((message, index) => {
    if (!message.author) return;
    heard.set(index, room.messages.length);
    room.hear({ id: index, minute: message.minute, author: message.author, to: message.to, text: message.text, bot: message.bot });
  });
  return { messages: room.messages, heard };
}

export function rowsFor(log) {
  const { messages, heard } = listen(log);
  const rows = { call: [], taken: [], coming: [] };
  for (let i = log.first; i < log.messages.length; i += 1) {
    const message = log.messages[i];
    if (!message.author || message.bot) continue;
    const at = heard.get(i);
    const call = log.callOf.has(i) ? log.calls[log.callOf.get(i)] : null;
    rows.call.push({ label: call ? 1 : 0, features: callFeatures(messages, at) });
    if (!call || call.openedBefore) continue;
    for (let waited = 0; waited < HORIZON; waited += 1) {
      const minute = message.minute + waited;
      if (minute >= log.lastMinute) break;
      const features = roomFeatures(messages, at, minute);
      const taken = call.pickedUpAt !== null && call.pickedUpAt <= minute;
      if (!nobodySpoke(features)) rows.taken.push({ label: taken ? 1 : 0, features });
      if (!taken) rows.coming.push({ label: call.pickedUpAt === minute + 1 ? 1 : 0, features });
    }
  }
  return rows;
}
