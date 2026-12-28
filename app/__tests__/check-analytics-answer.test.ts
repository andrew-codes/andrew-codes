import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Intent: a pull request's preview check stops before Cypress when its suite
// lacks the hook that keeps test traffic off live PostHog, and when the check
// cannot recognize that hook. Each case is the real suite with one edit.
const root = join(__dirname, "../..")
const CONFIG = "cypress.config.ts"
const SUPPORT = "cypress/support/e2e.ts"

type Edit = [file: string, from: string | RegExp, to: string]

const check = (edit?: Edit) => {
  const dir = mkdtempSync(join(tmpdir(), "analytics-answer-"))
  try {
    mkdirSync(join(dir, "cypress/support"), { recursive: true })
    for (const path of [CONFIG, SUPPORT]) {
      const text = readFileSync(join(root, path), "utf8")
      const edited = edit?.[0] === path ? text.replace(edit[1], () => edit[2]) : text
      if (edit?.[0] === path && edited === text) throw new Error(`nothing to edit in ${path}`)
      writeFileSync(join(dir, path), edited)
    }
    const { status, stderr } = spawnSync(process.execPath, [join(root, "scripts/check-analytics-answer.ts")], { cwd: dir, encoding: "utf8" })
    return { status, stderr }
  } finally {
    rmSync(dir, { recursive: true })
  }
}

const REPLY = /, \{ statusCode: 404.*\}\)/
const HOOK = /^beforeEach\([^]*?^\}\)$/m
const hook = readFileSync(join(root, SUPPORT), "utf8").match(HOOK)![0]
const SUPPORT_FILE = `supportFile: "${SUPPORT}"`

describe("the check before a suite runs on a preview", () => {
  it("lets the suite run as it is", () => {
    expect(check()).toEqual({ status: 0, stderr: "" })
  })

  it.each<[string, ...Edit]>([
    ["has no hook", SUPPORT, HOOK, ""],
    ["has the hook in a block comment", SUPPORT, HOOK, `/*\n${hook}\n*/`],
    ["has the hook inside a condition", SUPPORT, HOOK, `if (Cypress.env("quiet")) {\n${hook}\n}`],
    ["can leave the hook early", SUPPORT, "beforeEach(() => {", `beforeEach(() => {\n  if (Cypress.env("loud")) return`],
    ["watches the requests without a reply", SUPPORT, REPLY, ")"],
    ["passes the requests on", SUPPORT, REPLY, ", (req) => req.continue())"],
    ["gives a reply without a status", SUPPORT, "statusCode: 404, ", ""],
    ["can replace the reply", SUPPORT, "{ statusCode: 404,", "{ statusCode: 404, ...Cypress.env(),"],
    ["answers GET only", SUPPORT, `cy.intercept(`, `cy.intercept("GET", `],
    ["answers one kind of request only", SUPPORT, `"/afph/**"`, `"/afph/flags/**"`],
    ["passes the requests on in a later hook", SUPPORT, HOOK, `${hook}\nbeforeEach(() => {\n  cy.intercept("/afph/**", (req) => req.continue())\n})`],
    ["replaces the command that answers", SUPPORT, HOOK, `${hook}\nCypress.Commands.overwrite("intercept", () => {})`],
    ["loads no support file", CONFIG, SUPPORT_FILE, "supportFile: false"],
    ["names a support file that is missing", CONFIG, SUPPORT_FILE, `supportFile: "cypress/support/gone.ts"`],
    ["can load another support file", CONFIG, `${SUPPORT_FILE},`, `${SUPPORT_FILE},\n    ...overrides,`],
    ["changes the configuration when it starts", CONFIG, "setupNodeEvents(on) {", "setupNodeEvents(on) {\n      if (process.env.CI) return { supportFile: false }"],
  ])("stops a suite that %s", (_, ...edit) => {
    const { status, stderr } = check(edit)
    expect(status).toBe(1)
    expect(stderr).toMatch(/^::error::.*Update the branch from its target branch\./)
  })
})
