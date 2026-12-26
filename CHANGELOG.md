# Changelog

## [0.1.6](https://github.com/cameronsjo/yaae/compare/0.1.5...0.1.6) (2026-12-25)


### Features

* **prose-highlight:** replace wink-nlp with compact 10-tag Tok2Vec engine ([00065b8](https://github.com/cameronsjo/yaae/commit/00065b88686bfc1ffbe46cfb87e161e5576b47c9))


### Bug Fixes

* **prose-highlight:** check full overlap, nested blocks, and link titles ([383a2c8](https://github.com/cameronsjo/yaae/commit/383a2c80aa83c94a248acaddfc2218642fd50ce1))
* **reading-view:** preserve inline boundaries and cross-node phrase spans ([b4579db](https://github.com/cameronsjo/yaae/commit/b4579dbeae10dc45296d898a4b8bab54ed8e4d67))

## [0.1.5](https://github.com/cameronsjo/yaae/compare/0.1.4...0.1.5) (2026-12-24)


### Bug Fixes

* **deps:** pin vite to 7.3.8 or later for a critical advisory ([07d9bea](https://github.com/cameronsjo/yaae/commit/07d9bea368792c0a799a7bedbd244ad5c0665427))
* **deps:** refresh the pnpm lockfile within existing ranges ([ead1ff8](https://github.com/cameronsjo/yaae/commit/ead1ff8a262417903def83008d3dfa6e340fdb88))
* **deps:** refresh the pnpm lockfile within existing ranges ([021d943](https://github.com/cameronsjo/yaae/commit/021d9435417ad0b298bb1d18253e1bc77fec0a01))
* **deps:** update vite to clear its critical advisory ([9f29ea3](https://github.com/cameronsjo/yaae/commit/9f29ea361b5b155248ffd46083d665a983a7e21e))

## [0.1.4](https://github.com/cameronsjo/yaae/compare/0.1.3...0.1.4) (2026-12-10)


### Bug Fixes

* **schemas:** migrate to zod 4 (prefault for object defaults, string issue code) ([9f7aa15](https://github.com/cameronsjo/yaae/commit/9f7aa152f12ae793dae79733cd1708f9deddccea))

## [0.1.3](https://github.com/cameronsjo/yaae/compare/0.1.2...0.1.3) (2026-10-31)


### Bug Fixes

* hide heading gutter on phones; relabel dimming toggle ([f93bdee](https://github.com/cameronsjo/yaae/commit/f93bdee679db4aba644429cd5667954cf33e607a))
* hide heading gutter on phones; relabel dimming toggle ([56b7218](https://github.com/cameronsjo/yaae/commit/56b72183ff7d94a2394bd5cb5037b1612eeaefb8))

## [0.1.2](https://github.com/cameronsjo/yaae/compare/0.1.1...0.1.2) (2026-10-15)


### Bug Fixes

* address prose highlight review findings ([cdd1c04](https://github.com/cameronsjo/yaae/commit/cdd1c040a36276c619123d95d6f3cecd04a31350))
* **prose-highlight:** enforce scorer baselines and skip ligature fragments ([f5ef15e](https://github.com/cameronsjo/yaae/commit/f5ef15e99c5577773f705dbaaba9e1f28cc13aba))
* **prose-highlight:** verify editor updates and correct bake-off scoring ([d860bd5](https://github.com/cameronsjo/yaae/commit/d860bd58eacce22b421c87279158c0ce6d23aeaf))
* **test:** normalize scorer fixture terminal newline ([c933556](https://github.com/cameronsjo/yaae/commit/c9335562ad47413ae870c88e131974eb4e6ab681))
* **tooling:** reject incomplete validation evidence ([abd1b23](https://github.com/cameronsjo/yaae/commit/abd1b23475036d611940f58886755b0787a5837a))

## [Unreleased]

### Added

* **prose-highlight:** add opt-in toggles to color pronoun contractions (`I'm`, `it's`, `they're`) whole as verbs and spotlight weak `be` verbs with dotted underlines and adjustable opacity, both off by default
* **prose-highlight:** add a one-click **+ Stock Phrases Preset** button under Custom Word Lists with the 80 worn and AI-favored phrases shared with Astrolabe

### Fixed

* **guttered-headings:** hide the heading gutter on phones (`Platform.isPhone`) so it no longer eats the left margin; heading `#` markers stay inline as when the setting is off. Tablets and desktop keep the gutter
* **status-bar:** relabel the dimming toggle from `Syntax: Off`/`Syntax: Dim` to `Dimming: Off`/`Dimming: On` (also the command name, settings label, and tooltip), so it is not mistaken for prose highlighting. Setting keys and command ids are unchanged
* **prose-highlight:** avoid highlighting word fragments split from typographic ligatures such as `ﬁne` and `ﬂow`

### Changed

* **prose-highlight:** replace wink-nlp in editor and reading view with a compact 10-tag orthographic Tok2Vec W8A8 tagger (`ProseTagger`, 502 KB weights plus a 523-byte WASM simd128 kernel with pure-JS fallback) that keeps contractions and colloquial `-in'` words whole, masks inline Markdown in Live Preview, and concatenates Reading View block text nodes so inline formatting preserves context
* **prose-highlight:** cache tags by line content so Enter, paste and undo preserve unchanged lines, applying code/heading exclusions when decorations are emitted
* **build:** minify the production plugin bundle and verify benchmark-only dependencies stay out of it

* **ci:** releases are stable again: release-please no longer cuts prereleases, and the manual `Promote to Stable` workflow is removed; the per-push BRAT `beta` release stays
* **ci:** the release PR is opened with the Forge Bellows App token so CI runs on it, and a nightly `ship.yml` gate verifies and merges it; `versions.json` now changes inside the release PR instead of by a post-release push to `main`; build and publish run in separate jobs; every action in the release workflows is pinned by SHA

## [0.1.1](https://github.com/cameronsjo/yaae/compare/0.1.0...0.1.1) (2026-09-19)


### Features

* add CLAUDE.md and Claude Code project settings ([c790a9d](https://github.com/cameronsjo/yaae/commit/c790a9decd91cf2507c8ab54270c99fab3f759c4))
* add custom classification print CSS and plain links for PDF ([489daf7](https://github.com/cameronsjo/yaae/commit/489daf71ccbb56923fd3f6b69620f0715a4b33d1))
* add Doc Forge monorepo with schemas, print-styles, and plugin integration ([ba238f7](https://github.com/cameronsjo/yaae/commit/ba238f72cc43730c87f35e3658a037b602097e76))
* add OpenSpec setup and ia-writer-readability change spec ([2d4e5c5](https://github.com/cameronsjo/yaae/commit/2d4e5c514a22e41295f7720045c981c00199fa67))
* add PageChromeManager for [@page](https://github.com/page) margin box generation ([432b186](https://github.com/cameronsjo/yaae/commit/432b1861e517be2caa037ada90cecc9a06c8f72a)), closes [#15](https://github.com/cameronsjo/yaae/issues/15)
* add status bar toggles and custom classifications ([a658a95](https://github.com/cameronsjo/yaae/commit/a658a95982c7f52253013745a12c1e9d589d69f2))
* add Style Settings integration and CSS custom properties ([56d796b](https://github.com/cameronsjo/yaae/commit/56d796b063f00aba89e7966b8a12baca785b3621))
* **ci:** default to beta releases, add stable promotion workflow ([607fa96](https://github.com/cameronsjo/yaae/commit/607fa966e952e0ac4279fb354b4d539c55733983))
* document management, PDF export, and print CSS configurability ([856eb7f](https://github.com/cameronsjo/yaae/commit/856eb7f2f70e944754b1ad4e948c36172eeb3624))
* **document:** automatic TOC updates for opted-in notes ([#36](https://github.com/cameronsjo/yaae/issues/36)) ([5517c90](https://github.com/cameronsjo/yaae/commit/5517c902e2e013dd8661f8be4aecefcce7f5296a))
* implement iA Writer-style prose syntax highlighting ([43f4065](https://github.com/cameronsjo/yaae/commit/43f40651addb8e759ff8e8e1f8d4baf0ecd56c94))
* implement iA Writer-style readability features ([56555b5](https://github.com/cameronsjo/yaae/commit/56555b5312bfb7b0a5242e5ffcf8531a48f14135))
* implement PDF export toggles with links enum migration ([9b95f94](https://github.com/cameronsjo/yaae/commit/9b95f94b098ad2635962d223439b83ad56d4d1c4))
* implement remaining maintenance pass items ([31c2418](https://github.com/cameronsjo/yaae/commit/31c2418db71c161f918f292de5579941d8bce0ba))
* migrate print chrome to [@page](https://github.com/page) margin boxes ([36cc2dc](https://github.com/cameronsjo/yaae/commit/36cc2dc282ab4752b2b853d36e2c57816bca1e7d))
* **pdf:** add signature block toggle for formal document sign-off ([f872726](https://github.com/cameronsjo/yaae/commit/f8727269fb2bc5202f7c7bf37cf003e799413194))
* **pdf:** add stripped links, defanged links, and signature block ([6205522](https://github.com/cameronsjo/yaae/commit/6205522f8bb1078c26cedc358fdfa93971d3a415))
* **pdf:** implement stripped links MarkdownPostProcessor ([ceffb17](https://github.com/cameronsjo/yaae/commit/ceffb17006b2688bc59cd44afec439b483eb2de6))
* **pdf:** make watermark text and line height configurable ([9e41082](https://github.com/cameronsjo/yaae/commit/9e410823789edd63d9d849b532199f8bf06662df))
* **pdf:** runtime-inject the print pipeline — live Style Settings knobs, Chrome&lt;131 fallback, no frontmatter writes ([#41](https://github.com/cameronsjo/yaae/issues/41)) ([dddc6ff](https://github.com/cameronsjo/yaae/commit/dddc6ff0c33cdea5513cc70eb7d0ea7ab3f8c6ff))
* **print-css:** convert all hardcoded values to CSS custom properties ([4a22e53](https://github.com/cameronsjo/yaae/commit/4a22e531e3f6ad7f22ad2c25efabf10ac415cfda))
* **prose-highlight:** skip headings by default + retire the volatile POS migration ([#42](https://github.com/cameronsjo/yaae/issues/42)) ([4858e20](https://github.com/cameronsjo/yaae/commit/4858e20dc06c1caef109ad31a75ac59687fcac22))
* scaffold Obsidian plugin project ([3d72081](https://github.com/cameronsjo/yaae/commit/3d720811dc36fcdbe84979613a46b93f3da93130))
* scaffold Obsidian plugin project ([314232b](https://github.com/cameronsjo/yaae/commit/314232b4979ea5998ef683ffd0a275e07ec2753f))
* **settings:** add collapsible accordion sections to settings tabs ([94c8a93](https://github.com/cameronsjo/yaae/commit/94c8a93aaf527dd70af3558e2c4e2f75ee453915))
* split settings into tabbed panels with About page ([e39d3cf](https://github.com/cameronsjo/yaae/commit/e39d3cf4f107c8b0b5b940f165440769a5af6ef0))
* **styles:** add CSS custom property defaults and Style Settings block ([f4c1e61](https://github.com/cameronsjo/yaae/commit/f4c1e61bd900f4b0947029b36392d2e2febb5a84))
* **theming:** layered light/dark variables, extensibility, plus 36 fixes from 8-agent bug hunt ([#30](https://github.com/cameronsjo/yaae/issues/30)) ([ed7fad4](https://github.com/cameronsjo/yaae/commit/ed7fad417711cfa5d6279844691452b26a11b750))
* wire PageChromeManager into plugin lifecycle ([a52da2c](https://github.com/cameronsjo/yaae/commit/a52da2c8a06c9023fdb071853e0077533db299be))


### Bug Fixes

* address CodeRabbit review findings across 11 files ([5e8bbf1](https://github.com/cameronsjo/yaae/commit/5e8bbf11c41b5dd20dce07834b3dcd48ea82590b))
* address CodeRabbit review findings on PR [#9](https://github.com/cameronsjo/yaae/issues/9) ([ffcd644](https://github.com/cameronsjo/yaae/commit/ffcd64411f74cee9de6be88b7008924b0d0e1b8d))
* address review findings (round 1) ([5173318](https://github.com/cameronsjo/yaae/commit/517331816611d54341e45c2891d51c77df3781d0))
* cache compartment contents and stop re-rendering unchanged leaves ([cc0b59e](https://github.com/cameronsjo/yaae/commit/cc0b59ef0457e76aacf8f8dd2a57f959c0632b11))
* **ci:** add packageManager field for pnpm/action-setup ([f9a6aa2](https://github.com/cameronsjo/yaae/commit/f9a6aa2fd2dc922d6198b6882c9c93d98f4400b7))
* **ci:** support optional PAT for release-please PR creation ([0182621](https://github.com/cameronsjo/yaae/commit/01826210116a9cd9f10ff8c2d695c2c4918662e5))
* **ci:** use pnpm instead of npm in all GitHub Actions workflows ([0e0d604](https://github.com/cameronsjo/yaae/commit/0e0d6045f6e69a3d0595310e531694b341173a92))
* **css:** correct suppress rules, add fallbacks, remove dead code ([db43d81](https://github.com/cameronsjo/yaae/commit/db43d81d8e780c26c5e216e6f05a23564cd13c04))
* decouple PDF classification from reading view banner, use cssclasses ([88769c7](https://github.com/cameronsjo/yaae/commit/88769c7f94f1965bf62eee741188fa5d0a77e6dd))
* dim blank lines in focus mode ([5034a64](https://github.com/cameronsjo/yaae/commit/5034a649016af6b5f6132d825f9e8111f3242e19))
* disable typewriter scroll, fix H6 gutter wrap ([d88e136](https://github.com/cameronsjo/yaae/commit/d88e136afdc7d9b2133144e8395353b88cec86be))
* exclude table headers from prose highlighting, merge cssclasses ([cfc4197](https://github.com/cameronsjo/yaae/commit/cfc4197f0ed7932daef788d38c953b593a04b820))
* fully XML-escape fontFamily in watermark SVG ([81e61fc](https://github.com/cameronsjo/yaae/commit/81e61fca20f4950555e08e1fa2162d87b345fcc7))
* **guttered-headings:** render in real CM6 gutter so themes can't trap markers ([d726416](https://github.com/cameronsjo/yaae/commit/d726416a910c5178c67caee887e9fbdca5e3a5b6))
* merge cssclasses, simplify watermark presets to opacity-only ramp ([fe85d25](https://github.com/cameronsjo/yaae/commit/fe85d2527b01c17fd65533e806edd6ca212836e9))
* **mobile:** responsive gutter width + prose-highlight error capture ([#37](https://github.com/cameronsjo/yaae/issues/37)) ([b6acefc](https://github.com/cameronsjo/yaae/commit/b6acefc132949bf9f9e3cd92146bd4b8a71c2171))
* **pdf:** export.pdf.theme drives body bg/text — default light is true B&W ([#35](https://github.com/cameronsjo/yaae/issues/35)) ([eed1cc0](https://github.com/cameronsjo/yaae/commit/eed1cc0d3b2bc1df61c6941bd6b831b93d214589))
* **pdf:** wire pageNumbers toggle and heading scale variable ([cfb4ae7](https://github.com/cameronsjo/yaae/commit/cfb4ae70a777516fcda5540a156d22c2fa3c989f))
* prevent content from overflowing off printed page ([ea227f6](https://github.com/cameronsjo/yaae/commit/ea227f6e4c4c8bf58bdae5d34d38a35dc456638f))
* print CSS overlap, signature-block guard, and watermark font ([77d9a7c](https://github.com/cameronsjo/yaae/commit/77d9a7cb634ce99e626d35be07445502effe0a15))
* print CSS overlap, signature-block guard, and watermark font ([9946112](https://github.com/cameronsjo/yaae/commit/9946112cf7127f9ea46f028cab6d48a50afc5b19))
* **prose-highlight:** disable on mobile pending root-cause fix ([#32](https://github.com/cameronsjo/yaae/issues/32)) ([#34](https://github.com/cameronsjo/yaae/issues/34)) ([8f99c3b](https://github.com/cameronsjo/yaae/commit/8f99c3be5052be809be9dbc9051a21ace73fcf5c))
* **prose-highlight:** rebuild decorations on parse progress so code blocks stay clean ([#31](https://github.com/cameronsjo/yaae/issues/31)) ([e9b9f28](https://github.com/cameronsjo/yaae/commit/e9b9f280267a2758a99c9ed2f52423e672fa81eb))
* reapply CM6 settings to editors opened after a toggle ([6414175](https://github.com/cameronsjo/yaae/commit/64141757a6cd096a6fa1dde2ee25d5bcbbd982da))
* reapply CM6 settings to editors opened after a toggle ([9b3f618](https://github.com/cameronsjo/yaae/commit/9b3f6187c788d27268df3cc5525e71bfa8d01bc3)), closes [#53](https://github.com/cameronsjo/yaae/issues/53)
* remove dead updateColors/updateListColors methods from POSStyleManager ([217cd49](https://github.com/cameronsjo/yaae/commit/217cd49bdbb9484bce850c22f1fff04a12b872d2))
* restore green CI and make the structural tests able to fail ([4de8edc](https://github.com/cameronsjo/yaae/commit/4de8edc5dda50461d56528b9bc5fad32f99af8d1))
* restore typecheck script and dependencies after merge ([a911de4](https://github.com/cameronsjo/yaae/commit/a911de48046cdbd658e1f1ca67a33e4e5d943aa2))
* restore TypeScript validation gate ([8c99694](https://github.com/cameronsjo/yaae/commit/8c996948408a5a034cffecb0be634abb6f8656af))
* scope guttered headings to Source Mode, add missing created dates ([8794ac0](https://github.com/cameronsjo/yaae/commit/8794ac037f4536d7cd56af1d93ab3c01d6c6bcfd))
* scope the compartment caches to the instance and fail open on file-open ([12e4eb6](https://github.com/cameronsjo/yaae/commit/12e4eb61ec0f5de5840e45510d6c4062d60bd74d))
* **scripts:** harden the mutation sweep against interruption and staleness ([6bea245](https://github.com/cameronsjo/yaae/commit/6bea245eafbb5045a4c90397081c932cedf53f4f))
* **scripts:** resolve the repo from the script, not the caller's cwd ([58139d0](https://github.com/cameronsjo/yaae/commit/58139d0d71e5ea9f37ada10c6866b4cdbd390fe5))
* **security:** add CSS string sanitization for injected values ([1a572ee](https://github.com/cameronsjo/yaae/commit/1a572eeb8539d639fbfe6cc70bf37ab5891f57fe))
* **settings:** route nav click through plugin.registerDomEvent ([2349f27](https://github.com/cameronsjo/yaae/commit/2349f27347137a941d3bcb231def3fbda0ef7656))
* sync Zod lineHeight default, guard prototype lookup, add system test ([2e2261e](https://github.com/cameronsjo/yaae/commit/2e2261e1bb6d5389a8251af50397252d7ccedbfb))
* **tests:** restore green CI and make the structural tests able to fail ([555912b](https://github.com/cameronsjo/yaae/commit/555912b190ce7f028da9bf54a7bb7dacf0961807)), closes [#51](https://github.com/cameronsjo/yaae/issues/51)
* use rem units for gutter width to prevent heading font-size scaling ([f7913e1](https://github.com/cameronsjo/yaae/commit/f7913e18b4b6c08e562ed4a0ea2c45dae695affa))
* watermark renders via background-image, disable reading view banner ([e59e192](https://github.com/cameronsjo/yaae/commit/e59e19289991718e188a42ac4082632834830784))
* widen gutter and move padding to .cm-content for guttered headings ([1a18cfb](https://github.com/cameronsjo/yaae/commit/1a18cfb89d237817cc526300168986891bf9120d)), closes [#17](https://github.com/cameronsjo/yaae/issues/17)
* wire header/footer settings to PDF export print CSS ([ee04719](https://github.com/cameronsjo/yaae/commit/ee047197b70458fad714e6145a97218a781776a6))
