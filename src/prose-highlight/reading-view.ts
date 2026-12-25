import type { MarkdownPostProcessorContext } from "obsidian";
import type YaaePlugin from "../../main";
import { ProseTagger, type DetailedPOSTag } from "./prose-tagger";
import { LineTagCache } from "./highlighter-plugin";
import { WordListMatcher } from "./word-lists";
import type { POSTag } from "./tagger";
import type { WordListMatch } from "./word-lists";
import type { CustomWordList, POSCategory } from "../types";

/** Elements whose text content should not be processed */
const SKIP_SELECTORS =
  "code, pre, .frontmatter, .metadata-container, th, .math, .MathJax";

/** Heading elements — skipped unless "highlight inside headings" is on (#40). */
const HEADING_SELECTORS = "h1, h2, h3, h4, h5, h6";

/** Nearest block containers for concatenating inline text nodes with context. */
const BLOCK_SELECTORS = "p, li, blockquote, td, dd, figcaption, .callout-content";

/**
 * The `closest()` selector for elements whose text is left unhighlighted.
 * Always excludes code/frontmatter/etc.; adds headings unless the user opted
 * into highlighting inside them.
 */
export function buildSkipSelectors(highlightInsideHeadings: boolean): string {
  return highlightInsideHeadings
    ? SKIP_SELECTORS
    : `${SKIP_SELECTORS}, ${HEADING_SELECTORS}`;
}

/** POS category → CSS class */
const POS_CLASS: Record<POSCategory, string> = {
  adjective: "yaae-pos-adjective",
  noun: "yaae-pos-noun",
  adverb: "yaae-pos-adverb",
  verb: "yaae-pos-verb",
  conjunction: "yaae-pos-conjunction",
};

const WEAK_VERB_CLASS = "yaae-pos-verb yaae-pos-weak-verb";

interface BlockNodeSlice {
  node: Text;
  text: string;
  start: number;
  end: number;
}

interface BlockGroupState {
  blockText: string;
  slices: BlockNodeSlice[];
  pendingSpace: boolean;
}

/**
 * Creates a MarkdownPostProcessor that highlights prose in Reading View.
 * Groups accepted Text nodes by their nearest block ancestor so inline
 * `<a>`/`<em>`/`<strong>` markup does not fragment POS sentence context,
 * caches tags by block text, and wraps matched words in <span> elements.
 */
export function createReadingViewPostProcessor(plugin: YaaePlugin) {
  const tagger = new ProseTagger();
  const listMatcher = new WordListMatcher();
  const blockCache = new LineTagCache(1024);
  let compiledFor: CustomWordList[] | null = null;

  function ensureCompiled(lists: CustomWordList[]): void {
    if (compiledFor === lists) return;
    listMatcher.compile(lists);
    blockCache.clear();
    compiledFor = lists;
  }

  function tagsForBlock(blockText: string) {
    const cached = blockCache.get(blockText);
    if (cached) return cached;
    const tags = {
      posTags: tagger.tagDetailed(blockText),
      listMatches: listMatcher.match(blockText),
    };
    blockCache.set(blockText, tags);
    return tags;
  }

  return (el: HTMLElement, _ctx: MarkdownPostProcessorContext) => {
    const settings = plugin.settings.proseHighlight;
    if (!settings.enabled || !settings.readingViewEnabled) return;

    ensureCompiled(settings.customWordLists);

    const skipSelectors = buildSkipSelectors(
      settings.highlightInsideHeadings ?? false,
    );

    const runs: BlockGroupState[] = [];
    let activeBlock: object | null = null;
    let activeGroup: BlockGroupState | null = null;
    const groupFor = (node: Node): BlockGroupState => {
      const owner =
        node.nodeType === 1 ? (node as Element) : node.parentElement;
      const block =
        (owner?.closest(BLOCK_SELECTORS) as HTMLElement | null) ?? el;
      if (block !== activeBlock || !activeGroup) {
        const group: BlockGroupState = {
          blockText: "",
          slices: [],
          pendingSpace: false,
        };
        runs.push(group);
        activeBlock = block;
        activeGroup = group;
      }
      return activeGroup;
    };

    const walker = document.createTreeWalker(
      el,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      {
        acceptNode(node: Node): number {
          if (node.nodeType === 1) {
            const elem = node as Element;
            if (elem.matches(skipSelectors) || elem.tagName === "BR") {
              const group = groupFor(elem);
              if (group.blockText.length > 0 && !/\s$/.test(group.blockText)) {
                group.pendingSpace = true;
              }
              return NodeFilter.FILTER_REJECT;
            }
            if (elem.matches(BLOCK_SELECTORS)) {
              // Start a fresh contiguous run on any nested block boundary so
              // outer text before and after it is never joined across it.
              activeBlock = elem;
              activeGroup = null;
            }
            return NodeFilter.FILTER_SKIP;
          }
          const textNode = node as Text;
          if (textNode.parentElement?.closest(skipSelectors)) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      },
    );

    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const text = node.textContent || "";
      if (!text) continue;
      const group = groupFor(node);
      if (group.pendingSpace) {
        if (
          group.blockText.length > 0 &&
          !/\s$/.test(group.blockText) &&
          !/^\s/.test(text)
        ) {
          group.blockText += " ";
        }
        group.pendingSpace = false;
      }
      const start = group.blockText.length;
      group.blockText += text;
      if (text.trim()) {
        group.slices.push({
          node,
          text,
          start,
          end: group.blockText.length,
        });
      }
    }

    for (const { blockText, slices } of runs) {
      if (!blockText.trim()) continue;

      const { posTags, listMatches } = tagsForBlock(blockText);
      const allSpans = buildSpans(posTags, listMatches, settings);
      if (allSpans.length === 0) continue;

      for (const slice of slices) {
        const nodeSpans: HighlightSpan[] = [];
        for (const span of allSpans) {
          if (span.end <= slice.start || span.start >= slice.end) continue;
          nodeSpans.push({
            start: Math.max(span.start, slice.start) - slice.start,
            end: Math.min(span.end, slice.end) - slice.start,
            cssClass: span.cssClass,
          });
        }
        if (nodeSpans.length === 0) continue;

        const fragment = document.createDocumentFragment();
        let lastEnd = 0;
        for (const span of nodeSpans) {
          if (span.start > lastEnd) {
            fragment.appendChild(
              document.createTextNode(slice.text.slice(lastEnd, span.start)),
            );
          }
          const spanEl = document.createElement("span");
          spanEl.className = span.cssClass;
          spanEl.textContent = slice.text.slice(span.start, span.end);
          fragment.appendChild(spanEl);
          lastEnd = span.end;
        }
        if (lastEnd < slice.text.length) {
          fragment.appendChild(
            document.createTextNode(slice.text.slice(lastEnd)),
          );
        }
        slice.node.parentNode?.replaceChild(fragment, slice.node);
      }
    }
  };
}

export interface HighlightSpan {
  start: number;
  end: number;
  cssClass: string;
}

type SpanTag = POSTag | DetailedPOSTag;

function isDetailedTag(tag: SpanTag): tag is DetailedPOSTag {
  return "tag10" in tag;
}

/**
 * Merge POS tags and word list matches into non-overlapping spans.
 * Word list matches take precedence over POS tags.
 */
export function buildSpans(
  posTags: SpanTag[],
  listMatches: WordListMatch[],
  settings: {
    categories: Record<POSCategory, { enabled: boolean }>;
    highlightContractions?: boolean;
    spotlightWeakVerbs?: boolean;
  },
): HighlightSpan[] {
  const spans: HighlightSpan[] = [];

  const covered = new Set<number>();
  for (const m of listMatches) {
    spans.push({ start: m.start, end: m.end, cssClass: m.cssClass });
    for (let i = m.start; i < m.end; i++) covered.add(i);
  }

  for (const tag of posTags) {
    if (isDetailedTag(tag) && tag.isContractedVerb && !settings.highlightContractions) {
      continue;
    }
    if (!tag.pos || !settings.categories[tag.pos]?.enabled) continue;

    let overlaps = false;
    for (let p = tag.start; p < tag.end; p++) {
      if (covered.has(p)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    const cssClass =
      isDetailedTag(tag) && tag.isWeakVerb && settings.spotlightWeakVerbs
        ? WEAK_VERB_CLASS
        : POS_CLASS[tag.pos];
    spans.push({
      start: tag.start,
      end: tag.end,
      cssClass,
    });
  }

  spans.sort((a, b) => a.start - b.start);
  return spans;
}
