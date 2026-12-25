/**
 * Whole-word orthographic splitting, inline Markdown space masking, and
 * PDF ligature / soft-hyphen UTF-16 offset mapping for ProseTagger.
 */

const JOINED: Record<string, string> = {
  "\u00AD": "",
  "ﬀ": "ff",
  "ﬁ": "fi",
  "ﬂ": "fl",
  "ﬃ": "ffi",
  "ﬄ": "ffl",
  "ﬅ": "st",
  "ﬆ": "st",
};

const IN_NOUN_STOPLIST = new Set([
  "assassin", "basin", "begin", "bin", "bulletin", "cabin", "chin", "coffin",
  "cousin", "dolphin", "goblin", "grin", "heroin", "insulin", "latin", "margin",
  "muffin", "napkin", "origin", "penguin", "pin", "porcelain", "protein",
  "pumpkin", "raisin", "resin", "satin", "sin", "skin", "spin", "thin", "tin",
  "toxin", "twin", "urchin", "violin", "vitamin", "win", "within",
]);

const KEEP_DOT_ABBR = new Set([
  "mr.", "mrs.", "ms.", "dr.", "prof.", "sr.", "jr.", "st.", "vs.", "etc.",
  "inc.", "ltd.", "corp.", "u.s.", "e.g.", "i.e.",
]);

const SENT_ABBR = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc",
  "inc", "ltd", "corp", "eg", "ie",
]);

const CODE_DOT_ABBR = new Set([
  "u.s", "e.g", "i.e", "a.m", "p.m", "mr", "mrs", "ms", "dr",
]);

const LEADING_PUNCT = new Set([
  "(", "[", "{", "\"", "'", "“", "‘", "«", "`", "$", "£", "€", "¥", "#", "@",
  "~", "*", "—", "–",
]);

const TRAILING_PUNCT = new Set([
  ")", "]", "}", "\"", "'", "”", "’", "»", "`", ".", ",", ";", ":", "!", "?",
  "…", "%", "*", "_", "—", "–",
]);

const WORD_SEPS = new Set(["—", "–", "/", "|", "-", "(", ")"]);

const HAS_LIGATURE = /[\u00ADﬀ-ﬆ]/;
const ODD_SPACE = /[^\S \t\r\n]/g;
const HAS_LETTER = /\p{L}/u;
const ALL_LETTERS = /^\p{L}+$/u;

export function mergeExcludedRanges(
  ranges: Array<[number, number]>,
): Array<[number, number]> {
  if (ranges.length === 0) return ranges;
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: Array<[number, number]> = [[ranges[0][0], ranges[0][1]]];
  for (let i = 1; i < ranges.length; i++) {
    const [s, e] = ranges[i];
    if (s >= e) continue;
    const last = out[out.length - 1];
    if (s <= last[1]) {
      if (e > last[1]) last[1] = e;
    } else {
      out.push([s, e]);
    }
  }
  return out;
}

export function overlapsExcluded(
  start: number,
  end: number,
  ranges: ReadonlyArray<[number, number]>,
): boolean {
  let lo = 0;
  let hi = ranges.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ranges[mid][1] <= start) lo = mid + 1;
    else hi = mid;
  }
  return lo < ranges.length && ranges[lo][0] < end;
}

function isSingleCodeWord(body: string): boolean {
  if (body.length === 0 || body.length > 24) return false;
  for (let i = 0; i < body.length; i++) {
    const c = body.charCodeAt(i);
    const ok =
      (c >= 0x30 && c <= 0x39) ||
      (c >= 0x41 && c <= 0x5a) ||
      (c >= 0x61 && c <= 0x7a) ||
      c === 0x5f ||
      c === 0x2d;
    if (!ok) return false;
  }
  return true;
}

function isAsciiAlpha(c: number): boolean {
  return (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
}

function isAsciiDigit(c: number): boolean {
  return c >= 0x30 && c <= 0x39;
}

function isAsciiAlnum(c: number): boolean {
  return isAsciiAlpha(c) || isAsciiDigit(c);
}

function isAsciiWhitespace(c: number): boolean {
  return c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;
}

function findMatchingBracket(line: string, start: number): number {
  let depth = 1;
  for (let i = start; i < line.length; i++) {
    const ch = line.charCodeAt(i);
    if (ch === 0x5b) depth++;
    else if (ch === 0x5d) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findBalancedParen(line: string, start: number): number {
  let depth = 1;
  for (let i = start; i < line.length; i++) {
    const ch = line.charCodeAt(i);
    if (ch === 0x28) depth++;
    else if (ch === 0x29) {
      depth--;
      if (depth === 0) return i;
    } else if ((ch === 0x20 || ch === 0x09) && depth === 1) {
      if (i === start) return -1;
      let k = i;
      while (k < line.length && (line.charCodeAt(k) === 0x20 || line.charCodeAt(k) === 0x09)) {
        k++;
      }
      if (k < line.length && line.charCodeAt(k) === 0x29) return k;
      if (k < line.length && (line.charCodeAt(k) === 0x22 || line.charCodeAt(k) === 0x27)) {
        const quote = line.charCodeAt(k);
        k++;
        while (k < line.length) {
          const qc = line.charCodeAt(k);
          if (qc === 0x0a || qc === 0x0d) return -1;
          if (qc === 0x5c) {
            k += 2;
            continue;
          }
          if (qc === quote) {
            k++;
            while (k < line.length && (line.charCodeAt(k) === 0x20 || line.charCodeAt(k) === 0x09)) {
              k++;
            }
            return k < line.length && line.charCodeAt(k) === 0x29 ? k : -1;
          }
          k++;
        }
        return -1;
      }
      return -1;
    }
  }
  return -1;
}

/**
 * Masks inline Markdown syntax on one Live Preview line with spaces of the
 * exact same UTF-16 length so every surviving word keeps its original offset.
 */
export function maskInlineMarkdown(line: string): {
  masked: string;
  excluded: Array<[number, number]>;
} {
  const len = line.length;
  if (len === 0) return { masked: line, excluded: [] };

  const mask = new Uint8Array(len);
  const excluded: Array<[number, number]> = [];
  const mark = (s: number, e: number) => {
    const start = Math.max(0, s);
    const end = Math.min(len, e);
    for (let k = start; k < end; k++) mask[k] = 1;
  };

  let p = 0;
  while (p < len && line.charCodeAt(p) === 0x20) p++;
  while (p < len && line.charCodeAt(p) === 0x3e) {
    mark(p, p + 1);
    p++;
    while (p < len && line.charCodeAt(p) === 0x20) p++;
  }
  if (p < len) {
    const c = line.charCodeAt(p);
    if ((c === 0x2d || c === 0x2a || c === 0x2b) && p + 1 < len && line.charCodeAt(p + 1) === 0x20) {
      let endM = p + 1;
      const rest = line.slice(p + 2, p + 6);
      if (rest === "[ ] " || rest === "[x] " || rest === "[X] ") {
        endM = p + 5;
      }
      mark(p, endM);
      excluded.push([p, endM]);
      p = endM;
    } else if (isAsciiDigit(c)) {
      let q = p;
      while (q < len && isAsciiDigit(line.charCodeAt(q))) q++;
      if (
        q > p &&
        q + 1 < len &&
        (line.charCodeAt(q) === 0x2e || line.charCodeAt(q) === 0x29) &&
        line.charCodeAt(q + 1) === 0x20
      ) {
        mark(p, q + 1);
        excluded.push([p, q + 1]);
        p = q + 1;
      }
    }
  }

  let i = p;
  while (i < len) {
    if (mask[i]) {
      i++;
      continue;
    }
    const ch = line.charCodeAt(i);

    // Inline HTML comment <!-- ... -->
    if (ch === 0x3c && line.startsWith("<!--", i)) {
      const close = line.indexOf("-->", i + 4);
      if (close !== -1) {
        const e = close + 3;
        mark(i, e);
        excluded.push([i, e]);
        i = e;
        continue;
      }
    }
    // Inline Obsidian comment %% ... %%
    if (ch === 0x25 && line.startsWith("%%", i)) {
      const close = line.indexOf("%%", i + 2);
      if (close !== -1) {
        const e = close + 2;
        mark(i, e);
        excluded.push([i, e]);
        i = e;
        continue;
      }
    }
    // Inline code `...`
    if (ch === 0x60) {
      let ticks = 0;
      while (i + ticks < len && line.charCodeAt(i + ticks) === 0x60) ticks++;
      const bodyStart = i + ticks;
      let j = bodyStart;
      let bodyEnd = -1;
      while (j < len) {
        if (line.charCodeAt(j) === 0x60) {
          let t2 = 0;
          while (j + t2 < len && line.charCodeAt(j + t2) === 0x60) t2++;
          if (t2 === ticks) {
            bodyEnd = j;
            break;
          }
          j += t2;
        } else {
          j++;
        }
      }
      if (bodyEnd !== -1) {
        const fullEnd = bodyEnd + ticks;
        const body = line.slice(bodyStart, bodyEnd);
        excluded.push([i, fullEnd]);
        if (ticks === 1 && isSingleCodeWord(body)) {
          // Keep single-word identifier slot so neighbor verb context survives.
          mark(i, bodyStart);
          mark(bodyEnd, fullEnd);
        } else {
          mark(i, fullEnd);
        }
        i = fullEnd;
        continue;
      }
      i += ticks;
      continue;
    }
    // Wikilink / embed: ![[target|alias]], ![[embed]], [[target|alias]], [[target]]
    const isEmbed = ch === 0x21 && line.startsWith("![[", i);
    if (isEmbed || (ch === 0x5b && line.startsWith("[[", i))) {
      const openLen = isEmbed ? 3 : 2;
      const close = line.indexOf("]]", i + openLen);
      if (close !== -1) {
        const innerStart = i + openLen;
        const innerEnd = close;
        const fullEnd = innerEnd + 2;
        const pipe = line.indexOf("|", innerStart);
        const hasPipe = pipe !== -1 && pipe < innerEnd;
        if (isEmbed && !hasPipe) {
          mark(i, fullEnd);
          excluded.push([i, fullEnd]);
        } else if (hasPipe) {
          const alias = line.slice(pipe + 1, innerEnd).trim();
          if (isEmbed && /^\d+(?:x\d+)?$/i.test(alias)) {
            mark(i, fullEnd);
            excluded.push([i, fullEnd]);
          } else {
            mark(i, pipe + 1);
            excluded.push([i, pipe + 1]);
            mark(innerEnd, fullEnd);
            excluded.push([innerEnd, fullEnd]);
          }
        } else {
          mark(i, innerStart);
          excluded.push([i, innerStart]);
          mark(innerEnd, fullEnd);
          excluded.push([innerEnd, fullEnd]);
        }
        i = fullEnd;
        continue;
      }
    }
    // Obsidian callout header marker: [!tip], [!warning]+, [!info]-
    if (ch === 0x5b && i + 2 < len && line.charCodeAt(i + 1) === 0x21) {
      let e = i + 2;
      while (
        e < len &&
        (isAsciiAlpha(line.charCodeAt(e)) || line.charCodeAt(e) === 0x2d) &&
        e - (i + 2) < 24
      ) {
        e++;
      }
      if (e > i + 2 && e < len && line.charCodeAt(e) === 0x5d) {
        let fullE = e + 1;
        if (fullE < len && (line.charCodeAt(fullE) === 0x2b || line.charCodeAt(fullE) === 0x2d)) {
          fullE++;
        }
        mark(i, fullE);
        excluded.push([i, fullE]);
        i = fullE;
        continue;
      }
    }
    // Markdown link / image: [label](url) or ![alt](url)
    const isImg = ch === 0x21 && i + 1 < len && line.charCodeAt(i + 1) === 0x5b;
    if (isImg || ch === 0x5b) {
      const openLen = isImg ? 2 : 1;
      const labelStart = i + openLen;
      const rb = findMatchingBracket(line, labelStart);
      if (rb !== -1 && rb + 1 < len && line.charCodeAt(rb + 1) === 0x28) {
        const rp = findBalancedParen(line, rb + 2);
        if (rp !== -1) {
          const urlEnd = rp + 1;
          if (isImg) {
            mark(i, urlEnd);
            excluded.push([i, urlEnd]);
            i = urlEnd;
          } else {
            mark(i, labelStart);
            excluded.push([i, labelStart]);
            mark(rb, urlEnd);
            excluded.push([rb, urlEnd]);
            i = labelStart;
          }
          continue;
        }
      }
    }
    // Angle-bracket URL <https://...> or HTML tag <tag ...>
    if (ch === 0x3c) {
      if (
        line.startsWith("<http://", i) ||
        line.startsWith("<https://", i) ||
        line.startsWith("<file://", i)
      ) {
        const close = line.indexOf(">", i + 1);
        if (close !== -1) {
          const e = close + 1;
          mark(i, e);
          excluded.push([i, e]);
          i = e;
          continue;
        }
      } else if (
        i + 1 < len &&
        (isAsciiAlpha(line.charCodeAt(i + 1)) ||
          line.charCodeAt(i + 1) === 0x2f ||
          line.charCodeAt(i + 1) === 0x21)
      ) {
        const close = line.indexOf(">", i + 1);
        if (close !== -1 && close - i - 1 <= 200) {
          const e = close + 1;
          mark(i, e);
          excluded.push([i, e]);
          i = e;
          continue;
        }
      }
    }
    // Bare URL https://... / http://... / file://...
    if (
      (ch === 0x68 && (line.startsWith("https://", i) || line.startsWith("http://", i))) ||
      (ch === 0x66 && line.startsWith("file://", i))
    ) {
      let e = i;
      while (e < len) {
        const ec = line.charCodeAt(e);
        if (isAsciiWhitespace(ec) || ec === 0x3c || ec === 0x3e || ec === 0x22 || ec === 0x5d) {
          break;
        }
        e++;
      }
      while (e > i) {
        const lc = line.charCodeAt(e - 1);
        if (
          lc === 0x2e || lc === 0x2c || lc === 0x3b || lc === 0x3a ||
          lc === 0x21 || lc === 0x3f || lc === 0x29
        ) {
          e--;
        } else {
          break;
        }
      }
      if (e > i) {
        mark(i, e);
        excluded.push([i, e]);
        i = e;
        continue;
      }
    }
    // Obsidian #tag
    if (
      ch === 0x23 &&
      (i === 0 ||
        isAsciiWhitespace(line.charCodeAt(i - 1)) ||
        line.charCodeAt(i - 1) === 0x28 ||
        line.charCodeAt(i - 1) === 0x5b ||
        line.charCodeAt(i - 1) === 0x2c) &&
      i + 1 < len &&
      isAsciiAlpha(line.charCodeAt(i + 1))
    ) {
      let e = i + 1;
      while (e < len) {
        const ec = line.charCodeAt(e);
        if (isAsciiAlnum(ec) || ec === 0x5f || ec === 0x2d || ec === 0x2f) e++;
        else break;
      }
      mark(i, e);
      excluded.push([i, e]);
      i = e;
      continue;
    }
    // Inline formatting markers: *, ~~, ==
    if (ch === 0x2a || ch === 0x7e || ch === 0x3d) {
      if (ch === 0x7e && !line.startsWith("~~", i)) {
        i++;
        continue;
      }
      if (ch === 0x3d && !line.startsWith("==", i)) {
        i++;
        continue;
      }
      let run = 0;
      while (i + run < len && line.charCodeAt(i + run) === ch) run++;
      if (ch === 0x2a || run === 2) {
        mark(i, i + run);
        i += run;
        continue;
      }
    }
    // Word-boundary _ (keeps snake_case intact)
    if (ch === 0x5f) {
      let run = 0;
      while (i + run < len && line.charCodeAt(i + run) === 0x5f) run++;
      const prevAlnum = i > 0 && isAsciiAlnum(line.charCodeAt(i - 1));
      const nextAlnum = i + run < len && isAsciiAlnum(line.charCodeAt(i + run));
      if (!(prevAlnum && nextAlnum)) {
        mark(i, i + run);
      }
      i += run;
      continue;
    }
    // Inline math $...$
    if (ch === 0x24 && i + 1 < len && !isAsciiWhitespace(line.charCodeAt(i + 1))) {
      const close = line.indexOf("$", i + 1);
      if (close > i + 1 && !isAsciiWhitespace(line.charCodeAt(close - 1))) {
        const inner = line.slice(i + 1, close);
        if (/[\\^_={}]/.test(inner)) {
          mark(i, close + 1);
          excluded.push([i, close + 1]);
          i = close + 1;
          continue;
        }
      }
    }
    i++;
  }

  let anyMasked = false;
  for (let k = 0; k < len; k++) {
    if (mask[k]) {
      anyMasked = true;
      break;
    }
  }
  if (!anyMasked) {
    return { masked: line, excluded: mergeExcludedRanges(excluded) };
  }
  let out = "";
  let segStart = 0;
  for (let k = 0; k < len; k++) {
    if (mask[k]) {
      if (k > segStart) out += line.slice(segStart, k);
      out += line[k] === "\n" ? "\n" : " ";
      segStart = k + 1;
    }
  }
  if (segStart < len) out += line.slice(segStart);
  return { masked: out, excluded: mergeExcludedRanges(excluded) };
}

/**
 * Normalizes non-ASCII whitespace to spaces and expands PDF ligatures / drops
 * soft hyphens while recording a UTF-16 offset map back to `raw`.
 */
export function expandLigatures(raw: string): {
  text: string;
  from: Int32Array | null;
} {
  const normalized = raw.replace(ODD_SPACE, " ");
  if (!HAS_LIGATURE.test(normalized)) {
    return { text: normalized, from: null };
  }
  let split = "";
  const map: number[] = [];
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const rep = JOINED[ch] ?? ch;
    for (let n = 0; n < rep.length; n++) map.push(i);
    split += rep;
  }
  map.push(normalized.length);
  return { text: split, from: Int32Array.from(map) };
}

export interface OrthWord {
  text: string;
  norm: string;
  start: number;
  end: number;
}

export function isColloquialInApos(word: string): boolean {
  const chars = Array.from(word);
  if (chars.length < 5) return false;
  const last = chars[chars.length - 1];
  if (last !== "'" && last !== "’") return false;
  const stem = chars.slice(0, -1).join("");
  const lower = stem.toLowerCase();
  if (!lower.endsWith("in") || !ALL_LETTERS.test(stem)) return false;
  return !IN_NOUN_STOPLIST.has(lower);
}

export function normOfOrth(word: string): string {
  const lower = word.toLowerCase().replace(/[’‘]/g, "'");
  if (isColloquialInApos(word)) {
    return lower.slice(0, -1) + "g";
  }
  return lower;
}

function isApos(c: string): boolean {
  return c === "'" || c === "’";
}

function charEndBefore(s: string, end: number): [number, string] {
  const prev = s.charCodeAt(end - 1);
  if (
    prev >= 0xdc00 &&
    prev <= 0xdfff &&
    end >= 2 &&
    s.charCodeAt(end - 2) >= 0xd800 &&
    s.charCodeAt(end - 2) <= 0xdbff
  ) {
    return [end - 2, s.slice(end - 2, end)];
  }
  return [end - 1, s[end - 1]];
}

/**
 * Splits text into whole orthographic words without breaking internal apostrophes.
 * Offsets are UTF-16 code units matching JavaScript string slices.
 */
export function splitOrthWords(text: string): OrthWord[] {
  const out: OrthWord[] = [];
  const len = text.length;
  let i = 0;

  while (i < len) {
    const cp = text.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    if (/\s/u.test(ch)) {
      i += ch.length;
      continue;
    }
    const start = i;
    while (i < len) {
      const c2 = String.fromCodePoint(text.codePointAt(i)!);
      if (/\s/u.test(c2)) break;
      i += c2.length;
    }
    const chunk = text.slice(start, i);
    const isUrl =
      chunk.startsWith("http://") ||
      chunk.startsWith("https://") ||
      chunk.startsWith("www.");
    const isCliFlag =
      chunk.startsWith("--") && chunk.length > 2 && isAsciiAlnum(chunk.charCodeAt(2));

    let preEnd = 0;
    let sufStart = chunk.length;
    if (!isUrl) {
      let ci = 0;
      while (ci < chunk.length) {
        const c = String.fromCodePoint(chunk.codePointAt(ci)!);
        if (isCliFlag && c === "-") break;
        if (LEADING_PUNCT.has(c)) {
          ci += c.length;
          preEnd = ci;
        } else {
          break;
        }
      }
      const tail = chunk.slice(preEnd);
      let endRel = tail.length;
      const keepDot = KEEP_DOT_ABBR.has(tail.toLowerCase());
      const hasLeadingSingleQuote =
        chunk.slice(0, preEnd).includes("'") || chunk.slice(0, preEnd).includes("‘");
      while (endRel > 0) {
        const [prevIdx, c] = charEndBefore(tail, endRel);
        if (c === "." && keepDot && endRel === tail.length) break;
        if (
          isApos(c) &&
          !hasLeadingSingleQuote &&
          isColloquialInApos(tail.slice(0, endRel))
        ) {
          break;
        }
        if (TRAILING_PUNCT.has(c)) {
          endRel = prevIdx;
        } else {
          break;
        }
      }
      sufStart = preEnd + endRel;
    }

    const pushWord = (relStart: number, relEnd: number) => {
      if (relStart >= relEnd) return;
      const s = chunk.slice(relStart, relEnd);
      out.push({
        text: s,
        norm: normOfOrth(s),
        start: start + relStart,
        end: start + relEnd,
      });
    };

    for (let pc = 0; pc < preEnd; ) {
      const c = String.fromCodePoint(chunk.codePointAt(pc)!);
      pushWord(pc, pc + c.length);
      pc += c.length;
    }

    if (preEnd < sufStart) {
      const mid = chunk.slice(preEnd, sufStart);
      if (isUrl || isCliFlag || mid.includes("@")) {
        pushWord(preEnd, sufStart);
      } else {
        let segStart = preEnd;
        for (let mi = 0; mi < mid.length; ) {
          const c = String.fromCodePoint(mid.codePointAt(mi)!);
          const absI = preEnd + mi;
          if (WORD_SEPS.has(c)) {
            if (absI > segStart) pushWord(segStart, absI);
            pushWord(absI, absI + c.length);
            segStart = absI + c.length;
          }
          mi += c.length;
        }
        if (segStart < sufStart) pushWord(segStart, sufStart);
      }
    }

    for (let tc = sufStart; tc < chunk.length; ) {
      const c = String.fromCodePoint(chunk.codePointAt(tc)!);
      pushWord(tc, tc + c.length);
      tc += c.length;
    }
  }
  return out;
}

export function splitSentenceRanges(text: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let segStart = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 0x0a) {
      if (i > segStart && text.slice(segStart, i).trim().length > 0) {
        out.push([segStart, i]);
      }
      segStart = i + 1;
      continue;
    }
    if (
      (ch === 0x2e || ch === 0x21 || ch === 0x3f) &&
      i + 1 < text.length &&
      text.charCodeAt(i + 1) === 0x20
    ) {
      let ws = i;
      while (ws > segStart && isAsciiAlpha(text.charCodeAt(ws - 1))) ws--;
      const abbr = text.slice(ws, i).toLowerCase();
      const isAbbr = SENT_ABBR.has(abbr) || (i - ws === 1 && ch === 0x2e);
      if (!isAbbr) {
        const end = i + 1;
        if (end > segStart && text.slice(segStart, end).trim().length > 0) {
          out.push([segStart, end]);
        }
        segStart = end;
      }
    }
  }
  if (segStart < text.length && text.slice(segStart).trim().length > 0) {
    out.push([segStart, text.length]);
  }
  return out;
}

/** True for code-like, symbol-only, filename, domain, or key=val words that stay plain. */
export function isCodeLikeWord(word: string): boolean {
  if (!HAS_LETTER.test(word)) return true;
  if (word.startsWith("--") && word.length > 2 && isAsciiAlnum(word.charCodeAt(2))) {
    return true;
  }
  if (word.includes("_") && /[A-Za-z0-9]/.test(word)) return true;
  if (word.includes("=") || word.includes("://")) return true;
  const dot = word.lastIndexOf(".");
  if (dot > 0 && dot + 1 < word.length) {
    const ext = word.slice(dot + 1);
    if (
      !CODE_DOT_ABBR.has(word.toLowerCase()) &&
      ext.length >= 2 &&
      ext.length <= 6 &&
      /^[A-Za-z0-9]+$/.test(ext)
    ) {
      return true;
    }
  }
  return false;
}
