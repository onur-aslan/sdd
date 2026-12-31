# Feature: Write dual documents for human and agent readers

## Overview
The `dual-doc` skill produces one set of facts in two documents: a detailed self-contained agent document (a Markdown file or a wiki folder for long content) and a one-page self-contained HTML brief for humans built from the bundled template. It supports shared IDs across both documents, light/dark themes, optional Mermaid and inline SVG diagrams, optional assets, and language selection.

## Specs

### Arguments and Naming

**SP-1 — The skill is named `dual-doc`, is explicitly invoked only, and accepts `<source> <purpose> [language] [output-folder]`.**

**SP-2 — Purpose is one of inform, decide, delegate, report, or other; if unclear the skill asks. The default language is the language the user writes in and the default output folder is `docs/handoffs/<name>/`.**

**SP-3 — `<name>` is a short kebab-case topic name kept in every output file name; if outputs already exist, both are updated and existing IDs are kept.**

**SP-4 — Both documents are written in the requested language, including headings, labels, and body text, and the HTML `lang` attribute uses a BCP 47 code such as `en` or `tr`.**

### Gather and Agent Document

**SP-5 — The skill reads the source and related code, does not invent facts, separates verified facts from assumptions and done from verified, and never includes secrets.**

**SP-6 — The agent document is written first as self-contained and complete with purpose, context, details, constraints, and open questions, plus what the purpose needs (steps and acceptance criteria for work, evidence for a report).**

**SP-7 — Decisions (`D1`), risks (`R1`), actions (`A1`), and open questions (`Q1`) receive IDs; if the document asks an agent to act, it instructs the agent to stop for human approval before each listed decision, before any irreversible action, and when something consequential is not covered, explaining the choice in plain language.**

**SP-8 — The agent document is written as one file `<name>-for-agent.md`; if it would exceed about 400 lines, it is written as an `<name>-for-agent/` wiki instead.**

**SP-9 — The wiki has an `index.md` holding purpose, constraints, decisions, risks, irreversible actions, and a table of page/contents/when to read it, plus one page per topic linked from the index; each fact lives in one place and anything that must never be missed stays in the index.**

**SP-10 — Agent document formatting uses Markdown headings and short sections with one term per thing, numbered lists for ordered steps, tables for mappings and comparisons, fenced code blocks with a language tag, YAML or JSON only for config/schemas/field mappings, exact names/paths/values/units, direct instructions for rules, and an explicit definition of done.**

**SP-11 — Images and other assets are added only when text cannot carry the information, placed in `<name>-for-agent-assets/`, linked by relative path, and described in text with the facts that matter; assets come from the source or captured from the real system, are never invented, and are checked for secrets and personal data.**

**SP-12 — When the material has branches, multiple actors, or state changes, a Mermaid diagram (`flowchart`, `sequenceDiagram`, or `stateDiagram-v2`) is added to the agent document with one flow per diagram and skipped for a straight list; constraints and error handling stay in text and the diagram must not contradict it.**

### Human Brief

**SP-13 — `<name>-for-human.html` is written from the agent document as self-contained HTML (embedding any image), about one page, in the requested language, choosing sections by purpose with no empty sections.**

**SP-14 — The human brief always covers what this is and why it matters, what the reader must do or decide (options, consequences, cost of waiting), every significant risk, irreversible action, unverified claim, and open question affecting the reader (never dropped to fit one page), and where the details are with IDs, stating that this file is for the human and the agent document is the one to give to the agent.**

**SP-15 — Layout starts from `template.html`, keeping its styles, classes, and script including light and dark themes and the theme toggle, replacing every `{{…}}` placeholder including both toggle labels, writing headings in the requested language, and removing sections that do not apply.**

**SP-16 — Order is the bottom line and what the reader must do, then decisions, explanation, risks, and checks; one idea per paragraph and one `item` row per decision or risk.**

**SP-17 — Inline SVG is used only when it explains a flow, relationship, or timeline faster than text; it stays to about 7 boxes, is readable on a phone with a `viewBox` and vertical layout, has a `<title>`, uses plain labels, matches the agent document, and the brief still makes sense without it. SVG uses `font-size="11"` and shapes with `fill="none" stroke="#888"`.**

**SP-18 — The brief includes no code or implementation detail unless it changes a decision or the human must run it, and adds nothing that is not in the agent document.**

### Checks and Output

**SP-19 — Before finishing, the skill checks that the brief makes sense without the agent document, facts and IDs match, both documents and the HTML `lang` attribute use the requested language, the theme toggle switches themes, asset links resolve, Mermaid blocks have valid syntax, wiki links resolve and every page is indexed, and non-helpful brief lines are cut.**

**SP-20 — The skill shows the output paths and open questions and, when assets exist, says the assets folder must be shared with the agent document.**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a user, I want a detailed agent document with stable IDs so that an agent can act on complete, unambiguous information | - AC-01.1 The agent document is written first to `docs/handoffs/<name>/<name>-for-agent.md` or as a wiki when over about 400 lines<br>- AC-01.2 Decisions, risks, actions, and open questions use shared `D1`/`R1`/`A1`/`Q1` IDs<br>- AC-01.3 Mermaid diagrams and optional assets follow the constraints, and agent instructions require approval before decisions and irreversible actions | Must have |
| US-02 | As a human reader, I want a one-page HTML brief so that I can understand, judge, and decide without reading the full details | - AC-02.1 A self-contained `<name>-for-human.html` is built from the template with light/dark themes, a theme toggle, and all placeholders replaced in the requested language<br>- AC-02.2 It covers the bottom line, required actions/decisions with options, consequences and cost of waiting, significant risks and open questions, and links to details by ID<br>- AC-02.3 It includes no implementation detail unless needed and nothing absent from the agent document | Must have |
| US-03 | As a user, I want language, naming, and existing outputs handled consistently so that both documents remain usable when shared | - AC-03.1 Output names include the kebab-case `<name>` and default to `docs/handoffs/<name>/`<br>- AC-03.2 Existing outputs are updated together and keep existing IDs<br>- AC-03.3 Both documents and the HTML lang attribute use the requested language | Should have |
| US-04 | As a user, I want both documents checked for consistency and validity so that they can be shared confidently | - AC-04.1 Facts and IDs match across both documents and the brief stands alone<br>- AC-04.2 Asset links resolve, Mermaid syntax is valid, and wiki links and index are complete<br>- AC-04.3 Output paths and open questions are shown and assets sharing is called out | Should have |

## Visual Mock
```text
<name>-for-human.html (about one page)
+--------------------------------------------------+
| date · status                         [Theme]    |
| Title                                            |
| This file is for you; give the agent document    |
| <name>-for-agent.md to your agent                |
|                                                  |
| [In short]    bottom line, 1-2 sentences         |
| [What you do] prepare, start, decide; or nothing |
|                                                  |
| Decisions                                        |
| D1  question / options and consequences / cost   |
|                                                  |
| What and why                                     |
| 2-3 sentences / optional inline SVG diagram      |
|                                                  |
| Risks and open points                            |
| R1  risk in plain words                          |
|                                                  |
| How to verify                                    |
| - check                                          |
| footer: how to get detail by ID                  |
+--------------------------------------------------+
```
