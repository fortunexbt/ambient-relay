// Draws voices as bundles of vibrating filaments. One static buffer per room, one small
// buffer for Relay's own lines, and uniforms for everything that moves.
import { TONES } from './score.js';

export interface Sample { t: number; y: number; energy: number; fade: number; thread: number }
export interface Ribbon { samples: Sample[]; tone: number; seed: number }
export interface View {
  width: number; height: number; ratio: number;
  left: number; perMinute: number; top: number; slot: number;
  time: number; focus: number; focusAmount: number; playhead: number;
}

export const RELAY_TONE = 6;
const RELAY = '#a9d6f5';
const STRIDE = 9;

const VERTEX = `#version 300 es
layout(location=0) in vec4 a; // minute, slot, slope, side
layout(location=1) in vec4 b; // energy, fade, tone, thread
layout(location=2) in float seed;
uniform vec2 size; uniform vec4 map; uniform vec3 focus; uniform vec3 tones[7];
out float v; out float along; out float energy; out float fade; out float reach; out float s; flat out vec3 tone; flat out float cool;
void main() {
  cool = step(5.5, b.z);
  energy = b.x;
  float px = map.y * a.x - map.x;
  float py = map.z + a.y * map.w;
  float loud = mix(1.3 + energy * map.w * 0.62, 1.2 + energy * 3.0, cool);
  reach = loud + 7.0;
  vec2 normal = normalize(vec2(-a.z * map.w, map.y));
  vec2 p = vec2(px, py) + normal * a.w * reach;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
  v = a.w * reach; along = map.y * a.x; s = seed;
  float near = abs(b.w - focus.x) < 0.5 ? 1.0 : 0.0;
  fade = b.y * mix(1.0, mix(0.3, 1.25, near), focus.y);
  fade *= a.x > focus.z ? 0.22 : 1.0;
  tone = tones[int(b.z + 0.5)];
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in float v; in float along; in float energy; in float fade; in float reach; in float s; flat in vec3 tone; flat in float cool;
uniform float time; out vec4 color;
void main() {
  float swing = max(0.0, reach - 8.0);
  float light = 0.0;
  for (int i = 0; i < 4; i++) {
    float k = float(i);
    float wave = sin(along * (0.085 + 0.041 * k) + s * (3.1 + k) + time * (1.7 + 0.9 * k) * (k == 1.0 ? -1.0 : 1.0));
    float d = v - wave * swing * (1.0 - 0.14 * k) * (1.0 - cool);
    light += exp(-d * d * 1.5) * (i == 0 ? 0.62 : 0.4 * smoothstep(0.05, 0.4, energy) * (1.0 - cool));
  }
  float haze = exp(-v * v / (6.0 + swing * swing * 0.5)) * (0.08 + 0.24 * min(1.0, energy));
  light = min(1.35, light + haze);
  color = vec4(tone * light * fade, light * fade * 0.4);
}`;

export function createStrands(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  let program: WebGLProgram;
  let uniform: Record<string, WebGLUniformLocation | null>;
  const layers: { array: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number }[] = [];
  const kept: Ribbon[][] = [[], []];

  function setUp() {
    program = gl!.createProgram()!;
    for (const [type, source] of [[gl!.VERTEX_SHADER, VERTEX], [gl!.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl!.createShader(type)!;
      gl!.shaderSource(shader, source);
      gl!.compileShader(shader);
      gl!.attachShader(program, shader);
    }
    gl!.linkProgram(program);
    if (!gl!.getProgramParameter(program, gl!.LINK_STATUS) && !gl!.isContextLost()) {
      const logs = gl!.getAttachedShaders(program)!.map((shader) => gl!.getShaderInfoLog(shader));
      throw new Error(`strands: ${gl!.getProgramInfoLog(program)} ${logs.join(' ')}`);
    }
    uniform = Object.fromEntries(['size', 'map', 'focus', 'tones', 'time'].map((name) => [name, gl!.getUniformLocation(program, name)]));
    layers.length = 0;
    for (let i = 0; i < 2; i += 1) {
      const array = gl!.createVertexArray()!;
      const buffer = gl!.createBuffer()!;
      gl!.bindVertexArray(array);
      gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
      [[4, 0], [4, 16], [1, 32]].forEach(([size, offset], at) => {
        gl!.enableVertexAttribArray(at);
        gl!.vertexAttribPointer(at, size, gl!.FLOAT, false, STRIDE * 4, offset);
      });
      layers.push({ array, buffer, count: 0 });
    }
    gl!.useProgram(program);
    gl!.uniform3fv(uniform.tones, [...TONES, RELAY].flatMap(rgb));
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
  }

  function load(layer: 0 | 1, ribbons: Ribbon[]) {
    kept[layer] = ribbons;
    const strips = ribbons.filter((ribbon) => ribbon.samples.length > 1);
    const vertices = strips.reduce((sum, { samples }) => sum + samples.length * 2 + 2, 0);
    const data = new Float32Array(vertices * STRIDE);
    let at = 0;
    const put = (ribbon: Ribbon, i: number, side: number) => {
      const { samples } = ribbon;
      const sample = samples[i];
      const [before, after] = [samples[Math.max(0, i - 1)], samples[Math.min(samples.length - 1, i + 1)]];
      const slope = (after.y - before.y) / Math.max(1e-4, after.t - before.t);
      data.set([sample.t, sample.y, slope, side, sample.energy, sample.fade, ribbon.tone, sample.thread, ribbon.seed], at);
      at += STRIDE;
    };
    for (const ribbon of strips) {
      put(ribbon, 0, -1);
      for (let i = 0; i < ribbon.samples.length; i += 1) {
        put(ribbon, i, -1);
        put(ribbon, i, 1);
      }
      put(ribbon, ribbon.samples.length - 1, 1);
    }
    layers[layer].count = vertices;
    gl!.bindBuffer(gl!.ARRAY_BUFFER, layers[layer].buffer);
    gl!.bufferData(gl!.ARRAY_BUFFER, data, layer ? gl!.DYNAMIC_DRAW : gl!.STATIC_DRAW);
  }

  function draw(view: View) {
    const [w, h] = [Math.round(view.width * view.ratio), Math.round(view.height * view.ratio)];
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl!.viewport(0, 0, w, h);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    gl!.uniform2f(uniform.size, view.width, view.height);
    gl!.uniform4f(uniform.map, view.left, view.perMinute, view.top, view.slot);
    gl!.uniform3f(uniform.focus, view.focus, view.focusAmount, view.playhead);
    gl!.uniform1f(uniform.time, view.time);
    for (const layer of layers) {
      gl!.bindVertexArray(layer.array);
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, layer.count);
    }
  }

  setUp();
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    setUp();
    load(0, kept[0]);
    load(1, kept[1]);
  });
  return { load, draw };
}

function rgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}
