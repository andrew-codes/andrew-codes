describe("Backroom illustrations", () => {
  // The editorial review keeps only the test workflow illustration wider than the article column.
  it("keeps the three supporting pictures within the text column", () => {
    for (const viewport of [1440, 360]) {
      cy.viewport(viewport, 900)
      cy.visit("/posts/backroom")
      cy.get("article").should(([article]) => {
        const column = article.getBoundingClientRect()
        const pictures = [...article.querySelectorAll("img")]
        expect(pictures).to.have.length(4)

        const actual = pictures.map((picture) => {
          const { x, right } = picture.getBoundingClientRect()
          return x < column.left - 1 && right > column.right + 1 ? "wide" : x >= column.left - 1 && right <= column.right + 1 ? "column" : "off center"
        })
        expect(actual, `picture widths on a ${viewport}px viewport`).to.deep.equal(["column", "column", viewport === 1440 ? "wide" : "column", "column"])
      })
    }
  })
})

export {}
