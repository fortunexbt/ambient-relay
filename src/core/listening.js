// What the relay can observe about a message, from the message and the room around it.
// Nothing here looks at who actually replied: that is only known to the annotators.
import { contentWords, readText } from './words.js';

const flag = (value) => (value ? 1 : 0);
const BUSY_MINUTES = 5;

export class Room {
  #messages = [];
  #dropped = 0;
  #keepMinutes;

  constructor({ keepMinutes = 60 } = {}) {
    this.#keepMinutes = keepMinutes;
  }

  get messages() {
    return this.#messages;
  }

  // How many old messages have been forgotten, so positions stay valid as they go.
  get dropped() {
    return this.#dropped;
  }

  // message: { id, minute, author, to: [author], text, bot }. The text is read once and
  // not kept, only what the features need from it.
  hear({ text, ...message }) {
    const heard = {
      ...message,
      to: (message.to ?? []).filter((id) => id !== message.author),
      read: readText(text),
      content: contentWords(text),
    };
    const oldest = message.minute - this.#keepMinutes;
    if (this.#messages.length > 400 && this.#messages[0].minute < oldest) {
      const kept = this.#messages.findIndex((item) => item.minute >= oldest);
      const forget = kept === -1 ? this.#messages.length : kept;
      this.#dropped += forget;
      this.#messages = this.#messages.slice(forget);
    }
    this.#messages.push(heard);
    return heard;
  }
}

// Question one: is this person asking the room for something nobody is dealing with yet?
export function callFeatures(messages, index) {
  const message = messages[index];
  const { read } = message;
  let sinceOwn = Infinity;
  let addressedRecently = 0;
  let repliedRecently = 0;
  let ownRecentAsk = 0;
  for (let i = index - 1; i >= 0; i -= 1) {
    const earlier = messages[i];
    const gap = message.minute - earlier.minute;
    if (gap > 15) break;
    if (earlier.author === message.author) {
      sinceOwn = Math.min(sinceOwn, gap);
      if (earlier.to.length > 0 && gap <= BUSY_MINUTES) repliedRecently = 1;
      if (earlier.read.asks && gap <= BUSY_MINUTES) ownRecentAsk = 1;
    } else if (earlier.to.includes(message.author) && gap <= BUSY_MINUTES) {
      addressedRecently += 1;
    }
  }
  return {
    asks: flag(read.asks),
    questionMark: flag(read.questionMark),
    opensAsQuestion: flag(read.opensAsQuestion),
    toAnyone: flag(read.toAnyone),
    trouble: flag(read.trouble),
    help: flag(read.help),
    length: Math.log1p(read.length),
    addressed: flag(message.to.length > 0),
    replyOpener: flag(read.replyOpener),
    greeting: flag(read.greeting),
    thanks: flag(read.thanks),
    saysYou: flag(read.saysYou),
    command: flag(read.command),
    newVoice: flag(sinceOwn === Infinity),
    midExchange: Math.min(addressedRecently, 3),
    talkingToSomeone: repliedRecently,
    alreadyAsking: ownRecentAsk,
  };
}

// Questions two and three: has somebody picked this up, and is somebody about to?
export function roomFeatures(messages, index, minute) {
  const message = messages[index];
  const waited = Math.max(0, minute - message.minute);
  const voices = new Set();
  const paired = new Set();
  let recent = 0;
  let addressedBack = 0;
  let turnedTo = 0;
  let spokeAgain = 0;
  let askedAgain = 0;
  let overlap = 0;
  let loose = 0;
  let nextIsLoose = 0;
  let thanked = 0;
  let othersSince = 0;
  for (let i = lastBy(messages, minute); i >= 0; i -= 1) {
    const other = messages[i];
    const age = minute - other.minute;
    if (i < index && age >= 10) break;
    if (age < 10) recent += 1;
    if (age < BUSY_MINUTES && !other.bot) {
      voices.add(other.author);
      if (other.to.length > 0) {
        paired.add(other.author);
        for (const id of other.to) paired.add(id);
      }
    }
    if (i <= index) continue;
    if (other.author === message.author) {
      if (other.to.length > 0) turnedTo += 1;
      else {
        spokeAgain += 1;
        if (other.read.asks) askedAgain += 1;
      }
      if (other.read.thanks) thanked = 1;
      continue;
    }
    if (other.bot) continue;
    if (other.to.includes(message.author)) {
      addressedBack += 1;
      continue;
    }
    othersSince += 1;
    const shared = sharedWords(message.content, other.content);
    if (other.to.length === 0) {
      if (!other.read.asks) loose += 1;
      overlap = Math.max(overlap, shared);
      if (othersSince === 1 && (!other.read.asks || other.read.saysYou)) nextIsLoose = 1;
    }
  }
  return {
    waited: Math.log1p(waited),
    justAsked: flag(waited === 0),
    addressedBack: flag(addressedBack > 0),
    addressedTwice: flag(addressedBack > 1),
    turnedToSomeone: flag(turnedTo > 0),
    spokeAgain: flag(spokeAgain > 0),
    askedAgain: flag(askedAgain > 0),
    thanked,
    sharedWords: Math.min(overlap, 3),
    looseReplies: Math.log1p(loose),
    nextIsLoose,
    othersSince: Math.log1p(othersSince),
    density: Math.log1p(recent / 10),
    voices: Math.log1p(voices.size),
    paired: voices.size ? Math.min(1, paired.size / voices.size) : 0,
    asks: flag(message.read.asks),
    questionMark: flag(message.read.questionMark),
    trouble: flag(message.read.trouble),
    length: Math.log1p(message.read.length),
  };
}

// Somebody has to speak to pick a question up. Until then the answer is known, not modelled.
export function nobodySpoke(features) {
  return features.othersSince === 0 && features.addressedBack === 0;
}

// Messages arrive in time order, so the last one by `minute` is a binary search away.
function lastBy(messages, minute) {
  let low = 0;
  let high = messages.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (messages[middle].minute <= minute) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

function sharedWords(left, right) {
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared;
}
