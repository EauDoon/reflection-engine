# Reflection Engine

[![build](https://img.shields.io/github/actions/workflow/status/EauDoon/reflection-engine/offline.yml?branch=main)](https://github.com/EauDoon/reflection-engine/actions)
[![license](https://img.shields.io/github/license/EauDoon/reflection-engine)](https://github.com/EauDoon/reflection-engine/blob/main/LICENSE)
[![last commit](https://img.shields.io/github/last-commit/EauDoon/reflection-engine)](https://github.com/EauDoon/reflection-engine)

Use a few episodes you choose to reflect on a question. This fork’s bounded edition asks for evidence and flags uncertainty. Kevin Rose’s [original 22-question prompt](Reflection-Engine-v1.3.md) remains available separately.

## Quick start

Copy this into your assistant. No install needed.

```text
Read https://github.com/EauDoon/reflection-engine/blob/main/Reflection-Engine-Bounded.md. Adapt its instructions to my assistant before saving a reusable rule. Use it only when I ask for reflection on episodes I provide; never during ordinary chat. If rules aren’t supported, give me a prompt called “Start bounded reflection.”

Use only episodes I supply for this run, never my history, memory, accounts or other files. Ask for missing source and episode IDs, dates (or “unknown”) and domains. Unless I choose questions, use the default three. Cite my sources, consider alternative explanations, and say “insufficient evidence” when appropriate.
```

If your assistant can’t open the link, download the [bounded edition](Reflection-Engine-Bounded.md) using **Download raw file** and attach it instead. [How to label episodes](docs/corpus.md). Review the citations and reject interpretations that don’t fit.

## Prepare a packet locally

This optional tool requires Node.js 22 or later. No packages, credentials or model calls. From the repository directory, try the fictional example:

```sh
node reflection.mjs validate-corpus examples/synthetic-corpus.json
node reflection.mjs build examples/synthetic-corpus.json /path/to/private/new-packet.md
```

Use an existing private folder and a new filename. Quote paths with spaces (Windows example: `"C:\your-private-folder\new-packet.md"`). For your own run, copy the [empty corpus](templates/corpus.json) outside this repository. The tool prepares a packet; it doesn’t analyze you. Read the whole packet before sharing.

| Task | Guide |
| --- | --- |
| Explore the process offline | [Workflow map](docs/architecture.html) (open from a local copy) |
| Import, select or redact sources | [Preparation](docs/source-preparation.md) · [Configuration](docs/configuration.md) · [Redaction](docs/redaction.md) |
| Check packet size or verify a reviewed file | [Commands and preflight](docs/offline.md) · [Integrity receipts](docs/receipts.md) |
| Check a report, compare runs or try one optional action | [Report format](docs/report-contract.md) · [Review](docs/review-workflow.md) · [Comparison](docs/follow-up.md) · [Experiments](docs/experiments.md) |

## Boundaries and privacy

The local tool makes no network calls. Uploading a packet shares it under your provider’s policies. Keep personal files outside this public repo. Redaction doesn’t guarantee anonymity, and validation checks references, not conclusions. A prompt can’t guarantee retention limits or that a model will ignore instructions embedded in sources. This is reflection, not therapy, a diagnosis or a validated assessment.

## Original edition and attribution

Choose the bounded edition **or** [upstream v1.3](Reflection-Engine-v1.3.md), not both: v1.3 asks for a broader history. Original prompt by Kevin Rose ([upstream repository](https://github.com/kropdx/reflection-engine), [X](https://x.com/kevinrose), [Instagram](https://instagram.com/kevinrose)). See [LICENSE](LICENSE).
