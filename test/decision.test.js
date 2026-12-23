import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HORIZON, leftHanging, patience, speakingPrice } from '../src/core/decision.js';

const cases = [
  { open: 0.9, hazards: [0.4, 0.3, 0.2, 0.1, 0.05, 0.05, 0.03, 0.02, 0.02, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01] },
  { open: 0.3, hazards: Array(15).fill(0.05) },
  { open: 0.75, hazards: [0.02, 0.02, 0.6, 0.1, 0.01] },
  { open: 0.99, hazards: [0.01] },
];

// The full dynamic programme over the chance that this is still an open call.
function speaksNow(open, hazards, price) {
  const value = (chance, step) => {
    if (step === hazards.length) return { cost: 0, speak: false };
    const survives = hazards.slice(step).reduce((left, hazard) => left * (1 - hazard), 1);
    const speak = price * (1 - chance * survives);
    const quiet = 1 - chance * hazards[step];
    const next = (chance * (1 - hazards[step])) / quiet;
    const wait = chance / HORIZON + quiet * value(next, step + 1).cost;
    return { cost: Math.min(speak, wait), speak: speak < wait };
  };
  return value(open, 0).speak;
}

test('the closed-form price agrees with the dynamic programme on both sides', () => {
  for (const { open, hazards } of cases) {
    const price = speakingPrice(open, hazards);
    assert.ok(price > 0);
    assert.equal(speaksNow(open, hazards, price * 0.999), true);
    assert.equal(speaksNow(open, hazards, price * 1.001), false);
  }
});

test('patience is the minute the dynamic programme would first speak', () => {
  for (const { open, hazards } of cases) {
    for (const price of [0.2, 0.5, 1, 1.414, 2, 4]) {
      let chance = open;
      let expected = null;
      for (let wait = 0; wait < hazards.length && expected === null; wait += 1) {
        if (speaksNow(chance, hazards.slice(wait), price)) expected = wait;
        chance = (chance * (1 - hazards[wait])) / (1 - chance * hazards[wait]);
      }
      assert.equal(patience(open, hazards, price), expected);
    }
  }
});

test('a person about to answer makes silence worth more', () => {
  const quietRoom = Array(HORIZON).fill(0.02);
  const someoneTyping = [0.7, ...quietRoom.slice(1)];
  assert.ok(speakingPrice(0.9, someoneTyping) < speakingPrice(0.9, quietRoom));
  assert.ok(patience(0.9, someoneTyping, 0.5) > patience(0.9, quietRoom, 0.5));
});

test('nothing is worth saying to a message that is not a call', () => {
  assert.equal(speakingPrice(0, Array(5).fill(0.1)), 0);
  assert.equal(speakingPrice(0.8, []), 0);
  assert.equal(leftHanging(0.8, [0.5]), 0.4);
});
