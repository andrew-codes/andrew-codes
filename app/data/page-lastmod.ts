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
    hash: "ba5e12cd6264549aec96a2e1d5ad5e89c51401998d6fad498399a1f8a7bfca82",
  },
  "/recommendations": {
    lastmod: "2026-12-31",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "cd10aaad9929f1353a5ca30462db15576c417285fb12e0b9ac5dc43ce4f92744",
  },
  "/connect-with-me": {
    lastmod: "2026-12-31",
    sources: ["app/routes/connect-with-me.tsx", "app/data/profile.ts", "app/components/PageHeader.tsx", "app/components/AddToWalletBadge.tsx", "app/components/add-to-apple-wallet.svg", "app/data/wallet-card.ts"],
    hash: "5370527e67de99a7e680beadf56bf7803e6de5016464d89d33dafe1cf3b85d6a",
  },
  "/privacy": {
    lastmod: "2026-12-31",
    sources: ["app/routes/privacy.tsx", "app/data/privacy.ts"],
    hash: "07860f3303caa2947e3d57beb1e5e13040ed0dab5bcb0dd3538c1a314168bdf4",
  },
}

export { pageLastmod }
export type { PageLastmod }
