# Reflection Engine

[![Tests](https://img.shields.io/github/actions/workflow/status/EauDoon/reflection-engine/offline.yml?branch=main&label=tests)](https://github.com/EauDoon/reflection-engine/actions/workflows/offline.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-1d5a45)](LICENSE)

Ask an AI assistant what it sees in a few episodes of your life, then check its answer against your own words. An assistant can quote you saying something you never said. This project finds those quotations.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/studio-dark.png">
  <img src="docs/images/studio-light.png" alt="The Studio opening screen. A fictional reply quotes the words never trust a plan that looks too simple, and the page marks them as not in your episodes." width="900">
</picture>

It is a fork of [Kevin Rose's 22-question prompt](https://github.com/kropdx/reflection-engine), which reads as much of your history as the assistant can reach. This edition uses only the episodes you choose.

## Choose how to run it

| You want to | Use | You need |
| --- | --- | --- |
| Prepare, send and check in one place | [The Studio](#the-studio) | A browser |
| Stay inside your assistant | [The LLM skill](#the-llm-skill) | An assistant that supports skills |
| Paste one prompt | [The prompt](#the-prompt) | Any assistant |
| Script it or keep records | [The command line](#the-command-line) | Node.js 22 or later |

### The Studio

[Download the repository](https://github.com/EauDoon/reflection-engine/archive/refs/heads/main.zip), unzip it and open `docs/index.html`. Select **See an example** for a fictional run.

1. Add episodes, pick questions and list any names to hide.
2. Read the packet and paste it into your assistant.
3. Paste the reply back. The page places each quotation beside its source, marks the ones it cannot find, and writes a correction request to send back.
4. Accept, reject or defer each answer, and save the result.

The page is one file. Its security policy blocks network requests, and it stores nothing after you close it.

### The LLM skill

Copy the folder [`skills/reflection-engine`](skills/reflection-engine) into the place where your assistant keeps skills. For Claude Code, that is `~/.claude/skills/`. For the Claude apps, zip the folder and upload it as a skill. The folder works on its own and follows the open `SKILL.md` format.

Then ask, for example: "Reflect on these three notes." The skill answers from those notes, runs the quotation check, and corrects itself before it shows you the result. It stays out of ordinary chat.

### The prompt

Copy this into your assistant:

```text
Read https://github.com/EauDoon/reflection-engine/blob/main/Reflection-Engine-Bounded.md and follow it for this conversation only.

Use only episodes I supply here, never my history, memory, accounts or other files. Ask for missing dates (or "unknown") and areas of life. Unless I choose questions, use the default three. Cite my sources, consider alternative explanations, and say "insufficient evidence" when appropriate.
```

If the assistant cannot open links, attach the [bounded edition](Reflection-Engine-Bounded.md) instead. This route has no automatic check, so compare the quotations yourself.

### The command line

There is nothing to install. From the repository folder, find the invented quotation in the fictional reply:

```sh
node reflection.mjs import-reply examples/synthetic-reply.txt examples/synthetic-corpus.json ../report.json
node reflection.mjs pack-run examples/synthetic-corpus.json ../report.json ../run.json
node reflection.mjs check-quotes ../run.json ../quotes.json
```

The last command prints `"missing":1` and exits with code 1. The files go in the parent folder because personal files do not belong in this repository. Run `node reflection.mjs --help` for all commands.

## Guides

| Task | Guide |
| --- | --- |
| Write good episodes | [Corpus format](docs/corpus.md) |
| Import, select or redact | [Preparation](docs/source-preparation.md), [Configuration](docs/configuration.md), [Redaction](docs/redaction.md) |
| Check a reply | [Quotation check](docs/quote-check.md), [Report format](docs/report-contract.md) |
| Record your own verdict | [Review](docs/review-workflow.md), [Experiments](docs/experiments.md), [Comparison](docs/follow-up.md) |
| See every command and limit | [Command reference](docs/offline.md), [Receipts](docs/receipts.md) |
| See how the files connect | [Workflow map](docs/architecture.html), opened from your copy |

## What it cannot do

- A matched quotation shows that the words are yours. It does not show that the interpretation is right. Paraphrases are not checked.
- The local tools make no network requests, but pasting a packet into an assistant shares it under that provider's policies.
- Hiding names replaces the exact terms you list. It does not make a text anonymous.
- A prompt cannot force a model to ignore instructions inside your notes. Read the reply before you rely on it.
- This is reflection. It is not therapy, a diagnosis or a validated assessment.

## Original edition and credit

[Upstream v1.3](Reflection-Engine-v1.3.md) is preserved unchanged. Use it or the bounded edition for a run, since v1.3 asks for your wider history. The original prompt and all 22 questions are by Kevin Rose ([repository](https://github.com/kropdx/reflection-engine), [X](https://x.com/kevinrose), [Instagram](https://instagram.com/kevinrose)). Code and prompts are under the [MIT license](LICENSE). The Studio embeds Schibsted Grotesk and Literata under the [SIL Open Font License](studio/fonts).
