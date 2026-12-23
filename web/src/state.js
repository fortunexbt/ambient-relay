import { perform, study } from '../../src/core/rooms.js';
import { answersIn } from './views.js';
import { layOut, unpackRoom } from './score.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const FIRST_ROOM = '2007-01-11_12';
export const ROOMS = ['2005-07-06_14', FIRST_ROOM, '2007-12-01_03', '2008-07-14_18', '2010-08-17_18', '2013-09-01_02', '2014-06-18_13', '2015-03-18_05', '2016-02-22_17', '2016-06-08_07']
  .map((id) => ({ id, label: `#ubuntu, ${Number(id.slice(8, 10))} ${MONTHS[Number(id.slice(5, 7)) - 1]} ${id.slice(0, 4)}` }));
const YOU = 1_000_000;

/** @param {any} [you] a message the visitor typed */
export function openRoom(raw, model, settings, you = null) {
  const room = unpackRoom(raw);
  if (you) {
    const at = room.messages.findIndex((message) => message.minute > you.minute);
    room.messages.splice(at === -1 ? room.messages.length : at, 0, you);
    room.calls = [...room.calls, { messages: [you.id], minute: you.minute, outcome: 'unknown', pickedUpBy: null, pickedUpAt: null, you: true }];
  }
  const { messages } = room;
  const table = study(messages, model);
  const state = { room, messages, table, settings, you, layout: layOut(room), outcomes: perform(messages, table, settings), selected: 0 };
  state.selected = you ? you.id : pickMoment(state);
  return state;
}

export function withYou(raw, model, settings, { text, minute }) {
  const mentioned = /(?:^|\s)@?relay\b[:,]?/i.test(text) && /@relay\b|^relay[:,]/i.test(text);
  return openRoom(raw, model, settings, { id: YOU, minute, author: 'You', to: [], text, bot: false, mentioned });
}

// The first thing to show: an entrance that reached somebody nobody else answered, with
// a real wait before it.
export function pickMoment(state) {
  const answers = answersIn(state);
  const reached = answers.filter((outcome) => state.room.calls.some((call) => call.outcome === 'left hanging' && call.messages.includes(outcome.message.id)));
  const waited = (outcome) => outcome.minute - outcome.message.minute;
  const [best] = [...reached].sort((a, b) => waited(b) - waited(a));
  return (best ?? answers[0] ?? { message: { id: state.room.calls[0].messages[0] } }).message.id;
}
