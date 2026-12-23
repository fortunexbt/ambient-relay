// Turns the annotators' reply links into the thing the relay has to learn: which
// messages were calls to the room, and how long until another person picked each up.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { HORIZON } from '../../src/core/decision.js';
import { asksForSomething } from '../../src/core/words.js';
import { CORPUS, listLogs, readLog } from './logs.js';
import { anonymise, commonWords } from './pseudonyms.js';

export async function loadSplits(splits = ['train', 'dev', 'test']) {
  const logs = {};
  for (const split of splits) {
    logs[split] = await Promise.all((await listLogs(split)).map((stem) => readLog(split, stem)));
  }
  const train = logs.train ?? await Promise.all((await listLogs('train')).map((stem) => readLog('train', stem)));
  const common = commonWords(train.map((log) => log.messages.filter((m) => m.author).map((m) => m.text)));
  const people = new Set([...train, ...splits.flatMap((split) => logs[split])]
    .flatMap((log) => log.messages.flatMap((m) => (m.author ? [m.author.toLowerCase()] : []))));
  for (const split of splits) {
    logs[split] = await Promise.all(logs[split].map(async (log) => {
      const text = await readFile(join(CORPUS, split, `${log.stem}.ascii.txt`), 'utf8');
      return withTruth({ ...log, messages: anonymise(log.messages, text, common, people) });
    }));
  }
  return logs;
}

// A call is a message that starts a conversation, plus the same person's follow-ups
// linked to it before anybody else answers, when any of those asks for something.
// `pickedUpAt` is the minute another person first joins that chain. Bots do not count.
// Somebody repeating a question from before the annotated stretch is still calling, but
// nobody marked whether the first time was answered, so those are never scored.
export function withTruth({ messages, parents, first, ...log }) {
  const children = new Map();
  for (const [reply, targets] of parents) {
    for (const target of targets) if (target !== reply) children.set(target, [...(children.get(target) ?? []), reply]);
  }
  const lastMinute = messages.at(-1).minute;
  const calls = [];
  const callOf = new Map();
  for (let i = first; i < messages.length; i += 1) {
    const opener = messages[i];
    if (!opener.author || opener.bot || callOf.has(i)) continue;
    const targets = parents.get(i) ?? [];
    const openedBefore = targets.length > 0 && targets.every((target) => target < first && messages[target].author === opener.author);
    if (!openedBefore && !targets.includes(i)) continue;
    const chain = [i];
    const seen = new Set(chain);
    let pickedUpBy = null;
    for (let at = 0; at < chain.length; at += 1) {
      for (const reply of children.get(chain[at]) ?? []) {
        if (seen.has(reply) || !messages[reply].author) continue;
        seen.add(reply);
        if (messages[reply].author === opener.author) chain.push(reply);
        else if (!messages[reply].bot && (pickedUpBy === null || reply < pickedUpBy)) pickedUpBy = reply;
      }
    }
    const own = chain.filter((index) => pickedUpBy === null || index < pickedUpBy).sort((a, b) => a - b);
    if (!own.some((index) => messages[index].minute - opener.minute <= 3 && asksForSomething(messages[index].text))) continue;
    const id = calls.length;
    const pickedUpAt = pickedUpBy === null ? null : messages[pickedUpBy].minute;
    const outcome = openedBefore ? 'unknown' : pickedUpAt !== null && pickedUpAt - opener.minute <= HORIZON ? 'answered'
      : lastMinute - opener.minute >= HORIZON ? 'left hanging' : 'unknown';
    calls.push({ id, opener: i, own, pickedUpBy, pickedUpAt, outcome, openedBefore });
    for (const index of own) callOf.set(index, id);
  }
  return { ...log, messages, parents, first, lastMinute, calls, callOf };
}
