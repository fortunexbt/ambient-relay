const WIDTH = 78;
const ENDING = {
  'left hanging': 'nobody else ever answered',
  answered: 'somebody was on the way',
  unknown: 'the log ends too soon to tell',
};

// The room as Relay's own part in a score: long rests, and the few places it comes in.
export function renderScore(session, { color = false } = {}) {
  const paint = (code) => (value) => (color ? `\u001b[${code}m${value}\u001b[0m` : value);
  const [dim, cool, warm] = [paint('2'), paint('38;5;153'), paint('38;5;216')];
  const lines = [
    `Relay in #ubuntu, ${session.room.slice(0, 10)}`,
    dim(`${session.heard} messages in ${session.endsAt - session.startsAt} minutes. Speaking when nobody needed it`),
    dim(`costs ${session.price} times as much as leaving someone hanging.`),
    '',
  ];
  let from = session.startsAt;
  for (const { id, minute } of session.entrances) {
    lines.push(rest(minute - from, dim));
    const { receipt, draft } = session.outcomes.find((outcome) => outcome.eventId === `m${id}`);
    const { minute: asked, author, text } = session.messages.get(id);
    const { waitedMinutes, chanceLeftHanging } = receipt.belief;
    lines.push(`${cool(`${clock(minute)}  Relay comes in`)} after ${waitedMinutes} min, ${draft.topicId}`);
    lines.push(`       ${warm(author)}, ${clock(asked)}`);
    for (const line of wrap(text, WIDTH - 9)) lines.push(`         ${line}`);
    lines.push(dim(`       ${Math.round(chanceLeftHanging * 100)}% sure nobody would. ${sentence(ENDING[session.outcomeOf[id]] ?? 'it was not a call to the room')}`));
    lines.push(dim(`       ${receipt.receiptId}, not sent`));
    from = minute;
  }
  lines.push(rest(session.endsAt - from, dim), '');
  const { spoke, right, hanging } = session.result;
  lines.push(`Spoke ${session.entrances.length} times. Of the ${spoke} that can be judged, ${right} reached one of the`);
  lines.push(`${hanging} people nobody else answered. Sent ${session.outboundMessages}.`);
  return `${lines.filter((line) => line !== null).join('\n')}\n`;
}

function rest(minutes, dim) {
  if (minutes < 1) return null;
  return dim(`       ${'━'.repeat(Math.min(48, minutes))} ${minutes} min quiet`);
}

function clock(minute) {
  return `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function sentence(text) {
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

function wrap(text, width) {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    if (lines.at(-1) && lines.at(-1).length + word.length + 1 > width) lines.push('');
    lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + word;
  }
  return lines;
}
