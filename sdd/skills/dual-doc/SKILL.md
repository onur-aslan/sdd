---
name: dual-doc
description: Invoke only when the user explicitly calls the "dual-doc" skill. Write any document twice, as a short brief for a human and a detailed one for an agent.
argument-hint: "<source> <purpose> [language] [output-folder]"
disable-model-invocation: true
---

# Dual Doc

One set of facts, two readers. The human reads like a manager: enough to understand, judge and decide. The agent gets every detail.

Arguments: source material and purpose (inform, decide, delegate, report, other), optional output language (default: the language the user writes in), optional output folder (default `docs/handoffs/<name>/`). If the purpose is unclear, ask.

`<name>` is a short kebab-case topic name. Keep it in every output name, so each file still shows its reader after it is shared on its own. If the outputs already exist, update both and keep existing IDs.

Language: write both documents in the requested language. Use it for headings, labels, body text and the HTML `lang` attribute (a BCP 47 code such as `en` or `tr`).

## 1. Gather

Read the source and related code. Do not invent facts. Separate verified facts from assumptions, and done from verified. Never include secrets.

## 2. Write the agent document first

Self-contained and complete: purpose, context, details, constraints, open questions. Add what the purpose needs (steps and acceptance criteria for work, evidence for a report). Give IDs to decisions (`D1`), risks (`R1`), actions (`A1`) and open questions (`Q1`). If it asks an agent to act, tell it to stop for human approval before each listed decision, before any irreversible action, and when something consequential is not covered; it explains the choice in plain language.

Write one file, `<name>-for-agent.md`. If it would exceed about 400 lines, write an `<name>-for-agent/` wiki instead:

- `index.md` holds purpose, constraints, decisions, risks, irreversible actions, and a table: page, contents, when to read it.
- One page per topic, each linked from the index. Each fact lives in one place.
- Pages are read on demand, so anything that must never be missed stays in the index.

Format for agent reading, choosing by content:

- Markdown headings and short sections; one term for one thing.
- Numbered lists for ordered steps, tables for mappings and comparisons.
- Fenced code blocks, with a language tag, for commands, code and examples.
- YAML or JSON only for config, schemas and field mappings.
- Exact names, paths, values and units. State rules as direct instructions, and say what "done" looks like.

Images and other assets: add them only when text cannot carry the information, such as a screenshot or a mockup. Put them in `<name>-for-agent-assets/`, link them by relative path, and say in text what each shows and which facts matter. Take assets from the source or capture them from the real system; never invent them. Check them for secrets and personal data.

Flows: when the material has branches, several actors or state changes, add a Mermaid diagram (`flowchart`, `sequenceDiagram` or `stateDiagram-v2`) to the agent document, not an image. One flow per diagram. Skip it for a straight list of steps. Constraints and error handling stay in text; the diagram must not contradict it.

## 3. Write `<name>-for-human.html` from the agent document

Self-contained HTML (embed any image), about one page, in the requested language. Choose sections by purpose; no empty sections. Always cover:

- What this is and why it matters to the reader
- What the reader must do or decide, if anything. For each decision: options, consequences, cost of waiting
- Every significant risk, irreversible action, unverified claim and open question that affects the reader. Never drop these to fit one page
- Where the details are (`<name>-for-agent.md` or `<name>-for-agent/index.md`), referenced by ID. Say that this file is for the human and the agent document is the one to give to the agent

Layout: start from [template.html](template.html). Keep its styles, classes and script, including the light and dark themes and the theme toggle. Replace every `{{…}}` (both toggle labels too), write headings in the requested language, and remove sections that do not apply. Order: the bottom line and what the reader must do, then decisions, explanation, risks, checks. One idea per paragraph, one `item` row per decision or risk. In SVG, set `font-size="11"` on the `<svg>`, keep labels short, and give shapes `fill="none" stroke="#888"`; the template styles override this in browsers, and other viewers still show a readable diagram.

Diagrams: add an inline SVG only when it explains a flow, relationship or timeline faster than text. Keep it to about 7 boxes, readable on a phone (`viewBox`, vertical layout), with a `<title>`, and labels in plain words. It must match the agent document, and the brief must still make sense without it.

No code or implementation detail unless it changes a decision or the human must run it. Add nothing that is not in the agent document.

## 4. Check

- The brief makes sense without opening the agent document.
- Facts and IDs match in both.
- Both documents are in the requested language and the HTML `lang` attribute matches.
- The theme toggle switches between light and dark.
- Every asset link resolves and every Mermaid block has valid syntax.
- In a wiki, every link resolves and no page is missing from the index.
- Cut any brief line that does not help the reader understand or decide.

Show the output paths and the open questions. If there are assets, say that the folder must be shared with the agent document.