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
    sources: ["app/routes/_index.tsx", "app/data/profile.ts", "app/data/recommendations.ts", "app/components/PageHeader.tsx", "app/components/FeaturedPosts.tsx", "app/libs/posts/homePosts.ts", "app/libs/posts/pickFeatured.ts"],
    hash: "6e5386f2a999c56af751764e6c9a3dbc6217a59a2c56cf346472900e43aa5678",
  },
  "/recommendations": {
    lastmod: "2027-01-01",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "9790ee8a6d8f2db591118c2dc3aec2183daed218a6d1547ff59d1cccfa790f01",
  },
  "/resume": {
    lastmod: "2027-01-01",
    sources: ["app/routes/resume.tsx", "app/components/SearchField.tsx", "app/libs/resume-view.ts", "app/data/resume.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "b3ab83984a8fa3fcd269f413f2e831bba983ead048274ec6b7ccb79158b86501",
  },
  "/privacy": {
    lastmod: "2027-01-01",
    sources: ["app/routes/privacy.tsx", "app/data/privacy.ts"],
    hash: "b4c8a6be85de674d170d1e48bf37ddaf3617b9a6751675200fe72805b2d1fba0",
  },
}

export { pageLastmod }
export type { PageLastmod }
