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
    lastmod: "2026-12-31",
    sources: ["app/routes/_index.tsx", "app/data/profile.ts", "app/data/recommendations.ts", "app/public/images/andrew-smith.webp", "app/components/PageHeader.tsx"],
    hash: "00dfc7aa805185190ad365eb372cfe086a8c6ff6ae6e96b1d7edbedfdd70f5ad",
  },
  "/recommendations": {
    lastmod: "2026-12-31",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "5ffc601e09b81d189aa49321425abb3bb6c7f1a9a94f88b5103a90d317f5b53b",
  },
  "/connect-with-me": {
    lastmod: "2026-12-31",
    sources: ["app/routes/connect-with-me.tsx", "app/data/profile.ts", "app/components/PageHeader.tsx", "app/components/AddToWalletBadge.tsx", "app/components/add-to-apple-wallet.svg", "app/data/wallet-card.ts"],
    hash: "2ceec3b884611a7354fabbcc93376b800bf3114ff603cdd5c37830e467d0a19d",
  },
  "/privacy": {
    lastmod: "2026-12-30",
    sources: ["app/routes/privacy.tsx"],
    hash: "84f10e50a48629673959d53d367083a86a07efe3700876b219f3906a21f61a83",
  },
}

export { pageLastmod }
export type { PageLastmod }
