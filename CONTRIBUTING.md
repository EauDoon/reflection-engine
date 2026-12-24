# Contributing

Pull requests are welcome. For a large change, open a draft pull request early so the scope can be discussed before you build it.

## Work on the code

There are no packages to install. You need Node.js 22 or later.

```sh
npm test              # rules, command line and skill folder
npm run build         # regenerate the Studio and the skill's check
npm run check         # fail if a generated file is out of date
npm run test:browser  # drive the Studio in Chrome (set CHROME to its path if needed)
```

| Edit this | To change |
| --- | --- |
| `lib/` | The rules shared by the command line, Studio and skill |
| `studio/` | The Studio page |
| `Reflection-Engine-Bounded.md`, `docs/report-contract.md` | What the assistant is told in a packet or pasted prompt |
| `skills/reflection-engine/SKILL.md` | What the assistant is told in the skill |
| `scripts/check-entry.mjs`, `lib/claims.mjs` | The skill's check |

Do not edit `docs/index.html` or the skill's `scripts/`. The build writes them. Leave `Reflection-Engine-v1.3.md` as it is, because it preserves the upstream prompt.

Use synthetic episodes in tests, examples and screenshots. Never commit personal text.

By contributing, you agree that your contributions are licensed under the MIT License in [LICENSE](LICENSE).
