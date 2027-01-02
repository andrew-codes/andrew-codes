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
    hash: "44e20dc40736635dd84c496454027142bec55d11b60d52d2f62593d1297a1d28",
  },
  "/recommendations": {
    lastmod: "2027-01-01",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "2aafd40477b9424b13b73ec4b4b6f74c4bda37b3c6fc4f5a63230c8110a8886d",
  },
  "/resume": {
    lastmod: "2027-01-01",
    sources: ["app/routes/resume.tsx", "app/components/SearchField.tsx", "app/libs/resume-view.ts", "app/data/resume.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "b744e0c4a25998a8c671c99432f8336e58bed3c3dc03109084070a168808023a",
  },
  "/privacy": {
    lastmod: "2027-01-01",
    sources: ["app/routes/privacy.tsx", "app/data/privacy.ts"],
    hash: "711b19286029a392cda90511bd83a6412d01878b988ce92b23b3334b8df04337",
  },
}

export { pageLastmod }
export type { PageLastmod }
