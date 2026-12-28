import { existsSync, readFileSync } from "node:fs"
import ts from "typescript"

// A preview passes analytics on to the live PostHog, so the preview job runs a
// suite there only when this check finds the hook that answers those requests.
// It reads the code instead of running the suite, and it knows one form: the
// hook in cypress/support/e2e.ts. Any other form stops the job, even one that
// works, so a change to the hook has to come with a change here.

// A missing file reads as an empty one, so an old branch gets the advice below
// and not a stack trace.
const parse = (path: string) => ts.createSourceFile(path, existsSync(path) ? readFileSync(path, "utf8") : "", ts.ScriptTarget.Latest)

// Undefined for an object with a spread or a computed or repeated key, since
// those can replace a value that was already read.
const membersOf = (node: ts.Node | undefined) => {
  if (!node || !ts.isObjectLiteralExpression(node)) return undefined
  const members = new Map<string, ts.Node>()
  for (const member of node.properties) {
    if (!member.name || ts.isComputedPropertyName(member.name) || members.has(member.name.text)) return undefined
    members.set(member.name.text, ts.isPropertyAssignment(member) ? member.initializer : member)
  }
  return members
}

const callOf = (node: ts.Node | undefined, name: string) =>
  node && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name ? node.arguments : undefined

const returnsValue = (node: ts.Node): boolean =>
  (ts.isReturnStatement(node) && !!node.expression) || !!ts.forEachChild(node, (child) => !ts.isFunctionLike(child) && returnsValue(child))

const supportFileOf = (config: ts.SourceFile) => {
  const exported = config.statements.find(ts.isExportAssignment)?.expression
  const e2e = membersOf(membersOf(callOf(exported, "defineConfig")?.[0])?.get("e2e"))
  const supportFile = e2e?.get("supportFile")
  const setup = e2e?.get("setupNodeEvents")
  // Cypress takes the configuration this function returns over the one in the file.
  if (setup && !(ts.isMethodDeclaration(setup) && !returnsValue(setup))) return undefined
  return supportFile && ts.isStringLiteral(supportFile) ? supportFile.text : undefined
}

// Without a method the address matches every method.
const answersAnalytics = (call: ts.CallExpression) => {
  const [address, reply] = call.arguments
  const members = membersOf(reply)
  const status = members?.get("statusCode")
  return (
    call.arguments.length === 2 &&
    ts.isStringLiteral(address) &&
    address.text === "/afph/**" &&
    !!status &&
    ts.isNumericLiteral(status) &&
    [...members!.keys()].every((key) => ["statusCode", "headers"].includes(key))
  )
}

const isHook = (statement: ts.Statement, source: ts.SourceFile) => {
  const [run, ...rest] = (ts.isExpressionStatement(statement) && callOf(statement.expression, "beforeEach")) || []
  if (!run || rest.length > 0 || !ts.isArrowFunction(run) || !ts.isBlock(run.body)) return false
  // First in the hook, so that nothing before it can leave the hook early.
  const first = run.body.statements[0]
  const call = first && ts.isExpressionStatement(first) ? first.expression : undefined
  return !!call && ts.isCallExpression(call) && call.expression.getText(source) === "cy.intercept" && answersAnalytics(call)
}

const mentions = (node: ts.Node, word: string): number => {
  let count = (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && node.text === word ? 1 : 0
  ts.forEachChild(node, (child) => void (count += mentions(child, word)))
  return count
}

// Cypress asks the newest intercept first, and a command can be overwritten, so
// a second mention could let requests through.
const hasHook = (support: ts.SourceFile) => support.statements.some((statement) => isHook(statement, support)) && mentions(support, "intercept") === 1

const findProblem = () => {
  // Yarn loads the branch's .env.yarn here as it does for Cypress, which puts a
  // variable before its configuration file and before its own arguments.
  const variable = Object.keys(process.env).find((name) => /^cypress_/i.test(name))
  if (variable) return `the environment sets ${variable}, which can replace what cypress.config.ts says`
  const supportFile = supportFileOf(parse("cypress.config.ts"))
  if (!supportFile) return "cypress.config.ts names no support file in a known form"
  if (!hasHook(parse(supportFile))) return `${supportFile} has no hook that is known to answer every analytics request`
}

const problem = findProblem()
if (problem) {
  console.error(
    `::error::The tests on this branch could send traffic to live PostHog, so they do not run against the preview: ${problem}. Update the branch from its target branch. If the branch changes that hook, change scripts/check-analytics-answer.ts too.`,
  )
  process.exit(1)
}
