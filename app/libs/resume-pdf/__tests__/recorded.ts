// What the other readers gave for each test PDF, in place of running Docker.
import type { ReadOthers } from "../readers"
import readings from "./fixtures/readings.json"

const recorded =
  (name: string): ReadOthers =>
  () => {
    const found = (readings as unknown as Record<string, ReturnType<ReadOthers> | undefined>)[name]
    // A PDF that needs a password is refused before the readers.
    return found ?? { failure: "no recorded reading" }
  }

export { recorded }
