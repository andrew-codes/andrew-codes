import { describe } from "vitest"
import { testRules } from "./wallet-signal-rules"

describe("rules for signalling a changed card, in every order", () => testRules("rules 1 to 5, with repeats"))
