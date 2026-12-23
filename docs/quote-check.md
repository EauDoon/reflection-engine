# Check quotations in a reply

An assistant can attribute words to you that you never wrote. This check compares every quotation in a report with the sources you supplied.

```sh
node reflection.mjs import-reply reply.txt corpus.json report.json config.json
node reflection.mjs pack-run corpus.json report.json run.json config.json
node reflection.mjs check-quotes run.json quote-check.json
```

`import-reply` accepts the reply as you copied it. It ignores surrounding sentences and code fences, takes the one complete report it finds, and validates it. It refuses a reply that holds two reports or a cut-off one. Try it on `examples/synthetic-reply.txt`, a fictional reply with one invented quotation.

`check-quotes` prints counts and writes a result for each quotation:

| Status | Meaning |
| --- | --- |
| `found` | The words are in a source that the answer cites |
| `uncited` | The words are in a selected source that the answer does not cite |
| `missing` | The words are in no selected source |
| `fragments` | The words are in one source in this order, but an omission leaves a piece shorter than three words |
| `short` | One or two words that match no source. They may be a label, so read them yourself |

It also lists source IDs that the prose mentions without citing (`uncited_ids`) and IDs that you never supplied (`unknown_ids`). The exit code is 1 when a quotation is missing or in fragments, or an ID is unknown.

## What counts as a match

Capitals, spacing, quotation mark style and dash style do not matter. Punctuation at either end is ignored. An ellipsis marks an omission, and the parts must appear in order in one source. A word must match whole, so "art" is not found in "start" and "I can" is not found in "I can't".

Quotations are text between double quotation marks, guillemets or corner brackets. Single quotation marks are not read, because they look the same as apostrophes. A quotation that contains its own double quotation marks can be split and reported as missing. A mark that never closes is not checked.

The result file repeats the quotations, so keep it private. A match shows that the words came from your source. It does not show that the quotation is in context or that the conclusion is right. Paraphrases are not checked.
