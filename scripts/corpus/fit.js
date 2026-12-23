// Ridge logistic regression by Newton's method. Small enough to read, exact enough
// that running it twice gives the same weights.
import { logistic } from '../../src/core/decision.js';

export function fitLogistic(rows, names, { ridge = 1, steps = 25 } = {}) {
  const size = names.length + 1;
  const columns = rows.map(({ features }) => Float64Array.from([1, ...names.map((name) => features[name])]));
  const weights = new Float64Array(size);
  for (let step = 0; step < steps; step += 1) {
    const gradient = new Float64Array(size);
    const hessian = Array.from({ length: size }, () => new Float64Array(size));
    for (let r = 0; r < rows.length; r += 1) {
      const x = columns[r];
      let sum = 0;
      for (let i = 0; i < size; i += 1) sum += weights[i] * x[i];
      const p = logistic(sum);
      const error = rows[r].label - p;
      const curve = p * (1 - p);
      for (let i = 0; i < size; i += 1) {
        if (x[i] === 0) continue;
        gradient[i] += error * x[i];
        const scaled = curve * x[i];
        for (let j = 0; j <= i; j += 1) hessian[i][j] += scaled * x[j];
      }
    }
    for (let i = 1; i < size; i += 1) {
      gradient[i] -= ridge * weights[i];
      hessian[i][i] += ridge;
    }
    const move = solve(hessian, gradient);
    let largest = 0;
    for (let i = 0; i < size; i += 1) {
      weights[i] += move[i];
      largest = Math.max(largest, Math.abs(move[i]));
    }
    if (largest < 1e-9) break;
  }
  return {
    bias: round(weights[0]),
    weights: Object.fromEntries(names.map((name, i) => [name, round(weights[i + 1])])),
  };
}

// Cholesky, on the lower triangle.
function solve(matrix, vector) {
  const n = vector.length;
  const lower = matrix.map((row) => Float64Array.from(row));
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let sum = matrix[i][j];
      for (let k = 0; k < j; k += 1) sum -= lower[i][k] * lower[j][k];
      lower[i][j] = i === j ? Math.sqrt(sum) : sum / lower[j][j];
    }
  }
  const y = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    let sum = vector[i];
    for (let k = 0; k < i; k += 1) sum -= lower[i][k] * y[k];
    y[i] = sum / lower[i][i];
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = y[i];
    for (let k = i + 1; k < n; k += 1) sum -= lower[k][i] * x[k];
    x[i] = sum / lower[i][i];
  }
  return x;
}

export function rankAccuracy(pairs) {
  const sorted = [...pairs].sort((a, b) => a.p - b.p);
  let below = 0;
  let wins = 0;
  for (let i = 0; i < sorted.length;) {
    let j = i;
    let positives = 0;
    while (j < sorted.length && sorted[j].p === sorted[i].p) positives += sorted[j++].label;
    const negatives = j - i - positives;
    wins += positives * (below + negatives / 2);
    below += negatives;
    i = j;
  }
  const positives = pairs.reduce((sum, pair) => sum + pair.label, 0);
  return wins / (positives * (pairs.length - positives));
}

export function logLoss(pairs) {
  return pairs.reduce((sum, { p, label }) => sum - Math.log(Math.max(1e-12, label ? p : 1 - p)), 0) / pairs.length;
}

function round(value) {
  return Math.round(value * 1e4) / 1e4;
}
