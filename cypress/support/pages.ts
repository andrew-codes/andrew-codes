const sitemapPaths = () => cy.request("/sitemap.xml").then((response) => Array.from((response.body as string).matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => new URL(url).pathname))

// Every page of the built site: the sitemap's, and the card page it leaves out.
const sitePages = () => sitemapPaths().then((listed) => [...listed, "/connect"])

export { sitePages, sitemapPaths }
