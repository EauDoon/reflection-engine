# Redact before building

`node reflection.mjs redact corpus.json rules.json new-corpus.json`

Rules are JSON with exactly `version: 1` and `terms`, a list of literal strings. A matching term in source **text** becomes `[REDACTED_1]`, `[REDACTED_2]`, and so on in the order listed. Matches are case-sensitive, longest first, and non-cascading. Accented letters match however the accents are stored, and joiners and variation selectors inside a word are ignored. Regex punctuation is literal. The original corpus remains unchanged; output must be a new file. The command prints no secrets or matched terms. It names the label of any term that matched nothing, remains in different capitalization, or appears in a source ID, episode or domain.

Use an external private folder for both corpus and rules. The rules themselves reveal the values you intend to remove, so do not upload them. Review the new corpus before building a packet from it. A match count only measures literal substitutions. This is not automatic personal-data detection or guaranteed anonymization: spelling variants, metadata, dates, domains, and indirect identifying details remain. Remove or generalize those manually. Removing details can change meaning; preserve enough context for honest uncertainty. Redaction labels can link mentions across sources. Do not share an output merely because this command succeeded.

## Preview substitutions before producing a corpus

`node reflection.mjs preview-redaction corpus.json rules.json new-preview.json` counts actual substitutions per source and per numbered label using the same longest-first, non-cascading matching as `redact`. For each label it gives `matches`, `other_case_remaining` (the same letters in different capitals, left in place) and `metadata_sources` (sources whose ID, episode or domain contains the term). It copies no rules or source text. Metadata remains unredacted. A shorter overlapping term may have zero matches because the longer term consumed it. The preview creates only the explicitly named count file, and does not alter or share the corpus.
