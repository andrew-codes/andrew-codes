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
    hash: "be9bd65638ea45132742463131bd9574dc6775ec4974224c4ad5a8680c5ccf58",
  },
  "/recommendations": {
    lastmod: "2026-12-31",
    sources: ["app/routes/recommendations.tsx", "app/data/recommendations.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "9790ee8a6d8f2db591118c2dc3aec2183daed218a6d1547ff59d1cccfa790f01",
  },
  "/resume": {
    lastmod: "2027-01-01",
    sources: ["app/routes/resume.tsx", "app/components/SearchField.tsx", "app/libs/resume-view.ts", "app/data/resume.ts", "app/data/profile.ts", "app/components/PageHeader.tsx"],
    hash: "97004e9edd35c9dcf44f645ee6efca18e1bc0263f32bf15a58e3f5671a3e9e09",
  },
  "/privacy": {
    lastmod: "2027-01-01",
    sources: ["app/routes/privacy.tsx", "app/data/privacy.ts"],
    hash: "b4c8a6be85de674d170d1e48bf37ddaf3617b9a6751675200fe72805b2d1fba0",
  },
}

export { pageLastmod }
export type { PageLastmod }
