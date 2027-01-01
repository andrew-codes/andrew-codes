# Overview

Personal website, portfolio, and resume for James Andrew Smith — built with react-router SSG, Vite, TypeScript, and MUI Joy.

# Writing Blog Posts

- **Location**: all blog posts are located within the `./app/posts` directory.
- **Instructions**: review the [AGENTS.md](./app/posts/AGENTS.md) file for guidance when creating or updating blog posts.


# Package Manager

Use `yarn` (not npm). The project uses Yarn 4.x with PnP-style workspaces.

# Key Commands

```bash
yarn start          # dev server (nodemon)
yarn build          # full production build (runs clean, remix, server, and post-build steps)
yarn build/client    # react-router build only
yarn build/server   # Express server build only
yarn lint           # eslint
yarn test           # vitest (unit tests; see app/**/__tests__/*.test.{ts,tsx})
yarn check:resume   # checks the resume PDF, or a PDF at a given path, for ATS readability
yarn e2e            # builds, serves build/client, and runs the Cypress suite against it (see scripts/e2e.sh)
```

CI (`.github/workflows/ci.yml`) runs lint, unit tests, the Resume PDF check and the Cypress e2e suite on every PR - Cypress once against the local build, and again against the PR's Cloudflare Workers Build preview once that check run completes. The preview run tests the PR's head commit, not the merge, and stops before Cypress unless `scripts/check-analytics-answer.ts` finds the hook in `cypress/support/e2e.ts` that keeps test traffic off live PostHog; update the branch to run it, and change the script together with the hook. The preview job starts Cypress itself, so a flag added to `cy:run` goes in the workflow too.

# Changing the Resume

The PDF in `app/public` is exported from a master Word document kept outside the
repository. Change the Word document, export it as tagged PDF (LibreOffice does)
to the same file name, and make `app/data/resume.ts` say the same. Before every
push that changes the resume, run `yarn check:resume`: fix each finding or bring
it to the owner, and push only when it passes. It needs Docker, because four of
its five readers run in a container with no network. It fails without Docker on
this computer: the PDF goes only to a daemon behind a local socket. In the document, type LinkedIn
and GitHub with `https://`, type `andrew.codes` without it, and link only
`andrew.codes`, to `https://andrew.codes/`: Affinda's resume parser misses the
addresses otherwise, and the check refuses any other form. Keep each role's
company line, title, description and technologies on paragraphs of their own;
the check refuses a layout that its heuristic says a plain-text tool could join,
which is no promise about any one tool. Print the dates after the place, with a
bar between two spaces widened by 5 pt: under 3 pt one resume parser joins them,
and at 8 pt pdfminer separates them. Two readers guess the layout from spacing,
so run the check after any spacing change. The check prints nothing it reads
from the PDF, which carries a phone number; keep it that way.

# Rendering Model

This is a fully static-generated site: `react-router.config.ts` sets `ssr: false`
and prerenders every route (`/`, `/posts`, `/recommendations`, `/resume`, `/connect`, `/privacy`, every
post slug, every tag, plus `/robots.txt`, `/sitemap.xml`, `/feed.xml`, `/search-index.json`, `/agent/resume.json`, `/agent/posts.json`, `/agent/projects.json`, `/llms.txt`, `/llms-full.txt` and the `.md` markdown twins `/index.md`, `/posts.md`, `/posts/:id.md`, `/tags/:id.md`, `/recommendations.md` and `/resume.md`; `/connect` and `/privacy` have none) at *build time*. There is no per-request server render in production
- The contact file behind `/connect`'s Save my contact button is written after
  the prerender, by `buildEnd` in `react-router.config.ts`, so only a built site
  serves it, not `yarn start`.
- The one thing the site does per request, besides `/mcp` and the analytics
  proxy, is keep Apple Wallet cards current: `worker/src/wallet.ts`, with its
  rows in D1. `app/data/privacy.ts` says what is stored, so change them
  together. On a hosted preview, which has the live database, all of its
  addresses answer 404.
  - Locally, `yarn start` does not serve it; `yarn start:cf` does, once
    `yarn wrangler d1 migrations apply WALLET_DB --local` has made its tables.
  - A deploy that changes what the card shows signals the phones by itself,
    from the 5 minute schedule (`worker/src/wallet-signal.ts`). So does a phone
    that registered or asked what changed while a card was live which was then
    taken back. Wallet's update download names no phone, so withdrawing a card
    it fetched while unsettled signals every phone, at most once in six hours
    until another new card is confirmed.
    A signalled phone that has not asked what changed since is signalled again,
    at most three times within a day: in rounds that open 1 and 6 hours after
    that card was first sent, and late in the day. First signals go first, so
    with very many phones an early round reaches only some of them; the late one
    opens early enough to reach every phone.
    `/wallet/status` says `sent` once Apple took every signal and `done` once
    every phone has also asked for the card; Apple accepting a signal does not
    say it arrived. The `Wallet card` workflow fails when a merged card is
    neither in 45 minutes. The schedule does not run on previews.
  - A deploy does not migrate the live database. Before a change that needs a
    new file in `worker/migrations` merges, ask the owner, then run the same
    command with `--remote` and a token that can edit D1. The live Worker must
    keep working on the new tables until the deploy.
- The Apple Wallet card (`app/public/andrew-smith.pkpass`) is signed by hand and
  committed. After changing the name, job, links or headshot, sign it again with
  the command at the top of `scripts/sign-wallet-card.ts`, not through `yarn`,
  so that fewer processes hold the signing key. The key stays out of this
  repository. The script leaves a card that would show nothing new as it is.
  The words, links and `Card updated` month that both wallet cards show are in
  `app/data/business-card.ts`. Whenever the card's details change, set its
  month in that same change to the current month and year alone, with no note
  after it, whatever the value was before.
- Two certificates end in January 2028: the one that signs the card (Jan 29,
  `app/libs/wallet-card/certificates/`) and the one that sends the signals
  (Jan 30, held by Cloudflare, `wrangler.toml`). Renew both in December 2027,
  then sign the card with `--renew`.
- `yarn start` (the Vite dev server) does per-request SSR and is **not**
representative of production rendering behavior for anything time-, locale-,
or environment-sensitive. To reproduce a production-only rendering bug
locally, build (`yarn react-router build`) and serve `build/client` as static
files instead of using the dev server.

# React Router `meta` Gotcha

`<Meta />` renders only the *last matched route's* `meta` array - it does not
merge a leaf route's `meta` with its parent's (e.g. root's) `meta`. Anything
that must appear on every page (charset, etc.) belongs as a literal tag in
`root.tsx`'s `Layout`, not in a `meta` export, or it will be silently dropped
on any route that defines its own `meta`. Every route's `meta` must return
`buildMeta()` (`app/libs/meta.ts`), which owns description, canonical and
`og:*`/`article:*` tags.

# Hydration Mismatch Classes to Watch For

Two more causes of React error #418 were found after the charset fix above,
both worth checking for when adding similar code:

- **Locale-naive date formatting.** `Date#toLocaleDateString()` with no
  `timeZone` option uses the *runtime's local timezone*. Since pages are
  prerendered once at build time (CI, typically UTC) and re-rendered again at
  hydration time in the visitor's browser, any visitor in a different
  timezone gets a different calendar day for a date-only string - a text
  mismatch. `tryFormatDate` (`app/libs/utils.ts`) pins `timeZone: "UTC"` for
  this reason; use it (not a raw `toLocaleDateString()` call) for any date
  shown to visitors.
- **Block content inside `<p>`.** MDX's `p`/`blockquote` component overrides
  (`app/components/Post.tsx`) must not unconditionally wrap their children in
  `Typography` (which renders a `<p>`): a markdown paragraph or blockquote
  whose sole content is an image or a list still gets compiled through the
  same override, and a `<div>`/`<ul>` is not valid inside `<p>` per the HTML5
  content model. The browser silently auto-closes the `<p>` early, so its DOM
  doesn't match what React rendered - another hydration mismatch. See
  `hasImageChild`/`renderBlockquoteChild` in that file for the pattern to
  extend if you add another MDX component override.

# Writing Content for AI Consumption

When creating or editing content intended to be consumed by AI agents (e.g., AGENTS.md files, prompt instructions, agent configuration), follow the guidelines in [.agents/writing-for-ai.md](.agents/writing-for-ai.md).

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
