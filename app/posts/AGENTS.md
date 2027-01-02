Blog article content for [andrew-codes.com](https://andrew-codes.com). Each article is written in MDX with YAML front matter.

# Front Matter

All articles require these fields:

```yaml
---
title: Article Title
description: >-
  One or two sentence summary shown in post listings and SEO.
date: YYYY-MM-DD
category: engineering
tags:
  - tag-one
  - tag-two
---
```

**`category`** — must be one of: `engineering`, `agility`, `home automation`

**`tags`** - free-form. Write them however reads naturally (`home assistant`, `node.js`); there is nothing to register. Every tag becomes a topic with its own `/tags/{slug}` page, and the slug and label are derived from the tag text (`home assistant` becomes `home-assistant`, `Brand New Tag` becomes `brand-new-tag`), so a new tag works the moment you use it and can never fail the build. `app/data/topics.ts` is only a short list of special cases: spellings that should merge into one topic (`ai` and `agents`) and display labels that derivation gets wrong (`GraphQL`). Edit it only for those; otherwise leave it alone.

# Optional Front Matter

These fields are optional. They feed the machine-readable indexes at `/agent/posts.json` and `/agent/projects.json`, and the build validates them: a mistake fails the build with a message naming the post and the field.

```yaml
featured: true
companies:
  - microsoft
projects:
  - slug: playnite-web
    name: Playnite Web
    role: creator
    url: https://example.com/playnite-web
    repo: https://github.com/example/playnite-web
    summary: One line about what it is.
    status: active
    company: microsoft
  - forecast-work-oss
```

**`featured`** - `true` surfaces the article in the featured section of the posts page, and once it is no longer among the three latest, in the home page's Featured Posts, which shows three picked at random. Do not add `featured` to `tags`: the build fails if you do.

**`companies`** - slugs of the employers or organisations the article is about or drew from. Each must be a company slug from `app/data/resume.ts` or `app/data/companies.ts`. Leave it out unless the article says so itself.

**`projects`** - the projects and technologies the article is about. There is no projects page and no project registry: a project exists because an article defines it, and the index is built from the articles.

- A **definition** is an object. `slug` (kebab-case, the join key across posts), `name` and `role` are required. `role` is one of `creator`, `maintainer`, `contributor` (things I built or work on) or `user` (a technology I write about using, which is listed separately as "technologies I use").
- `url`, `repo`, `summary`, `status` (`active`, `archived` or `experimental`) and `company` (a company slug, only if it was built as part of that job) are optional. Only put a `url` or `repo` in if the site's own posts already link to it. If nothing links it, leave it out. Never guess a URL.
- A **bare slug** (`- forecast-work-oss`) refers to a project defined in another post. It must resolve to a definition somewhere or the build fails.
- Define a project fully in one post and refer to it by slug from the others. If a project is defined in several posts, the fields must agree; a conflict fails the build and names both posts.
- Unknown fields fail the build, so a typo like `github:` cannot silently drop data.

# Link Preview Picture

The build draws the picture a post shows when its link is shared, with the title in it (`app/libs/post-picture/picture.server.ts`). A title too long to stay readable there, or one with a character Lato lacks, fails the build and names the post. Give that post an optional `pictureTitle`, a shorter or plainer wording that only the picture and its alt text show:

```yaml
pictureTitle: Shorter Title
```

# Next Reads

Every post page and its markdown twin end with one or two recommended posts. Pick them when you write a post:

```yaml
nextReads:
  - first-post-slug
  - second-post-slug
```

- Choose posts that make sense to read after this one, such as a sequel or an article that takes up what this one leaves out. Put the best one first. One good pick is better than a weak second.
- Then check whether an older post should now point to the new one, and edit that post's `nextReads` in the same change. Picks written in `nextReads` never change by themselves.
- The build fails, naming the post, on a slug that is not a post, a repeated slug, the post itself, a third pick or an empty list.
- With no `nextReads` field, the build picks from posts dated earlier (`app/libs/posts/nextReads.ts`). A post with nothing earlier, such as a backdated one, gets the nearest later-dated post.
- Those automatic picks can move. A new post dated earlier than this one can replace them. For a post with nothing earlier, so can a later post dated closer to it, or a better match on the same date as the one shown. It compares projects, topics and category only, so it cannot tell that one post continues another.

# File Layout

Always use the subdirectory layout, even if there are no assets yet:

```text
app/posts/{year}/{slug}/
  {slug}.mdx
  public/files/    ← images and other assets (add when needed)
```

Reference assets with relative paths from the `.mdx` file:

```md
![Alt text](./public/files/image.png)
```

# Voice and Tone

These articles are written by a working practitioner sharing hard-won, opinionated perspective — not a textbook author, marketing writer, or documentation author. When writing in this voice:

**Be direct and confident.** State the position, then support it. Do not open with hedges or extensive throat-clearing. "I'll tell you why I decided to switch, and here's why you should too" is the right energy.

**Be honest about trade-offs and limitations.** Acknowledge real drawbacks rather than glossing over them. "There was one noticeable drawback: it is a little slow to run your tests" is the right move. Pretending something is perfect when it isn't undermines trust.

**Write from experience, not abstraction.** Ground claims in personal observation. "In my experience, timelines or scope are often adjusted to meet deadlines" is better than "research shows that estimates are often inaccurate." When citing data, acknowledge its limits; when speaking from experience, name it as such.

**Challenge conventional wisdom when the evidence warrants it.** Do not repeat the received wisdom if direct experience contradicts it. Make the counter-argument clearly and explain why.

**Be enthusiastic but not hyperbolic.** "I am quite impressed with Jest" and "this has been a rewarding project" are genuine. Avoid superlatives like "revolutionary" or "game-changing."

**Use the honest answer.** When there is a pragmatic or personal motivation alongside the principled one, name it. "There is also the honest answer: this is a hobby I enjoy" is more trustworthy than pretending every decision is purely technical.

**Do not write like an AI bot**. Write like a human would.

# Structure and Format

**Standard article shape** — use `##` for all top-level sections; the `title` front matter serves as the H1:

1. Optional one- or two-sentence lead before the first `##` (or open with `## Overview`)
2. Problem or motivation section
3. Solution or analysis in logical H2/H3 sections
4. `## Final Thoughts` or `## Conclusion` to close — use this to tie things together and point to related work, not to recap what was just said

**Section headers as questions.** When a section answers an obvious question, make that question the header: `## Why Do We Estimate?`, `## Why Build My Own?`. This helps the reader understand the purpose of the section before reading it.

**Blockquotes for distilled takeaways.** Use `>` to pull out the single most important sentence in a section — the thing a skimming reader should not miss. Place the blockquote after the prose that earns it, not before. One per section at most.

**Tables for comparisons and structured data.** Side-by-side comparisons, tool lists, scenario tables, and step-by-step contrasts all belong in tables rather than verbose prose.

**Numbered lists for sequential steps; bullet lists for parallel items.** Do not use numbered lists for things that can happen in any order.

**Cross-link related articles.** When an article depends on context from another, link to it early. When an article will be followed up, name that explicitly and link when it exists.

**Do NOT use dashes for aside content.** When adding additional aside information in a sentence, use commas instead of em dashes.

# Paragraph and Sentence Style

**Short to medium paragraphs.** One main idea per paragraph. If a paragraph is running long, it is probably two ideas.

**Plain English over jargon.** Use technical terms when they are the right tool, but define them when they first appear: "A Monte Carlo simulation is a technique used to understand the impact of risk and uncertainty in forecasting models."

**Analogies for abstract concepts.** When explaining something abstract, ground it in a concrete analogy. The skyscraper-without-doors analogy for software that does not meet user needs is the right kind of move.

**Acknowledge the obvious objection, then address it.** "The obvious question is: why not just use Alexa or Google Home?" followed by a direct answer is better than pretending the objection does not exist.

**Do not summarize what was just said.** The closing section should add perspective, point forward, or acknowledge what was not covered — not restate the article in miniature.

# What to Avoid

- Passive voice when active voice is clearer
- Buzzwords without meaning ("leverage synergies", "paradigm shift")
- Excessive hedging ("it might be possible that perhaps...")
- Claiming exhaustive coverage when the treatment is intentionally focused
- Padding sentences to sound more formal or academic
- Referring to the reader as "the reader" (address them directly as "you")
