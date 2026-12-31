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
    lastmod: "2026-12-30",
    sources: ["app/routes/_index.tsx", "app/data/profile.ts", "app/data/recommendations.ts", "app/public/images/andrew-smith.webp", "app/components/PageHeader.tsx"],
    hash: "5cd783162b6853492f0b909a4c742ef0532da3d9608f2c85afce3361ee4c2e22",
  },
  "/recommendations": {
    lastmod: "2026-12-30",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "44ee73e760a768ee018e004dcdc588afb2ae8d8d22f0330ed8066c414be91e45",
  },
  "/connect-with-me": {
    lastmod: "2026-12-30",
    sources: ["app/routes/connect-with-me.tsx", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "7df7305a34b3c3bd855cace25b6d2f97ad0a6bb034ed5264f55b6b188450b9ce",
  },
  "/privacy": {
    lastmod: "2026-12-30",
    sources: ["app/routes/privacy.tsx"],
    hash: "84f10e50a48629673959d53d367083a86a07efe3700876b219f3906a21f61a83",
  },
}

export { pageLastmod }
export type { PageLastmod }
