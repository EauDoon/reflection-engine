# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- `combine` joins two sittings and renumbers incoming source IDs that clash. `translate-selection` carries your picks into the combined corpus.
- `budget-options` measures the packet without each whole episode. `split-budget` saves one selection from a series that fits a byte limit.
- `review-diff` compares two reviews of the same run. `combine-reviews` recovers independent edits made from a common review.
- `append-observations` records several observations in one new file. `finish-experiment` records an outcome without adding an observation.

### Fixed

- Redaction left part of a listed term readable when it shared words with another listed term. With `Dr Ann` and `Ann Lee`, "Dr Ann Lee" kept "Lee" and gave no warning. Both are now replaced.
- The Studio refused to build a packet when the names list held two spellings that match the same text, such as a name with a straight and a curly apostrophe. They now count as one.

### Changed

- The LLM skill checks a short list of claims against your notes, then writes the answer once. Before, it wrote the whole answer as JSON, retyped every episode into a second file, and wrote the answer again as text.
- When your notes are in a file, the skill checks quotations against that file and not against a retyped copy.
- `skills/reflection-engine/scripts/check.mjs` now reads a claims list and optional notes files, and accepts the list on standard input. It no longer reads `corpus.json` and `report.json`. The command line tools still do.
- The skill's instructions fit in `SKILL.md`, including all 22 questions.

### Removed

- The skill's `references` folder. Replace the whole folder when you update an installed copy.

## [2.0.0] - 2026-12-23

### Added

- The Studio, a single offline page that prepares episodes, builds the packet, checks the reply and records your decisions.
- `check-quotes`, which traces each quotation in a report to a cited source, an uncited source or nothing, and lists source IDs that were never supplied.
- `import-reply`, which extracts and validates the report from a reply that has code fences or surrounding text.
- An installable LLM skill in `skills/reflection-engine`, with its own copy of the check.
- `--version`, and a command list grouped by task.
- Redaction reports terms that matched nothing, that remain with different capitals or accents, or that appear in a source ID, episode or domain.

### Changed

- Text with Unicode tag characters, invisible operators, stray variation selectors, joiners outside emoji and joining scripts, or lone surrogates is now rejected. A corpus that contains them and passed before will fail, and the error gives the code point and position.
- Report and review errors name the question. File errors say what went wrong.
- Bounded edition 1.1 asks for exact quotations in double quotation marks, so they can be checked.

### Fixed

- Redaction missed an accented name when the term and the text stored the accent differently.
- Workflow map links broke when `docs` was served as a site.
- The pull request template showed its YAML header in every new pull request.

### Removed

- The `audits` folder, which held one-time maintenance logs. It remains in the git history.

## [1.2.0] - 2026-11-26

### Added in the offline companion

- Query positional help for an individual command. Invalid invocations now point to the full list.
- Inspect aggregate packet statistics and check the exact byte size against a chosen ceiling before writing.
- Explore the companion’s file handoffs in a local, keyboard- and touch-accessible 3D workflow map, including a printable guide and read-only data view.

### Added

- Explicit NOTICE file crediting upstream author Kevin Rose.
- SECURITY.md describing how to report vulnerabilities privately.
- CONTRIBUTING.md with a brief pull request welcome note.
- This CHANGELOG file.

### Fixed

- `redact` no longer reports success when the pretty-printed corpus exceeds the 1 MiB JSON input limit.
- Markdown run comparison now reports when shared sources or answers were reordered.
- Run comparison now reports when `source_ids` order changes without a source edit.
- Added and removed question rows keep the recorded status and confidence.
- Evidence text, report prose, review notes, and observation notes reject control codes and hidden formatting that can spoof text or bypass literal redaction.
- Run snapshots now copy selected source records instead of sharing them with the caller.
- Custom question selections are copied so later edits do not change the caller's configuration.
- Explicit source selection copies each chosen record so later edits to the input corpus do not change it.
- Merged corpora copy each source so later edits to an input do not change the merged evidence.
- Receipt verification accepts the same SHA-256 digest written in uppercase.
