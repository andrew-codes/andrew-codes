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
    hash: "f7c808cd1cac1f9064bdf388d977466543c76c0b82efb1b504193c09882eedcd",
  },
  "/recommendations": {
    lastmod: "2026-12-31",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "5990e882c77f9c7b82ebd7b75303b43b6b7f03e5ae02af2f5d78938dae2ce755",
  },
  "/connect-with-me": {
    lastmod: "2026-12-31",
    sources: ["app/routes/connect-with-me.tsx", "app/data/profile.ts", "app/components/PageHeader.tsx", "app/components/AddToWalletBadge.tsx", "app/components/add-to-apple-wallet.svg", "app/data/wallet-card.ts"],
    hash: "bcbe0abf7e66bbc3d784c2507d4b999a1154b97c77cf20fd504d3421e7014bb0",
  },
  "/privacy": {
    lastmod: "2026-12-31",
    sources: ["app/routes/privacy.tsx", "app/data/privacy.ts"],
    hash: "07860f3303caa2947e3d57beb1e5e13040ed0dab5bcb0dd3538c1a314168bdf4",
  },
}

export { pageLastmod }
export type { PageLastmod }
