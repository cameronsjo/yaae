/**
 * Synchronous 10-tag orthographic Tok2Vec W8A8 POS tagger (`PP10` v1).
 * Uses a 523-byte WebAssembly simd128 maxout kernel when available, falling
 * back automatically to an equivalent pure-JS Int8Array loop.
 */

import type { POSCategory } from "../types";
import type { POSTag, POSTagger } from "./tagger";
import {
  POS_MODEL_B64,
  POS_WASM_SIMD_B64,
  SYMBOLS_MAP,
  decodeBase64,
} from "./pos-weights";
import {
  expandLigatures,
  isCodeLikeWord,
  maskInlineMarkdown,
  overlapsExcluded,
  splitOrthWords,
  splitSentenceRanges,
} from "./word-split";

export const TAG_PLAIN = 0;
export const TAG_NOUN = 1;
export const TAG_VERB_ACTION = 2;
export const TAG_VERB_BE = 3;
export const TAG_VERB_AUX = 4;
export const TAG_VERB_CONTRACTED = 5;
export const TAG_ADJ = 6;
export const TAG_ADV = 7;
export const TAG_CONJ = 8;
export const TAG_PREP = 9;

const WIDTH = 48;
const PIECES = 3;
const DEPTH = 3;
const NTAGS = 10;
const NEMBED = 5;
const NV = [4500, 500, 1500, 1000, 500] as const;
const SEEDS = [8, 9, 10, 11, 12] as const;
const EPS = 1e-8;
const PAD = 4;
const SCRATCH_BASE = 102400; // 16-byte aligned past the 101,376B static maxout tables
const MAX_NI = WIDTH * NEMBED; // 240

const MASK64 = 0xffffffffffffffffn;
const MASK32 = 0xffffffffn;
const M_HASH = 0xc6a4a7935bd1e995n;
const C1_THINC = 0x87c37b91114253d5n;
const C2_THINC = 0x4cf5ad432745937fn;
const F1_THINC = 0xff51afd7ed558ccdn;
const F2_THINC = 0xc4ceb9fe1a85ec53n;

const TEXT_ENCODER = new TextEncoder();

export interface DetailedPOSTag {
  text: string;
  pos: POSCategory | null;
  tag10: number;
  isWeakVerb: boolean;
  isContractedVerb: boolean;
  start: number;
  end: number;
}

export interface TagOptions {
  /** Mask inline Markdown syntax before tagging (Live Preview lines). */
  maskMarkdown?: boolean;
  /** Force the pure-JS Int8Array fallback instead of WASM simd128 (testing). */
  forceJsFallback?: boolean;
}

function f16ToF32(h: number): number {
  const sign = (h & 0x8000) << 16;
  const exp = (h >> 10) & 0x1f;
  const mant = h & 0x03ff;
  const u32 = new Uint32Array(1);
  const f32 = new Float32Array(u32.buffer);
  if (exp === 0) {
    if (mant === 0) {
      u32[0] = sign >>> 0;
      return f32[0];
    }
    let m = mant;
    let e = -14;
    while ((m & 0x0400) === 0) {
      m <<= 1;
      e--;
    }
    m &= 0x03ff;
    u32[0] = ((sign >>> 0) | ((e + 127) << 23) | (m << 13)) >>> 0;
    return f32[0];
  }
  if (exp === 31) {
    u32[0] = ((sign >>> 0) | 0x7f800000 | (mant << 13)) >>> 0;
    return f32[0];
  }
  u32[0] = ((sign >>> 0) | ((exp - 15 + 127) << 23) | (mant << 13)) >>> 0;
  return f32[0];
}

function rotl64(x: bigint, k: bigint): bigint {
  return ((x << k) | (x >> (64n - k))) & MASK64;
}

function thincHash(val: bigint, seed: number): [number, number, number, number] {
  let h1 = (val * C1_THINC) & MASK64;
  h1 = rotl64(h1, 31n);
  h1 = (h1 * C2_THINC) & MASK64;
  h1 ^= BigInt(seed);
  h1 ^= 8n;
  let h2 = BigInt(seed) ^ 8n;
  h1 = (h1 + h2) & MASK64;
  h2 = (h2 + h1) & MASK64;

  h1 ^= h1 >> 33n;
  h1 = (h1 * F1_THINC) & MASK64;
  h1 ^= h1 >> 33n;
  h1 = (h1 * F2_THINC) & MASK64;
  h1 ^= h1 >> 33n;

  h2 ^= h2 >> 33n;
  h2 = (h2 * F1_THINC) & MASK64;
  h2 ^= h2 >> 33n;
  h2 = (h2 * F2_THINC) & MASK64;
  h2 ^= h2 >> 33n;

  h1 = (h1 + h2) & MASK64;
  h2 = (h2 + h1) & MASK64;
  return [
    Number(h1 & MASK32),
    Number((h1 >> 32n) & MASK32),
    Number(h2 & MASK32),
    Number((h2 >> 32n) & MASK32),
  ];
}

/** spaCy StringStore hash: MurmurHash64A over UTF-8 bytes with seed 1. */
function hashString(s: string): bigint {
  const data = TEXT_ENCODER.encode(s);
  const len = data.length;
  let h = (1n ^ ((BigInt(len) * M_HASH) & MASK64)) & MASK64;
  const nblocks = len >> 3;
  for (let i = 0; i < nblocks; i++) {
    const off = i << 3;
    let k =
      BigInt(data[off]) |
      (BigInt(data[off + 1]) << 8n) |
      (BigInt(data[off + 2]) << 16n) |
      (BigInt(data[off + 3]) << 24n) |
      (BigInt(data[off + 4]) << 32n) |
      (BigInt(data[off + 5]) << 40n) |
      (BigInt(data[off + 6]) << 48n) |
      (BigInt(data[off + 7]) << 56n);
    k = (k * M_HASH) & MASK64;
    k ^= k >> 47n;
    k = (k * M_HASH) & MASK64;
    h ^= k;
    h = (h * M_HASH) & MASK64;
  }
  const remStart = nblocks << 3;
  const rem = len - remStart;
  if (rem > 0) {
    let tail = 0n;
    for (let r = 0; r < rem; r++) {
      tail |= BigInt(data[remStart + r]) << BigInt(r * 8);
    }
    h ^= tail;
    h = (h * M_HASH) & MASK64;
  }
  h ^= h >> 47n;
  h = (h * M_HASH) & MASK64;
  h ^= h >> 47n;
  return h;
}

function stringId(s: string): bigint {
  const hit = SYMBOLS_MAP.get(s);
  return hit !== undefined ? hit : hashString(s);
}

function orthShape(text: string): string {
  const chars = Array.from(text);
  if (chars.length >= 100) return "LONG";
  let out = "";
  let last = "";
  let run = 0;
  for (const c of chars) {
    let m: string;
    if (/\p{L}/u.test(c)) {
      m = c !== c.toLowerCase() ? "X" : "x";
    } else if (/\p{N}/u.test(c)) {
      m = "d";
    } else {
      m = c;
    }
    if (m === last) run++;
    else {
      run = 1;
      last = m;
    }
    if (run <= 4) out += m;
  }
  return out;
}

function orthFeatures(text: string, norm: string): [bigint, bigint, bigint, bigint, bigint] {
  let isAscii = true;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0x7f) {
      isAscii = false;
      break;
    }
  }
  if (isAscii) {
    const len = text.length;
    const pref2 = text.slice(0, Math.min(2, len));
    const suf3 = text.slice(Math.max(0, len - 3));
    const suf4 = text.slice(Math.max(0, len - 4));
    if (len >= 100) {
      return [stringId(norm), stringId(pref2), stringId(suf3), stringId(suf4), stringId("LONG")];
    }
    let shape = "";
    let last = "";
    let run = 0;
    for (let i = 0; i < len; i++) {
      const code = text.charCodeAt(i);
      const m =
        code >= 0x41 && code <= 0x5a
          ? "X"
          : code >= 0x61 && code <= 0x7a
            ? "x"
            : code >= 0x30 && code <= 0x39
              ? "d"
              : text[i];
      if (m === last) run++;
      else {
        run = 1;
        last = m;
      }
      if (run <= 4) shape += m;
    }
    return [stringId(norm), stringId(pref2), stringId(suf3), stringId(suf4), stringId(shape)];
  }
  const chars = Array.from(text);
  const n = chars.length;
  const pref2 = chars.slice(0, 2).join("");
  const suf3 = chars.slice(Math.max(0, n - 3)).join("");
  const suf4 = chars.slice(Math.max(0, n - 4)).join("");
  return [
    stringId(norm),
    stringId(pref2),
    stringId(suf3),
    stringId(suf4),
    stringId(orthShape(text)),
  ];
}

interface QMat {
  q: Int8Array;
  scales: Float32Array;
}

interface MxLayer {
  w: QMat;
  b: Float32Array;
  ni: number;
  wqPtr: number;
  wsPtr: number;
  mbPtr: number;
}

interface LnLayer {
  g: Float32Array;
  b: Float32Array;
}

type WasmMxFn = (
  wq: number,
  ws: number,
  mb: number,
  xq: number,
  xs: number,
  out: number,
  width: number,
  pieces: number,
  n: number,
  ni: number,
) => void;

interface LoadedModel {
  e: QMat[];
  mx: MxLayer[];
  ln: LnLayer[];
  smW: QMat;
  smB: Float32Array;
  mem: WebAssembly.Memory | null;
  memI8: Int8Array | null;
  memF32: Float32Array | null;
  mxSimd: WasmMxFn | null;
  // Reusable JS buffers
  x0: Float32Array;
  emb: Float32Array;
  x: Float32Array;
  wBuf: Float32Array;
  yBuf: Float32Array;
  xqJs: Int8Array;
  xsJs: Float32Array;
  outIds: Int32Array;
  ensure(n: number): void;
}

let cachedModel: LoadedModel | null = null;

function align16(v: number): number {
  return (v + 15) & ~15;
}

function loadModel(): LoadedModel {
  if (cachedModel) return cachedModel;

  const raw = decodeBase64(POS_MODEL_B64);
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (
    raw[0] !== 0x50 || // P
    raw[1] !== 0x50 || // P
    raw[2] !== 0x31 || // 1
    raw[3] !== 0x30    // 0
  ) {
    throw new Error("Invalid PP10 model magic");
  }
  let at = 4;
  const readU32 = () => {
    const v = dv.getUint32(at, true);
    at += 4;
    return v;
  };
  if (
    readU32() !== 1 ||
    readU32() !== WIDTH ||
    readU32() !== PIECES ||
    readU32() !== DEPTH ||
    readU32() !== NTAGS ||
    readU32() !== NEMBED
  ) {
    throw new Error("Unexpected PP10 model header");
  }
  for (let c = 0; c < NEMBED; c++) {
    if (readU32() !== NV[c]) {
      throw new Error("Unexpected PP10 embedding table size");
    }
  }

  const readF32Vec = (n: number): Float32Array => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = dv.getFloat32(at, true);
      at += 4;
    }
    return out;
  };

  const readQMat = (rows: number, cols: number): QMat => {
    const scales = new Float32Array(rows);
    for (let r = 0; r < rows; r++) {
      scales[r] = f16ToF32(dv.getUint16(at, true));
      at += 2;
    }
    const n = rows * cols;
    const q = new Int8Array(n);
    for (let i = 0; i < n; i++) {
      const b = raw[at + i];
      q[i] = b > 127 ? b - 256 : b;
    }
    at += n;
    return { q, scales };
  };

  const e: QMat[] = [];
  for (let c = 0; c < NEMBED; c++) {
    e.push(readQMat(NV[c], WIDTH));
  }

  const mx: MxLayer[] = [];
  const ln: LnLayer[] = [];
  let staticPtr = 0;
  for (let i = 0; i <= DEPTH; i++) {
    const ni = i === 0 ? MAX_NI : WIDTH * 3;
    const w = readQMat(WIDTH * PIECES, ni);
    const b = readF32Vec(WIDTH * PIECES);
    const wqPtr = staticPtr;
    staticPtr += align16(w.q.byteLength);
    const wsPtr = staticPtr;
    staticPtr += align16(w.scales.byteLength);
    const mbPtr = staticPtr;
    staticPtr += align16(b.byteLength);
    mx.push({ w, b, ni, wqPtr, wsPtr, mbPtr });

    const g = readF32Vec(WIDTH);
    const lb = readF32Vec(WIDTH);
    ln.push({ g, b: lb });
  }
  if (staticPtr > SCRATCH_BASE) {
    throw new Error(`PP10 static arena overflow (${staticPtr} > ${SCRATCH_BASE})`);
  }

  const smW = readQMat(NTAGS, WIDTH);
  const smB = readF32Vec(NTAGS);
  if (at !== raw.byteLength) {
    throw new Error("Trailing bytes in PP10 model");
  }

  let mem: WebAssembly.Memory | null = null;
  let memI8: Int8Array | null = null;
  let memF32: Float32Array | null = null;
  let mxSimd: WasmMxFn | null = null;
  try {
    if (typeof WebAssembly !== "undefined") {
      const wasmBytes = decodeBase64(POS_WASM_SIMD_B64);
      const memory = new WebAssembly.Memory({ initial: 32 });
      const mod = new WebAssembly.Module(wasmBytes as BufferSource);
      const inst = new WebAssembly.Instance(mod, { e: { m: memory } });
      mem = memory;
      memI8 = new Int8Array(memory.buffer);
      memF32 = new Float32Array(memory.buffer);
      for (const layer of mx) {
        memI8.set(layer.w.q, layer.wqPtr);
        memF32.set(layer.w.scales, layer.wsPtr >>> 2);
        memF32.set(layer.b, layer.mbPtr >>> 2);
      }
      mxSimd = inst.exports.mx as WasmMxFn;
    }
  } catch {
    mem = null;
    memI8 = null;
    memF32 = null;
    mxSimd = null;
  }

  const initTokens = 128;
  const initM = initTokens + 2 * PAD;
  const model: LoadedModel = {
    e,
    mx,
    ln,
    smW,
    smB,
    mem,
    memI8,
    memF32,
    mxSimd,
    x0: new Float32Array(initTokens * MAX_NI),
    emb: new Float32Array(initTokens * WIDTH),
    x: new Float32Array(initM * WIDTH),
    wBuf: new Float32Array(initM * WIDTH * 3),
    yBuf: new Float32Array(initM * WIDTH),
    xqJs: new Int8Array(initM * MAX_NI),
    xsJs: new Float32Array(initM),
    outIds: new Int32Array(initTokens),
    ensure(n: number) {
      const m = n + 2 * PAD;
      if (this.x0.length < n * MAX_NI) this.x0 = new Float32Array(n * MAX_NI);
      if (this.emb.length < n * WIDTH) this.emb = new Float32Array(n * WIDTH);
      if (this.x.length < m * WIDTH) this.x = new Float32Array(m * WIDTH);
      if (this.wBuf.length < m * WIDTH * 3) this.wBuf = new Float32Array(m * WIDTH * 3);
      if (this.yBuf.length < m * WIDTH) this.yBuf = new Float32Array(m * WIDTH);
      if (this.xqJs.length < m * MAX_NI) this.xqJs = new Int8Array(m * MAX_NI);
      if (this.xsJs.length < m) this.xsJs = new Float32Array(m);
      if (this.outIds.length < n) this.outIds = new Int32Array(n);
      if (this.mem) {
        const needed =
          SCRATCH_BASE +
          align16(m * MAX_NI) +
          align16(m * 4) +
          align16(m * WIDTH * 4) +
          64;
        if (needed > this.mem.buffer.byteLength) {
          const pages = Math.ceil((needed - this.mem.buffer.byteLength) / 65536);
          this.mem.grow(pages);
          this.memI8 = new Int8Array(this.mem.buffer);
          this.memF32 = new Float32Array(this.mem.buffer);
        }
      }
    },
  };

  cachedModel = model;
  return model;
}

function quantizeRowI8(
  src: Float32Array,
  srcOff: number,
  dst: Int8Array,
  dstOff: number,
  len: number,
): number {
  let maxAbs = 0;
  for (let i = 0; i < len; i++) {
    const a = Math.abs(src[srcOff + i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs === 0) {
    dst.fill(0, dstOff, dstOff + len);
    return 0;
  }
  const scale = maxAbs / 127.0;
  const inv = 1.0 / scale;
  for (let i = 0; i < len; i++) {
    let q = Math.round(src[srcOff + i] * inv);
    if (q > 127) q = 127;
    else if (q < -127) q = -127;
    dst[dstOff + i] = q;
  }
  return scale;
}

function maxoutLayer(
  model: LoadedModel,
  layerIdx: number,
  x: Float32Array,
  out: Float32Array,
  n: number,
  forceJsFallback: boolean,
): void {
  const layer = model.mx[layerIdx];
  const ni = layer.ni;
  const useSimd = !forceJsFallback && model.mxSimd !== null && model.memI8 !== null && model.memF32 !== null;

  if (useSimd) {
    const xqPtr = SCRATCH_BASE;
    const xsPtr = xqPtr + align16(n * ni);
    const outPtr = xsPtr + align16(n * 4);
    const memI8 = model.memI8!;
    const memF32 = model.memF32!;
    const xsF32Off = xsPtr >>> 2;
    const outF32Off = outPtr >>> 2;

    for (let t = 0; t < n; t++) {
      memF32[xsF32Off + t] = quantizeRowI8(x, t * ni, memI8, xqPtr + t * ni, ni);
    }
    model.mxSimd!(
      layer.wqPtr,
      layer.wsPtr,
      layer.mbPtr,
      xqPtr,
      xsPtr,
      outPtr,
      WIDTH,
      PIECES,
      n,
      ni,
    );
    out.set(memF32.subarray(outF32Off, outF32Off + n * WIDTH), 0);
    return;
  }

  const xq = model.xqJs;
  const xs = model.xsJs;
  for (let t = 0; t < n; t++) {
    xs[t] = quantizeRowI8(x, t * ni, xq, t * ni, ni);
  }
  out.fill(-Infinity, 0, n * WIDTH);
  const wq = layer.w.q;
  const ws = layer.w.scales;
  const mb = layer.b;
  for (let o = 0; o < WIDTH; o++) {
    for (let p = 0; p < PIECES; p++) {
      const rowIdx = o * PIECES + p;
      const wOff = rowIdx * ni;
      const wScale = ws[rowIdx];
      const bias = mb[rowIdx];
      for (let t = 0; t < n; t++) {
        const xOff = t * ni;
        let dot = 0;
        for (let j = 0; j < ni; j++) {
          dot += xq[xOff + j] * wq[wOff + j];
        }
        const acc = bias + dot * (xs[t] * wScale);
        const dstIdx = t * WIDTH + o;
        if (acc > out[dstIdx]) out[dstIdx] = acc;
      }
    }
  }
}

function layernorm(model: LoadedModel, layerIdx: number, buf: Float32Array, n: number): void {
  const { g, b } = model.ln[layerIdx];
  const invW = 1.0 / WIDTH;
  for (let t = 0; t < n; t++) {
    const off = t * WIDTH;
    let sum = 0;
    for (let j = 0; j < WIDTH; j++) sum += buf[off + j];
    const mean = sum * invW;
    let vs = 0;
    for (let j = 0; j < WIDTH; j++) {
      const d = buf[off + j] - mean;
      vs += d * d;
    }
    const inv = 1.0 / Math.sqrt(vs * invW + EPS);
    for (let j = 0; j < WIDTH; j++) {
      buf[off + j] = (buf[off + j] - mean) * inv * g[j] + b[j];
    }
  }
}

function tagSentenceIds(
  model: LoadedModel,
  words: ReadonlyArray<{ text: string; norm: string }>,
  forceJsFallback: boolean,
): Int32Array {
  const n = words.length;
  model.ensure(n);
  const x0Len = n * MAX_NI;
  model.x0.fill(0, 0, x0Len);

  for (let t = 0; t < n; t++) {
    const feats = orthFeatures(words[t].text, words[t].norm);
    for (let c = 0; c < NEMBED; c++) {
      const keys = thincHash(feats[c], SEEDS[c]);
      const base = t * MAX_NI + c * WIDTH;
      const mat = model.e[c];
      const nvC = NV[c];
      for (let ki = 0; ki < 4; ki++) {
        const r = (keys[ki] >>> 0) % nvC;
        const s = mat.scales[r];
        if (s === 0) continue;
        const rOff = r * WIDTH;
        for (let j = 0; j < WIDTH; j++) {
          model.x0[base + j] += mat.q[rOff + j] * s;
        }
      }
    }
  }

  maxoutLayer(model, 0, model.x0, model.emb, n, forceJsFallback);
  layernorm(model, 0, model.emb, n);

  const m = n + 2 * PAD;
  model.x.fill(0, 0, m * WIDTH);
  model.x.set(model.emb.subarray(0, n * WIDTH), PAD * WIDTH);

  for (let i = 1; i <= DEPTH; i++) {
    for (let t = 0; t < m; t++) {
      const dst = t * WIDTH * 3;
      if (t > 0) {
        const left = (t - 1) * WIDTH;
        model.wBuf.set(model.x.subarray(left, left + WIDTH), dst);
      } else {
        model.wBuf.fill(0, dst, dst + WIDTH);
      }
      const mid = t * WIDTH;
      model.wBuf.set(model.x.subarray(mid, mid + WIDTH), dst + WIDTH);
      if (t + 1 < m) {
        const right = (t + 1) * WIDTH;
        model.wBuf.set(model.x.subarray(right, right + WIDTH), dst + 2 * WIDTH);
      } else {
        model.wBuf.fill(0, dst + 2 * WIDTH, dst + 3 * WIDTH);
      }
    }
    maxoutLayer(model, i, model.wBuf, model.yBuf, m, forceJsFallback);
    layernorm(model, i, model.yBuf, m);
    const total = m * WIDTH;
    for (let j = 0; j < total; j++) model.x[j] += model.yBuf[j];
  }

  const hiddenBase = PAD * WIDTH;
  for (let t = 0; t < n; t++) {
    model.xsJs[t] = quantizeRowI8(
      model.x,
      hiddenBase + t * WIDTH,
      model.xqJs,
      t * WIDTH,
      WIDTH,
    );
  }

  const smWq = model.smW.q;
  const smWs = model.smW.scales;
  const smB = model.smB;
  for (let t = 0; t < n; t++) {
    const txt = words[t].text;
    if (txt.length === 3 && txt.toLowerCase() === "its") {
      model.outIds[t] = TAG_PLAIN;
      continue;
    }
    const allowContracted = txt.includes("'") || txt.includes("’");
    const xOff = t * WIDTH;
    const xs = model.xsJs[t];
    let best = 0;
    let bv = -Infinity;
    for (let k = 0; k < NTAGS; k++) {
      if (k === TAG_VERB_CONTRACTED && !allowContracted) continue;
      const wOff = k * WIDTH;
      let dot = 0;
      for (let j = 0; j < WIDTH; j++) dot += model.xqJs[xOff + j] * smWq[wOff + j];
      const acc = smB[k] + dot * (xs * smWs[k]);
      if (acc > bv) {
        bv = acc;
        best = k;
      }
    }
    model.outIds[t] = best;
  }
  return model.outIds;
}

function posForTag10(tag10: number): POSCategory | null {
  switch (tag10) {
    case TAG_NOUN:
      return "noun";
    case TAG_VERB_ACTION:
    case TAG_VERB_BE:
    case TAG_VERB_AUX:
    case TAG_VERB_CONTRACTED:
      return "verb";
    case TAG_ADJ:
      return "adjective";
    case TAG_ADV:
      return "adverb";
    case TAG_CONJ:
      return "conjunction";
    default:
      return null;
  }
}

export class ProseTagger implements POSTagger {
  tagDetailed(text: string, opts?: TagOptions): DetailedPOSTag[] {
    if (!text || text.trim().length === 0) return [];
    const model = loadModel();
    const forceJs = opts?.forceJsFallback === true;

    const { masked, excluded } = opts?.maskMarkdown
      ? maskInlineMarkdown(text)
      : { masked: text, excluded: [] as Array<[number, number]> };

    const { text: clean, from } = expandLigatures(masked);
    const sentences = splitSentenceRanges(clean);
    if (sentences.length === 0) return [];

    const out: DetailedPOSTag[] = [];
    for (const [segStart, segEnd] of sentences) {
      const seg = clean.slice(segStart, segEnd);
      const words = splitOrthWords(seg);
      if (words.length === 0) continue;

      const ids = tagSentenceIds(model, words, forceJs);
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const rawStart = from ? from[segStart + w.start] : segStart + w.start;
        const rawEnd = from ? from[segStart + w.end] : segStart + w.end;
        if (rawStart >= rawEnd) continue;
        if (excluded.length > 0 && overlapsExcluded(rawStart, rawEnd, excluded)) continue;
        if (isCodeLikeWord(w.text)) continue;

        const tag10 = ids[i];
        const pos = posForTag10(tag10);
        if (pos === null) continue;

        out.push({
          text: text.slice(rawStart, rawEnd),
          pos,
          tag10,
          isWeakVerb: tag10 === TAG_VERB_BE,
          isContractedVerb: tag10 === TAG_VERB_CONTRACTED,
          start: rawStart,
          end: rawEnd,
        });
      }
    }
    return out;
  }

  /**
   * Default Mode A projection: pronoun contractions (`I'm`, `it's`, `they're`)
   * stay uncolored, while negative contractions (`don't`, `can't`, `ain't`) and
   * `let's` color whole as verbs.
   */
  tag(text: string): POSTag[] {
    const detailed = this.tagDetailed(text);
    const out: POSTag[] = [];
    for (const t of detailed) {
      if (t.isContractedVerb || t.pos === null) continue;
      out.push({ text: t.text, pos: t.pos, start: t.start, end: t.end });
    }
    return out;
  }
}

/** Whether the synchronous WebAssembly simd128 maxout kernel is active. */
export function isWasmSimdActive(): boolean {
  return loadModel().mxSimd !== null;
}
