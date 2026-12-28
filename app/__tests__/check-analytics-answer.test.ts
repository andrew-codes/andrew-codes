import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Intent: a pull request's preview check stops before Cypress when its suite
// lacks the hook that keeps test traffic off live PostHog, and when the check
// cannot recognize that hook.
const root = join(__dirname, "../..")
const script = join(root, "scripts/check-analytics-answer.ts")
const CONFIG = "cypress.config.ts"
const SUPPORT = "cypress/support/e2e.ts"

type Suite = Record<typeof CONFIG | typeof SUPPORT, string>

const check = (suite: Suite, variables: Record<string, string> = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "analytics-answer-"))
  try {
    mkdirSync(join(dir, "cypress/support"), { recursive: true })
    writeFileSync(join(dir, CONFIG), suite[CONFIG])
    writeFileSync(join(dir, SUPPORT), suite[SUPPORT])
    // Yarn's NODE_OPTIONS lets the script find TypeScript. The rest stays out,
    // since a Cypress variable of the person running this would stop the check.
    const env = { NODE_OPTIONS: process.env.NODE_OPTIONS, ...variables }
    const { status, stderr } = spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8", env })
    return { status, stderr }
  } finally {
    rmSync(dir, { recursive: true })
  }
}

const RUNS = { status: 0, stderr: "" }
const STOPS = { status: 1, stderr: expect.stringMatching(/^::error::.*Update the branch from its target branch\./) }

const ANSWER = `cy.intercept("/afph/**", { statusCode: 200 })`
const HOOK = `beforeEach(() => {\n  ${ANSWER}\n})`
const SUPPORT_FILE = `supportFile: "${SUPPORT}"`
const small: Suite = {
  [CONFIG]: `export default defineConfig({\n  e2e: {\n    ${SUPPORT_FILE},\n    setupNodeEvents(on) {\n      on("task", {})\n    },\n  },\n})\n`,
  [SUPPORT]: `${HOOK}\n`,
}

describe("the check before a suite runs on a preview", () => {
  it("lets this repository's suite run", () => {
    const read = (path: string) => readFileSync(join(root, path), "utf8")
    expect(check({ [CONFIG]: read(CONFIG), [SUPPORT]: read(SUPPORT) })).toEqual(RUNS)
  })

  // Every suite that stops below is this one with one edit.
  it("lets a small suite with the hook run", () => {
    expect(check(small)).toEqual(RUNS)
  })

  it.each<[string, file: keyof Suite, from: string, to: string]>([
    ["has no hook", SUPPORT, HOOK, ""],
    ["has the hook in a block comment", SUPPORT, HOOK, `/*\n${HOOK}\n*/`],
    ["has the hook inside a condition", SUPPORT, HOOK, `if (Cypress.env("quiet")) {\n${HOOK}\n}`],
    ["can leave the hook early", SUPPORT, ANSWER, `if (Cypress.env("loud")) return\n  ${ANSWER}`],
    ["watches the requests without a reply", SUPPORT, ANSWER, `cy.intercept("/afph/**")`],
    ["passes the requests on", SUPPORT, ANSWER, `cy.intercept("/afph/**", (req) => req.continue())`],
    ["gives a reply without a status", SUPPORT, "statusCode: 200", "headers: {}"],
    ["can replace the reply", SUPPORT, "statusCode: 200", "statusCode: 200, ...Cypress.env()"],
    ["answers GET only", SUPPORT, `cy.intercept(`, `cy.intercept("GET", `],
    ["answers one kind of request only", SUPPORT, "/afph/**", "/afph/flags/**"],
    ["passes the requests on in a later hook", SUPPORT, HOOK, `${HOOK}\nbeforeEach(() => {\n  cy.intercept("/afph/**", (req) => req.continue())\n})`],
    ["replaces the command that answers", SUPPORT, HOOK, `${HOOK}\nCypress.Commands.overwrite("intercept", () => {})`],
    ["loads no support file", CONFIG, SUPPORT_FILE, "supportFile: false"],
    ["names a support file that is missing", CONFIG, SUPPORT_FILE, `supportFile: "cypress/support/gone.ts"`],
    ["can load another support file", CONFIG, SUPPORT_FILE, `${SUPPORT_FILE},\n    ...overrides`],
    ["changes the configuration when it starts", CONFIG, `on("task", {})`, "return { supportFile: false }"],
  ])("stops a suite that %s", (_, file, from, to) => {
    expect(small[file]).toContain(from)
    expect(check({ ...small, [file]: small[file].replace(from, () => to) })).toEqual(STOPS)
  })

  it("stops when a variable can change the configuration", () => {
    expect(check(small, { CYPRESS_SUPPORT_FILE: "false" })).toEqual(STOPS)
  })
})
