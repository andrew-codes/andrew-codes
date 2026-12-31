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
    hash: "0ac05624b4cb15850c47cb0b7e82c4aee443a07b1405d129767b95a8c2d42346",
  },
  "/recommendations": {
    lastmod: "2026-12-31",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "5fa445e622585e814fdfde3c46bebcd79b79c0d5fb7407296b66d4215aac509d",
  },
  "/connect-with-me": {
    lastmod: "2026-12-31",
    sources: ["app/routes/connect-with-me.tsx", "app/data/profile.ts", "app/components/PageHeader.tsx", "app/components/AddToWalletBadge.tsx", "app/public/images/add-to-apple-wallet.svg", "app/data/wallet-card.ts"],
    hash: "66858700ddbef5c5de0b49cdf9add5589850f40f0a19ffc431c6942a38fb2b11",
  },
  "/privacy": {
    lastmod: "2026-12-30",
    sources: ["app/routes/privacy.tsx"],
    hash: "84f10e50a48629673959d53d367083a86a07efe3700876b219f3906a21f61a83",
  },
}

export { pageLastmod }
export type { PageLastmod }
