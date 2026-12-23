// Reads one annotated log into messages with a minute clock and reply links.
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CORPUS = join(fileURLToPath(new URL('../..', import.meta.url)), '.corpus/data');

export async function listLogs(split) {
  const names = await readdir(join(CORPUS, split));
  return names.filter((name) => name.endsWith('.ascii.txt')).map((name) => name.slice(0, -10)).sort();
}

export async function readLog(split, stem) {
  const [text, links] = await Promise.all([
    readFile(join(CORPUS, split, `${stem}.ascii.txt`), 'utf8'),
    readFile(join(CORPUS, split, `${stem}.annotation.txt`), 'utf8'),
  ]);
  return { split, stem, ...parseLog(text, links) };
}

// Logs stamp HH:MM, some on a 12-hour clock and none with a date. A clock that runs
// backwards by more than half an hour has wrapped, by 12 or 24 hours. A smaller step
// back is the logger being out of order and keeps the last minute.
export function parseLog(text, links) {
  const messages = [];
  let clock = null;
  let offset = 0;
  for (const line of text.replace(/\n$/, '').split('\n')) {
    const spoken = line.match(/^\[(\d\d):(\d\d)\] <([^>]+)> ?(.*)$/);
    const action = spoken ? null : line.match(/^\[(\d\d):(\d\d)\] +\* (\S+) ?(.*)$/);
    const said = spoken ?? action;
    if (said) {
      let minute = Number(said[1]) * 60 + Number(said[2]) + offset;
      if (clock !== null && minute < clock) {
        if (clock - minute > 30) while (minute < clock) { minute += 720; offset += 720; }
        else minute = clock;
      }
      clock = minute;
      messages.push({ minute, author: said[3], text: said[4].trim(), action: Boolean(action) });
    } else {
      messages.push({ minute: clock ?? 0, author: null, text: '', action: false });
    }
  }
  const parents = new Map();
  for (const line of links.split('\n')) {
    const match = line.match(/^(\d+) (\d+)/);
    if (!match) continue;
    const [from, to] = [Number(match[1]), Number(match[2])].sort((a, b) => a - b);
    parents.set(to, [...(parents.get(to) ?? []), from]);
  }
  return { messages, parents, first: 1000 };
}
