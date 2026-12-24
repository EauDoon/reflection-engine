# Offline companion reference

Run `node reflection.mjs --help` to see the commands. Arguments are positional; unknown commands, extra arguments, invalid inputs, and existing output files exit with code 1. Success exits with code 0. Errors do not echo source text. No command sends a network request or invokes a model. Keep files in an existing private folder outside this repository.

```sh
node reflection.mjs help <command>
node reflection.mjs packet-stats corpus.json [config.json]
node reflection.mjs check-budget <max-bytes> corpus.json [config.json]
node reflection.mjs budget-options <max-bytes> corpus.json [config.json]
node reflection.mjs split-budget <max-bytes> <batch-number> corpus.json new-selection.json [config.json]
node reflection.mjs validate-corpus corpus.json
node reflection.mjs questions new-questions.json
node reflection.mjs selection-plan corpus.json new-selection.json [config.json]
node reflection.mjs build corpus.json new-packet.md [config.json]
node reflection.mjs redact corpus.json rules.json new-corpus.json
node reflection.mjs preview-redaction corpus.json rules.json new-preview.json
node reflection.mjs receipt packet.md new-receipt.json
node reflection.mjs verify-receipt receipt.json packet.md
node reflection.mjs import-reply reply.txt corpus.json new-report.json [config.json]
node reflection.mjs validate-report report.json corpus.json [config.json]
node reflection.mjs compare before-run.json after-run.json new-comparison.md
node reflection.mjs compare-details before-run.json after-run.json new-diff.json
node reflection.mjs import-text chosen.txt metadata.json new-corpus.json
node reflection.mjs merge new-corpus.json first.json second.json [more-corpora.json]
node reflection.mjs select corpus.json selection.json new-corpus.json
node reflection.mjs inspect corpus.json new-inspection.json
node reflection.mjs preview corpus.json new-preview.json [config.json]
node reflection.mjs draft-report corpus.json new-report.json [config.json]
node reflection.mjs pack-run corpus.json report.json new-run.json [config.json]
node reflection.mjs check-quotes run.json new-quote-check.json
node reflection.mjs review-plan run.json new-review.json
node reflection.mjs evidence-map run.json new-map.json
node reflection.mjs review-gaps run.json review.json new-gaps.json
node reflection.mjs validate-review run.json review.json
node reflection.mjs review-diff run.json before.json after.json new-diff.json
node reflection.mjs combine-reviews run.json base.json left.json right.json new-review.json
node reflection.mjs review-summary run.json review.json new-summary.md
node reflection.mjs export-accepted run.json review.json new-excerpt.md
node reflection.mjs plan-experiment run.json review.json 4 new-experiment.json
node reflection.mjs validate-experiment run.json review.json experiment.json
node reflection.mjs append-observation run.json review.json experiment.json entry.json new-experiment.json
node reflection.mjs review-experiment run.json review.json experiment.json new-summary.md
```

Square brackets indicate an optional argument; do not type them. Use the same configuration for building and report validation. The default is quick mode, all supplied domains, no date limit, Markdown output. To request machine validation, set `format` to `json` before building. Save the assistant's whole reply in a new local file and run `import-reply`, which extracts and validates the JSON report. Then [check its quotations](quote-check.md). A rejected report should be corrected against the original sources, not fixed by raising confidence or adding invented evidence.

Limits: JSON inputs at most 1 MiB and 128 nested containers, 200 sources, 20000 characters per source; receipt inputs at most 8 MiB. JSON files must contain valid UTF-8 and unique keys in every object, including names written using Unicode escapes. Duplicate fields are rejected before configuration or filtering, so an ambiguous domain or exclusion cannot silently take the last value. An optional UTF-8 BOM is accepted. Invalid bytes are rejected instead of being replaced in the evidence. Text with characters that a reader cannot see is rejected with the code point and position: control codes, zero-width and direction marks, Unicode tag characters, stray variation selectors, and joiners outside emoji and the scripts that use them, such as Arabic, Persian and Indic scripts. A large corpus may exceed a provider's context window despite passing local checks. Build a narrower run when necessary. Comparison bundles repeat corpus and report data and share the 1 MiB limit. Split a large run into smaller selected corpora rather than bypassing the bounds.

JSON and receipt packet inputs are opened once and checked as regular files using that descriptor. Reads stop at the respective 1 MiB or 8 MiB limit plus one overflow-detection byte, even if the file grows after its size check. POSIX opens are nonblocking so a FIFO cannot wait indefinitely for a writer. The descriptor closes on success and failure. This bounds ingestion; it does not make a concurrently edited file an immutable snapshot.

### Compare and recover review edits

Use `review-diff` to see what changed between two reviews of one run. It
shows changed decisions, evidence checks added or removed, counterevidence
checks and whether a note changed. It omits note text. Keep this file
private because it contains source IDs.

If two copies of the same review were edited separately, supply the common
original as `base.json` and the edited copies as `left.json` and `right.json`.
`combine-reviews` keeps each decision and its checks together. Identical
edits count once. Changes to different questions can coexist. If both
copies change the same question differently, the command lists conflicting
question numbers and writes nothing. Reconcile those questions by hand
in fresh copies before retrying. All inputs must validate against the same
run. Check the new file with `review-diff` before relying on it.

## Enter several observations or decide later

For notes collected offline, put the same entries used by `append-observation` in one JSON array. Keep them in chronological order. Each entry needs the same start date. A decision that closes a trial belongs on the last entry only.

```sh
node reflection.mjs append-observations run.json review.json experiment.json entries.json observed.json
node reflection.mjs finish-experiment run.json review.json observed.json outcome.json decided.json
```

The first command checks the entire batch before writing one new record. A later invalid entry leaves no partial file. The limit is 30 observations including those already recorded.

Use the second command if you decide after entering your observations. Give it the pending record and a separate outcome such as

```json
{"reviewed":"2026-03-05","decision":"adjust","reason":"Try a shorter session.","alternative":"A schedule change may explain this result."}
```

Use a review date on or after the last observation. Continuing or adjusting requires at least one observation and current acceptance. You can stop a pending plan before it starts, even after withdrawing acceptance. In that case supply the original plan and a `stop` outcome. The saved record preserves what you entered. Neither command carries out an action.

## Bring two sittings together

Use `merge` when the files share one ID system. It stops if the same ID names different material.

Files prepared independently can both start at S1. Use `combine` for those files. It follows the Studio rules, retaining the first file's IDs and keeping identical rows once. When an ID conflicts, incoming sources receive new IDs as needed and the command keeps their episode groups together.

```sh
node reflection.mjs combine existing.json incoming.json combined.json
node reflection.mjs translate-selection existing.json incoming.json incoming-picks.json combined-picks.json
node reflection.mjs select combined.json combined-picks.json selected.json
```

A selection contains IDs only. Reusing an incoming S1 directly could pick the earlier sitting's S1. Translate a selection made for the **incoming** file using the same two unchanged files in the same order. It preserves your pick order and omits note text. Check the selected material before building a packet. The command cannot tell which file you originally used if the IDs happen to match.

## Inspect a packet before writing it

Run `node reflection.mjs help build` to print the documented arguments for one command. In a clone or extracted download, open [the workflow map](architecture.html) in a browser to trace the files and commands behind each handoff.

`packet-stats` writes one JSON object to standard output. It counts selected and omitted sources, selected episodes, undated selected sources, and questions. It measures the final UTF-8 packet, including instructions, escaping, formatting, and the selected report contract. The output omits prose, labels, paths, and identifiers. Supply the same configuration to `build` to reproduce the measurement.

`check-budget` compares the same byte count with a caller-supplied positive whole number. An exact fit passes. The result contains `packet_bytes`, `limit_bytes`, and `within_budget`. Exit code 1 with a JSON result means the packet exceeded the ceiling. Invalid input produces an error on standard error instead. Both commands leave the filesystem untouched. A byte ceiling measures file size and provides no estimate of a provider's token budget.

If the packet is too large, run `budget-options` with the same limit, corpus and configuration. Each option measures the packet with one entire episode omitted. Episodes are numbered from 1 in order of first appearance after filtering. The output contains counts and positions only. A single remaining episode has no nonempty omission option. This command makes no changes.

To keep all selected episodes across smaller packets, use `split-budget`. Start with batch 1 and a new selection filename. The result gives the batch count and byte size. Request each later batch with a different filename. Review each selection, use `select` to create its corpus, then `build` with the same configuration. Keep the original input and settings unchanged between requests.

The command keeps episodes together in the same order as above, starting a new batch when the next whole episode no longer fits. Sources keep their original order within each batch. Empty selections, any episode too large on its own, invalid batch numbers and occupied output paths stop the command. The files contain source IDs. Keep them private. Each packet has its own instructions and evidence scope, so review its answers separately.

## Synthetic end-to-end validation

`npm run build` regenerates the [Studio](index.html) page and the skill's check from `lib/`, `studio/` and the prompt files. `npm run check` fails when a committed copy is out of date. `npm run test:browser` drives the Studio in a local Chrome.

`npm test` runs the standard-library tests and real CLI processes in temporary local directories, including paths with spaces and execution outside the repository. It exercises packet building, filters, JSON format, redaction, report validation, receipts, comparison, invalid input, no-overwrite behavior, and size limits. It never contacts an assistant. No install is needed because there are no dependencies.

CI runs the command line checks on Windows and Linux with Node 22 and 24, and the Studio check in Chrome on Linux. CI configuration is not proof that an unrun remote check passed. Model output quality, provider privacy, and actual human outcomes are outside this automated test suite.
