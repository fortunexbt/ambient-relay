// The room as sound. Each person is a murmur at their own pitch with vowel-like formants,
// as long as what they typed. Relay is one clear tone. Nothing plays until asked.
import { toneOf } from './score.js';

const FORMANTS = [[430, 1100], [560, 1650], [330, 2100], [640, 1190], [480, 900], [390, 1900]];

export class RoomSound {
  #context = new AudioContext();
  #out: GainNode;

  constructor() {
    const context = this.#context;
    this.#out = context.createGain();
    this.#out.gain.value = 0.5;
    const soften = context.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 2600;
    const echo = context.createDelay(1);
    echo.delayTime.value = 0.19;
    const back = context.createGain();
    back.gain.value = 0.26;
    this.#out.connect(soften).connect(context.destination);
    soften.connect(echo).connect(back).connect(echo);
    back.connect(context.destination);
  }

  resume() {
    return this.#context.resume();
  }

  murmur(person: string, length: number, pan: number) {
    const context = this.#context;
    const now = context.currentTime;
    const tone = toneOf(person);
    const pitch = 98 * 2 ** ((toneOf(`${person}pitch`) * 3 + toneOf(`${person}fine`)) / 12);
    const lasts = 0.14 + Math.min(0.75, length / 130);
    const source = context.createOscillator();
    source.type = 'sawtooth';
    source.frequency.setValueAtTime(pitch * 1.05, now);
    source.frequency.linearRampToValueAtTime(pitch * 0.92, now + lasts);
    const shape = context.createGain();
    shape.gain.setValueAtTime(0, now);
    const syllables = Math.max(1, Math.round(lasts / 0.13));
    for (let i = 0; i < syllables; i += 1) {
      const start = now + (i * lasts) / syllables;
      shape.gain.linearRampToValueAtTime(0.055, start + 0.035);
      shape.gain.linearRampToValueAtTime(0.014, start + lasts / syllables);
    }
    shape.gain.linearRampToValueAtTime(0, now + lasts + 0.08);
    const place = context.createStereoPanner();
    place.pan.value = pan;
    for (const frequency of FORMANTS[tone]) {
      const formant = context.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.value = frequency;
      formant.Q.value = 6;
      source.connect(formant).connect(shape);
    }
    shape.connect(place).connect(this.#out);
    source.start(now);
    source.stop(now + lasts + 0.1);
  }

  relay() {
    const context = this.#context;
    const now = context.currentTime;
    for (const [frequency, level] of [[587.33, 0.13], [880, 0.05], [1174.66, 0.02]]) {
      const tone = context.createOscillator();
      tone.frequency.value = frequency;
      const shape = context.createGain();
      shape.gain.setValueAtTime(0, now);
      shape.gain.linearRampToValueAtTime(level, now + 0.05);
      shape.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
      tone.connect(shape).connect(this.#out);
      tone.start(now);
      tone.stop(now + 2.3);
    }
  }
}
