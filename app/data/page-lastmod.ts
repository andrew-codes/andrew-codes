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
    sources: ["app/routes/_index.tsx", "app/data/profile.ts", "app/data/recommendations.ts", "app/public/images/andrew-smith.webp", "app/components/PageHeader.tsx"],
    hash: "1bf22f4901c01a869a6250703bff2c7b14456fd1a2d47f230d8b4b0d64979858",
  },
  "/recommendations": {
    lastmod: "2026-12-31",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "84d0b820fdc53134fd46f1b8d8963b98a9482aeb5dbf385401cdecd69f8fbe37",
  },
  "/connect-with-me": {
    lastmod: "2026-12-31",
    sources: ["app/routes/connect-with-me.tsx", "app/data/profile.ts", "app/components/PageHeader.tsx", "app/components/AddToWalletBadge.tsx", "app/components/add-to-apple-wallet.svg", "app/data/wallet-card.ts"],
    hash: "575d6ca11e7f5e9bef06321f1069773528d4924e2d07943353a49f08376adf39",
  },
  "/privacy": {
    lastmod: "2026-12-31",
    sources: ["app/routes/privacy.tsx", "app/data/privacy.ts"],
    hash: "07860f3303caa2947e3d57beb1e5e13040ed0dab5bcb0dd3538c1a314168bdf4",
  },
}

export { pageLastmod }
export type { PageLastmod }
