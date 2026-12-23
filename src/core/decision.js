// When is it worth speaking? One unit of cost is one person left hanging for the
// whole horizon. Each minute somebody waits costs 1/HORIZON. Speaking when nobody
// needed it costs `price`, which is the number the operator sets.
export const HORIZON = 15;

export function logistic(value) {
  return 1 / (1 + Math.exp(-value));
}

export function score(part, features) {
  let sum = part.bias;
  for (const [name, weight] of Object.entries(part.weights)) sum += weight * features[name];
  return sum;
}

// `open` is the chance this is a call nobody has picked up. `hazards[j]` is the chance
// somebody picks it up in the j-th minute from now, if nobody has before then.
//
// While nobody answers the only choice is how long to keep waiting, so a policy is a
// stopping minute. Speaking now beats stopping at minute j while
//   price * (interruption risk now - interruption risk at j) <= expected wait until j.
// Both sides are known, so the highest price at which speaking now is right has a
// closed form. test/decision.test.js checks it against the full dynamic programme.
export function speakingPrice(open, hazards, horizon = HORIZON) {
  if (hazards.length === 0 || open <= 0) return 0;
  let surviving = 1;
  let waited = 0;
  let best = Infinity;
  for (const hazard of hazards) {
    waited += surviving / horizon;
    surviving *= 1 - hazard;
    if (surviving < 1) best = Math.min(best, waited / (1 - surviving));
  }
  return Math.min(best, (open * waited) / (1 - open * surviving));
}

// How many more minutes of silence are worth it from here, if nobody speaks. Each quiet
// minute makes it likelier that this was never a call, and Bayes' rule says by how much.
// Returns null when no amount of silence would make speaking worth the price.
export function patience(open, hazards, price, horizon = HORIZON) {
  let chance = open;
  for (let wait = 0; wait < hazards.length; wait += 1) {
    if (speakingPrice(chance, hazards.slice(wait), horizon) >= price) return wait;
    const quiet = 1 - chance * hazards[wait];
    chance = (chance * (1 - hazards[wait])) / quiet;
  }
  return null;
}

export function leftHanging(open, hazards) {
  return open * hazards.reduce((surviving, hazard) => surviving * (1 - hazard), 1);
}
