# Feature: Landing Page

## Overview
A single static landing page about spec-driven development, served by GitHub Pages from the repository root. The page leads with the install command so developers already using a coding agent can act immediately, then explains the four-stage pipeline (Ask, Build, Fix, Discover) and shows a sample `spec.md` excerpt. It uses one self-contained `index.html` with no build step, follows the visitor's light or dark OS setting, and runs only a copy-to-clipboard script.

## Specs

### Hosting & Structure

**SP-1 — Single self-contained `index.html` at the repository root, with inline CSS and JS, served by GitHub Pages from the root of `main`**

**SP-2 — `index.html` is not listed in `package.json` `files`, so it is excluded from the npm package**

**SP-3 — Enabling GitHub Pages (source: `main`, folder: `/`) is a manual repository setting, not automated by the page**

### Language

**SP-4 — English only; the document is marked `<html lang="en">`**

### Hero

**SP-5 — Install-first hero: the primary action is the install command `npx @onuraslan/sdd@latest install latest` with a copy button**

**SP-6 — Copy button copies the exact install command to the clipboard and shows a brief "Copied" label as feedback**

### Sections

**SP-7 — Page contains four sections, in order: hero with install, pipeline (four cards), sample `spec.md` excerpt, footer**

**SP-8 — Pipeline cards are Ask (`deep-spec`), Build (`sdd-developer` / `feature-tdd`), Fix (`bug-fix`), Discover (`load-project-features`)**

**SP-9 — Footer links to the GitHub repository and the npm package and states the MIT license**

**SP-10 — The full skills reference, agent targets, and FAQ are not on the page; the page points to the GitHub README for them**

### Visual Style

**SP-11 — Theme follows `prefers-color-scheme`: a dark, code-forward look in dark mode and an editorial light look in light mode**

**SP-12 — Layout is a single static file with no animations or scroll effects**

### Behavior Constraints

**SP-13 — JavaScript is limited to the copy-to-clipboard behavior; the page works without any other script**

## User Stories

| ID | User Story | Acceptance Criteria | Priority |
|----|------------|---------------------|----------|
| US-01 | As a developer already using a coding agent, I want to see the install command immediately, so that I can install SDD without reading further | - AC-01.1 The install command `npx @onuraslan/sdd@latest install latest` is visible in the hero without scrolling on a desktop viewport<br>- AC-01.2 The copy button copies the exact command text to the clipboard<br>- AC-01.3 After copying, the button shows a "Copied" label that reverts to its original label after a short delay | Must have |
| US-02 | As a visitor, I want to understand the four-stage pipeline, so that I can decide whether SDD fits my workflow | - AC-02.1 Four cards are shown, labelled Ask, Build, Fix, and Discover, each with a one-line description<br>- AC-02.2 Each card names the skill(s) it maps to (SP-8)<br>- AC-02.3 A sample `spec.md` excerpt is shown in a code block | Must have |
| US-03 | As a visitor, I want the page to be readable in my OS theme, so that I am not forced into a look I did not choose | - AC-03.1 With `prefers-color-scheme: dark`, the dark theme is applied<br>- AC-03.2 With `prefers-color-scheme: light`, the light theme is applied<br>- AC-03.3 Text and background contrast meets WCAG AA in both themes | Should have |
| US-04 | As a visitor, I want to reach the source and package, so that I can read more or install from npm | - AC-04.1 The footer links to the GitHub repository and the npm package<br>- AC-04.2 The footer states the MIT license | Should have |

## Visual Mock

Desktop layout, top to bottom:

```
┌──────────────────────────────────────────────────────┐
│ SDD                                     [GitHub]     │
├──────────────────────────────────────────────────────┤
│  Your coding agent asks until the spec is right.     │
│                                                      │
│  [ npx @onuraslan/sdd@latest install latest ]  [Copy]│
│                                                      │
├──────────────────────────────────────────────────────┤
│  ┌────────┐  ┌────────┐  ┌────────┐  ┌────────┐       │
│  │  Ask   │  │ Build  │  │  Fix   │  │Discover│       │
│  └────────┘  └────────┘  └────────┘  └────────┘       │
├──────────────────────────────────────────────────────┤
│  ┌──────────────────────────────────────────────┐    │
│  │ # Feature: ...                               │    │
│  │ **SP-1 — ...**                               │    │
│  └──────────────────────────────────────────────┘    │
├──────────────────────────────────────────────────────┤
│  GitHub · npm · MIT                                  │
└──────────────────────────────────────────────────────┘
```
