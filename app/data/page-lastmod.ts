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
    hash: "621098c71ed1a50537ee129c0f02afd0598ae3558448f8e9c1d55793bde230bd",
  },
  "/recommendations": {
    lastmod: "2026-12-31",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "1cb303ff68d8bd8a7c749908c5830cb3cee25fb17b64a4a157cd8fc328f65261",
  },
  "/resume": {
    lastmod: "2027-01-01",
    sources: ["app/routes/resume.tsx", "app/components/SearchField.tsx", "app/libs/resume-view.ts", "app/data/resume.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "9f1ff0dd65bafb6d215116868fe58eebddef0f057e94b44c1d4621d1a1434628",
  },
  "/privacy": {
    lastmod: "2026-12-31",
    sources: ["app/routes/privacy.tsx", "app/data/privacy.ts"],
    hash: "a0ac9cf519640268ebbcbf8178ea5ba9eb0531a5efe1c160e32e47a450c71ee5",
  },
}

export { pageLastmod }
export type { PageLastmod }
