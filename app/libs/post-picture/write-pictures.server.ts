import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import sharp from "sharp"
import { profile } from "../../data/profile.ts"
import type { MdxListItem } from "../../types"
import { digest, getPostPicture, HEIGHT, picturePath, WIDTH } from "./picture.server.ts"

// A comment, a script or style block, either end of the head, or a meta tag. Read
// in one pass, so a tag inside a comment or a script is never taken for one.
const HEAD_TOKEN = /<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|(<head(?=[\s>]))|(<\/head>)|<meta (property|name)="([^"]*)" content="([^"]*)"/g

// The values of one meta tag in the page's head.
const headMeta = (html: string) => {
  const tags: { attribute: string; name: string; content: string }[] = []
  let opened = false
  let ended = false
  for (const [, , start, end, attribute, name, content] of html.matchAll(HEAD_TOKEN)) {
    if (start) opened = true
    if (!opened) continue
    if (end) {
      ended = true
      break
    }
    if (attribute) tags.push({ attribute, name, content: content.replaceAll("&amp;", "&") })
  }
  return (attribute: "property" | "name", name: string) => (ended ? tags.filter((tag) => tag.attribute === attribute && tag.name === name).map((tag) => tag.content) : [])
}

const pictureFile = (client: string, slug: string) => join(client, decodeURIComponent(picturePath(slug)))

// Reads the built post pages back: each must name its own picture, which the
// build holds, at that picture's exact address. Throws with every post that does not.
const checkPostPictures = async (client: string, slugs: readonly string[]) => {
  const problems: string[] = []
  for (const slug of slugs) {
    const problem = (what: string) => problems.push(`post \`${slug}\`: ${what}`)
    const html = await readFile(join(client, "posts", slug, "index.html"), "utf8").catch(() => undefined)
    if (html === undefined) {
      problem("the build holds no page for it")
      continue
    }
    const bytes = await readFile(pictureFile(client, slug)).catch(() => undefined)
    const size =
      bytes &&
      (await sharp(bytes)
        .metadata()
        .catch(() => undefined))
    if (!size) problem(`the build holds no picture at ${picturePath(slug)}`)
    else if (size.width !== WIDTH || size.height !== HEIGHT) problem(`its picture is ${size.width} by ${size.height}, not ${WIDTH} by ${HEIGHT}`)

    const own = `${profile.url}${picturePath(slug)}?v=`
    const expected = bytes && own + digest(bytes)
    const tags = headMeta(html)
    for (const [attribute, name] of [
      ["property", "og:image"],
      ["name", "twitter:image"],
    ] as const) {
      const found = tags(attribute, name)
      if (found.length !== 1) problem(found.length ? `its head has ${found.length} ${name} tags` : `its head names no ${name}`)
      else if (found[0] === `${profile.url}${profile.image}`) problem(`${name} is the headshot, not a picture of its own`)
      else if (expected ? found[0] !== expected : !found[0].startsWith(own)) problem(`${name} is ${found[0]}, not ${expected ?? own}`)
    }
  }
  if (problems.length > 0) throw new Error(`Link preview pictures are missing or wrong (${problems.length}):\n${problems.map((problem) => `  - ${problem}`).join("\n")}`)
}

// Writes every post's picture into the built site, then checks the pages.
const writePostPictures = async (client: string, posts: readonly Pick<MdxListItem, "slug" | "frontmatter">[]) => {
  for (const { slug, frontmatter } of posts) {
    const { bytes } = await getPostPicture(slug, frontmatter)
    const file = pictureFile(client, slug)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, bytes)
  }
  await checkPostPictures(
    client,
    posts.map(({ slug }) => slug),
  )
}

export { checkPostPictures, writePostPictures }
