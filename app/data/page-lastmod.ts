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
    sources: ["app/routes/_index.tsx", "app/data/profile.ts", "app/data/recommendations.ts", "app/public/images/andrew-smith.webp"],
    hash: "119def2f392fab89c7668541fa9ef6e578b014c0f66df559b37e5c349d48c85f",
  },
  "/recommendations": {
    lastmod: "2026-09-30",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts"],
    hash: "0c55618d181d5783fd680c0b2ebab5e4712a0a8a1eea36d20d4cffd419c7d73e",
  },
  "/connect-with-me": {
    lastmod: "2026-12-30",
    sources: ["app/routes/connect-with-me.tsx", "app/data/profile.ts"],
    hash: "dab88421c8a3985121ccae0cd3445f53124a8753cc3172453e0ed9a6dd36436a",
  },
}

export { pageLastmod }
export type { PageLastmod }
