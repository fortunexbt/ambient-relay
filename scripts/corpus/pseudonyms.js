// Works out who each message is addressed to, then replaces every name.
// People are renamed after British moths, in order of first appearance in the log.
import { words } from '../../src/core/words.js';

const MOTHS = `Sallow Footman Lappet Vapourer Drinker Dagger Quaker Rustic Brindle Wainscot Carpet Emerald Satin Magpie Swift Sprawler
Uncertain Anomalous Lackey Chestnut Cinnabar Burnet Eggar Emperor Hawk Tussock Ermine Muslin Tiger Kitten Puss Lobster Prominent
Buff Peppered Thorn Umber Winter Mottled Waved Snout Fanfoot Spectacle Herald Copper Silver Underwing Blotched Clouded Gothic Shark
Mullein Ranunculus Brocade Marbled Minor Nutmeg Broom Cabbage Dot Campion Lychnis Tawny Flame Shuttle Turnip Archer Clay Ingrailed
Purple Barred Beauty Broadbordered Ruby Heart Dart Garden Grey Feathered Hebrew Chamomile Pinion Satellite Merveille Crescent
Butterbur Haworth Rosy Ear Frosted Orange Bordered Straw Treble Bar Lead Belle Phoenix Spinach Pug Oak Tree Beautiful Pine Green
Welsh Wave Riband Mocha Maiden Blush Birch Clay Triple Spotted Small Seraphim Magdalen Vestal Gem Latticed Heath Bright Sloe Scorched
Wing Tissue Brimstone Lilac Lunar Early Canary Swallow Scalloped Hazel March Spring Usher Dotted Brussels Lace Willow Ringed Engrailed
Annulet Straw Belle Speckled Yellow Bee Convolvulus Pine Privet Lime Eyed Poplar Hummingbird Spurge Elephant Coxcomb Pale Figure Pebble
Swallow Iron Marsh Moor Festoon Goat Leopard Reed Hornet Clearwing Forester`.split(/\s+/).filter((name, i, all) => all.indexOf(name) === i);

const BOT = /^(?:ubot(?:u|tu|to)?\d*|lubotu\d*|ubuntulog\d*|floodbot\w*|chanserv)$/i;
const SLURS = /\b(?:n[i1]gg\w*|fag\w*|retard\w*|cunt\w*|whore\w*|rape\w*|paki\w*|spic|kike\w*|trann\w*)\b/gi;

// Sexual talk about minors has no place in a demo, whoever said it.
const DROP = /\bunder ?(?:18|eighteen|16)\b/i;

export function isBot(name) {
  return BOT.test(name);
}

// `common` holds lower-case words seen across many logs. A nick that is also an
// ordinary word only counts as a name when it is used the way IRC addresses people.
export function anonymise(messages, text, common, elsewhere = new Set()) {
  const nicks = new Map();
  const note = (nick) => {
    const key = nick.toLowerCase();
    if (!nicks.has(key)) nicks.set(key, nick);
  };
  for (const message of messages) if (message.author) note(message.author);
  const speakers = new Set(nicks.keys());
  for (const [, nick] of text.matchAll(/^=== (\S+) (?:\[|is now)/gm)) note(nick);
  for (const [, nick] of text.matchAll(/^=== \S+ is now known as (\S+)/gm)) note(nick);

  // People get talked about in rooms they are not in, so names from every log count.
  for (const nick of elsewhere) if (nick.length > 3) note(nick);

  const aliases = new Map();
  let person = 0;
  const alias = (key) => {
    if (!aliases.has(key)) {
      if (isBot(key)) aliases.set(key, key.startsWith('flood') ? 'floodbot' : 'factoid bot');
      else {
        const round = Math.floor(person / MOTHS.length);
        aliases.set(key, MOTHS[person % MOTHS.length] + (round ? ` ${round + 1}` : ''));
        person += 1;
      }
    }
    return aliases.get(key);
  };

  const TOKEN = /[\p{L}\p{N}_[\]{}\\`^|-]{2,}/gu;
  return messages.map((message) => {
    if (!message.author) return { ...message, to: [] };
    const author = alias(message.author.toLowerCase());
    const to = new Set();
    const replaced = message.text
      .replace(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
      .replace(/\b[\w.+-]+@[\w.-]+/g, '[user]@[host]')
      .replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/gi, '[link]')
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[address]')
      .replace(/\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi, '[address]')
      .replace(/(\/home\/)[^\s/]+/g, '$1[name]')
      .replace(SLURS, '[removed]')
      .replace(TOKEN, (token, at, whole) => {
        const key = nameKey(token, nicks);
        if (!key) return token;
        const after = whole.slice(at + token.length);
        const addressed = at === 0 && /^\s*[:,>]/.test(after);
        const plain = common.has(key) || /^\d+$/.test(key);
        if (!addressed && plain) return token;
        if (speakers.has(key) && key !== message.author.toLowerCase()) to.add(alias(key));
        return alias(key);
      });
    return { ...message, author, bot: isBot(message.author), text: DROP.test(message.text) ? '[removed]' : replaced, to: [...to] };
  });
}

function nameKey(token, nicks) {
  const key = token.toLowerCase();
  if (nicks.has(key)) return key;
  const trimmed = key.replace(/[_|^`-]+$/, '');
  return trimmed.length > 2 && nicks.has(trimmed) ? trimmed : null;
}

export function commonWords(texts, minimum = 8) {
  const seen = new Map();
  for (const lines of texts) {
    const own = new Set(lines.flatMap((line) => words(line)));
    for (const word of own) seen.set(word, (seen.get(word) ?? 0) + 1);
  }
  return new Set([...seen].filter(([, count]) => count >= minimum).map(([word]) => word));
}
