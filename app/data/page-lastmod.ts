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
    lastmod: "2026-11-19",
    sources: ["app/routes/_index.tsx", "app/data/profile.ts", "app/data/recommendations.ts", "app/public/images/andrew-smith.webp"],
    hash: "198306c2deb6470a00e39ae1f7e993f92a06dfb330b944bd53962dc7a64cc793",
  },
  "/recommendations": {
    lastmod: "2026-09-30",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts"],
    hash: "0c55618d181d5783fd680c0b2ebab5e4712a0a8a1eea36d20d4cffd419c7d73e",
  },
  "/connect-with-me": {
    lastmod: "2026-09-30",
    sources: ["app/routes/connect-with-me.tsx", "app/data/profile.ts"],
    hash: "250196af98d375cfddd68fc0a0c5ba24acf0e771fe9cd0bfd3bc70008969556c",
  },
}

export { pageLastmod }
export type { PageLastmod }
