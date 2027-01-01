import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter, Route, Routes } from "react-router"
import { describe, expect, it, vi } from "vitest"
import { profile } from "../../data/profile"
import HomeRoute from "../_index"

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>()
  return {
    ...actual,
    useLoaderData: () => ({
      featured: [],
      posts: [
        {
          code: "",
          slug: "my-post",
          frontmatter: { title: "My Post", description: "A description", category: "engineering", date: "2024-01-01" },
        },
      ],
    }),
  }
})

const renderPage = () =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
      </Routes>
    </MemoryRouter>,
  )

describe("home route", () => {
  it("renders without throwing, including the header and latest posts", () => {
    const html = renderPage()

    expect(html).toContain("Andrew Smith")
    expect(html).toContain("Latest Posts")
    expect(html).toContain("My Post")
  })

  // Source: the ask for a Featured Posts section. With no post to list there is none.
  it("has no Featured Posts section when no post is eligible", () => {
    expect(renderPage()).not.toContain("Featured Posts")
  })

  // Source: the ask to take the profile picture off the top of the home page,
  // because it takes up too much height.
  it("does not show the profile picture in its header", () => {
    const [header] = renderPage().match(/<header.*?<\/header>/s)!

    expect(header).not.toContain(profile.image)
  })
})
