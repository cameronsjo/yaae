import { describe, it, expect, vi, afterEach } from "vitest";
import { proseSampleLines, expectTagContract } from "./fixtures/prose-sample";
import {
  ProseTagger,
  TAG_VERB_BE,
  TAG_VERB_CONTRACTED,
  isWasmSimdActive,
} from "../src/prose-highlight/prose-tagger";
import { STOCK_PHRASES_LIST } from "../src/prose-highlight/stock-phrases";
import {
  buildSpans,
  createReadingViewPostProcessor,
} from "../src/prose-highlight/reading-view";
import {
  DEFAULT_PROSE_HIGHLIGHT_SETTINGS,
  type ProseHighlightSettings,
} from "../src/types";

const fixtureLines = proseSampleLines();

afterEach(() => {
  delete (globalThis as Record<string, unknown>).document;
  delete (globalThis as Record<string, unknown>).NodeFilter;
});

describe("ProseTagger", () => {
  const tagger = new ProseTagger();

  it("activates the synchronous WASM simd128 kernel", () => {
    expect(isWasmSimdActive()).toBe(true);
  });

  it("returns empty array for empty or whitespace input", () => {
    expect(tagger.tag("")).toEqual([]);
    expect(tagger.tag("   \t\n  ")).toEqual([]);
    expect(tagger.tagDetailed("")).toEqual([]);
  });

  it.each(fixtureLines.map((line, i) => [i, line] as const))(
    "line %i: tags are lossless, sorted, and non-overlapping",
    (_i, line) => {
      expectTagContract(line, tagger.tag(line));
    },
  );

  it("tags a substantial share of the fixture corpus", () => {
    const total = fixtureLines.reduce((n, line) => n + tagger.tag(line).length, 0);
    expect(total).toBeGreaterThan(fixtureLines.length);
  });

  it("keeps contractions, possessives, colloquial -in', and Title Case whole", () => {
    const bel = tagger.tagDetailed("Don't Stop Believin'");
    expect(bel.map((t) => [t.text, t.pos])).toEqual([
      ["Don't", "verb"],
      ["Stop", "verb"],
      ["Believin'", "verb"],
    ]);

    const ain = tagger.tagDetailed("You Ain't Got Nuthin");
    expect(ain.find((t) => t.text === "Ain't")?.isWeakVerb).toBe(true);
    expect(ain.find((t) => t.text === "Got")?.pos).toBe("verb");

    const title = tagger.tagDetailed("Beautiful Disaster");
    expect(title.map((t) => [t.text, t.pos])).toEqual([
      ["Beautiful", "adjective"],
      ["Disaster", "noun"],
    ]);

    const its = tagger.tagDetailed("The tree lost its leaves.");
    expect(its.some((t) => t.text === "its")).toBe(false);

    const mix = tagger.tagDetailed("I'm sure she's ready and let's visit the dog's house.");
    expect(mix.find((t) => t.text === "I'm")?.tag10).toBe(TAG_VERB_CONTRACTED);
    expect(mix.find((t) => t.text === "she's")?.tag10).toBe(TAG_VERB_CONTRACTED);
    expect(mix.find((t) => t.text === "let's")?.pos).toBe("verb");
    expect(mix.find((t) => t.text === "let's")?.isContractedVerb).toBe(false);
    expect(mix.find((t) => t.text === "dog's")?.pos).toBe("noun");
  });

  it("hides pronoun contractions in Mode A and exposes them in Mode B", () => {
    const line = "I'm sure it's working and they're running, so don't stop.";
    const modeA = tagger.tag(line);
    expect(modeA.some((t) => t.text === "I'm")).toBe(false);
    expect(modeA.some((t) => t.text === "it's")).toBe(false);
    expect(modeA.some((t) => t.text === "they're")).toBe(false);
    expect(modeA.some((t) => t.text === "don't" && t.pos === "verb")).toBe(true);

    const detailed = tagger.tagDetailed(line);
    const baseSettings = { categories: DEFAULT_PROSE_HIGHLIGHT_SETTINGS.categories };
    const spansA = buildSpans(detailed, [], { ...baseSettings, highlightContractions: false });
    const spansB = buildSpans(detailed, [], { ...baseSettings, highlightContractions: true });
    expect(spansA.some((s) => line.slice(s.start, s.end) === "I'm")).toBe(false);
    expect(spansB.some((s) => line.slice(s.start, s.end) === "I'm" && s.cssClass === "yaae-pos-verb")).toBe(true);
  });

  it("marks weak 'be' verbs and spotlights them only when enabled", () => {
    const line = "The plan is ready and the team ships fast.";
    const detailed = tagger.tagDetailed(line);
    const isTag = detailed.find((t) => t.text === "is");
    expect(isTag?.tag10).toBe(TAG_VERB_BE);
    expect(isTag?.isWeakVerb).toBe(true);

    const baseSettings = { categories: DEFAULT_PROSE_HIGHLIGHT_SETTINGS.categories };
    const plain = buildSpans(detailed, [], { ...baseSettings, spotlightWeakVerbs: false });
    const spotlight = buildSpans(detailed, [], { ...baseSettings, spotlightWeakVerbs: true });
    expect(plain.find((s) => line.slice(s.start, s.end) === "is")?.cssClass).toBe("yaae-pos-verb");
    expect(spotlight.find((s) => line.slice(s.start, s.end) === "is")?.cssClass).toBe(
      "yaae-pos-verb yaae-pos-weak-verb",
    );
  });

  it("preserves full-word spans across ligatures, soft hyphens, and emoji", () => {
    const lig = "The ﬁne ﬂowers care\u00ADfully bloom.";
    const tags = tagger.tag(lig);
    expectTagContract(lig, tags);
    expect(tags.map((t) => t.text)).toContain("ﬁne");
    expect(tags.map((t) => t.text)).toContain("ﬂowers");
    expect(tags.map((t) => t.text)).toContain("care\u00ADfully");

    const emo = "😀 café owners write the final plan.";
    const emoTags = tagger.tag(emo);
    expectTagContract(emo, emoTags);
    expect(emoTags.map((t) => t.text)).toContain("owners");
    expect(emoTags.map((t) => t.text)).toContain("write");
  });

  it("masks inline Markdown links, wikilinks, code, and URLs in Live Preview", () => {
    const line = "Click to [open](https://example.com) the [[Vault Page|wooden door]] using `cfg_key`.";
    const tags = tagger.tagDetailed(line, { maskMarkdown: true });
    expect(tags.find((t) => t.text === "open")?.pos).toBe("verb");
    expect(tags.some((t) => t.text === "Vault")).toBe(false);
    expect(tags.some((t) => t.text === "Page")).toBe(false);
    expect(tags.some((t) => t.text === "cfg_key")).toBe(false);
    expect(tags.some((t) => t.text.includes("example"))).toBe(false);
    expect(tags.find((t) => t.text === "wooden")).toBeDefined();
    expect(tags.find((t) => t.text === "door")?.pos).toBe("noun");
    expect(tagger.tagDetailed("Click to [open](https://example.com) the [[Main Page|running fast]].", { maskMarkdown: true }).find((t) => t.text === "running")?.pos).toBe("verb");
  });

  it("masks image resize dimension embeds while keeping descriptive alt text", () => {
    const sized = "Check ![[diagram.png|300x200]] for details.";
    const sizedTags = tagger.tagDetailed(sized, { maskMarkdown: true });
    expect(sizedTags.some((t) => t.text === "300x200")).toBe(false);
    expect(sizedTags.some((t) => t.text === "diagram")).toBe(false);
    expect(sizedTags.find((t) => t.text === "details")?.pos).toBe("noun");

    const widthOnly = "See ![[chart.png|400]] above.";
    expect(tagger.tagDetailed(widthOnly, { maskMarkdown: true }).some((t) => t.text === "400")).toBe(false);

    const alt = "Inspect ![[diagram.png|wooden door]] here.";
    const altTags = tagger.tagDetailed(alt, { maskMarkdown: true });
    expect(altTags.some((t) => t.text === "diagram")).toBe(false);
    expect(altTags.find((t) => t.text === "door")?.pos).toBe("noun");
  });

  it("masks optional Markdown link and image titles without masking prose parens", () => {
    const link = 'Click to [open](https://example.com "hidden guide") now.';
    const linkTags = tagger.tagDetailed(link, { maskMarkdown: true });
    expect(linkTags.find((t) => t.text === "open")?.pos).toBe("verb");
    expect(linkTags.some((t) => t.text === "hidden")).toBe(false);
    expect(linkTags.some((t) => t.text === "guide")).toBe(false);

    const img = "See ![chart](diagram.png 'figure title') below.";
    const imgTags = tagger.tagDetailed(img, { maskMarkdown: true });
    expect(imgTags.some((t) => t.text === "diagram")).toBe(false);
    expect(imgTags.some((t) => t.text === "figure")).toBe(false);
    expect(imgTags.some((t) => t.text === "title")).toBe(false);

    const nonLink = "Read [note](plain prose words) carefully.";
    const nonLinkTags = tagger.tagDetailed(nonLink, { maskMarkdown: true });
    expect(nonLinkTags.some((t) => t.text === "words")).toBe(true);
  });

  it("matches WASM simd128 and pure-JS fallback output bit-for-bit", () => {
    const samples = [
      "The quick brown fox quietly jumps, and it is happy.",
      "Don't Stop Believin' — You Ain't Got Nuthin!",
      "I'm sure she's ready and let's visit the dog's house.",
      "Click to [open](https://example.com) the [[Main Page|running fast]].",
      "The ﬁne ﬂowers care\u00ADfully bloom near 😀 café owners.",
    ];
    for (const s of samples) {
      const simd = tagger.tagDetailed(s, { maskMarkdown: true, forceJsFallback: false });
      const js = tagger.tagDetailed(s, { maskMarkdown: true, forceJsFallback: true });
      expect(js).toEqual(simd);
    }
  });

  it("warms once and tags subsequent lines quickly", () => {
    new ProseTagger().tag("warmup");
    const start = performance.now();
    for (let i = 0; i < 20; i++) {
      new ProseTagger().tag("The quick fox jumps");
    }
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe("Reading View block-level context", () => {
  type FakeFrag = { children: Array<{ className?: string; textContent: string }> };
  type FakeNode = {
    nodeType: number;
    tagName?: string;
    textContent?: string;
    parentElement: { closest: (sel: string) => unknown };
    parentNode?: { replaceChild: ReturnType<typeof vi.fn> };
    matches?: (sel: string) => boolean;
    children?: FakeNode[];
  };

  function runProcessor(
    stream: FakeNode[],
    pEl: HTMLElement,
    overrides: Partial<ProseHighlightSettings> = {},
  ) {
    let filter: { acceptNode: (node: FakeNode) => number } | null = null;
    const flat: Array<{ node: FakeNode; skipSubtree?: boolean }> = stream.map((n) => ({ node: n }));
    let idx = -1;
    const walker = {
      currentNode: null as unknown,
      nextNode() {
        while (++idx < flat.length) {
          const candidate = flat[idx].node;
          const res = filter ? filter.acceptNode(candidate) : 1;
          if (res === 1) {
            this.currentNode = candidate;
            return candidate;
          }
          if (res === 2 && candidate.children?.length) {
            // Skip rejected element descendants
            idx += candidate.children.length;
          }
        }
        return null;
      },
    };
    (globalThis as Record<string, unknown>).document = {
      createTreeWalker: (_root: unknown, _what: number, f: { acceptNode: (node: FakeNode) => number }) => {
        filter = f;
        return walker;
      },
      createDocumentFragment: () => {
        const children: Array<{ className?: string; textContent: string }> = [];
        return {
          children,
          appendChild: (c: { className?: string; textContent: string }) => children.push(c),
        };
      },
      createElement: () => ({ className: "", textContent: "" }),
      createTextNode: (t: string) => ({ textContent: t }),
    };
    (globalThis as Record<string, unknown>).NodeFilter = {
      SHOW_ELEMENT: 1,
      SHOW_TEXT: 4,
      FILTER_ACCEPT: 1,
      FILTER_REJECT: 2,
      FILTER_SKIP: 3,
    };

    const settings: ProseHighlightSettings = {
      ...DEFAULT_PROSE_HIGHLIGHT_SETTINGS,
      enabled: true,
      readingViewEnabled: true,
      ...overrides,
    };
    const proc = createReadingViewPostProcessor({
      settings: { proseHighlight: settings },
    } as Parameters<typeof createReadingViewPostProcessor>[0]);
    proc(pEl, {} as Parameters<typeof proc>[1]);
  }

  function makeText(text: string, pEl: HTMLElement) {
    const replaced: FakeFrag[] = [];
    const parent = { closest: (sel: string) => (sel.includes("p,") ? pEl : null) };
    const node: FakeNode = {
      nodeType: 3,
      textContent: text,
      parentElement: parent,
      parentNode: {
        replaceChild: vi.fn((frag: FakeFrag) => {
          replaced.push(frag);
        }),
      },
    };
    return { node, replaced };
  }

  function makeSkippedEl(tagName: string, pEl: HTMLElement, innerText?: string): FakeNode {
    const parent = { closest: (sel: string) => (sel.includes("p,") ? pEl : null) };
    const kids: FakeNode[] = innerText ? [makeText(innerText, pEl).node] : [];
    return {
      nodeType: 1,
      tagName: tagName.toUpperCase(),
      parentElement: parent,
      closest: (sel: string) => (sel.includes("p,") ? pEl : null),
      matches: (sel: string) => sel.split(",").map((s) => s.trim()).includes(tagName.toLowerCase()),
      children: kids,
    } as unknown as FakeNode;
  }

  it("keeps POS context across inline link text nodes in the same paragraph", () => {
    const pEl = {} as HTMLElement;
    const n1 = makeText("Click to ", pEl);
    const n2 = makeText("open", pEl);
    const n3 = makeText(" the document.", pEl);
    runProcessor([n1.node, n2.node, n3.node], pEl);

    expect(n2.replaced).toHaveLength(1);
    expect(n2.replaced[0].children).toContainEqual({
      className: "yaae-pos-verb",
      textContent: "open",
    });
  });

  it("keeps <a>dog</a>'s and <em>can</em>'t whole and separates Use<code>x</code>bar", () => {
    const pEl = {} as HTMLElement;
    const d1 = makeText("The ", pEl);
    const d2 = makeText("dog", pEl);
    const d3 = makeText("'s tail.", pEl);
    runProcessor([d1.node, d2.node, d3.node], pEl);
    // Possessive 's stays attached to "dog", never split into a bogus "s" noun.
    expect(d3.replaced[0]?.children.some((c) => c.className === "yaae-pos-noun" && c.textContent === "s")).toBeFalsy();

    const c1 = makeText("I ", pEl);
    const c2 = makeText("can", pEl);
    const c3 = makeText("'t go.", pEl);
    runProcessor([c1.node, c2.node, c3.node], pEl);
    expect(c2.replaced[0]?.children).toContainEqual({
      className: "yaae-pos-verb",
      textContent: "can",
    });
    expect(c3.replaced[0]?.children).toContainEqual({
      className: "yaae-pos-verb",
      textContent: "'t",
    });

    const u1 = makeText("Use", pEl);
    const codeEl = makeSkippedEl("code", pEl, "x");
    const u2 = makeText("bar", pEl);
    runProcessor([u1.node, codeEl, codeEl.children![0], u2.node], pEl);
    // Inserted space prevents "Use" and "bar" from fusing into "Usebar".
    expect(u1.replaced[0]?.children).toContainEqual({
      className: "yaae-pos-verb",
      textContent: "Use",
    });
    expect(u2.replaced[0]?.children.some((c) => c.textContent === "bar")).toBe(true);
  });

  it("highlights custom phrases spanning multiple inline text nodes", () => {
    const pEl = {} as HTMLElement;
    const n1 = makeText("We ", pEl);
    const n2 = makeText("delve", pEl);
    const n3 = makeText(" into details.", pEl);
    runProcessor([n1.node, n2.node, n3.node], pEl, {
      customWordLists: [
        {
          name: "stock",
          words: ["delve into"],
          color: "#ff0000",
          enabled: true,
          caseSensitive: false,
        },
      ],
    });
    expect(n2.replaced[0]?.children).toContainEqual({
      className: "yaae-list-stock",
      textContent: "delve",
    });
    expect(n3.replaced[0]?.children).toContainEqual({
      className: "yaae-list-stock",
      textContent: " into",
    });
  });

  it("does not join text across an intervening nested block", () => {
    const outerLi = {} as HTMLElement;
    const nestedLiObj = {} as HTMLElement;
    const makeBlockText = (text: string, block: HTMLElement) => {
      const replaced: FakeFrag[] = [];
      const parent = { closest: (sel: string) => (sel.includes("li") ? block : null) };
      const node: FakeNode = {
        nodeType: 3,
        textContent: text,
        parentElement: parent,
        parentNode: {
          replaceChild: vi.fn((frag: FakeFrag) => {
            replaced.push(frag);
          }),
        },
      };
      return { node, replaced };
    };
    const nestedLi: FakeNode = {
      nodeType: 1,
      tagName: "LI",
      parentElement: { closest: () => outerLi },
      matches: (sel: string) => sel.split(",").map((s) => s.trim()).includes("li"),
    };
    const n1 = makeBlockText("delve ", outerLi);
    const n2 = makeBlockText("other", nestedLiObj);
    const n3 = makeBlockText("into", outerLi);
    runProcessor([n1.node, nestedLi, n2.node, n3.node], outerLi, {
      customWordLists: [
        {
          name: "stock",
          words: ["delve into"],
          color: "#ff0000",
          enabled: true,
          caseSensitive: false,
        },
      ],
    });
    expect(n1.replaced.flatMap((f) => f.children).some((c) => c.className === "yaae-list-stock")).toBe(false);
    expect(n3.replaced.flatMap((f) => f.children).some((c) => c.className === "yaae-list-stock")).toBe(false);
  });
});

describe("Stock Phrases Preset", () => {
  it("contains all 80 phrases mirrored from Astrolabe", () => {
    expect(STOCK_PHRASES_LIST.length).toBe(80);
    expect(STOCK_PHRASES_LIST).toContain("delve into");
    expect(STOCK_PHRASES_LIST).toContain("at the end of the day");
    expect(new Set(STOCK_PHRASES_LIST).size).toBe(STOCK_PHRASES_LIST.length);
  });
});
