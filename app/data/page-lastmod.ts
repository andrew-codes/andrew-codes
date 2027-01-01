// Last-modified dates for the pages whose content does not come from a post,
// used for sitemap <lastmod>. CI and deploy checkouts are shallow, so git
// history cannot be trusted at build time; these dates are committed instead,
// and a test (__tests__/page-lastmod.test.ts) fails when a page's source files
// change without this entry being updated. When it fails: set `hash` to the
// value the test prints, and if the page's content changed, set `lastmod` to
// the day of that change.
type PageLastmod = {
  // YYYY-MM-DD of the last real content change.
  lastmod: string
  // Repo-relative files whose content is what the page renders.
  sources: readonly string[]
  // sha256 of those files' current bytes, in order.
  hash: string
}

const pageLastmod: Readonly<Record<string, PageLastmod>> = {
  "/": {
    lastmod: "2027-01-01",
    sources: ["app/routes/_index.tsx", "app/data/profile.ts", "app/data/recommendations.ts", "app/components/PageHeader.tsx"],
    hash: "00c25fb189c886a7b6ab495638a45ff40fcce981b8406f6cfd179c7ea1c50550",
  },
  "/recommendations": {
    lastmod: "2026-12-31",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "bf65999d288952b1cfac4e22ff89a9ee94889bed29dd3d5415c10b8c980f2bfc",
  },
  "/resume": {
    lastmod: "2027-01-01",
    sources: ["app/routes/resume.tsx", "app/components/SearchField.tsx", "app/libs/resume-view.ts", "app/data/resume.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "14e3e3c70f04cfd2daafa1ca7befd7aa2e202e1c719b0ab39a9009a94827a853",
  },
  "/privacy": {
    lastmod: "2027-01-01",
    sources: ["app/routes/privacy.tsx", "app/data/privacy.ts"],
    hash: "52d05500f45743d5f2b6b4756db637f6dfcc19d14fb9ff497f1e5e1d27ba9a2a",
  },
}

export { pageLastmod }
export type { PageLastmod }
