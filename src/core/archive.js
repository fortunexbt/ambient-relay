// Turns a recorded room into the events the live engine expects and plays them through
// every gate. The CLI and the lab both use this, so their receipts match.
import { RelayEngine } from './relay-engine.js';

const MINUTE = 60_000;

export function playThroughGates(room, config, model) {
  const engine = new RelayEngine(config, model);
  const day = Date.parse(`${room.id.slice(0, 10)}T00:00:00.000Z`);
  const outcomes = [];
  const spokenAt = new Map();
  let minute = room.messages[0][1];
  const passTo = (next) => {
    for (; minute < next; minute += 1) {
      for (const outcome of engine.tick(day + (minute + 1) * MINUTE)) {
        if (outcome.draft) spokenAt.set(outcome.eventId, minute);
        outcomes.push(outcome);
      }
    }
  };
  for (const [index, at, author, to, text, bot, mentioned] of room.messages) {
    passTo(at);
    const outcome = engine.route({
      eventId: `m${index}`,
      guildId: config.allowedGuildId,
      channelId: config.allowedChannelId,
      timestamp: new Date(day + at * MINUTE).toISOString(),
      directMessage: false,
      mentioned: mentioned === true,
      to: to.map(personId),
      content: text,
      author: { id: personId(author), bot: bot === 1 },
    });
    if (outcome) outcomes.push(outcome);
  }
  passTo(room.last + 1);
  return { outcomes, spokenAt };
}

function personId(name) {
  return name.replaceAll(' ', '-');
}
