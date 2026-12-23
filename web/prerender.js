// Writes the first decision, the score and the evidence into index.html at build time, so
// the page opens on a real result before any script has run.
import { readFile } from 'node:fs/promises';

import { DEFAULT_SETTINGS } from '../src/core/listener.js';
import { TONES, toneOf } from './src/score.js';
import { FIRST_ROOM, openRoom } from './src/state.js';
import { detailView, evidenceView, priceWords, summaryView, waitChart } from './src/views.js';

const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));

export function prerender() {
  return {
    name: 'prerender',
    async transformIndexHtml(html) {
      const [room, model] = await Promise.all([read(`../src/rooms/${FIRST_ROOM}.json`), read('../src/model/weights.json')]);
      const state = openRoom(room, model, DEFAULT_SETTINGS);
      const parts = {
        poster: poster(state.layout),
        price: `${priceWords(DEFAULT_SETTINGS.price)} people`,
        summary: summaryView(state),
        detail: detailView(state),
        chart: waitChart(state),
        evidence: evidenceView(),
      };
      return html.replace(/<!--(\w+)-->/g, (whole, name) => parts[name] ?? whole);
    },
  };
}

function poster({ start, end, slots, strands }) {
  const paths = strands.map(({ person, samples }) => {
    const points = samples.filter((_, i) => i % 5 === 0 || i === samples.length - 1);
    return `<path stroke="${TONES[toneOf(person)]}" d="M${points.map(({ t, y }) => `${((t - start) * 10).toFixed(0)} ${(y * 10).toFixed(0)}`).join('L')}"/>`;
  });
  return `<svg class="poster" viewBox="0 0 ${(end - start) * 10} ${Math.ceil(slots * 10)}" preserveAspectRatio="none" aria-hidden="true">${paths.join('')}</svg>`;
}
