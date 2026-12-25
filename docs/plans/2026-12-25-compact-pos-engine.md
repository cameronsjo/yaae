# Compact 10-Tag Orthographic POS Engine

Date: 2026-12-25
Status: In progress

## Summary

Replace `wink-nlp` in Live Preview and Reading View with `ProseTagger`, a synchronous 10-tag orthographic `Tok2Vec` `W8A8` model (`502,348` bytes, `PP10` v1) accelerated by a `523`-byte WebAssembly `simd128` maxout kernel with a pure-JS `Int8Array` fallback.

## Scope

- `src/prose-highlight/pos-weights.ts`: embedded base64 `PP10` weights, `523`-byte WASM `simd128` kernel, `SYMBOLS_MAP`, and Buffer/`atob` base64 decoder.
- `src/prose-highlight/word-split.ts`: equal-UTF-16-length inline Markdown masker, PDF ligature/soft-hyphen offset mapper, whole-word orthographic splitter, `-in'` normalizer, and code-like word filter.
- `src/prose-highlight/prose-tagger.ts`: `ProseTagger` implementing `POSTagger` plus `tagDetailed()` returning weak-verb and contracted-verb metadata.
- `src/prose-highlight/stock-phrases.ts`: shared 77-phrase preset for Custom Word Lists.
- `src/prose-highlight/highlighter-plugin.ts`: switches to `ProseTagger`, masks inline Markdown, projects `highlightContractions` and `spotlightWeakVerbs` at decoration emit time.
- `src/prose-highlight/reading-view.ts`: switches to `ProseTagger`, concatenates `Text` nodes per block with a shared `LineTagCache`, and keeps `buildSpans()` backward-compatible.
- `src/prose-highlight/settings-tab.ts`, `src/types.ts`, `styles.css`: adds both opt-in toggles (default off), weak-verb CSS rule (suppressed in print/PDF), and `"+ Stock Phrases Preset"`.
- `CHANGELOG.md` and tests (`tests/prose-tagger.test.ts`, updated structural checks in `tests/wink-tagger.test.ts` and spy in `tests/highlighter-editor.test.ts`).

## Deferred Follow-Ups

- Remove `wink-nlp` and `wink-eng-lite-web-model` from `package.json` after on-phone verification of the mobile gate (`#32`).
- Offline teacher distillation and optional zombie-noun / prose-pulse statistics.
